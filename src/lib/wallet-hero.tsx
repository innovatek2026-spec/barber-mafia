// Google Wallet hero image: the wide banner (1032x336) at the bottom of the loyalty pass, drawn as a stamp card.
// Wallet has no native stamp grid, so each client's object points at a PNG of its own state: N slots (the shop's
// "cada N"), the earned ones filled with a scissors stamp, the rest outlined, "X de N · tu próximo corte gratis"
// and the shop name; a full card shows "¡Corte gratis listo!".
//
// URL: /api/wallet/hero/<shop>-<filled>-<every>-<rev>-<sig>.png. The state is IN the url (Google only refetches
// an image when its url changes) and signed with a server key, so nobody can guess or forge one, and every url is
// immutable (cached for a year). No phone, name or object id in it: only the shop id, which the image shows
// anyway. rev = design version + shop name (+ logo/accent when shops get them), so a rename gives new urls.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";

export const HERO_W = 1032;
export const HERO_H = 336;
const DESIGN = "h1";
const BG = "#121826"; // the pass background (hexBackgroundColor)
export const DEFAULT_ACCENT = "#ff6a13"; // the booking pages' orange; shops have no own accent color yet

const env = (name: string) => (process.env[name] ?? "").trim();
function key() { return `hero|${env("GOOGLE_WALLET_ID_SALT") || env("SESSION_SECRET") || "barber-mafia-wallet"}`; }

export type HeroShop = { id: number; shopName: string; accent?: string | null };
export type HeroState = { filled: number; every: number };

const revOf = (shop: HeroShop) => createHash("sha256").update(`${DESIGN}|${shop.shopName}|${shop.accent ?? ""}`).digest("hex").slice(0, 6);
const sign = (body: string) => createHmac("sha256", key()).update(body).digest("hex").slice(0, 20);

/** The signed path of the image of this state (relative; the caller adds the site). */
export function heroPath(shop: HeroShop, state: HeroState) {
  const every = Math.max(1, Math.min(99, Math.floor(state.every)));
  const filled = Math.max(0, Math.min(every, Math.floor(state.filled)));
  const body = `${shop.id}-${filled}-${every}-${revOf(shop)}`;
  return `/api/wallet/hero/${body}-${sign(body)}.png`;
}

/** Parses + verifies a key from the url; null when it is malformed or the signature doesn't match. */
export function readHeroKey(raw: string) {
  const m = /^(\d{1,9})-(\d{1,2})-(\d{1,2})-([0-9a-f]{6})-([0-9a-f]{20})(?:\.png)?$/.exec(raw);
  if (!m) return null;
  const [, shopId, filled, every, rev, sig] = m;
  const expected = Buffer.from(sign(`${shopId}-${filled}-${every}-${rev}`));
  if (!timingSafeEqual(expected, Buffer.from(sig))) return null;
  const state = { shopId: Number(shopId), filled: Number(filled), every: Number(every), rev };
  if (!(state.every >= 1 && state.filled <= state.every)) return null;
  return state;
}
/** True when the key was made for the shop as it is now (name/design); an old url still renders, today's look. */
export const heroRevMatches = (shop: HeroShop, rev: string) => revOf(shop) === rev;

// ——— assets (read once per instance) ———
type FontDef = { name: string; data: Buffer; weight: 400 | 700 | 800 | 900; style: "normal" | "italic" };
const cache = globalThis as unknown as { bmHeroAssets?: Promise<{ fonts: FontDef[]; logo: string | null }> };
function assets() {
  if (!cache.bmHeroAssets) {
    const dir = join(process.cwd(), "assets", "card-fonts");
    const list = [
      ["ArchivoX", "archivo-black-italic-x.ttf", 900, "italic"],
      ["Archivo", "archivo-bold.ttf", 700, "normal"],
      ["Archivo", "archivo-regular.ttf", 400, "normal"],
      ["Barlow", "barlow-condensed-700.ttf", 700, "normal"],
    ] as const;
    cache.bmHeroAssets = (async () => {
      const fonts = await Promise.all(list.map(async ([name, file, weight, style]) => ({ name, data: await readFile(join(dir, file)), weight, style })));
      let logo: string | null = null;
      try {
        // The app icon (/icon.png, 512x512): a square around the face, as a round badge.
        const png = await sharp(await readFile(join(process.cwd(), "src", "app", "icon.png"))).extract({ left: 116, top: 14, width: 280, height: 280 }).resize(176, 176).png().toBuffer();
        logo = `data:image/png;base64,${png.toString("base64")}`;
      } catch {
        logo = null;
      }
      return { fonts, logo };
    })();
  }
  return cache.bmHeroAssets;
}

const validHex = (value: string | null | undefined) => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : DEFAULT_ACCENT);
function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function Scissors({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.12 15.88" />
      <path d="M14.47 14.48 20 20" />
      <path d="M8.12 8.12 12 12" />
    </svg>
  );
}

/** Slot layout: up to 10 in a row; more go in 2 or 3 rows, smaller. */
function grid(every: number) {
  const rows = every <= 10 ? 1 : every <= 20 ? 2 : 3;
  const perRow = Math.ceil(every / rows);
  const areaW = 620;
  const areaH = rows === 1 ? 150 : 180;
  const gapRatio = 0.22;
  const byW = areaW / (perRow + (perRow - 1) * gapRatio);
  const byH = areaH / (rows + (rows - 1) * gapRatio);
  const size = Math.floor(Math.min(byW, byH, 104));
  return { rows, perRow, size, gap: Math.max(6, Math.round(size * gapRatio)) };
}

