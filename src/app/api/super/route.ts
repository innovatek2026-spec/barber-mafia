import { readSession } from "@/lib/auth";
import { superExtendTrial, superMarkPaid, superOverview, superSetStatus } from "@/lib/billing";
import { pool, ready } from "@/lib/db";
import { fail, int, ok } from "@/lib/http";
import { mpReady } from "@/lib/mercadopago";
import { getShop } from "@/lib/shop";
import { resyncLegacyShop, SCHEMA } from "@/lib/schema";
import { superEmail } from "@/lib/platform";

export const dynamic = "force-dynamic";

/** Only an owner session marked super-admin, whose shop still has the super-admin email. */
async function isSuper() {
  const session = await readSession("owner");
  if (!session?.sa) return false;
  const shop = await getShop(session.id);
  return Boolean(shop && shop.ownerEmail.toLowerCase() === superEmail());
}

export async function GET() {
  if (!(await isSuper())) return fail("Solo para el administrador de la plataforma.", 403);
  return ok({ ...(await superOverview()), paymentsReady: mpReady() });
}

export async function POST(request: Request) {
  if (!(await isSuper())) return fail("Solo para el administrador de la plataforma.", 403);
  const body = await request.json().catch(() => ({}));
  const shopId = int(body.shopId);
  let result: { ok: true } | { ok: false; error: string };
  switch (body.action) {
    case "setStatus": result = await superSetStatus(shopId, String(body.status)); break;
    case "extendTrial": result = await superExtendTrial(shopId, body.days); break;
    case "markPaid": result = await superMarkPaid(shopId, body.plan, body.amount, body.note); break;
    case "resyncDemo": {
      // Copies again what the old single-shop app holds into shop 1 (run right before going live).
      await ready();
      const client = await pool().connect();
      try {
        await client.query(`set search_path to ${SCHEMA}, public, extensions`);
        result = await resyncLegacyShop(client);
      } finally {
        client.release();
      }
      break;
    }
    default: result = { ok: false, error: "Acción no válida." };
  }
  return result.ok ? ok() : fail(result.error);
}
