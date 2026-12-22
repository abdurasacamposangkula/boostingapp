import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const code = err?.code ?? '';
      const msg = err?.message ?? '';
      const isIdleDisconnect =
        code === '57P01' ||
        code === 'ECONNRESET' ||
        code === 'ETIMEDOUT' ||
        code === 'EPIPE' ||
        /connection terminated unexpectedly/i.test(msg);
      if (isIdleDisconnect) {
        // Pool automatically discards the dead idle client and reconnects on the next query
        console.warn(`SQL pool recycled idle client (${code || 'disconnect'}).`);
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', msg || code || 'unknown');
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
