import { handleWebhook, validSignature, verifyTokenValue, waBotEnabled, waConfig, ensureWa } from "@/lib/whatsapp";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Meta's webhook check: GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=… → echo the challenge.
export async function GET(request: Request) {
  if (!waBotEnabled()) return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  if (params.get("diag") === "1") {
    // Temporary diagnostics: config flags + last events, numbers masked.
    await ensureWa();
    const rows = await q<{ wa_id: string; direction: string; kind: string; detail: string; created_at: string }>("select wa_id, direction, kind, detail, created_at from bm_wa_events order by id desc limit 15");
    const events = rows.map((r) => ({ ...r, wa_id: r.wa_id ? "…" + r.wa_id.slice(-3) : "", detail: r.detail.slice(0, 200) }));
    return Response.json({ config: waConfig(), events }, { headers: { "Cache-Control": "no-store" } });
  }
  const token = verifyTokenValue();
  if (token && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === token) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  }
  return new Response("Forbidden", { status: 403 });
}

// Incoming messages. Only accepted with a valid X-Hub-Signature-256 (WA_APP_SECRET); without the secret nothing is accepted.
export async function POST(request: Request) {
  // The SaaS has no central bot (WA_BOT_ENABLED off): nothing is read or answered.
  if (!waBotEnabled()) return new Response("Not found", { status: 404 });
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-hub-signature-256"))) {
    if (request.headers.get("x-hub-signature-256")) {
      try { await ensureWa(); await q("insert into bm_wa_events (direction, kind, detail) values ('error','signature','firma inválida (revisar WA_APP_SECRET)')"); } catch {}
    }
    return new Response("Invalid signature", { status: 401 });
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  try {
    await handleWebhook(payload);
  } catch (error) {
    // Answer 200 anyway so Meta doesn't retry forever; the error is in the logs.
    console.error("whatsapp webhook failed", error);
  }
  return new Response("OK", { status: 200 });
}
