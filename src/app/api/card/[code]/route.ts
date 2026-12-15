import { renderCard } from "@/lib/card";
import { isCode } from "@/lib/codes";
import { getSettings } from "@/lib/data";
import { q } from "@/lib/db";
import { toTime } from "@/lib/time";

export const runtime = "nodejs";

// /api/card/<code>.png — the booking's confirmation card. The code is random, so cards can't be guessed.
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.replace(/\.png$/i, "");
  if (!isCode(code)) return new Response("No encontrada", { status: 404 });
  const [row] = await q<Record<string, unknown>>(
    `select b.shop_id, b.barber_name, b.service_name, b.price, to_char(b.day,'YYYY-MM-DD') as day, b.start_min, i.data as photo
       from bm_bookings b left join bm_barbers br on br.id = b.barber_id and br.shop_id = b.shop_id left join bm_images i on i.id = br.photo_id
      where b.code = $1`,
    [code],
  );
  if (!row) return new Response("No encontrada", { status: 404 });
  const settings = await getSettings(Number(row.shop_id));
  return renderCard(
    {
      shopName: settings.shopName,
      barberName: String(row.barber_name),
      serviceName: String(row.service_name),
      price: Number(row.price),
      date: String(row.day),
      time: toTime(Number(row.start_min)),
      place: settings.address || settings.city,
      photo: (row.photo as Buffer | null) ?? null,
    },
    { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800", "Content-Disposition": `inline; filename="cita-${code.slice(0, 6)}.png"` } },
  );
}
