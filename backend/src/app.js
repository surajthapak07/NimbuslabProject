import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';

import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import hostRoutes from './routes/hostRoutes.js';
import vmRoutes from './routes/vmRoutes.js';
import tenantRoutes from './routes/tenantRoutes.js';
import policyRoutes from './routes/policyRoutes.js';
import autoscaleRoutes from './routes/autoscaleRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import metaRoutes from './routes/metaRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

dotenv.config();

export function createApp() {
  const app = express();

  app.use(helmet());

  // Flexible CORS list so Vercel preview URLs + localhost work seamlessly
  const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true); // curl / health checks / server-to-server
        if (allowedOrigins.length === 0 || allowedOrigins.includes('*')) {
          return callback(null, true);
        }
        if (allowedOrigins.includes(origin) || origin.endsWith('.vercel.app') && process.env.ALLOW_VERCEL_PREVIEWS === 'true') {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not permitted by CORS policy`));
      },
      credentials: false,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Mandatory root health check
  app.use('/health', healthRoutes);

  // Root info banner
  app.get('/', (_req, res) => {
    res.json({
      service: 'NimbusLab API',
      problem: 1,
      status: 'running',
      healthEndpoint: '/health',
      docs: 'See README.md in the GitHub repository',
    });
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/hosts', hostRoutes);
  app.use('/api/vms', vmRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/policy', policyRoutes);
  app.use('/api/autoscale-groups', autoscaleRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api', metaRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
