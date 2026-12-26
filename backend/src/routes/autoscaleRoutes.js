import { Router } from 'express';
import crypto from 'crypto';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { evaluateAutoscaleGroupTx } from '../services/autoscaleService.js';

const router = Router();

// GET /api/autoscale-groups
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const params = [];
    let where = '';
    if (req.user.role !== 'admin') {
      params.push(req.user.tenantId);
      where = 'WHERE g.tenant_id = $1';
    }

    const groupsRes = await query(
      `SELECT g.*, t.name AS tenant_name,
              COUNT(v.id) FILTER (WHERE v.status = 'running')::int AS running_vms,
              COALESCE(ROUND(AVG(v.cpu_load_pct) FILTER (WHERE v.status = 'running'), 1), 0)::float AS avg_cpu_pct
       FROM autoscale_groups g
       JOIN tenants t ON t.id = g.tenant_id
       LEFT JOIN vms v ON v.autoscale_group_id = g.id
       ${where}
       GROUP BY g.id, t.name
       ORDER BY g.created_at DESC`,
      params
    );

    res.json({
      groups: groupsRes.rows.map((g) => ({
        id: g.id,
        name: g.name,
        tenantId: g.tenant_id,
        tenantName: g.tenant_name,
        templateVcpu: Number(g.template_vcpu),
        templateRamGb: Number(g.template_ram_gb),
        templateOsImage: g.template_os_image,
        minVms: Number(g.min_vms),
        maxVms: Number(g.max_vms),
        scaleOutCpuPct: Number(g.scale_out_cpu_pct),
        scaleInCpuPct: Number(g.scale_in_cpu_pct),
        enabled: g.enabled,
        runningVms: g.running_vms,
        avgCpuPct: g.avg_cpu_pct,
        createdAt: g.created_at,
      })),
    });
  })
);

// POST /api/autoscale-groups
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const tenantId = req.user.role === 'admin' ? req.body?.tenantId : req.user.tenantId;
    const templateVcpu = Number(req.body?.templateVcpu ?? 2);
    const templateRamGb = Number(req.body?.templateRamGb ?? 4);
    const templateOsImage = String(req.body?.templateOsImage || 'ubuntu-24.04-lts');
    const minVms = Math.max(1, Number(req.body?.minVms ?? 1));
    const maxVms = Math.min(SYSTEM_PARAMS.autoscale.maxVmsPerGroup, Math.max(minVms, Number(req.body?.maxVms ?? 4)));
    const scaleOutCpuPct = Math.min(100, Math.max(20, Number(req.body?.scaleOutCpuPct ?? 75)));
    const scaleInCpuPct = Math.min(scaleOutCpuPct - 10, Math.max(0, Number(req.body?.scaleInCpuPct ?? 25)));

    if (!name || !tenantId) {
      throw new AppError(400, 'Group name and tenantId are required.');
    }
    if (!SYSTEM_PARAMS.osImages.some((i) => i.id === templateOsImage)) {
      throw new AppError(400, `Invalid templateOsImage "${templateOsImage}".`);
    }

    const id = `asg-${crypto.randomBytes(3).toString('hex')}`;
    const insertRes = await query(
      `INSERT INTO autoscale_groups
         (id, name, tenant_id, template_vcpu, template_ram_gb, template_os_image, min_vms, max_vms, scale_out_cpu_pct, scale_in_cpu_pct, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
       RETURNING *`,
      [id, name, tenantId, templateVcpu, templateRamGb, templateOsImage, minVms, maxVms, scaleOutCpuPct, scaleInCpuPct]
    );
    res.status(201).json({ group: insertRes.rows[0] });
  })
);

// POST /api/autoscale-groups/:id/evaluate — check avg CPU & scale out/in
router.post(
  '/:id/evaluate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await withTransaction(
      (client) => evaluateAutoscaleGroupTx(client, req.params.id, req.user),
      { lockScheduler: true }
    );
    res.json(result);
  })
);

// POST /api/autoscale-groups/:id/simulate-load — set CPU load on all running VMs in group & evaluate
router.post(
  '/:id/simulate-load',
  requireAuth,
  asyncHandler(async (req, res) => {
    const loadPct = Math.min(100, Math.max(0, Math.round(Number(req.body?.cpuLoadPct ?? 85))));
    const result = await withTransaction(async (client) => {
      const grp = await client.query('SELECT * FROM autoscale_groups WHERE id = $1', [req.params.id]);
      if (grp.rowCount === 0) throw new AppError(404, 'Auto-scaling group not found.');
      if (req.user.role !== 'admin' && grp.rows[0].tenant_id !== req.user.tenantId) {
        throw new AppError(403, 'Access denied to this auto-scaling group.');
      }

      await client.query(
        `UPDATE vms SET cpu_load_pct = $1, updated_at = NOW()
         WHERE autoscale_group_id = $2 AND status = 'running'`,
        [loadPct, req.params.id]
      );
      return evaluateAutoscaleGroupTx(client, req.params.id, req.user);
    }, { lockScheduler: true });

    res.json(result);
  })
);

// DELETE /api/autoscale-groups/:id
router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const grp = await query('SELECT tenant_id FROM autoscale_groups WHERE id = $1', [req.params.id]);
    if (grp.rowCount === 0) throw new AppError(404, 'Auto-scaling group not found.');
    if (req.user.role !== 'admin' && grp.rows[0].tenant_id !== req.user.tenantId) {
      throw new AppError(403, 'Access denied.');
    }
    await query('DELETE FROM autoscale_groups WHERE id = $1', [req.params.id]);
    res.json({ deleted: true, id: req.params.id });
  })
);

export default router;
