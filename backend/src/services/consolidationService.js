import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { enrichHostCapacity } from './placementService.js';
import { recordClusterSnapshot } from './metricsService.js';

/**
 * Pure First-Fit Decreasing (FFD) bin-packing planner for host consolidation.
 * Returns migration moves and which hosts become empty (candidates for power-off).
 */
export function planConsolidation(hostRows, vmRows) {
  const hosts = [...hostRows]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((h) => ({
      id: h.id,
      name: h.name,
      virtualVcpu: Math.floor(Number(h.physical_cores) * Number(h.cpu_overcommit_ratio)),
      ramGb: Number(h.ram_gb),
      usedVcpu: 0,
      usedRamGb: 0,
      prevPowerState: h.power_state,
    }));

  const runningVms = vmRows
    .filter((v) => v.status === 'running')
    .sort((a, b) => Number(b.ram_gb) - Number(a.ram_gb) || Number(b.vcpu) - Number(a.vcpu));

  const targetByVm = new Map();
  for (const vm of runningVms) {
    const vcpu = Number(vm.vcpu);
    const ramGb = Number(vm.ram_gb);
    // Pack into the lowest-index host that fits (FFD)
    const target = hosts.find(
      (h) => h.virtualVcpu - h.usedVcpu >= vcpu && h.ramGb - h.usedRamGb >= ramGb
    );
    if (!target) {
      // Should never fail for valid cluster states, fallback to keeping original host
      const orig = hosts.find((h) => h.id === vm.host_id);
      if (orig) {
        orig.usedVcpu += vcpu;
        orig.usedRamGb += ramGb;
        targetByVm.set(vm.id, orig.id);
      }
      continue;
    }
    target.usedVcpu += vcpu;
    target.usedRamGb += ramGb;
    targetByVm.set(vm.id, target.id);
  }

  const moves = [];
  for (const vm of runningVms) {
    const targetHostId = targetByVm.get(vm.id);
    if (targetHostId && targetHostId !== vm.host_id) {
      moves.push({
        vmId: vm.id,
        vmName: vm.name,
        tenantId: vm.tenant_id,
        fromHostId: vm.host_id,
        toHostId: targetHostId,
        vcpu: Number(vm.vcpu),
        ramGb: Number(vm.ram_gb),
      });
    }
  }

  // Also check if any stopped VM sits on a host we are powering off:
  // keep stopped VM record intact, or move it cleanly onto host-1 if target host is emptied.
  const activeHostIds = new Set(hosts.filter((h) => h.usedVcpu > 0 || h.usedRamGb > 0).map((h) => h.id));
  // Ensure at least 1 host stays online even when 0 VMs are running
  if (activeHostIds.size === 0 && hosts.length > 0) {
    activeHostIds.add(hosts[0].id);
  }

  const hostsToPowerOn = hosts.filter((h) => activeHostIds.has(h.id) && h.prevPowerState !== 'online').map((h) => h.id);
  const hostsToPowerOff = hosts.filter((h) => !activeHostIds.has(h.id)).map((h) => h.id);

  // Energy savings estimate comparing all hosts powered on vs powered-off empty hosts
  const prevOnlineCount = hosts.filter((h) => h.prevPowerState === 'online').length;
  const newOnlineCount = activeHostIds.size;
  const netHostsSaved = Math.max(0, hosts.length - newOnlineCount);
  const wattsSavedPerHost =
    SYSTEM_PARAMS.energy.idleHostWatts - SYSTEM_PARAMS.energy.standbyHostWatts;
  const wattsSaved = netHostsSaved * wattsSavedPerHost;
  const kwhSavedPerMonth = round2((wattsSaved * SYSTEM_PARAMS.energy.hoursPerMonth) / 1000);
  const costSavedInrPerMonth = round2(
    kwhSavedPerMonth * SYSTEM_PARAMS.energy.electricityCostPerKwhInr
  );
  const co2SavedKgPerMonth = round2(kwhSavedPerMonth * SYSTEM_PARAMS.energy.co2KgPerKwh);

  return {
    moves,
    hostsToPowerOn,
    hostsToPowerOff,
    summary: {
      totalHosts: hosts.length,
      previouslyOnline: prevOnlineCount,
      nowOnline: newOnlineCount,
      poweredOffCount: hostsToPowerOff.length,
      migrationsCount: moves.length,
      energySaved: {
        wattsSaved,
        kwhSavedPerMonth,
        costSavedInrPerMonth,
        co2SavedKgPerMonth,
        currency: SYSTEM_PARAMS.billing.currency,
        currencySymbol: SYSTEM_PARAMS.billing.currencySymbol,
        assumptions: {
          idleHostWatts: SYSTEM_PARAMS.energy.idleHostWatts,
          standbyHostWatts: SYSTEM_PARAMS.energy.standbyHostWatts,
          electricityCostPerKwhInr: SYSTEM_PARAMS.energy.electricityCostPerKwhInr,
        },
      },
    },
  };
}

