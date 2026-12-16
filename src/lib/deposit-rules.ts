// Abono al reservar: pure rules shared by the server and the booking page (no secrets, no imports).
export type DepositConfig = { mode: "off" | "fixed" | "percent"; value: number } | null;

/** Minutes a booking waits for its deposit before the slot is freed again. */
export const HOLD_MINUTES = 15;

/** The deposit for a service price (0 = none). Fixed never exceeds the price; percent rounds to the peso. */
export function depositFor(config: DepositConfig, price: number) {
  if (!config || config.mode === "off" || !(config.value > 0) || !(price > 0)) return 0;
  if (config.mode === "fixed") return Math.min(Math.round(config.value), Math.round(price));
  return Math.max(0, Math.min(Math.round(price), Math.round((price * Math.min(100, config.value)) / 100)));
}

/** Validates what the owner typed: fixed $500–$500.000, percent 5–100. */
export function checkDepositConfig(mode: unknown, value: unknown): { mode: "off" | "fixed" | "percent"; value: number } | string {
  if (mode === "off") return { mode: "off", value: 0 };
  const n = Math.round(Number(value));
  if (mode === "fixed") return n >= 500 && n <= 500_000 ? { mode, value: n } : "El abono fijo va de $500 a $500.000.";
  if (mode === "percent") return n >= 5 && n <= 100 ? { mode, value: n } : "El porcentaje va de 5 a 100 %.";
  return "Elige el tipo de abono.";
}
