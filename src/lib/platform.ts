// The platform's own brand (the product barbershops sign up for). Change it here only.
export const PLATFORM = {
  name: "Barber Mafia",
  product: "Barber Mafia · Agenda para barberías",
  tagline: "La agenda online de tu barbería: reservas 24/7, app para tus barberos y confirmación por WhatsApp con un toque desde la app del barbero.",
  contactEmail: "cristian.chavarria26@gmail.com",
};

/** The platform's super-admin (sees and manages every shop in /super). */
export const superEmail = () => (process.env.SUPER_ADMIN_EMAIL?.trim() || "cristian.chavarria26@gmail.com").toLowerCase();

/**
 * WhatsApp of the platform for barbershop owners who want to ask before signing up (landing: floating button
 * and FAQ). Leave it "" to hide both buttons. Format "+569XXXXXXXX".
 */
export const PLATFORM_WHATSAPP = "+56940715343";
export const PLATFORM_WHATSAPP_TEXT = "Hola, quiero saber más de la app para barberías";
/** wa.me link with the prefilled text, or "" when no number is set. */
export const platformWaLink = () => {
  const digits = PLATFORM_WHATSAPP.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(PLATFORM_WHATSAPP_TEXT)}` : "";
};
