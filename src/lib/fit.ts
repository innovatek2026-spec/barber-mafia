import type { CSSProperties } from "react";

/**
 * Long names: CSS variables the stylesheets use to shrink a name's font until it fits, then let it wrap,
 * instead of cutting it with "…". --n = characters in the whole text, --lw = characters in its longest word.
 * Pure CSS (no measuring in the browser), so server-rendered pages look right on the first paint.
 */
export function fitVars(text: string, extra: CSSProperties = {}): CSSProperties {
  const t = (text || "").trim();
  const words = t.split(/\s+/).filter(Boolean);
  return { ...extra, "--n": Math.max(1, [...t].length), "--lw": Math.max(1, ...words.map((w) => [...w].length)) } as CSSProperties;
}
