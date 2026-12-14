// WhatsApp Cloud API bot (Meta Graph API). Inert until WA_TOKEN and WA_PHONE_NUMBER_ID are set.
//
// Flow (matches the reference video):
//  1. A client writes anything → greeting with three reply buttons: Agendar cita / Ver ubicaciones / Necesito ayuda.
//     A Cloud API message holds EITHER one URL button OR up to three reply buttons (only approved templates can mix both),
//     so the greeting uses three reply buttons (looks like the video: one bubble, three buttons) and tapping
//     "Agendar cita" answers with a CTA-URL message that opens /reservar?tel=<wa number>&nombre=<name>.
//  2. A booking whose phone matches a chat → "Listo <Nombre>, tu reserva quedó agendada…" + "✅ Confirmado" button.
//  3. Tap "Confirmado" → booking.wa_confirmed_at is set and the card PNG goes out as an image with caption.
// Free-form messages only go out inside WhatsApp's 24-hour customer window; outside it they are skipped and logged.
import { createHmac, timingSafeEqual } from "node:crypto";
import { getSettings } from "./data";
import { q } from "./db";
import { ensureBookingCodes } from "./codes";
import { sendMail, mailReady } from "./mail";
import { addDays, longDate, todayInChile, toTime } from "./time";

const env = (key: string) => process.env[key]?.trim() ?? "";
const GRAPH_VERSION = "v21.0";
export const DEFAULT_GREETING = "¡Hola, *{nombre}*! 👋\nBienvenido a *{barberia}* 💈\n\nElige en qué te podemos ayudar hoy 👇";
const HELP_PAUSE_HOURS = 2;

export const BTN = { book: "bm_book", where: "bm_where", help: "bm_help", confirm: "bm_confirm:" } as const;

export function waConfig() {
  return {
    token: Boolean(env("WA_TOKEN")),
    phoneNumberId: Boolean(env("WA_PHONE_NUMBER_ID")),
    appSecret: Boolean(env("WA_APP_SECRET")),
    verifyToken: Boolean(env("WA_VERIFY_TOKEN")),
  };
}
/** Can the bot send messages at all? */
export const waReady = () => Boolean(env("WA_TOKEN") && env("WA_PHONE_NUMBER_ID"));
export const siteUrl = () => (env("SITE_URL") || "https://barber-mafia.vercel.app").replace(/\/$/, "");
export const webhookUrl = () => `${siteUrl()}/api/whatsapp`;
export const verifyTokenValue = () => env("WA_VERIFY_TOKEN");

// ---------- schema (added on first use, like the booking codes) ----------
const state = globalThis as unknown as { bmWa?: Promise<void> };
export function ensureWa() {
  if (!state.bmWa) {
    state.bmWa = (async () => {
      await ensureBookingCodes();
      await q("alter table bm_settings add column if not exists wa_enabled boolean not null default true");
      await q("alter table bm_settings add column if not exists wa_greeting text not null default ''");
      await q(`create table if not exists bm_wa_chats (
        wa_id text primary key, name text not null default '', last_inbound_at timestamptz, paused_until timestamptz,
        state text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now())`);
      await q(`create table if not exists bm_wa_events (
        id bigserial primary key, wa_id text not null default '', direction text not null, kind text not null default '',
        msg_id text, detail text not null default '', created_at timestamptz not null default now())`);
      await q("create unique index if not exists bm_wa_events_msg on bm_wa_events (msg_id) where msg_id is not null");
      await q("create index if not exists bm_wa_events_at on bm_wa_events (created_at)");
      await q("alter table bm_wa_chats enable row level security");
      await q("alter table bm_wa_events enable row level security");
    })().catch((error) => { state.bmWa = undefined; throw error; });
  }
  return state.bmWa;
}

export async function waSettings() {
  await ensureWa();
  const [row] = await q<{ wa_enabled: boolean; wa_greeting: string }>("select wa_enabled, wa_greeting from bm_settings where id = 1");
  return { enabled: row ? row.wa_enabled !== false : true, greeting: row?.wa_greeting || "" };
}