function shortName(name: string) {
  const clean = name.replace(/\s+/g, " ").trim() || "Tu barbería";
  return clean.length > 30 ? `${clean.slice(0, 29).trimEnd()}…` : clean;
}

export async function renderHero(shop: HeroShop, state: HeroState, init?: ResponseInit) {
  const { fonts, logo } = await assets();
  const accent = validHex(shop.accent);
  const every = Math.max(1, Math.min(99, state.every));
  const filled = Math.max(0, Math.min(every, state.filled));
  const full = filled >= every;
  const name = shortName(shop.shopName).toLocaleUpperCase("es-CL");
  const nameSize = name.length <= 14 ? 44 : name.length <= 20 ? 36 : 28;
  const g = grid(every);
  const rows = Array.from({ length: g.rows }, (_, r) => Array.from({ length: Math.min(g.perRow, every - r * g.perRow) }, (__, i) => r * g.perRow + i));

  return new ImageResponse(
    (
      <div style={{ width: HERO_W, height: HERO_H, display: "flex", position: "relative", overflow: "hidden", background: BG, fontFamily: "Archivo", color: "#f4f1ec" }}>
        {/* warm glow + subtle diagonal stripes (barber pole) on the right edge */}
        <div style={{ position: "absolute", left: 0, top: 0, width: HERO_W, height: HERO_H, display: "flex", backgroundImage: `radial-gradient(circle at 78% 30%, ${rgba(accent, full ? 0.3 : 0.16)} 0%, ${rgba(accent, 0)} 55%)` }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: HERO_W, height: HERO_H, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.035) 0%, rgba(0,0,0,0.18) 100%)" }} />
        <div style={{ position: "absolute", right: 0, top: 0, width: 14, height: HERO_H, display: "flex", backgroundImage: `repeating-linear-gradient(135deg, ${accent} 0px, ${accent} 12px, #f4f1ec 12px, #f4f1ec 24px, #2b4c9a 24px, #2b4c9a 36px, #f4f1ec 36px, #f4f1ec 48px)`, opacity: 0.9 }} />

        {/* left: logo + shop name */}
        <div style={{ position: "absolute", left: 44, top: 0, width: 260, height: HERO_H, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ width: 96, height: 96, borderRadius: 48, display: "flex", alignItems: "center", justifyContent: "center", border: `4px solid ${accent}`, background: "#1b2336", overflow: "hidden" }}>
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} width={88} height={88} alt="" style={{ width: 88, height: 88, borderRadius: 44 }} />
              : <Scissors size={52} color={accent} />}
          </div>
          <div style={{ display: "flex", marginTop: 18, fontFamily: "Barlow", fontWeight: 700, fontSize: nameSize, lineHeight: 1.02, letterSpacing: 0.5, color: "#ffffff", maxWidth: 260 }}>{name}</div>
          <div style={{ display: "flex", marginTop: 10, fontSize: 19, fontWeight: 700, letterSpacing: 3, color: accent }}>TARJETA DE SELLOS</div>
        </div>
        <div style={{ position: "absolute", left: 330, top: 40, width: 2, height: HERO_H - 80, display: "flex", background: "rgba(244,241,236,0.10)" }} />

        {/* right: slots + text */}
        <div style={{ position: "absolute", left: 362, top: 0, width: 640, height: HERO_H, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: g.gap }}>
            {rows.map((row, r) => (
              <div key={r} style={{ display: "flex", gap: g.gap }}>
                {row.map((i) => {
                  const on = i < filled;
                  return on ? (
                    <div key={i} style={{ width: g.size, height: g.size, borderRadius: g.size / 2, display: "flex", alignItems: "center", justifyContent: "center", backgroundImage: `linear-gradient(150deg, ${accent} 0%, ${rgba(accent, 0.78)} 100%)`, boxShadow: `0 0 ${Math.round(g.size / 4)}px ${rgba(accent, 0.45)}`, border: "3px solid rgba(255,255,255,0.22)" }}>
                      <Scissors size={Math.round(g.size * 0.56)} color="#ffffff" />
                    </div>
                  ) : (
                    <div key={i} style={{ width: g.size, height: g.size, borderRadius: g.size / 2, display: "flex", alignItems: "center", justifyContent: "center", border: `3px dashed ${rgba("#f4f1ec", 0.32)}`, background: "rgba(255,255,255,0.03)", fontFamily: "Barlow", fontWeight: 700, fontSize: Math.round(g.size * 0.36), color: "rgba(244,241,236,0.30)" }}>{String(i + 1)}</div>
                  );
                })}
              </div>
            ))}
          </div>
          {full ? (
            <div style={{ display: "flex", alignItems: "center", marginTop: 26 }}>
              <div style={{ display: "flex", fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: 44, lineHeight: 1, color: "#ffffff" }}>¡Corte gratis listo!</div>
              <div style={{ display: "flex", marginLeft: 18, padding: "8px 16px", borderRadius: 24, background: accent, fontSize: 20, fontWeight: 700, letterSpacing: 1.5, color: "#ffffff" }}>{`${every} DE ${every}`}</div>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "baseline", marginTop: 26, whiteSpace: "nowrap" }}>
              <div style={{ display: "flex", fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: 44, lineHeight: 1, color: "#ffffff" }}>{`${filled} de ${every}`}</div>
              <div style={{ display: "flex", marginLeft: 14, fontSize: 28, fontWeight: 400, color: "rgba(244,241,236,0.78)" }}>· tu próximo corte gratis</div>
            </div>
          )}
        </div>
      </div>
    ),
    { width: HERO_W, height: HERO_H, fonts, ...init },
  );
}
