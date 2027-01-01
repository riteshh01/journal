import { performance } from 'node:perf_hooks';
import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

const globalForPg = globalThis as typeof globalThis & {
  __journalPgPool?: pg.Pool;
};

function createPool(): pg.Pool {
  const newPool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 120000,
    connectionTimeoutMillis: 10000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });

  newPool.on('error', (err) => {
    console.error('Unexpected error on idle database client', err);
  });

  return newPool;
}

export const pool = globalForPg.__journalPgPool ?? createPool();

if (env.NODE_ENV !== 'production') {
  globalForPg.__journalPgPool = pool;
}

export const query = async <T extends pg.QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<pg.QueryResult<T>> => {
  const tStart = performance.now();
  const client = await pool.connect();
  const tConnect = performance.now();

  try {
    const res = await client.query<T>(text, params);
    const tEnd = performance.now();

    const connectMs = tConnect - tStart;
    const execMs = tEnd - tConnect;
    const totalMs = tEnd - tStart;

    if (env.NODE_ENV === 'development' && (totalMs > 500 || connectMs > 100)) {
      console.warn(
        `Slow query executed in ${Math.round(totalMs)}ms (connect=${connectMs.toFixed(1)}ms, exec=${execMs.toFixed(1)}ms):`,
        { text: text.replace(/\s+/g, ' ').trim().slice(0, 120) }
      );
    }

    return res;
  } finally {
    client.release();
  }
};

export const getClient = async () => {
  return await pool.connect();
};
