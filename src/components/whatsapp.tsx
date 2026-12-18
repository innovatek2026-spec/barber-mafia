import { waMeLink } from "@/lib/phone";

export { WhatsAppIcon } from "./whatsapp-icon";
export { FloatingWhatsApp } from "./wa-float";

/** wa.me link for the shop's number ("+56944268291"-style; "" when there is none, so the button hides). */
export function whatsappLink(phone: string, message = "") {
  return waMeLink(phone, message);
}
