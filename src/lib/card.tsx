// The booking card: a 1080x1350 PNG (4:5) sent to the client by WhatsApp.
// Orange top with the barber cutout and his name, navy bottom with the hour, day and details.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { formatPrice, longDate } from "./time";

export const CARD_W = 1080;
export const CARD_H = 1350;
const TOP_H = 902;
const ORANGE = "#f26b1d";

export type CardData = {
  shopName: string;
  barberName: string;
  serviceName: string;
  price: number;
  date: string; // YYYY-MM-DD, Chile's clock
  time: string; // HH:MM
  place: string; // address, or the city when there is no address
  photo: Buffer | null; // barber photo (any format sharp reads)
};

const fontState = globalThis as unknown as { bmCardFonts?: Promise<{ name: string; data: Buffer; weight: 400 | 700 | 800 | 900; style: "normal" | "italic" }[]> };
function fonts() {
  if (!fontState.bmCardFonts) {
    const dir = join(process.cwd(), "assets", "card-fonts");
    const list = [
      ["ArchivoX", "archivo-black-italic-x.ttf", 900, "italic"],
      ["ArchivoX", "archivo-black-x.ttf", 900, "normal"],
      ["Archivo", "archivo-xbold-italic.ttf", 800, "italic"],
      ["Archivo", "archivo-bold.ttf", 700, "normal"],
      ["Archivo", "archivo-regular.ttf", 400, "normal"],
      ["Barlow", "barlow-condensed-700.ttf", 700, "normal"],
    ] as const;
    fontState.bmCardFonts = Promise.all(list.map(async ([name, file, weight, style]) => ({ name, data: await readFile(join(dir, file)), weight, style })));
  }
  return fontState.bmCardFonts;
}

const upper = (text: string) => text.toLocaleUpperCase("es-CL");
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
function clock12(time: string) {
  const [h, m] = time.split(":").map(Number);
  return { clock: `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`, half: h < 12 ? "A. M." : "P. M." };
}

async function photoFor(input: Buffer | null) {
  if (!input) return null;
  try {
    const { data, info } = await sharp(input).rotate().resize({ height: 900, withoutEnlargement: false }).png().toBuffer({ resolveWithObject: true });
    return { src: `data:image/png;base64,${data.toString("base64")}`, w: info.width, h: info.height };
  } catch {
    return null;
  }
}

