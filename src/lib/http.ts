import { NextResponse } from "next/server";
export { toChileMobile } from "./phone";

export const ok = (data: unknown = { ok: true }) => NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
export const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
export const int = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? Math.round(n) : NaN; };

/** Chilean mobile or international number → "+569…" or null. */
export function toMobile(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (phone.trim().startsWith("+")) return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 11 && digits.startsWith("569")) return `+${digits}`;
  if (digits.length === 9 && digits.startsWith("9")) return `+56${digits}`;
  return null;
}
