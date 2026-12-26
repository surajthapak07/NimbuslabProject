import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

// GET /api/events — audit log (tenant-isolated for non-admin users)
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 80));
    const conditions = [];
    const params = [];

    if (req.user.role !== 'admin') {
      params.push(req.user.tenantId);
      conditions.push(`e.tenant_id = $${params.length}`);
    } else if (req.query.tenantId) {
      params.push(String(req.query.tenantId));
      conditions.push(`e.tenant_id = $${params.length}`);
    }

    if (req.query.eventType) {
      params.push(String(req.query.eventType));
      conditions.push(`e.event_type = $${params.length}`);
    }

    params.push(limit);
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT e.id, e.vm_id, e.tenant_id, e.event_type, e.from_host_id, e.to_host_id,
              e.actor_id, e.actor_role, e.reason, e.metadata, e.created_at,
              v.name AS vm_name, t.name AS tenant_name,
              fh.name AS from_host_name, th.name AS to_host_name
       FROM vm_events e
       LEFT JOIN vms v ON v.id = e.vm_id
       LEFT JOIN tenants t ON t.id = e.tenant_id
       LEFT JOIN hosts fh ON fh.id = e.from_host_id
       LEFT JOIN hosts th ON th.id = e.to_host_id
       ${where}
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT $${params.length}`,
      params
    );

    res.json({
      events: result.rows.map((r) => ({
        id: Number(r.id),
        vmId: r.vm_id,
        vmName: r.vm_name || r.metadata?.vmName || null,
        tenantId: r.tenant_id,
        tenantName: r.tenant_name || null,
        eventType: r.event_type,
        fromHostId: r.from_host_id,
        fromHostName: r.from_host_name || r.from_host_id || null,
        toHostId: r.to_host_id,
        toHostName: r.to_host_name || r.to_host_id || null,
        actorId: r.actor_id,
        actorRole: r.actor_role,
        reason: r.reason,
        metadata: r.metadata || {},
        createdAt: r.created_at,
      })),
    });
  })
);

export default router;
