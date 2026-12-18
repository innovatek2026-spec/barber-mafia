import { checkNewBeautyShops } from "@/lib/beauty";
import { superEmail } from "@/lib/platform";

export const dynamic = "force-dynamic";

/**
 * Looks for new Beauty Mafia locales and rings the platform owner's phones ("Nuevo local en Beauty Mafia: <nombre>").
 * For an external scheduler (GitHub Actions every 5 min; Vercel Hobby crons run once a day only). Safe to call by
 * anyone: it answers counts only, a local rings once no matter how often it is called, and without the cron secret
 * it runs at most every 30 s. With `Authorization: Bearer <CRON_SECRET>` it skips the wait.
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const trusted = Boolean(secret) && request.headers.get("authorization") === `Bearer ${secret}`;
  const url = new URL(request.url);
  const origin = `${request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")}://${request.headers.get("x-forwarded-host") ?? url.host}`;
  const result = await checkNewBeautyShops(superEmail(), origin, trusted ? 0 : 30);
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
export const GET = run;
export const POST = run;
