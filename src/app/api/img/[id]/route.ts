import { q } from "@/lib/db";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("No encontrada", { status: 404 });
  const [row] = await q<{ mime: string; data: Buffer }>("select mime, data from bm_images where id = $1", [id]);
  if (!row) return new Response("No encontrada", { status: 404 });
  if (new URL(request.url).searchParams.get("jpg") === "1") {
    // WhatsApp image headers accept only JPEG/PNG.
    const sharp = (await import("sharp")).default;
    const jpg = await sharp(row.data).rotate().resize(800, 800, { fit: "cover" }).jpeg({ quality: 85 }).toBuffer();
    return new Response(new Uint8Array(jpg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
  }
  if (new URL(request.url).searchParams.get("png") === "1") {
    // Google Wallet's logos take PNG/JPEG only (shop logos are stored as WEBP): a square PNG, transparency kept.
    const sharp = (await import("sharp")).default;
    const png = await sharp(row.data).rotate().resize(512, 512, { fit: "cover" }).png({ compressionLevel: 9 }).toBuffer();
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" } });
  }
  // An image never changes: a new upload gets a new id.
  return new Response(new Uint8Array(row.data), { headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=31536000, immutable" } });
}
