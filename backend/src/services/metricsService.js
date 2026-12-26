import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { enrichHostCapacity } from './placementService.js';

/**
 * Records a persistent utilisation snapshot for every host into `host_metrics`
 * so the dashboard Heatmap reflects real changes over time.
 */
export async function recordClusterSnapshot(client) {
  const hostsRes = await client.query('SELECT * FROM hosts ORDER BY sort_order ASC');
  const vmsRes = await client.query(
    "SELECT id, host_id, vcpu, ram_gb, status FROM vms WHERE status IN ('running', 'stopped')"
  );

  for (const hostRow of hostsRes.rows) {
    const h = enrichHostCapacity(hostRow, vmsRes.rows);
    await client.query(
      `INSERT INTO host_metrics
         (host_id, cpu_util_pct, ram_util_pct, used_vcpu, total_vcpu, used_ram_gb, total_ram_gb, power_state)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        h.id,
        h.powerState === 'online' ? h.cpuUtilPct : 0,
        h.powerState === 'online' ? h.ramUtilPct : 0,
        h.usedVcpu,
        h.virtualVcpu,
        h.usedRamGb,
        h.ramGb,
        h.powerState,
      ]
    );
  }

  // Keep table bounded for free-tier DB limits
  const maxPerHost = SYSTEM_PARAMS.metrics.maxSnapshotsPerHost;
  await client.query(
    `DELETE FROM host_metrics
     WHERE id IN (
       SELECT id FROM (
         SELECT id, ROW_NUMBER() OVER (PARTITION BY host_id ORDER BY recorded_at DESC, id DESC) AS rn
         FROM host_metrics
       ) ranked
       WHERE rn > $1
     )`,
    [maxPerHost]
  );
}

/**
 * Returns heatmap matrix data formatted for the UI chart.
 */
export async function getHeatmapData(client, limit = SYSTEM_PARAMS.metrics.defaultSnapshotCount) {
  const safeLimit = Math.min(Math.max(Number(limit) || 16, 4), SYSTEM_PARAMS.metrics.maxSnapshotsPerHost);
  const hostsRes = await client.query('SELECT id, name, power_state, sort_order FROM hosts ORDER BY sort_order ASC');
  const metricsRes = await client.query(
    `SELECT * FROM (
       SELECT host_id, cpu_util_pct, ram_util_pct, used_vcpu, total_vcpu, used_ram_gb, total_ram_gb, power_state, recorded_at,
              ROW_NUMBER() OVER (PARTITION BY host_id ORDER BY recorded_at DESC, id DESC) AS rn
       FROM host_metrics
     ) sub
     WHERE rn <= $1
     ORDER BY host_id ASC, recorded_at ASC`,
    [safeLimit]
  );

  const byHost = new Map();
  for (const h of hostsRes.rows) {
    byHost.set(h.id, {
      hostId: h.id,
      hostName: h.name,
      currentPowerState: h.power_state,
      points: [],
    });
  }

  for (const row of metricsRes.rows) {
    if (!byHost.has(row.host_id)) continue;
    byHost.get(row.host_id).points.push({
      recordedAt: row.recorded_at,
      cpuUtilPct: Number(row.cpu_util_pct),
      ramUtilPct: Number(row.ram_util_pct),
      usedVcpu: Number(row.used_vcpu),
      totalVcpu: Number(row.total_vcpu),
      usedRamGb: Number(row.used_ram_gb),
      totalRamGb: Number(row.total_ram_gb),
      powerState: row.power_state,
    });
  }

  return {
    snapshotLimit: safeLimit,
    hosts: [...byHost.values()],
  };
}
