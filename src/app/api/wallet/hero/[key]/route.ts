import { getShop } from "@/lib/shop";
import { readHeroKey, renderHero } from "@/lib/wallet-hero";
import { heroShop } from "@/lib/wallet";
import { q } from "@/lib/db";

export const runtime = "nodejs";

// GET /api/wallet/hero/<shop>-<filled>-<every>-<rev>-<sig>.png — the stamp card banner of a Google Wallet pass.
// Public (Google's servers fetch it) but unguessable: the key is signed with a server key. The state is in the
// url, so each url is immutable and cached for a year; a new stamp means a new url, which Google fetches again.
const IMMUTABLE = "public, max-age=31536000, s-maxage=31536000, immutable";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const parsed = readHeroKey((await params).key);
  if (!parsed) return new Response("No encontrada", { status: 404, headers: { "Cache-Control": "no-store" } });
  const shop = await getShop(parsed.shopId);
  if (!shop) return new Response("No encontrada", { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const [logo] = shop.logoId ? await q<{ data: Buffer }>("select data from bm_images where id = $1 and shop_id = $2", [shop.logoId, shop.id]) : [];
    return await renderHero(heroShop(shop), { filled: parsed.filled, every: parsed.every },
      { headers: { "Content-Type": "image/png", "Cache-Control": IMMUTABLE, "X-Content-Type-Options": "nosniff" } }, logo?.data ?? null);
  } catch (error) {
    console.error("wallet hero failed:", error instanceof Error ? error.message : "error");
    return new Response("Error", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
