import { q } from "@/lib/db";
import { barberContext } from "@/lib/guard";
import { fail, ok } from "@/lib/http";
import { toTime } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * New bookings of the signed-in barber, for the Android app's notifications.
 * GET /api/barber/poll?after=<last booking id seen>  (Authorization: Bearer <token> in the app, or the cookie).
 */
export async function GET(request: Request) {
  const ctx = await barberContext();
  if (!ctx) return fail("Tu sesión terminó. Ingresa de nuevo.", 401);
  const after = Number(new URL(request.url).searchParams.get("after"));
  const since = Number.isInteger(after) && after > 0 ? after : 0;
  const rows = await q<Record<string, unknown>>(
    `select id, client_name, service_name, to_char(day,'YYYY-MM-DD') as day, start_min from bm_bookings
      where shop_id = $1 and barber_id = $2 and id > $3 and status = 'confirmada' and created_at > now() - interval '2 days' order by id limit 20`,
    [ctx.shop.id, ctx.barber.id, since],
  );
  const [latest] = await q<{ id: number }>("select coalesce(max(id), 0)::int id from bm_bookings where shop_id = $1 and barber_id = $2", [ctx.shop.id, ctx.barber.id]);
  return ok({
    ok: true,
    latestId: Number(latest?.id) || 0,
    bookings: since ? rows.map((r) => ({ id: Number(r.id), customerName: String(r.client_name), serviceName: String(r.service_name), date: String(r.day), time: toTime(Number(r.start_min)) })) : [],
  });
}