export async function renderCard(d: CardData, init?: ResponseInit) {
  const [fontList, photo] = await Promise.all([fonts(), photoFor(d.photo)]);
  const name = upper(firstName(d.barberName) || d.barberName);
  const vertical = 620; // room for the vertical name, from y=200 down to y=822
  const nameSize = Math.min(150, Math.floor(vertical / (Math.max(name.length, 3) * 0.8)));
  const ghostSize = 300;
  // Shop name on one line when it fits (55 px), shrinking to 38 px for long names; past that it wraps (940 px box).
  const shopSize = Math.max(38, Math.min(55, Math.floor(940 / (Math.max([...d.shopName].length, 1) * 0.47))));
  const { clock, half } = clock12(d.time);
  const day = upper(longDate(d.date));

  // Photo: about 940px tall, its middle at x≈690, head at y≈190; the navy panel covers the rest.
  const ph = 940;
  const pw = photo ? Math.round((photo.w / photo.h) * ph) : 0;
  const shown = Math.min(pw, 820);

  return new ImageResponse(
    (
      <div style={{ width: CARD_W, height: CARD_H, display: "flex", position: "relative", overflow: "hidden", background: "#131a2b", fontFamily: "Archivo" }}>
        {/* orange top */}
        <div style={{ position: "absolute", left: 0, top: 0, width: CARD_W, height: TOP_H, display: "flex", backgroundImage: "linear-gradient(165deg, #f37b2b 0%, #ea6a1e 40%, #d9581a 100%)" }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: CARD_W, height: TOP_H, display: "flex", backgroundImage: "radial-gradient(circle at 66% 36%, rgba(255,196,140,0.85) 0%, rgba(255,160,90,0.35) 22%, rgba(255,140,60,0) 45%)" }} />
        {/* darker band behind the ghost name */}
        <div style={{ position: "absolute", left: 0, top: 600, width: CARD_W, height: TOP_H - 600, display: "flex", backgroundImage: "linear-gradient(180deg, rgba(95,32,12,0.30) 0%, rgba(70,24,14,0.62) 100%)" }} />
        {/* ghost name */}
        <div style={{ position: "absolute", left: -40, top: 572, display: "flex", fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: ghostSize, lineHeight: 1, letterSpacing: -4, color: "rgba(255,226,206,0.17)", whiteSpace: "nowrap" }}>{name}</div>

        {/* barber */}
        {photo ? (
          <div style={{ position: "absolute", left: 690 - shown / 2, top: 190, width: shown, height: ph, display: "flex", justifyContent: "center", overflow: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} width={pw} height={ph} alt="" style={{ width: pw, height: ph, flexShrink: 0 }} />
          </div>
        ) : (
          <div style={{ position: "absolute", left: 470, top: 250, width: 440, height: 560, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: 380, color: "rgba(255,255,255,0.35)" }}>{name.charAt(0)}</div>
        )}

        {/* vertical name, read bottom to top */}
        <div style={{ position: "absolute", left: 125 - vertical / 2, top: 512 - 90, width: vertical, height: 180, display: "flex", alignItems: "center", justifyContent: "flex-start", transform: "rotate(-90deg)" }}>
          <div style={{ display: "flex", fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: nameSize, lineHeight: 1, letterSpacing: 2, color: "#fbf7f2", whiteSpace: "nowrap", textShadow: "0 6px 28px rgba(80,20,0,0.25)" }}>{name}</div>
        </div>

        {/* shop name */}
        <div style={{ position: "absolute", left: 70, top: 70, width: 940, display: "flex", flexWrap: "wrap", fontFamily: "Barlow", fontWeight: 700, fontSize: shopSize, lineHeight: 1.04, letterSpacing: -0.5, color: "#ffffff" }}>{d.shopName}</div>

        {/* navy panel */}
        <div style={{ position: "absolute", left: 0, top: TOP_H, width: CARD_W, height: CARD_H - TOP_H, display: "flex", flexDirection: "column", backgroundImage: "linear-gradient(180deg, #171e31 0%, #121829 100%)", borderTop: `7px solid ${ORANGE}`, padding: "48px 70px 0 70px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ width: 58, height: 58, borderRadius: 29, background: ORANGE, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            </div>
            <div style={{ display: "flex", marginLeft: 22, fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: 38, letterSpacing: 1, color: "#f57b2e" }}>CITA AGENDADA</div>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", marginTop: 14 }}>
            <div style={{ display: "flex", fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: 158, lineHeight: 1, letterSpacing: -2, color: "#f4f1ec" }}>{clock}</div>
            <div style={{ display: "flex", marginLeft: 26, marginBottom: 14, fontFamily: "ArchivoX", fontStyle: "italic", fontWeight: 900, fontSize: 44, color: "#f57b2e" }}>{half}</div>
          </div>
          <div style={{ display: "flex", marginTop: 16, fontFamily: "ArchivoX", fontWeight: 900, fontSize: 44, lineHeight: 1.1, letterSpacing: 0.5, color: "#f4f1ec", whiteSpace: "nowrap" }}>{day}</div>
          {/* Service on its own line (wraps when long), then barber · price · place: nothing is cut. */}
          <div style={{ display: "flex", flexDirection: "column", marginTop: 26, width: 940, fontSize: 28, lineHeight: 1.2, color: "rgba(244,241,236,0.62)" }}>
            <div style={{ display: "flex", flexWrap: "wrap", fontWeight: 700, color: "#f4f1ec" }}>{d.serviceName}</div>
            <div style={{ display: "flex", flexWrap: "wrap", marginTop: 4 }}>{`con ${firstName(d.barberName)} · ${formatPrice(d.price)}${d.place ? ` · ${d.place}` : ""}`}</div>
          </div>
        </div>
      </div>
    ),
    { width: CARD_W, height: CARD_H, fonts: fontList, ...init },
  );
}
