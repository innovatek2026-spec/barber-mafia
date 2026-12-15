import { createSign } from "node:crypto";
import { q } from "./db";

// Native push for the barbers' Android app through Firebase Cloud Messaging (HTTP v1), same as BarberPro.
// OFF until Firebase is configured: site env FIREBASE_SERVICE_ACCOUNT (service-account JSON, one line or
// base64) and the app built with that project's google-services.json (GitHub secret GOOGLE_SERVICES_JSON).
// Until then the app checks for new bookings itself (every minute open, ~15 min closed).
// Device tokens live in bm_barber_devices, one row per phone, always tied to a barber AND their shop.

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

function serviceAccount(): ServiceAccount | null {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FCM_SERVICE_ACCOUNT || "").trim();
  if (!raw) return null;
  try {
    const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const account = JSON.parse(text) as Partial<ServiceAccount>;
    if (!account.project_id || !account.client_email || !account.private_key) return null;
    return { project_id: account.project_id, client_email: account.client_email, private_key: account.private_key.replace(/\\n/g, "\n") };
  } catch {
    return null;
  }
}
export const fcmReady = () => serviceAccount() !== null;

const TOKEN = /^[\w:\-.]{20,512}$/;
const MAX_PER_BARBER = 5;

export async function registerDevice(shopId: number, barberId: number, token: string, platform: string) {
  if (!TOKEN.test(token)) return false;
  await q(`insert into bm_barber_devices (shop_id, barber_id, token, platform) values ($1,$2,$3,$4)
           on conflict (token) do update set shop_id = excluded.shop_id, barber_id = excluded.barber_id, platform = excluded.platform, updated_at = now()`, [shopId, barberId, token, platform.slice(0, 20) || "android"]);
  await q(`delete from bm_barber_devices where id in (select id from bm_barber_devices where shop_id = $1 and barber_id = $2 order by updated_at desc offset ${MAX_PER_BARBER})`, [shopId, barberId]);
  return true;
}

export async function unregisterDevice(shopId: number, barberId: number, token: string) {
  if (!TOKEN.test(token)) return;
  await q("delete from bm_barber_devices where token = $1 and shop_id = $2 and barber_id = $3", [token, shopId, barberId]);
}

const cache = globalThis as unknown as { bmFcm?: { token: string; until: number; email: string } };
async function accessToken(account: ServiceAccount) {
  const cached = cache.bmFcm;
  if (cached && cached.email === account.client_email && cached.until > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key).toString("base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }), signal: AbortSignal.timeout(10_000) });
  const data = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!data.access_token) throw new Error(`FCM token exchange failed: ${response.status} ${data.error ?? ""}`.trim());
  cache.bmFcm = { token: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000, email: account.client_email };
  return data.access_token;
}

/** Sends a notification to every phone of one barber of one shop. Never throws. */
export async function sendBarberPush(shopId: number, barberId: number, message: { title: string; body: string; data?: Record<string, string> }) {
  const account = serviceAccount();
  if (!account) return { sent: 0, devices: 0, configured: false };
  const targets = await q<{ id: number; token: string }>("select id, token from bm_barber_devices where shop_id = $1 and barber_id = $2", [shopId, barberId]);
  if (!targets.length) return { sent: 0, devices: 0, configured: true };
  let sent = 0;
  try {
    const token = await accessToken(account);
    const gone: number[] = [];
    await Promise.allSettled(targets.map(async (target) => {
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ message: { token: target.token, notification: { title: message.title.slice(0, 120), body: message.body.slice(0, 240) }, data: { kind: "booking", ...(message.data ?? {}) },
          android: { priority: "high", ttl: "86400s", notification: { channel_id: "reservas", sound: "default", notification_priority: "PRIORITY_HIGH", visibility: "PUBLIC" } } } }),
      });
      if (response.ok) { sent += 1; return; }
      if (response.status === 404 || response.status === 400) gone.push(Number(target.id));
      console.error(`FCM send error (shop ${shopId}, barber ${barberId}): ${response.status}`);
    }));
    if (gone.length) await q("delete from bm_barber_devices where id = any($1::int[]) and shop_id = $2", [gone, shopId]);
  } catch (error) {
    console.error(`FCM error (shop ${shopId}, barber ${barberId}):`, error instanceof Error ? error.message : error);
  }
  return { sent, devices: targets.length, configured: true };
}
