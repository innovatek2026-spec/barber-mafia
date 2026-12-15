import { q } from "@/lib/db";
import { mpReady } from "@/lib/mercadopago";
import { SCHEMA } from "@/lib/schema";
import { waReady } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** Is the platform up and its schema in place? (no secrets, no personal data) */
export async function GET() {
  try {
    const [row] = await q<{ shops: number; schema: string }>("select (select count(*)::int from bm_shops) shops, current_schema() as schema");
    return Response.json({ ok: true, schema: row?.schema ?? SCHEMA, shops: Number(row?.shops) || 0, payments: mpReady(), whatsapp: waReady() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("health failed", error);
    return Response.json({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
