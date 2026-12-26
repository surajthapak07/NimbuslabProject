import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { computeTenantBill } from '../services/billingService.js';

const router = Router();

// GET /api/tenants — admin sees all tenants; tenant sees only themselves
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user.role === 'admin') {
      const result = await query(
        `SELECT t.id, t.name, t.department, t.created_at,
                COUNT(v.id) FILTER (WHERE v.status = 'running')::int AS running_vms,
                COUNT(v.id) FILTER (WHERE v.status = 'stopped')::int AS stopped_vms,
                COUNT(v.id) FILTER (WHERE v.status = 'terminated')::int AS terminated_vms
         FROM tenants t
         LEFT JOIN vms v ON v.tenant_id = t.id
         GROUP BY t.id
         ORDER BY t.name ASC`
      );
      return res.json({ tenants: result.rows });
    }

    const result = await query(
      `SELECT t.id, t.name, t.department, t.created_at,
              COUNT(v.id) FILTER (WHERE v.status = 'running')::int AS running_vms,
              COUNT(v.id) FILTER (WHERE v.status = 'stopped')::int AS stopped_vms,
              COUNT(v.id) FILTER (WHERE v.status = 'terminated')::int AS terminated_vms
       FROM tenants t
       LEFT JOIN vms v ON v.tenant_id = t.id
       WHERE t.id = $1
       GROUP BY t.id`,
      [req.user.tenantId]
    );
    return res.json({ tenants: result.rows });
  })
);

// GET /api/tenants/:id/bill — calculated strictly from event-log Running periods
router.get(
  '/:id/bill',
  requireAuth,
  asyncHandler(async (req, res) => {
    const tenantId = req.params.id;
    if (req.user.role !== 'admin' && req.user.tenantId !== tenantId) {
      throw new AppError(403, 'Tenant isolation: you can only view your own bill.');
    }

    const tenantRes = await query('SELECT id, name, department FROM tenants WHERE id = $1', [tenantId]);
    if (tenantRes.rowCount === 0) {
      throw new AppError(404, `Tenant "${tenantId}" not found.`);
    }

    const vmsRes = await query(
      'SELECT id, name, vcpu, ram_gb, os_image, status, created_at FROM vms WHERE tenant_id = $1',
      [tenantId]
    );
    const eventsRes = await query(
      `SELECT id, vm_id, tenant_id, event_type, metadata, created_at
       FROM vm_events
       WHERE tenant_id = $1
         AND event_type IN ('VM_CREATED', 'VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED', 'AUTOSCALE_OUT', 'AUTOSCALE_IN')
       ORDER BY created_at ASC, id ASC`,
      [tenantId]
    );

    const bill = computeTenantBill({
      tenantId,
      tenantName: tenantRes.rows[0].name,
      vms: vmsRes.rows,
      events: eventsRes.rows,
      asOf: new Date(),
    });

    res.json({
      department: tenantRes.rows[0].department,
      ...bill,
    });
  })
);

export default router;
