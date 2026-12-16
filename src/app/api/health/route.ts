import { poolMode, q } from "@/lib/db";
import { mpReady } from "@/lib/mercadopago";
import { SCHEMA } from "@/lib/schema";
import { waReady } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** Is the platform up and its schema in place? (no secrets, no personal data) */
export async function GET() {
  try {
    const started = Date.now();
    const [row] = await q<{ shops: number }>("select count(*)::int as shops from bm_shops");
    const firstMs = Date.now() - started;
    const again = Date.now();
    const [meta] = await q<{ v: number }>(`select coalesce(max(version), 0)::int as v from ${SCHEMA}.bm_meta`);
    return Response.json({ ok: true, schema: SCHEMA, schemaVersion: Number(meta?.v) || 0, db: poolMode(), firstMs, queryMs: Date.now() - again, region: process.env.VERCEL_REGION ?? "", shops: Number(row?.shops) || 0, payments: mpReady(), whatsapp: waReady() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("health failed", error);
    return Response.json({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
