// Biblioteca de clips de referencia: short looping videos of each kind of cut, shown when a client selects a
// service on the booking page ("ELIGE TU SERVICIO"). Fixed static assets in public/clips/<id>.{mp4,webm,jpg},
// shared by every shop (832x432, 5 s, muted, H.264 + VP9, poster jpg). All from Pexels under the Pexels License
// (free for commercial use, no attribution required); source pages in public/clips/manifest.json.
//
// A service's choice is bm_services.clip: null = automatic (by the service name, see defaultClipFor),
// "none" = no clip (use the service's photo), otherwise a clip id below.

export type ClipInfo = { id: string; name: string; label: string; source: string };

export const CLIPS: ClipInfo[] = [
  { id: "corte-clasico", name: "Corte clásico", label: "CORTE CLÁSICO", source: "https://www.pexels.com/video/a-man-having-a-haircut-4177954/" },
  { id: "degradado", name: "Degradado / Fade", label: "DEGRADADO A MÁQUINA", source: "https://www.pexels.com/video/close-up-of-professional-hair-clipper-in-action-34039157/" },
  { id: "corte-barba", name: "Corte + barba", label: "CORTE + BARBA", source: "https://www.pexels.com/video/beard-young-man-barber-barbershop-4178353/" },
  { id: "barba", name: "Barba / perfilado de barba", label: "PERFILADO DE BARBA", source: "https://www.pexels.com/video/barber-shaving-the-beard-of-the-customer-using-electric-shaver-7686546/" },
  { id: "afeitado-navaja", name: "Afeitado clásico (navaja)", label: "AFEITADO CON NAVAJA", source: "https://www.pexels.com/video/a-professional-barber-shaves-customer-beard-5450149/" },
  { id: "tijera", name: "Corte con tijera", label: "CORTE CON TIJERA", source: "https://www.pexels.com/video/a-barber-cutting-a-man-s-hair-4178112/" },
  { id: "diseno-lineas", name: "Diseño / líneas", label: "DISEÑO Y LÍNEAS", source: "https://www.pexels.com/video/close-up-of-a-person-cutting-hair-8252400/" },
  { id: "corte-nino", name: "Corte niño", label: "CORTE NIÑO", source: "https://www.pexels.com/video/a-barber-making-a-haircut-to-a-boy-9737935/" },
  { id: "rapado", name: "Rapado a navaja", label: "RAPADO A NAVAJA", source: "https://www.pexels.com/video/shaving-head-with-razor-9737997/" },
  { id: "bigote", name: "Bigote", label: "PERFILADO DE BIGOTE", source: "https://www.pexels.com/video/a-barber-shaving-a-mans-mustache-7697116/" },
  { id: "peinado", name: "Lavado y peinado", label: "PEINADO Y SECADO", source: "https://www.pexels.com/video/the-barber-blow-drying-a-man-s-hair-4178350/" },
  { id: "corte-moderno", name: "Corte moderno / texturizado", label: "CORTE MODERNO", source: "https://www.pexels.com/video/professional-haircut-at-modern-barber-shop-32000083/" },
];

export const CLIP_NONE = "none";
const BY_ID = new Map(CLIPS.map((c) => [c.id, c]));
export const clipById = (id: string | null | undefined) => (id ? BY_ID.get(id) ?? null : null);
export const clipSrc = (id: string) => ({ mp4: `/clips/${id}.mp4`, webm: `/clips/${id}.webm`, poster: `/clips/${id}.jpg` });

const norm = (text: string) => ` ${text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+]+/g, " ").trim()} `;
const has = (n: string, ...words: string[]) => words.some((w) => n.includes(w));

/** The clip a service gets by default from its name (null = no match: the service shows its photo). */
export function defaultClipFor(name: string): string | null {
  const n = norm(name);
  if (n.trim() === "") return null;
  if (has(n, " nino", " ninos", "infantil", " kids", " kid ", " nina")) return "corte-nino";
  if (has(n, "full mafia", "full service", " combo", "completo") || (has(n, "corte", "pelo", "cabello", "degradado", "fade") && has(n, "barba"))) return "corte-barba";
  if (has(n, "bigote")) return "bigote";
  if (has(n, "rapado", "cabeza a navaja", "cabeza con navaja", "afeitado de cabeza", "head shave", "calvo")) return "rapado";
  if (has(n, "afeitado", "navaja", "rasurado", "toalla caliente", "shave")) return "afeitado-navaja";
  if (has(n, "barba", "beard")) return "barba";
  if (has(n, "diseno", "linea", "lineas", "dibujo", "tattoo", "freestyle", "rayas", "raya ", "figura")) return "diseno-lineas";
  if (has(n, "degradado", "fade", "desvanecido", "taper", "skin", "difuminado", "bajo cero")) return "degradado";
  if (has(n, "tijera", "scissor")) return "tijera";
  if (has(n, "lavado", "peinado", "secado", "brushing", "styling")) return "peinado";
  if (has(n, "texturizado", "moderno", "crop", "mullet", "french", "pompadour", "undercut")) return "corte-moderno";
  if (has(n, "corte", "pelo", "cabello", "haircut", "pelado")) return "corte-clasico";
  return null;
}

/** Normalizes what the owner sent: "" / "auto" / unknown → null (automatic), "none", or a library id. */
export function clipChoice(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  if (v === CLIP_NONE) return CLIP_NONE;
  return BY_ID.has(v) ? v : null;
}

/** The clip a service actually shows (null = its photo, or nothing). */
export function effectiveClip(stored: string | null | undefined, name: string): string | null {
  if (stored === CLIP_NONE) return null;
  if (stored && BY_ID.has(stored)) return stored;
  return defaultClipFor(name);
}
