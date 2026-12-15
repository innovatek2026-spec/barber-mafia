import { q } from "./db";
import { sendBarberConfirmation } from "./whatsapp";

/**
 * The barber (or the owner) confirms a booking. The client then gets the "Listo… ✅ Confirmado" message and
 * the card: by the WhatsApp bot when it can reach them, otherwise the app shows "Enviar confirmación al
 * cliente" (share sheet / wa.me) with the same text and card. Returns an error text, or what happened.
 */
export async function confirmBooking(shopId: number, bookingId: number, barberId?: number) {
  const params: unknown[] = [bookingId, shopId];
  if (barberId !== undefined) params.push(barberId);
  const rows = await q<{ id: number; code: string; client_phone: string; client_name: string }>(
    `update bm_bookings set barber_confirmed_at = coalesce(barber_confirmed_at, now())
      where id = $1 and shop_id = $2 ${barberId !== undefined ? "and barber_id = $3" : ""} and status = 'confirmada'
      returning id, code, client_phone, client_name`,
    params,
  );
  const row = rows[0];
  if (!row) return "No encontramos esa reserva (o ya no está activa).";
  let delivery = { sent: false, reason: "error", message: "" };
  try {
    delivery = await sendBarberConfirmation(shopId, bookingId);
  } catch (error) {
    console.error("barber confirmation send failed", error);
  }
  await q("update bm_bookings set confirm_channel = $1, confirm_sent_at = case when $1 = 'whatsapp' then now() else confirm_sent_at end where id = $2 and shop_id = $3",
    [delivery.sent ? "whatsapp" : "app", bookingId, shopId]);
  return { sent: delivery.sent, reason: delivery.reason, message: delivery.message, code: String(row.code), phone: String(row.client_phone), name: String(row.client_name) };
}
