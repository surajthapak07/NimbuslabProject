import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { SYSTEM_PARAMS } from '../config/systemParams.js';

const router = Router();

// GET /api/policy
router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await query(
      "SELECT value, updated_by, updated_at FROM cluster_settings WHERE key = 'placement_policy'"
    );
    res.json({
      policy: result.rows[0]?.value || SYSTEM_PARAMS.placement.defaultPolicy,
      allowedPolicies: SYSTEM_PARAMS.placement.allowedPolicies,
      updatedBy: result.rows[0]?.updated_by || 'system',
      updatedAt: result.rows[0]?.updated_at || null,
    });
  })
);

// PATCH /api/policy — admin switches between Best-Fit and First-Fit
router.patch(
  '/',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const policy = String(req.body?.policy || '').trim().toLowerCase();
    if (!SYSTEM_PARAMS.placement.allowedPolicies.includes(policy)) {
      throw new AppError(
        400,
        `Invalid placement policy "${policy}". Allowed values: ${SYSTEM_PARAMS.placement.allowedPolicies.join(', ')}.`
      );
    }

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO cluster_settings (key, value, updated_by, updated_at)
         VALUES ('placement_policy', $1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_by = $2, updated_at = NOW()`,
        [policy, req.user.email]
      );
      await client.query(
        `INSERT INTO vm_events (event_type, actor_id, actor_role, reason, metadata)
         VALUES ('POLICY_CHANGED', $1, $2, $3, $4::jsonb)`,
        [
          req.user.id,
          req.user.role,
          `Placement policy switched to ${policy}`,
          JSON.stringify({ policy }),
        ]
      );
    });

    res.json({
      policy,
      allowedPolicies: SYSTEM_PARAMS.placement.allowedPolicies,
      updatedBy: req.user.email,
    });
  })
);

export default router;
