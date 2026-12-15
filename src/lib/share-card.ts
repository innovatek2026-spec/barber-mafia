"use client";

// Sends a booking card (PNG) through the phone's share sheet, so it reaches WhatsApp as an image.
// Browsers only allow the share sheet right after a tap, so fetch the image ahead with preloadCard().

export const cardPath = (code: string) => `/api/card/${code}.png`;
export const cardUrl = (code: string) => `${typeof window !== "undefined" ? window.location.origin : ""}${cardPath(code)}`;

const files = new Map<string, Promise<File | null>>();
export function preloadCard(code: string) {
  if (!files.has(code)) {
    files.set(code, fetch(cardPath(code))
      .then(async (r) => (r.ok ? new File([await r.blob()], `cita-${code.slice(0, 6)}.png`, { type: "image/png" }) : null))
      .catch(() => { files.delete(code); return null; }));
  }
  return files.get(code)!;
}

/** "shared" | "cancelled" | "fallback" (no file sharing here: the caller opens its WhatsApp link) | "retry" (tap again) */
export async function shareCard(code: string, text: string): Promise<"shared" | "cancelled" | "fallback" | "retry"> {
  if (typeof navigator === "undefined" || !navigator.share || !navigator.canShare) return "fallback";
  const file = await preloadCard(code);
  if (!file || !navigator.canShare({ files: [file] })) return "fallback";
  try {
    await navigator.share({ files: [file], text });
    return "shared";
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === "AbortError") return "cancelled";
    if (name === "NotAllowedError") return "retry"; // the tap "expired" while the image was loading
    return "fallback";
  }
}

export function openLink(href: string) {
  window.open(href, "_blank", "noopener,noreferrer");
}
