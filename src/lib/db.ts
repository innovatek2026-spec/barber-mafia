import { Pool, type PoolClient } from "pg";

// One small pool per server instance. DATABASE_URL points at this app's own Supabase Postgres.
const globalPool = globalThis as unknown as { bmPool?: Pool };

export function pool() {
  if (!globalPool.bmPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta DATABASE_URL");
    globalPool.bmPool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 4, idleTimeoutMillis: 10_000 });
  }
  return globalPool.bmPool;
}

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await pool().query(sql, params)).rows as T[];
}

export async function tx<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
