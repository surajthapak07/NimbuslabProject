import crypto from 'crypto';
import { AppError } from '../middleware/errorHandler.js';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { enrichHostCapacity, selectHost } from './placementService.js';
import { recordClusterSnapshot } from './metricsService.js';

export async function getActivePolicy(client) {
  const res = await client.query(
    "SELECT value FROM cluster_settings WHERE key = 'placement_policy'"
  );
  return res.rows[0]?.value || SYSTEM_PARAMS.placement.defaultPolicy;
}

export async function getEnrichedHosts(client) {
  const hostsRes = await client.query('SELECT * FROM hosts ORDER BY sort_order ASC');
  const vmsRes = await client.query(
    "SELECT id, host_id, vcpu, ram_gb, status FROM vms WHERE status IN ('running', 'stopped')"
  );
  return hostsRes.rows.map((h) => enrichHostCapacity(h, vmsRes.rows));
}

export async function createVmTx(client, { name, tenantId, vcpu, ramGb, osImage, cpuLoadPct = 35, autoscaleGroupId = null, source = 'manual' }, actor) {
  const trimmedName = String(name || '').trim();
  if (!trimmedName || trimmedName.length > SYSTEM_PARAMS.vmLimits.maxNameLength) {
    throw new AppError(400, `VM name is required (1–${SYSTEM_PARAMS.vmLimits.maxNameLength} characters).`);
  }

  const parsedVcpu = Number(vcpu);
  const parsedRam = Number(ramGb);
  if (!Number.isInteger(parsedVcpu) || parsedVcpu < SYSTEM_PARAMS.vmLimits.minVcpu) {
    throw new AppError(400, 'vCPU must be a positive integer (>= 1).');
  }
  if (!Number.isInteger(parsedRam) || parsedRam < SYSTEM_PARAMS.vmLimits.minRamGb) {
    throw new AppError(400, 'RAM (GB) must be a positive integer (>= 1).');
  }

  const image = SYSTEM_PARAMS.osImages.find((img) => img.id === osImage);
  if (!image) {
    throw new AppError(
      400,
      `Invalid OS image "${osImage}". Choose from: ${SYSTEM_PARAMS.osImages.map((i) => i.id).join(', ')}.`
    );
  }

  // Tenant isolation check
  const effectiveTenantId = actor.role === 'admin' ? tenantId : actor.tenantId;
  if (!effectiveTenantId) {
    throw new AppError(400, 'A valid tenantId is required to create a VM.');
  }
  if (actor.role !== 'admin' && tenantId && tenantId !== actor.tenantId) {
    throw new AppError(403, 'Tenants can only provision VMs inside their own tenant account.');
  }

  const tenantCheck = await client.query('SELECT id, name FROM tenants WHERE id = $1', [effectiveTenantId]);
  if (tenantCheck.rowCount === 0) {
    throw new AppError(404, `Tenant "${effectiveTenantId}" does not exist.`);
  }

  const policy = await getActivePolicy(client);
  const hosts = await getEnrichedHosts(client);
  const decision = selectHost({
    hosts,
    vcpu: parsedVcpu,
    ramGb: parsedRam,
    policy,
    allowWakePoweredOff: SYSTEM_PARAMS.placement.autoWakePoweredOffHost,
  });

  if (!decision.host) {
    const rejectMsg = `VM creation rejected (${policy}): ${decision.reason}`;
    await client.query(
      `INSERT INTO vm_events (tenant_id, event_type, actor_id, actor_role, reason, metadata)
       VALUES ($1, 'VM_CREATE_REJECTED', $2, $3, $4, $5::jsonb)`,
      [
        effectiveTenantId,
        actor.id,
        actor.role,
        rejectMsg,
        JSON.stringify({ vmName: trimmedName, vcpu: parsedVcpu, ramGb: parsedRam, osImage, policy, source }),
      ]
    );
    throw new AppError(409, rejectMsg, {
      policy,
      requested: { vcpu: parsedVcpu, ramGb: parsedRam },
      reason: decision.reason,
    });
  }

  if (decision.wokeHost) {
    await client.query(
      "UPDATE hosts SET power_state = 'online', updated_at = NOW() WHERE id = $1",
      [decision.host.id]
    );
    await client.query(
      `INSERT INTO vm_events (tenant_id, event_type, to_host_id, actor_id, actor_role, reason)
       VALUES ($1, 'HOST_POWER_ON', $2, $3, $4, 'Auto-woken host on VM placement demand')`,
      [effectiveTenantId, decision.host.id, actor.id, actor.role]
    );
  }

  const vmId = `vm-${crypto.randomBytes(3).toString('hex')}`;
  const clampedLoad = Math.min(100, Math.max(5, Number(cpuLoadPct) || 35));

  const insertRes = await client.query(
    `INSERT INTO vms
       (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct, autoscale_group_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'running', $8, $9, $10)
     RETURNING *`,
    [
      vmId,
      trimmedName,
      effectiveTenantId,
      decision.host.id,
      parsedVcpu,
      parsedRam,
      osImage,
      clampedLoad,
      autoscaleGroupId,
      actor.id,
    ]
  );

  const eventType = source === 'autoscale' ? 'AUTOSCALE_OUT' : 'VM_CREATED';
  await client.query(
    `INSERT INTO vm_events
       (vm_id, tenant_id, event_type, to_host_id, actor_id, actor_role, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      vmId,
      effectiveTenantId,
      eventType,
      decision.host.id,
      actor.id,
      actor.role,
      `Placed on ${decision.host.name} using ${policy}${decision.wokeHost ? ' (auto-woke powered-off host)' : ''}`,
      JSON.stringify({
        vmName: trimmedName,
        vcpu: parsedVcpu,
        ramGb: parsedRam,
        osImage,
        policy,
        source,
      }),
    ]
  );

  await recordClusterSnapshot(client);

  return {
    vm: formatVmRow(insertRes.rows[0], decision.host.name, tenantCheck.rows[0].name),
    placedOnHost: decision.host.name,
    policyUsed: policy,
    wokeHost: decision.wokeHost,
  };
}

export async function startVmTx(client, vmId, actor) {
  const vm = await getAuthorizedVm(client, vmId, actor);

  if (vm.status === 'terminated') {
    throw new AppError(409, 'Terminated VMs cannot be restarted. Provision a new VM instead.');
  }
  if (vm.status === 'running') {
    throw new AppError(409, `VM "${vm.name}" is already running.`);
  }

  const hosts = await getEnrichedHosts(client);
  const currentHost = hosts.find((h) => h.id === vm.host_id);
  const policy = await getActivePolicy(client);

  let targetHost = currentHost;
  let migratedFrom = null;
  let wokeHost = false;

  const canFitOnCurrent =
    currentHost &&
    currentHost.powerState === 'online' &&
    currentHost.freeVcpu >= vm.vcpu &&
    currentHost.freeRamGb >= vm.ram_gb;

  if (!canFitOnCurrent) {
    // Attempt automatic migration if enabled (Page 1 spec: auto-migrate OR reject with reason)
    if (SYSTEM_PARAMS.placement.autoMigrateOnRestart) {
      const alt = selectHost({
        hosts,
        vcpu: vm.vcpu,
        ramGb: vm.ram_gb,
        policy,
        excludeHostId: currentHost?.powerState === 'online' ? vm.host_id : null,
        allowWakePoweredOff: SYSTEM_PARAMS.placement.autoWakePoweredOffHost,
      });

      if (!alt.host) {
        const rejectReason = `Cannot restart "${vm.name}": original host ${currentHost?.name || vm.host_id} cannot fit (${vm.vcpu} vCPU, ${vm.ram_gb} GB RAM) and ${alt.reason}`;
        await client.query(
          `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, actor_id, actor_role, reason)
           VALUES ($1, $2, 'VM_START_REJECTED', $3, $4, $5, $6)`,
          [vm.id, vm.tenant_id, vm.host_id, actor.id, actor.role, rejectReason]
        );
        throw new AppError(409, rejectReason, { reason: alt.reason });
      }

      targetHost = alt.host;
      wokeHost = alt.wokeHost;
      if (targetHost.id !== vm.host_id) {
        migratedFrom = vm.host_id;
      }
    } else {
      const reason = `Cannot restart "${vm.name}": host ${currentHost?.name || vm.host_id} is full (free: ${currentHost?.freeVcpu ?? 0} vCPU, ${currentHost?.freeRamGb ?? 0} GB RAM; need: ${vm.vcpu} vCPU, ${vm.ram_gb} GB RAM)`;
      await client.query(
        `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, actor_id, actor_role, reason)
         VALUES ($1, $2, 'VM_START_REJECTED', $3, $4, $5, $6)`,
        [vm.id, vm.tenant_id, vm.host_id, actor.id, actor.role, reason]
      );
      throw new AppError(409, reason);
    }
  }

  if (wokeHost) {
    await client.query(
      "UPDATE hosts SET power_state = 'online', updated_at = NOW() WHERE id = $1",
      [targetHost.id]
    );
    await client.query(
      `INSERT INTO vm_events (vm_id, tenant_id, event_type, to_host_id, actor_id, actor_role, reason)
       VALUES ($1, $2, 'HOST_POWER_ON', $3, $4, $5, 'Auto-woken host during VM restart')`,
      [vm.id, vm.tenant_id, targetHost.id, actor.id, actor.role]
    );
  }

  if (migratedFrom) {
    await client.query(
      `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor_id, actor_role, reason, metadata)
       VALUES ($1, $2, 'VM_MIGRATED', $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        vm.id,
        vm.tenant_id,
        migratedFrom,
        targetHost.id,
        actor.id,
        actor.role,
        `Auto-migrated on restart: original host ${currentHost?.name || migratedFrom} was full (${policy})`,
        JSON.stringify({ vmName: vm.name, vcpu: vm.vcpu, ramGb: vm.ram_gb, source: 'auto-restart' }),
      ]
    );
  }

  const upd = await client.query(
    `UPDATE vms
     SET status = 'running', host_id = $1, cpu_load_pct = GREATEST(cpu_load_pct, 30), updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [targetHost.id, vm.id]
  );

  await client.query(
    `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor_id, actor_role, reason, metadata)
     VALUES ($1, $2, 'VM_STARTED', $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      vm.id,
      vm.tenant_id,
      migratedFrom || vm.host_id,
      targetHost.id,
      actor.id,
      actor.role,
      migratedFrom
        ? `Restarted after auto-migration to ${targetHost.name}`
        : `Started on ${targetHost.name}`,
      JSON.stringify({ vmName: vm.name, vcpu: vm.vcpu, ramGb: vm.ram_gb, osImage: vm.os_image }),
    ]
  );

  await recordClusterSnapshot(client);

  return {
    vm: formatVmRow(upd.rows[0], targetHost.name, vm.tenant_name),
    autoMigrated: Boolean(migratedFrom),
    fromHostId: migratedFrom,
    toHostId: targetHost.id,
    toHostName: targetHost.name,
  };
}

