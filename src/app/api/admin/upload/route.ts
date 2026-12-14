import { readSession } from "@/lib/auth";
import { q } from "@/lib/db";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Saves a photo (already shrunk by the browser) and returns its id. Owner only. */
export async function POST(request: Request) {
  if (!(await readSession("owner"))) return fail("Inicia sesión.", 401);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) return fail("Falta la imagen.");
  if (!TYPES.includes(file.type)) return fail("Usa una imagen JPG, PNG o WEBP.");
  if (file.size > 3_500_000) return fail("La imagen es muy grande (máximo 3,5 MB).");
  const data = Buffer.from(await file.arrayBuffer());
  const [row] = await q<{ id: string }>("insert into bm_images (mime, data) values ($1, $2) returning id", [file.type, data]);
  return ok({ id: Number(row.id), url: `/api/img/${row.id}` });
}