async function log(waId: string, direction: "in" | "out" | "skip" | "error", kind: string, detail = "", msgId: string | null = null) {
  try {
    const rows = await q("insert into bm_wa_events (wa_id, direction, kind, detail, msg_id) values ($1,$2,$3,$4,$5) on conflict do nothing returning id", [waId, direction, kind, detail.slice(0, 500), msgId]);
    return rows.length > 0;
  } catch (error) {
    console.error("wa log failed", error);
    return true;
  }
}

// ---------- signature ----------
/** X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(raw body, app secret). Refuses everything when no secret is set. */
export function validSignature(raw: string, header: string | null, secret = env("WA_APP_SECRET")) {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// ---------- sending ----------
type Outgoing = Record<string, unknown>;
async function graphSend(to: string, payload: Outgoing) {
  const base = (env("WA_GRAPH_BASE") || "https://graph.facebook.com").replace(/\/$/, "");
  const res = await fetch(`${base}/${GRAPH_VERSION}/${env("WA_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...payload }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Graph ${res.status}: ${body.slice(0, 300)}`);
  return body;
}

/** Sends only inside the 24 h customer window; otherwise logs a skip. Never throws. */
async function send(waId: string, kind: string, payload: Outgoing) {
  if (!waReady()) { await log(waId, "skip", kind, "WA_TOKEN/WA_PHONE_NUMBER_ID no configurados"); return false; }
  const [chat] = await q<{ open: boolean }>("select last_inbound_at > now() - interval '24 hours' as open from bm_wa_chats where wa_id = $1", [waId]);
  if (!chat?.open) { await log(waId, "skip", kind, "fuera de la ventana de 24 h (sin plantillas)"); return false; }
  try {
    const result = await graphSend(waId, payload);
    await log(waId, "out", kind, result);
    return true;
  } catch (error) {
    console.error("wa send failed", kind, error);
    await log(waId, "error", kind, error instanceof Error ? error.message : String(error));
    return false;
  }
}

const textMsg = (body: string, preview = false) => ({ type: "text", text: { body, preview_url: preview } });
const buttonsMsg = (body: string, buttons: { id: string; title: string }[]) => ({
  type: "interactive",
  interactive: { type: "button", body: { text: body }, action: { buttons: buttons.map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) } },
});
const ctaMsg = (body: string, label: string, url: string) => ({
  type: "interactive",
  interactive: { type: "cta_url", body: { text: body }, action: { name: "cta_url", parameters: { display_text: label.slice(0, 20), url } } },
});