export async function stopVmTx(client, vmId, actor) {
  const vm = await getAuthorizedVm(client, vmId, actor);

  if (vm.status === 'terminated') {
    throw new AppError(409, 'Terminated VMs cannot be stopped.');
  }
  if (vm.status === 'stopped') {
    throw new AppError(409, `VM "${vm.name}" is already stopped.`);
  }

  // NOTE (Page 1 spec): A stopped VM frees its CPU and RAM but STAYS on its host (`host_id` unchanged).
  const upd = await client.query(
    `UPDATE vms
     SET status = 'stopped', cpu_load_pct = 0, updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [vm.id]
  );

  await client.query(
    `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor_id, actor_role, reason, metadata)
     VALUES ($1, $2, 'VM_STOPPED', $3, $3, $4, $5, $6, $7::jsonb)`,
    [
      vm.id,
      vm.tenant_id,
      vm.host_id,
      actor.id,
      actor.role,
      `Stopped on ${vm.host_name}; CPU and RAM released, VM stays pinned to host`,
      JSON.stringify({ vmName: vm.name, vcpu: vm.vcpu, ramGb: vm.ram_gb, osImage: vm.os_image }),
    ]
  );

  await recordClusterSnapshot(client);

  return {
    vm: formatVmRow(upd.rows[0], vm.host_name, vm.tenant_name),
  };
}

export async function terminateVmTx(client, vmId, actor) {
  const vm = await getAuthorizedVm(client, vmId, actor);

  if (vm.status === 'terminated') {
    throw new AppError(409, `VM "${vm.name}" is already terminated.`);
  }

  const upd = await client.query(
    `UPDATE vms
     SET status = 'terminated', cpu_load_pct = 0, terminated_at = NOW(), updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [vm.id]
  );

  await client.query(
    `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, actor_id, actor_role, reason, metadata)
     VALUES ($1, $2, 'VM_TERMINATED', $3, $4, $5, 'VM permanently terminated; billing interval closed', $6::jsonb)`,
    [
      vm.id,
      vm.tenant_id,
      vm.host_id,
      actor.id,
      actor.role,
      JSON.stringify({ vmName: vm.name, vcpu: vm.vcpu, ramGb: vm.ram_gb, osImage: vm.os_image }),
    ]
  );

  await recordClusterSnapshot(client);

  return {
    vm: formatVmRow(upd.rows[0], vm.host_name, vm.tenant_name),
  };
}

