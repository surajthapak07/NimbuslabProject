import { AppError } from '../middleware/errorHandler.js';
import { createVmTx, terminateVmTx } from './vmService.js';

/**
 * Evaluates an Auto-Scaling Group's average CPU load across its running VMs.
 * - If avgCpu >= scale_out_cpu_pct and running count < max_vms -> provision new VM from template.
 * - If avgCpu <= scale_in_cpu_pct and running count > min_vms -> terminate newest VM in group.
 */
export async function evaluateAutoscaleGroupTx(client, groupId, actor) {
  const grpRes = await client.query(
    `SELECT g.*, t.name AS tenant_name
     FROM autoscale_groups g
     JOIN tenants t ON t.id = g.tenant_id
     WHERE g.id = $1`,
    [groupId]
  );
  if (grpRes.rowCount === 0) {
    throw new AppError(404, `Auto-scaling group "${groupId}" not found.`);
  }
  const group = grpRes.rows[0];
  if (actor.role !== 'admin' && group.tenant_id !== actor.tenantId) {
    throw new AppError(403, 'Access denied to this auto-scaling group.');
  }

  const vmsRes = await client.query(
    `SELECT * FROM vms
     WHERE autoscale_group_id = $1 AND status = 'running'
     ORDER BY created_at DESC`,
    [group.id]
  );
  const runningVms = vmsRes.rows;
  const count = runningVms.length;
  const avgCpu =
    count > 0
      ? Math.round((runningVms.reduce((s, v) => s + Number(v.cpu_load_pct), 0) / count) * 10) / 10
      : 0;

  if (count >= 0 && avgCpu >= group.scale_out_cpu_pct && count < group.max_vms) {
    const newName = `${group.name}-${Date.now().toString(36).slice(-4)}`;
    try {
      const created = await createVmTx(
        client,
        {
          name: newName,
          tenantId: group.tenant_id,
          vcpu: group.template_vcpu,
          ramGb: group.template_ram_gb,
          osImage: group.template_os_image,
          cpuLoadPct: Math.max(30, Math.round(avgCpu * 0.65)),
          autoscaleGroupId: group.id,
          source: 'autoscale',
        },
        actor
      );
      return {
        action: 'scaled_out',
        avgCpuPct: avgCpu,
        thresholdPct: group.scale_out_cpu_pct,
        message: `Average CPU (${avgCpu}%) >= ${group.scale_out_cpu_pct}%. Scaled out with VM "${newName}" on ${created.placedOnHost}.`,
        vm: created.vm,
      };
    } catch (err) {
      await client.query(
        `INSERT INTO vm_events (tenant_id, event_type, actor_id, actor_role, reason, metadata)
         VALUES ($1, 'AUTOSCALE_REJECTED', $2, $3, $4, $5::jsonb)`,
        [
          group.tenant_id,
          actor.id,
          actor.role,
          `Auto-scale out rejected for ${group.name}: ${err.message}`,
          JSON.stringify({ groupId: group.id, avgCpuPct: avgCpu, thresholdPct: group.scale_out_cpu_pct }),
        ]
      );
      return {
        action: 'scale_out_rejected',
        avgCpuPct: avgCpu,
        thresholdPct: group.scale_out_cpu_pct,
        message: `Threshold exceeded (${avgCpu}%), but scale-out failed: ${err.message}`,
      };
    }
  }

  if (count > group.min_vms && avgCpu <= group.scale_in_cpu_pct) {
    const victim = runningVms[0];
    await terminateVmTx(client, victim.id, actor);
    await client.query(
      `INSERT INTO vm_events (vm_id, tenant_id, event_type, from_host_id, actor_id, actor_role, reason, metadata)
       VALUES ($1, $2, 'AUTOSCALE_IN', $3, $4, $5, $6, $7::jsonb)`,
      [
        victim.id,
        group.tenant_id,
        victim.host_id,
        actor.id,
        actor.role,
        `Scaled in ${group.name}: average CPU (${avgCpu}%) <= ${group.scale_in_cpu_pct}%`,
        JSON.stringify({ groupId: group.id, avgCpuPct: avgCpu, thresholdPct: group.scale_in_cpu_pct }),
      ]
    );
    return {
      action: 'scaled_in',
      avgCpuPct: avgCpu,
      thresholdPct: group.scale_in_cpu_pct,
      message: `Average CPU (${avgCpu}%) <= ${group.scale_in_cpu_pct}%. Terminated "${victim.name}" to save cost.`,
      terminatedVmId: victim.id,
    };
  }

  return {
    action: 'steady',
    avgCpuPct: avgCpu,
    message:
      count >= group.max_vms && avgCpu >= group.scale_out_cpu_pct
        ? `Average CPU (${avgCpu}%) exceeds threshold, but group is already at max size (${group.max_vms} VMs).`
        : `No scaling needed: average CPU is ${avgCpu}% (${count}/${group.max_vms} VMs running).`,
  };
}
