import { ownerContext } from "@/lib/guard";
import { fail } from "@/lib/http";
import { saveUpload } from "@/lib/upload";

export const dynamic = "force-dynamic";

/** Saves a photo (already shrunk by the browser) for the owner's shop and returns its id. */
export async function POST(request: Request) {
  const ctx = await ownerContext();
  if (!ctx) return fail("Inicia sesión.", 401);
  return saveUpload(request, ctx.shop.id);
}
