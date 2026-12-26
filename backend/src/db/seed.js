import dotenv from 'dotenv';
import { initDatabase } from './initDb.js';
import { closePool } from './pool.js';

dotenv.config();

initDatabase({ seedDemo: true })
  .then(() => {
    console.log('[seed] Database schema verified and demo data seeded successfully.');
    return closePool();
  })
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  });
