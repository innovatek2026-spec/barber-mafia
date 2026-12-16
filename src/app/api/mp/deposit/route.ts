import { handleDepositNotification } from "@/lib/deposit";
import { getShopBySlug } from "@/lib/shop";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Mercado Pago notifications for the deposits ("abonos") of ONE shop: /api/mp/deposit?shop=<slug>.
// The notification only says what changed: the payment is read again from Mercado Pago with that shop's own
// token (lib/deposit), and must be collected by its account, for one of its bookings, so a forged call
// cannot mark anything as paid.
export async function POST(request: Request) {
  const url = new URL(request.url);
  const shop = await getShopBySlug(url.searchParams.get("shop"));
  if (!shop) return json({ ok: true, ignored: true });
  const body = (await request.json().catch(() => null)) as { type?: string; topic?: string; data?: { id?: string | number }; id?: string | number } | null;
  const dataId = url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? (body?.data?.id !== undefined ? String(body.data.id) : null);
  const topic = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? body?.type ?? body?.topic ?? "";
  if (!dataId || !/^[\w-]{1,64}$/.test(dataId)) return json({ ok: true, ignored: true });
  try {
    const result = await handleDepositNotification(shop.id, topic, dataId);
    return json({ ok: true, handled: result.handled });
  } catch (error) {
    console.error("deposit webhook error:", error instanceof Error ? error.message : "error");
    return json({ ok: false }, 500);
  }
}

export function GET() {
  return json({ ok: true });
}
