import { after } from "next/server";
import { ownerContext } from "@/lib/guard";
import { fail } from "@/lib/http";
import { removeLogo, saveLogo } from "@/lib/logo";
import { refreshWalletClass } from "@/lib/wallet";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const origin = (request: Request) => {
  const url = new URL(request.url);
  return `${request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")}://${request.headers.get("x-forwarded-host") ?? url.host}`;
};

/** Owner only: uploads the shop's logo (square, re-encoded on the server). The Wallet class picks it up right after. */
export async function POST(request: Request) {
  const ctx = await ownerContext();
  if (!ctx) return fail("Inicia sesión.", 401);
  const response = await saveLogo(request, ctx.shop.id);
  if (response.ok) { const site = origin(request); after(() => refreshWalletClass(ctx.shop.id, site).then(() => undefined)); }
  return response;
}

export async function DELETE(request: Request) {
  const ctx = await ownerContext();
  if (!ctx) return fail("Inicia sesión.", 401);
  const response = await removeLogo(ctx.shop.id);
  const site = origin(request);
  after(() => refreshWalletClass(ctx.shop.id, site).then(() => undefined));
  return response;
}