// ---------- texts ----------
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const clean = (name: string) => name.replace(/[*_~`]/g, "").trim().slice(0, 60);

export function greetingText(template: string, name: string, shop: string) {
  let body = (template.trim() || DEFAULT_GREETING).replaceAll("{barberia}", shop);
  const first = firstName(clean(name));
  body = first ? body.replaceAll("{nombre}", first) : body.replace(/,?\s*\*?\{nombre\}\*?/g, "");
  return body.slice(0, 1024);
}

function clock(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}
const DAY_WORDS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/** "hoy", "mañana", "el miércoles" (this week) or "el miércoles 23 de diciembre". */
export function dayPhrase(date: string, today = todayInChile()) {
  if (date === today) return "hoy";
  if (date === addDays(today, 1)) return "mañana";
  if (date > today && date <= addDays(today, 6)) return `el ${DAY_WORDS[new Date(`${date}T12:00:00Z`).getUTCDay()]}`;
  return `el ${longDate(date)}`;
}
const place = (s: { address: string; city: string }) => [s.address, s.city].filter(Boolean).join(", ");
const mapsLink = (s: { address: string; city: string; shopName: string }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place(s) || s.shopName)}`;

export function bookingText(b: { name: string; date: string; time: string; service: string; barber: string; address: string }, today?: string) {
  const lines = [
    `Listo *${firstName(clean(b.name)) || "👋"}*, tu reserva quedó agendada para ${dayPhrase(b.date, today).replace(/^(el )?(.*)$/, (_m, el, rest) => `${el ?? ""}*${rest} a las ${clock(b.time)}*`)} 👍`,
    "",
    `💈 *${b.service}* con *${b.barber}*`,
  ];
  if (b.address) lines.push(`📍 ${b.address}`);
  lines.push("", "¿Nos confirmas que vienes? Toca el botón 👇");
  return lines.join("\n");
}
export const confirmedCaption = (name: string) =>
  `¡Perfecto, *${firstName(clean(name)) || "👋"}*! Tu reserva quedó confirmada. Te esperamos 💈\nSi necesitas moverla o cancelarla, escríbenos por aquí.`;

// ---------- incoming webhook ----------
type WaMessage = {
  from?: string; id?: string; type?: string;
  text?: { body?: string };
  interactive?: { type?: string; button_reply?: { id?: string; title?: string }; list_reply?: { id?: string; title?: string } };
  button?: { payload?: string; text?: string };
};
type WaValue = { metadata?: { phone_number_id?: string }; contacts?: { wa_id?: string; profile?: { name?: string } }[]; messages?: WaMessage[] };

export async function handleWebhook(payload: unknown) {
  await ensureWa();
  const entries = (payload as { entry?: { changes?: { field?: string; value?: WaValue }[] }[] })?.entry ?? [];
  let handled = 0;
  for (const entry of entries) for (const change of entry.changes ?? []) {
    const value = change.value;
    if (!value?.messages?.length) continue; // delivery/read statuses: nothing to do
    const ourId = env("WA_PHONE_NUMBER_ID");
    if (ourId && value.metadata?.phone_number_id && value.metadata.phone_number_id !== ourId) continue;
    for (const message of value.messages) {
      const waId = String(message.from ?? "").replace(/\D/g, "");
      if (!waId || !message.id) continue;
      const contact = value.contacts?.find((c) => c.wa_id === message.from) ?? value.contacts?.[0];
      const name = clean(contact?.profile?.name ?? "");
      // Meta retries deliveries: each message id is handled once.
      const fresh = await log(waId, "in", message.type ?? "", JSON.stringify(message.text?.body ?? message.interactive ?? message.button ?? "").slice(0, 300), message.id);
      if (!fresh) continue;
      await q(`insert into bm_wa_chats (wa_id, name, last_inbound_at) values ($1, $2, now())
               on conflict (wa_id) do update set name = coalesce(nullif(excluded.name, ''), bm_wa_chats.name), last_inbound_at = now(), updated_at = now()`, [waId, name]);
      await onMessage(waId, name, message);
      handled++;
    }
  }
  return handled;
}

async function onMessage(waId: string, name: string, message: WaMessage) {
  const { enabled, greeting } = await waSettings();
  if (!enabled) { await log(waId, "skip", "bot", "bot apagado"); return; }
  const reply = message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id ?? message.button?.payload ?? "";
  const settings = await getSettings();

  if (reply.startsWith(BTN.confirm)) return confirmBooking(waId, reply.slice(BTN.confirm.length));
  if (reply === BTN.book) {
    const url = `${siteUrl()}/reservar?tel=${encodeURIComponent(`+${waId}`)}${name ? `&nombre=${encodeURIComponent(name)}` : ""}`;
    await send(waId, "book_link", ctaMsg("Elige barbero, servicio, día y hora en 1 minuto 👇\nTu reserva quedará vinculada a este WhatsApp.", "Agendar cita", url));
    return;
  }
  if (reply === BTN.where) {
    const where = place(settings);
    await send(waId, "location", textMsg(`📍 *${settings.shopName}*\n${where || "Escríbenos y te enviamos la dirección."}\n\n🗺️ Cómo llegar: ${mapsLink(settings)}`, true));
    return;
  }
  if (reply === BTN.help) {
    await q(`update bm_wa_chats set paused_until = now() + interval '${HELP_PAUSE_HOURS} hours', state = 'help', updated_at = now() where wa_id = $1`, [waId]);
    await send(waId, "help", textMsg("Listo 🙌 Le avisamos al equipo. Una persona te responderá por aquí en breve."));
    await notifyOwner(waId, name, settings);
    return;
  }

  // Anything else: greet, unless a person is handling this chat right now.
  const [chat] = await q<{ paused: boolean }>("select coalesce(paused_until > now(), false) as paused from bm_wa_chats where wa_id = $1", [waId]);
  if (chat?.paused) { await log(waId, "skip", "greeting", "chat en pausa (pidió ayuda)"); return; }
  await send(waId, "greeting", buttonsMsg(greetingText(greeting, name, settings.shopName), [
    { id: BTN.book, title: "📅 Agendar cita" },
    { id: BTN.where, title: "📍 Ver ubicaciones" },
    { id: BTN.help, title: "🙋 Necesito ayuda" },
  ]));
}

async function notifyOwner(waId: string, name: string, settings: { ownerEmail: string; shopName: string }) {
  if (!mailReady() || !settings.ownerEmail) { await log(waId, "skip", "owner_mail", "correo no configurado"); return; }
  try {
    await sendMail(settings.ownerEmail, `WhatsApp: ${name || `+${waId}`} necesita ayuda`,
      `${name || "Un cliente"} (+${waId}) tocó "Necesito ayuda" en el WhatsApp de ${settings.shopName}.\n\nEl bot queda en pausa ${HELP_PAUSE_HOURS} horas en ese chat.\nEscríbele: https://wa.me/${waId}\n`);
    await log(waId, "out", "owner_mail");
  } catch (error) {
    await log(waId, "error", "owner_mail", error instanceof Error ? error.message : String(error));
  }
}

async function confirmBooking(waId: string, code: string) {
  if (!/^[0-9a-f]{20}$/.test(code)) return;
  const [row] = await q<{ client_name: string; client_phone: string; status: string }>("select client_name, client_phone, status from bm_bookings where code = $1", [code]);
  // The button only works from the WhatsApp the booking belongs to.
  if (!row || row.client_phone.replace(/\D/g, "") !== waId) { await log(waId, "skip", "confirm", "reserva no encontrada para este número"); return; }
  if (row.status === "cancelada") {
    await send(waId, "confirm_cancelled", textMsg("Esta reserva está cancelada. Si quieres agendar otra hora, escríbenos por aquí 💈"));
    return;
  }
  await q("update bm_bookings set wa_confirmed_at = coalesce(wa_confirmed_at, now()) where code = $1", [code]);
  await send(waId, "card", { type: "image", image: { link: `${siteUrl()}/api/card/${code}.png`, caption: confirmedCaption(row.client_name) } });
}

// ---------- outgoing after a booking ----------
/** Called after a booking is saved. Does nothing unless the bot is on, configured, and the client wrote in the last 24 h. */
export async function notifyBookingCreated(bookingId: number) {
  try {
    if (!waReady()) return;
    await ensureWa();
    const [b] = await q<Record<string, unknown>>(
      "select client_name, client_phone, barber_name, service_name, to_char(day,'YYYY-MM-DD') as day, start_min, code from bm_bookings where id = $1", [bookingId]);
    if (!b) return;
    const waId = String(b.client_phone).replace(/\D/g, "");
    const [chat] = await q("select 1 from bm_wa_chats where wa_id = $1", [waId]);
    if (!chat) return; // this client never wrote to the bot
    const { enabled } = await waSettings();
    if (!enabled) { await log(waId, "skip", "booking", "bot apagado"); return; }
    const settings = await getSettings();
    const body = bookingText({ name: String(b.client_name), date: String(b.day), time: toTime(Number(b.start_min)), service: String(b.service_name), barber: String(b.barber_name), address: settings.address || settings.city });
    await send(waId, "booking", buttonsMsg(body, [{ id: `${BTN.confirm}${b.code}`, title: "✅ Confirmado" }]));
  } catch (error) {
    console.error("wa booking notify failed", error);
  }
}

/** For the owner panel. */
export async function waStatus() {
  await ensureWa();
  const config = waConfig();
  const { enabled, greeting } = await waSettings();
  const [counts] = await q<{ chats: number; open: number; last: Date | null }>(
    "select (select count(*)::int from bm_wa_chats) chats, (select count(*)::int from bm_wa_chats where last_inbound_at > now() - interval '24 hours') open, (select max(created_at) from bm_wa_events where direction = 'in') last");
  const token = verifyTokenValue();
  return {
    configured: config.token && config.phoneNumberId && config.appSecret && config.verifyToken,
    config,
    webhookUrl: webhookUrl(),
    verifyToken: token,
    verifyHint: token ? `${token.slice(0, 4)}…${token.slice(-2)}` : "",
    enabled,
    greeting: greeting || DEFAULT_GREETING,
    defaultGreeting: DEFAULT_GREETING,
    chats: Number(counts?.chats) || 0,
    openChats: Number(counts?.open) || 0,
    lastInbound: counts?.last ? new Date(counts.last).toISOString() : null,
  };
}
