import { headers } from "next/headers";
import { q } from "./db";

// Lockout for passwords and emailed codes (owner, barber, super-admin through the owner login, resets and
// email verification). Failures are stored in the database (serverless instances share nothing else):
//  - 5 failures for one account from one IP in 15 minutes → that account is locked for that IP for 15 minutes;
//  - 20 failures for one account from any IPs in 15 minutes → locked for everyone (slow distributed guessing).
// While locked the password/code is not even checked. A success clears that account+IP's failures.
export const MAX_FAILS = 5;
export const MAX_FAILS_ANY_IP = 20;
export const LOCK_MINUTES = 15;

export type Scope = "owner" | "barber" | "verify";

export async function clientIp() {
  const h = await headers();
  const raw = h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "";
  return raw.trim().slice(0, 64) || "unknown";
}

/** Minutes left on a lock (0 = not locked). */
export async function lockedMinutes(scope: Scope, ident: string, ip: string) {
  const [row] = await q<{ mine: number; anyip: number; mine_last: Date | null; any_last: Date | null }>(
    `select count(*) filter (where ip = $3)::int mine, count(*)::int anyip, max(at) filter (where ip = $3) mine_last, max(at) any_last
       from bm_auth_failures where scope = $1 and ident = $2 and at > now() - interval '${LOCK_MINUTES} minutes'`,
    [scope, ident.toLowerCase(), ip],
  );
  const left = (last: Date | null) => (last ? Math.max(1, Math.ceil((new Date(last).getTime() + LOCK_MINUTES * 60_000 - Date.now()) / 60_000)) : LOCK_MINUTES);
  if (Number(row?.mine) >= MAX_FAILS) return left(row.mine_last);
  if (Number(row?.anyip) >= MAX_FAILS_ANY_IP) return left(row.any_last);
  return 0;
}

export async function recordFailure(scope: Scope, ident: string, ip: string) {
  await q("insert into bm_auth_failures (scope, ident, ip) values ($1, $2, $3)", [scope, ident.toLowerCase(), ip]);
  if (Math.random() < 0.05) await q("delete from bm_auth_failures where at < now() - interval '2 days'").catch(() => undefined);
}

export async function clearFailures(scope: Scope, ident: string, ip: string) {
  await q("delete from bm_auth_failures where scope = $1 and ident = $2 and ip = $3", [scope, ident.toLowerCase(), ip]);
}

export const lockMessage = (minutes: number) =>
  `Demasiados intentos fallidos. Por seguridad, espera ${minutes} minuto${minutes === 1 ? "" : "s"} e inténtalo de nuevo.`;

/**
 * Runs one password/code check under the lockout: null when locked (message in `locked`), else the check's
 * result, recording a failure or clearing the account+IP's failures.
 */
export async function guarded(scope: Scope, ident: string, check: () => Promise<boolean>): Promise<{ ok: boolean; locked?: string }> {
  const ip = await clientIp();
  const minutes = await lockedMinutes(scope, ident, ip);
  if (minutes) return { ok: false, locked: lockMessage(minutes) };
  const ok = await check();
  if (ok) await clearFailures(scope, ident, ip);
  else {
    await recordFailure(scope, ident, ip);
    const now = await lockedMinutes(scope, ident, ip);
    if (now) return { ok: false, locked: lockMessage(now) };
  }
  return { ok };
}