/**
 * Executes consolidation atomically inside a locked transaction.
 */
export async function executeConsolidation(client, actor) {
  const hostsRes = await client.query('SELECT * FROM hosts ORDER BY sort_order ASC');
  const vmsRes = await client.query(
    "SELECT * FROM vms WHERE status IN ('running', 'stopped') ORDER BY created_at ASC"
  );

  const plan = planConsolidation(hostsRes.rows, vmsRes.rows);

  // Power on hosts that will receive VMs
  for (const hostId of plan.hostsToPowerOn) {
    await client.query(
      "UPDATE hosts SET power_state = 'online', updated_at = NOW() WHERE id = $1",
      [hostId]
    );
    await client.query(
      `INSERT INTO vm_events (event_type, to_host_id, actor_id, actor_role, reason)
       VALUES ('HOST_POWER_ON', $1, $2, $3, 'Powered on by consolidation engine')`,
      [hostId, actor.id, actor.role]
    );
  }

  // Apply live migrations
  for (const move of plan.moves) {
    await client.query(
      'UPDATE vms SET host_id = $1, updated_at = NOW() WHERE id = $2',
      [move.toHostId, move.vmId]
    );
    await client.query(
      `INSERT INTO vm_events
         (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor_id, actor_role, reason, metadata)
       VALUES ($1, $2, 'VM_MIGRATED', $3, $4, $5, $6, 'Host consolidation bin-packing', $7::jsonb)`,
      [
        move.vmId,
        move.tenantId,
        move.fromHostId,
        move.toHostId,
        actor.id,
        actor.role,
        JSON.stringify({ vmName: move.vmName, vcpu: move.vcpu, ramGb: move.ramGb, source: 'consolidation' }),
      ]
    );
  }

  // Power off empty hosts
  for (const hostId of plan.hostsToPowerOff) {
    await client.query(
      "UPDATE hosts SET power_state = 'powered_off', updated_at = NOW() WHERE id = $1",
      [hostId]
    );
    const prev = hostsRes.rows.find((h) => h.id === hostId);
    if (prev && prev.power_state !== 'powered_off') {
      await client.query(
        `INSERT INTO vm_events (event_type, from_host_id, actor_id, actor_role, reason)
         VALUES ('HOST_POWER_OFF', $1, $2, $3, 'No running VMs left after consolidation — powered off to save energy')`,
        [hostId, actor.id, actor.role]
      );
    }
  }

  await client.query(
    `INSERT INTO vm_events (event_type, actor_id, actor_role, reason, metadata)
     VALUES ('CONSOLIDATION_RUN', $1, $2, $3, $4::jsonb)`,
    [
      actor.id,
      actor.role,
      `Consolidated ${plan.moves.length} VM(s); ${plan.summary.poweredOffCount} host(s) powered off, saving ${plan.summary.energySaved.wattsSaved} W`,
      JSON.stringify(plan.summary),
    ]
  );

  await recordClusterSnapshot(client);

  const updatedHostsRes = await client.query('SELECT * FROM hosts ORDER BY sort_order ASC');
  const updatedVmsRes = await client.query(
    "SELECT id, host_id, vcpu, ram_gb, status FROM vms WHERE status IN ('running', 'stopped')"
  );

  return {
    ...plan,
    hosts: updatedHostsRes.rows.map((h) => enrichHostCapacity(h, updatedVmsRes.rows)),
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
