import { q } from "./db";

// Every booking carries an unguessable code (80 random bits) used in its card URL, so cards
// can't be listed by counting booking numbers. Added on first use so no manual migration is needed.
const state = globalThis as unknown as { bmCodes?: Promise<void> };
export function ensureBookingCodes() {
  if (!state.bmCodes) {
    state.bmCodes = (async () => {
      await q("alter table bm_bookings add column if not exists code text");
      await q("alter table bm_bookings alter column code set default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)");
      await q("update bm_bookings set code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) where code is null");
      await q("create unique index if not exists bm_bookings_code on bm_bookings (code)");
      // Set when the client taps "✅ Confirmado" in the WhatsApp bot.
      await q("alter table bm_bookings add column if not exists wa_confirmed_at timestamptz");
    })().catch((error) => { state.bmCodes = undefined; throw error; });
  }
  return state.bmCodes;
}
export const isCode = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{20}$/.test(value);
