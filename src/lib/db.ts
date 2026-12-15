import { Pool, type PoolClient } from "pg";
import { migrate, SCHEMA } from "./schema";

// One small pool per server instance. DATABASE_URL points at this app's own Supabase Postgres.
// The multi-tenant platform lives in its own Postgres schema (bm_saas): every connection gets
// search_path = bm_saas, so every query below reads and writes the platform tables, while the old
// single-shop app (public.bm_*) keeps working untouched until the platform replaces it.
const globalPool = globalThis as unknown as { bmPool?: Pool; bmReady?: Promise<void> };

function sslFor(url: string) {
  if (/sslmode=disable/.test(url) || /@(127\.0\.0\.1|localhost)[:/]/.test(url)) return false;
  return { rejectUnauthorized: false };
}

export function pool() {
  if (!globalPool.bmPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta DATABASE_URL");
    const created = new Pool({ connectionString: url.replace(/[?&]sslmode=disable/, ""), ssl: sslFor(url), max: 4, idleTimeoutMillis: 10_000 });
    created.on("connect", (client) => { client.query(`set search_path to ${SCHEMA}, public, extensions`).catch(() => undefined); });
    globalPool.bmPool = created;
  }
  return globalPool.bmPool;
}

/** Creates/updates the platform tables once per server instance (idempotent). */
export function ready() {
  if (!globalPool.bmReady) {
    globalPool.bmReady = (async () => {
      const client = await pool().connect();
      try {
        await client.query(`set search_path to ${SCHEMA}, public, extensions`);
        await migrate(client);
      } finally {
        client.release();
      }
    })().catch((error) => { globalPool.bmReady = undefined; throw error; });
  }
  return globalPool.bmReady;
}

async function withPath(client: PoolClient) {
  // "connect" runs the search_path asynchronously; make sure it is set before the first query.
  await client.query(`set search_path to ${SCHEMA}, public, extensions`);
  return client;
}

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  await ready();
  const client = await withPath(await pool().connect());
  try {
    return (await client.query(sql, params)).rows as T[];
  } finally {
    client.release();
  }
}

export async function tx<T>(work: (client: PoolClient) => Promise<T>) {
  await ready();
  const client = await withPath(await pool().connect());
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
