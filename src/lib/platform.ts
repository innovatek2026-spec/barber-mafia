// The platform's own brand (the product barbershops sign up for). Change it here only.
export const PLATFORM = {
  name: "Barber Mafia",
  product: "Barber Mafia · Agenda para barberías",
  tagline: "La agenda online de tu barbería: reservas 24/7, app para tus barberos y confirmación por WhatsApp con un toque desde la app del barbero.",
  contactEmail: "cristian.chavarria26@gmail.com",
};

/** The platform's super-admin (sees and manages every shop in /super). */
export const superEmail = () => (process.env.SUPER_ADMIN_EMAIL?.trim() || "cristian.chavarria26@gmail.com").toLowerCase();
