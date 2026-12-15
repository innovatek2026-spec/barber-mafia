import { barberContext } from "@/lib/guard";
import { fail } from "@/lib/http";
import { saveUpload } from "@/lib/upload";

export const dynamic = "force-dynamic";

/** The barber's own photo (stored for their shop). */
export async function POST(request: Request) {
  const ctx = await barberContext();
  if (!ctx) return fail("Inicia sesión.", 401);
  return saveUpload(request, ctx.shop.id);
}
