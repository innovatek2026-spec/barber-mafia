// Dates are "YYYY-MM-DD" and times "HH:MM", always on Chile's clock (America/Santiago).
export const TZ = "America/Santiago";

export function nowInChile() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
export const todayInChile = () => nowInChile().date;

export function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const toMin = (time: string) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };
export const toTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
export const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const DAY_WORDS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** "lunes 14 de diciembre" */
export function longDate(date: string) {
  const value = new Date(`${date}T12:00:00Z`);
  return `${DAY_WORDS[value.getUTCDay()]} ${value.getUTCDate()} de ${MONTHS[value.getUTCMonth()]}`;
}
export const formatPrice = (value: number) => `$${Math.round(value).toLocaleString("es-CL")}`;
