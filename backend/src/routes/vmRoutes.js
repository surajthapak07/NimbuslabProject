import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  createVmTx,
  formatVmRow,
  migrateVmTx,
  startVmTx,
  stopVmTx,
  terminateVmTx,
  updateVmLoadTx,
} from '../services/vmService.js';

const router = Router();

// GET /api/vms — admin sees all; tenants see ONLY their own VMs
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const conditions = [];
    const params = [];

    if (req.user.role !== 'admin') {
      params.push(req.user.tenantId);
      conditions.push(`v.tenant_id = $${params.length}`);
    } else if (req.query.tenantId) {
      params.push(String(req.query.tenantId));
      conditions.push(`v.tenant_id = $${params.length}`);
    }

    if (req.query.status) {
      params.push(String(req.query.status));
      conditions.push(`v.status = $${params.length}`);
    }
    if (req.query.hostId) {
      params.push(String(req.query.hostId));
      conditions.push(`v.host_id = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT v.*, h.name AS host_name, t.name AS tenant_name, g.name AS asg_name
      FROM vms v
      JOIN hosts h ON h.id = v.host_id
      JOIN tenants t ON t.id = v.tenant_id
      LEFT JOIN autoscale_groups g ON g.id = v.autoscale_group_id
      ${where}
      ORDER BY
        CASE v.status WHEN 'running' THEN 1 WHEN 'stopped' THEN 2 ELSE 3 END,
        v.created_at DESC
    `;
    const result = await query(sql, params);
    res.json({ vms: result.rows.map((r) => formatVmRow(r)) });
  })
);

// GET /api/vms/:id
router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await query(
      `SELECT v.*, h.name AS host_name, t.name AS tenant_name, g.name AS asg_name
       FROM vms v
       JOIN hosts h ON h.id = v.host_id
       JOIN tenants t ON t.id = v.tenant_id
       LEFT JOIN autoscale_groups g ON g.id = v.autoscale_group_id
       WHERE v.id = $1`,
      [req.params.id]
    );
    if (result.rowCount === 0) {
      throw new AppError(404, `VM "${req.params.id}" not found.`);
    }
    const vm = result.rows[0];
    if (req.user.role !== 'admin' && vm.tenant_id !== req.user.tenantId) {
      throw new AppError(403, 'Access denied: VM belongs to another tenant.');
    }
    res.json({ vm: formatVmRow(vm) });
  })
);

// POST /api/vms — create VM placed by active policy (Best-Fit / First-Fit)
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const payload = {
      name: req.body?.name,
      tenantId: req.body?.tenantId ?? req.body?.tenant_id,
      vcpu: req.body?.vcpu,
      ramGb: req.body?.ramGb ?? req.body?.ram_gb ?? req.body?.ram,
      osImage: req.body?.osImage ?? req.body?.os_image ?? req.body?.image,
      cpuLoadPct: req.body?.cpuLoadPct ?? req.body?.cpu_load_pct ?? 35,
      autoscaleGroupId: req.body?.autoscaleGroupId ?? null,
    };

    const result = await withTransaction(
      (client) => createVmTx(client, payload, req.user),
      { lockScheduler: true }
    );
    res.status(201).json(result);
  })
);

// PATCH /api/vms/:id — start, stop, terminate, migrate, or update simulated CPU load
router.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const actionRaw = req.body?.action ?? req.body?.status;
    const action = String(actionRaw || '').toLowerCase().trim();
    const vmId = req.params.id;

    const result = await withTransaction(async (client) => {
      switch (action) {
        case 'start':
        case 'running':
          return startVmTx(client, vmId, req.user);
        case 'stop':
        case 'stopped':
          return stopVmTx(client, vmId, req.user);
        case 'terminate':
        case 'terminated':
          return terminateVmTx(client, vmId, req.user);
        case 'migrate':
          return migrateVmTx(
            client,
            vmId,
            req.body?.targetHostId ?? req.body?.target_host_id ?? req.body?.hostId,
            req.user
          );
        case 'load':
        case 'set-load':
          return updateVmLoadTx(client, vmId, req.body?.cpuLoadPct ?? req.body?.cpu_load_pct, req.user);
        default:
          throw new AppError(
            400,
            `Invalid action "${actionRaw}". Supported actions: start, stop, terminate, migrate, load.`
          );
      }
    }, { lockScheduler: true });

    res.json(result);
  })
);

// GET /api/vms/:id/events
router.get(
  '/:id/events',
  requireAuth,
  asyncHandler(async (req, res) => {
    const vmRes = await query('SELECT id, tenant_id FROM vms WHERE id = $1', [req.params.id]);
    if (vmRes.rowCount === 0) {
      throw new AppError(404, `VM "${req.params.id}" not found.`);
    }
    if (req.user.role !== 'admin' && vmRes.rows[0].tenant_id !== req.user.tenantId) {
      throw new AppError(403, 'Access denied to VM events.');
    }
    const eventsRes = await query(
      `SELECT e.*, fh.name AS from_host_name, th.name AS to_host_name
       FROM vm_events e
       LEFT JOIN hosts fh ON fh.id = e.from_host_id
       LEFT JOIN hosts th ON th.id = e.to_host_id
       WHERE e.vm_id = $1
       ORDER BY e.created_at DESC, e.id DESC`,
      [req.params.id]
    );
    res.json({ events: eventsRes.rows });
  })
);

export default router;
