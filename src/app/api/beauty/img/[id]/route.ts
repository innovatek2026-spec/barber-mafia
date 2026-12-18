import { beautyImage } from "@/lib/beauty";

export const dynamic = "force-dynamic";

/**
 * A Beauty Mafia local's picture (its logo or an active professional's photo — what its own public pages show), read
 * only from schema bty_saas. ?thumb=1 → 128 px square WEBP for the /super list; ?png=1 → 512 px square PNG for the
 * push (FCM/Android decode PNG everywhere). Beauty Mafia may replace a picture in place, so a day of cache only.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  let row: Awaited<ReturnType<typeof beautyImage>> = null;
  try { row = await beautyImage(id); } catch (error) { console.error("beauty image failed:", error instanceof Error ? error.message : error); }
  if (!row) return new Response("No encontrada", { status: 404 });
  const search = new URL(request.url).searchParams;
  const headers = { "Cache-Control": "public, max-age=86400" };
  if (search.get("png") === "1" || search.get("thumb") === "1") {
    const sharp = (await import("sharp")).default;
    const png = search.get("png") === "1";
    const image = sharp(row.data).rotate().resize(png ? 512 : 128, png ? 512 : 128, { fit: "cover", position: "top" });
    const out = png ? await image.png({ compressionLevel: 9 }).toBuffer() : await image.webp({ quality: 82 }).toBuffer();
    return new Response(new Uint8Array(out), { headers: { ...headers, "Content-Type": png ? "image/png" : "image/webp" } });
  }
  return new Response(new Uint8Array(row.data), { headers: { ...headers, "Content-Type": row.mime } });
}