export async function migrateVmTx(client, vmId, targetHostId, actor) {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only administrators can perform live VM migration.');
  }

  const vm = await getAuthorizedVm(client, vmId, actor);
  if (vm.status !== 'running') {
    throw new AppError(409, `Only running VMs can be live-migrated (current status: ${vm.status}).`);
  }
  if (!targetHostId) {
    throw new AppError(400, 'targetHostId is required for migration.');
  }
  if (targetHostId === vm.host_id) {
    throw new AppError(409, `VM "${vm.name}" is already running on host ${vm.host_name}.`);
  }

  const hosts = await getEnrichedHosts(client);
  const target = hosts.find((h) => h.id === targetHostId);
  if (!target) {
    throw new AppError(404, `Target host "${targetHostId}" does not exist.`);
  }
  if (target.powerState !== 'online') {
    throw new AppError(
      409,
      `Migration rejected: target host ${target.name} is powered off. Power it on first.`
    );
  }
  if (target.freeVcpu < vm.vcpu || target.freeRamGb < vm.ram_gb) {
    const gaps = [];
    if (target.freeVcpu < vm.vcpu) {
      gaps.push(`needs ${vm.vcpu} vCPU, only ${target.freeVcpu} free`);
    }
    if (target.freeRamGb < vm.ram_gb) {
      gaps.push(`needs ${vm.ram_gb} GB RAM, only ${target.freeRamGb} GB free`);
    }
    throw new AppError(
      409,
      `Migration rejected: target host ${target.name} does not have enough room (${gaps.join('; ')}).`
    );
  }

  const upd = await client.query(
    'UPDATE vms SET host_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
    [target.id, vm.id]
  );

  await client.query(
    `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor_id, actor_role, reason, metadata)
     VALUES ($1, $2, 'VM_MIGRATED', $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      vm.id,
      vm.tenant_id,
      vm.host_id,
      target.id,
      actor.id,
      actor.role,
      `Live migration from ${vm.host_name} to ${target.name}`,
      JSON.stringify({ vmName: vm.name, vcpu: vm.vcpu, ramGb: vm.ram_gb, source: 'admin-live-migration' }),
    ]
  );

  await recordClusterSnapshot(client);

  return {
    vm: formatVmRow(upd.rows[0], target.name, vm.tenant_name),
    fromHostId: vm.host_id,
    fromHostName: vm.host_name,
    toHostId: target.id,
    toHostName: target.name,
  };
}

export async function updateVmLoadTx(client, vmId, cpuLoadPct, actor) {
  const vm = await getAuthorizedVm(client, vmId, actor);
  if (vm.status !== 'running') {
    throw new AppError(409, 'CPU load can only be adjusted on running VMs.');
  }
  const load = Math.min(100, Math.max(0, Math.round(Number(cpuLoadPct))));
  if (Number.isNaN(load)) {
    throw new AppError(400, 'cpuLoadPct must be a number between 0 and 100.');
  }
  const upd = await client.query(
    'UPDATE vms SET cpu_load_pct = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
    [load, vm.id]
  );
  return { vm: formatVmRow(upd.rows[0], vm.host_name, vm.tenant_name) };
}

export async function getAuthorizedVm(client, vmId, actor) {
  const res = await client.query(
    `SELECT v.*, h.name AS host_name, t.name AS tenant_name
     FROM vms v
     JOIN hosts h ON h.id = v.host_id
     JOIN tenants t ON t.id = v.tenant_id
     WHERE v.id = $1`,
    [vmId]
  );
  if (res.rowCount === 0) {
    throw new AppError(404, `VM "${vmId}" not found.`);
  }
  const vm = res.rows[0];
  if (actor.role !== 'admin' && vm.tenant_id !== actor.tenantId) {
    throw new AppError(403, 'Access denied: you can only manage VMs owned by your tenant.');
  }
  return vm;
}

export function formatVmRow(row, hostName = null, tenantName = null, asgName = null) {
  return {
    id: row.id,
    name: row.name,
    tenantId: row.tenant_id,
    tenantName: tenantName ?? row.tenant_name ?? null,
    hostId: row.host_id,
    hostName: hostName ?? row.host_name ?? row.host_id,
    vcpu: Number(row.vcpu),
    ramGb: Number(row.ram_gb),
    osImage: row.os_image,
    status: row.status,
    cpuLoadPct: Number(row.cpu_load_pct ?? 0),
    autoscaleGroupId: row.autoscale_group_id || null,
    autoscaleGroupName: asgName ?? row.asg_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    terminatedAt: row.terminated_at || null,
  };
}
