import { q } from "@/lib/db";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("No encontrada", { status: 404 });
  const [row] = await q<{ mime: string; data: Buffer }>("select mime, data from bm_images where id = $1", [id]);
  if (!row) return new Response("No encontrada", { status: 404 });
  // An image never changes: a new upload gets a new id.
  return new Response(new Uint8Array(row.data), { headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=31536000, immutable" } });
}
