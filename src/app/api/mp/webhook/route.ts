import { handleNotification } from "@/lib/billing";
import { validSignature } from "@/lib/mp-signature";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Mercado Pago notifications (Webhooks: ?type=…&data.id=… plus a JSON body; old IPN: ?topic=…&id=…).
// The notification only says WHAT changed: the subscription is always read again from Mercado Pago's API
// with our own token (lib/billing), so a forged call cannot mark anything as paid. When MP_WEBHOOK_SECRET
// is set, the x-signature header must also be valid (HMAC-SHA256), or the answer is 401.
export async function POST(request: Request) {
  const url = new URL(request.url);
  const body = (await request.json().catch(() => null)) as { type?: string; topic?: string; data?: { id?: string | number }; id?: string | number } | null;
  const dataId = url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? (body?.data?.id !== undefined ? String(body.data.id) : null);
  const topic = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? body?.type ?? body?.topic ?? "";
  const secret = process.env.MP_WEBHOOK_SECRET?.trim();
  if (secret && !validSignature({ header: request.headers.get("x-signature"), requestId: request.headers.get("x-request-id"), dataId: url.searchParams.get("data.id") ?? dataId, secret })) {
    return json({ ok: false, error: "invalid signature" }, 401);
  }
  if (!dataId || !/^[\w-]{1,64}$/.test(dataId)) return json({ ok: true, ignored: true });
  try {
    const result = await handleNotification(topic, dataId);
    return json({ ok: true, handled: result.handled });
  } catch (error) {
    // 500 makes Mercado Pago retry later.
    console.error("Mercado Pago webhook error:", error instanceof Error ? error.message : error);
    return json({ ok: false }, 500);
  }
}

/** Mercado Pago sometimes checks the URL with GET. */
export function GET() {
  return json({ ok: true });
}
