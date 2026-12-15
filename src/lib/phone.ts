// Phone numbers, shared by the server and the browser. Pure functions only.

/** A Chilean mobile in any common spelling ("9 4426 8291", "+56 9 4426-8291", "56944268291") → "+56944268291", else null. */
export function toChileMobile(phone: string) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("569")) digits = digits.slice(2);
  return digits.length === 9 && digits.startsWith("9") ? `+56${digits}` : null;
}

/** Digits for a wa.me link: Chilean numbers written without the country code get 56 (or 569) in front. */
export function waDigits(phone: string) {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("9")) digits = `56${digits}`;
  else if (digits.length === 8) digits = `569${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : "";
}

/** https://wa.me/<number>?text=<message>, or "" when the number is not usable. */
export function waMeLink(phone: string, message = "") {
  const digits = waDigits(phone);
  if (!digits) return "";
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
