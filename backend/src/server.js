import dotenv from 'dotenv';
import { createApp } from './app.js';
import { initDatabase } from './db/initDb.js';
import { closePool } from './db/pool.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 4000;

async function start() {
  // Ensure schema and default hosts/accounts exist in Postgres on boot (idempotent)
  await initDatabase({ seedDemo: true });

  const app = createApp();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[nimbuslab] API listening on port ${PORT}`);
    console.log(`[nimbuslab] Health endpoint: http://localhost:${PORT}/health`);
  });

  const shutdown = (signal) => {
    console.log(`[nimbuslab] Received ${signal}; shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('[nimbuslab] Startup failed:', err);
  process.exit(1);
});
