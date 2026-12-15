// Who is behind the platform, as the legal pages and notices name it. Change it HERE only: the four legal
// pages, the footers and the "Al confirmar aceptas..." notices all read from this one constant, and the
// product name comes from PLATFORM (lib/platform.ts). Safe to import in the browser (no secrets).
import { PLATFORM } from "@/lib/platform";

export const LEGAL = {
  /** The product's public name (PLATFORM.name). */
  productName: PLATFORM.name,
  /** The natural person responsible for the platform and for the data it processes. */
  ownerName: "Cristian Daniel Chavarria Seguel",
  /** Where every request goes: rights over personal data, cancellations, refunds, retracto, questions. */
  contactEmail: PLATFORM.contactEmail,
  /** City and region only: no street address and no RUT are published. */
  city: "Los Ángeles, Región del Biobío, Chile",
  /** Courts that hear disputes (Términos y Condiciones). */
  courts: "Los Ángeles",
  lastUpdated: "15 de diciembre de 2026",
} as const;

/** The four legal pages, in the order the footers list them. */
export const LEGAL_LINKS = [
  { href: "/terminos-y-condiciones", label: "Términos y condiciones" },
  { href: "/politica-de-privacidad", label: "Política de privacidad" },
  { href: "/politica-de-cookies", label: "Política de cookies" },
  { href: "/devoluciones", label: "Devoluciones y retracto" },
] as const;

/** Paths that can never be a barbershop's /<slug>, because the legal pages live there. */
export const LEGAL_SLUGS = LEGAL_LINKS.map((link) => link.href.slice(1));
