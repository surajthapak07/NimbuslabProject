import { Router } from 'express';
import { withTransaction, getPool } from '../db/pool.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getActivePolicy, getEnrichedHosts } from '../services/vmService.js';
import { executeConsolidation } from '../services/consolidationService.js';
import { getHeatmapData, recordClusterSnapshot } from '../services/metricsService.js';

const router = Router();

// GET /api/hosts — live capacity (physical, virtual after overcommit, used, free)
router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const client = await getPool().connect();
    try {
      const hosts = await getEnrichedHosts(client);
      const policy = await getActivePolicy(client);

      const totals = hosts.reduce(
        (acc, h) => {
          acc.physicalCores += h.physicalCores;
          acc.virtualVcpu += h.virtualVcpu;
          acc.ramGb += h.ramGb;
          if (h.powerState === 'online') {
            acc.onlineHosts += 1;
            acc.usedVcpu += h.usedVcpu;
            acc.freeVcpu += h.freeVcpu;
            acc.usedRamGb += h.usedRamGb;
            acc.freeRamGb += h.freeRamGb;
          } else {
            acc.poweredOffHosts += 1;
          }
          acc.runningVmCount += h.runningVmCount;
          acc.stoppedVmCount += h.stoppedVmCount;
          return acc;
        },
        {
          totalHosts: hosts.length,
          onlineHosts: 0,
          poweredOffHosts: 0,
          physicalCores: 0,
          virtualVcpu: 0,
          usedVcpu: 0,
          freeVcpu: 0,
          ramGb: 0,
          usedRamGb: 0,
          freeRamGb: 0,
          runningVmCount: 0,
          stoppedVmCount: 0,
        }
      );

      res.json({ policy, totals, hosts });
    } finally {
      client.release();
    }
  })
);

// GET /api/hosts/heatmap — persistent host utilisation over time (Bonus)
router.get(
  '/heatmap',
  requireAuth,
  asyncHandler(async (req, res) => {
    const client = await getPool().connect();
    try {
      const data = await getHeatmapData(client, req.query.limit);
      res.json(data);
    } finally {
      client.release();
    }
  })
);

// POST /api/hosts/snapshot — capture a fresh utilisation snapshot
router.post(
  '/snapshot',
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const data = await withTransaction(async (client) => {
      await recordClusterSnapshot(client);
      return getHeatmapData(client, 16);
    }, { lockScheduler: true });
    res.json(data);
  })
);

// POST /api/hosts/consolidate — bin-pack VMs onto fewer hosts & show energy saved (Bonus)
router.post(
  '/consolidate',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await withTransaction(
      (client) => executeConsolidation(client, req.user),
      { lockScheduler: true }
    );
    res.json(result);
  })
);

// PATCH /api/hosts/:id/power — manually power on/off an empty host (Admin)
router.patch(
  '/:id/power',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const hostId = req.params.id;
    const powerState = req.body?.powerState;
    if (!['online', 'powered_off'].includes(powerState)) {
      throw new AppError(400, 'powerState must be "online" or "powered_off".');
    }

    const updated = await withTransaction(async (client) => {
      const hosts = await getEnrichedHosts(client);
      const target = hosts.find((h) => h.id === hostId);
      if (!target) {
        throw new AppError(404, `Host "${hostId}" not found.`);
      }
      if (powerState === 'powered_off' && target.runningVmCount > 0) {
        throw new AppError(
          409,
          `Cannot power off ${target.name}: it still hosts ${target.runningVmCount} running VM(s). Migrate them or run Consolidate first.`
        );
      }

      await client.query(
        'UPDATE hosts SET power_state = $1, updated_at = NOW() WHERE id = $2',
        [powerState, hostId]
      );
      await client.query(
        `INSERT INTO vm_events (event_type, from_host_id, to_host_id, actor_id, actor_role, reason)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          powerState === 'online' ? 'HOST_POWER_ON' : 'HOST_POWER_OFF',
          powerState === 'powered_off' ? hostId : null,
          powerState === 'online' ? hostId : null,
          req.user.id,
          req.user.role,
          `Admin manually set ${target.name} to ${powerState}`,
        ]
      );
      await recordClusterSnapshot(client);

      const refreshed = await getEnrichedHosts(client);
      return refreshed.find((h) => h.id === hostId);
    }, { lockScheduler: true });

    res.json({ host: updated });
  })
);

export default router;
