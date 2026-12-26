import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

let poolInstance = null;

export function getPool() {
  if (poolInstance) return poolInstance;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is required. NimbusLab never falls back to in-memory storage.'
    );
  }

  const disableSsl =
    process.env.DATABASE_SSL === 'false' ||
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');

  poolInstance = new Pool({
    connectionString,
    ssl: disableSsl ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  poolInstance.on('error', (err) => {
    console.error('[db] Unexpected idle client error:', err.message);
  });

  return poolInstance;
}

export async function query(text, params) {
  return getPool().query(text, params);
}

/**
 * Runs a callback inside a PostgreSQL transaction.
 * Optionally acquires a cluster-wide advisory lock to serialize
 * VM placement, migration, and consolidation across concurrent instances.
 */
export async function withTransaction(fn, { lockScheduler = false } = {}) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    if (lockScheduler) {
      // Fixed 64-bit key unique to NimbusLab scheduler
      await client.query('SELECT pg_advisory_xact_lock(25030201)');
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
