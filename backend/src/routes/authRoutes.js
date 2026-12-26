import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

// POST /api/auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      throw new AppError(400, 'Email and password are required.');
    }

    const userRes = await query(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.tenant_id, t.name AS tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.email = $1`,
      [email]
    );
    if (userRes.rowCount === 0) {
      throw new AppError(401, 'Invalid email or password.');
    }

    const user = userRes.rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      throw new AppError(401, 'Invalid email or password.');
    }

    const token = signToken(user);
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        tenantId: user.tenant_id,
        tenantName: user.tenant_name || null,
      },
    });
  })
);

// POST /api/auth/register — self-service tenant onboarding (On-demand self-service!)
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || '').trim();
    const tenantName = String(req.body?.tenantName || '').trim();
    const department = String(req.body?.department || 'CSE').trim();

    if (!email || !email.includes('@')) {
      throw new AppError(400, 'A valid email address is required.');
    }
    if (password.length < 6) {
      throw new AppError(400, 'Password must be at least 6 characters.');
    }
    if (!fullName || !tenantName) {
      throw new AppError(400, 'Full name and tenant/team name are required.');
    }

    const result = await withTransaction(async (client) => {
      const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rowCount > 0) {
        throw new AppError(409, 'An account with this email already exists.');
      }

      const tenantExisting = await client.query(
        'SELECT id FROM tenants WHERE LOWER(name) = LOWER($1)',
        [tenantName]
      );
      if (tenantExisting.rowCount > 0) {
        throw new AppError(409, `Tenant name "${tenantName}" is already taken.`);
      }

      const tenantId = `tenant-${crypto.randomBytes(3).toString('hex')}`;
      const userId = `user-${crypto.randomBytes(3).toString('hex')}`;
      const hash = await bcrypt.hash(password, 10);

      await client.query(
        'INSERT INTO tenants (id, name, department) VALUES ($1, $2, $3)',
        [tenantId, tenantName, department]
      );
      const userRes = await client.query(
        `INSERT INTO users (id, email, password_hash, full_name, role, tenant_id)
         VALUES ($1, $2, $3, $4, 'tenant', $5)
         RETURNING id, email, full_name, role, tenant_id`,
        [userId, email, hash, fullName, tenantId]
      );

      return { user: userRes.rows[0], tenantName };
    });

    const token = signToken(result.user);
    res.status(201).json({
      token,
      user: {
        id: result.user.id,
        email: result.user.email,
        fullName: result.user.full_name,
        role: result.user.role,
        tenantId: result.user.tenant_id,
        tenantName: result.tenantName,
      },
    });
  })
);

// GET /api/auth/me
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userRes = await query(
      `SELECT u.id, u.email, u.full_name, u.role, u.tenant_id, t.name AS tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    if (userRes.rowCount === 0) {
      throw new AppError(401, 'Account no longer exists.');
    }
    const u = userRes.rows[0];
    res.json({
      user: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        tenantId: u.tenant_id,
        tenantName: u.tenant_name || null,
      },
    });
  })
);

export default router;
