import { fail, ok } from "@/lib/http";
import { citaByToken, payAgain, respond } from "@/lib/rsvp";

export const dynamic = "force-dynamic";

// GET /api/cita?t=<token>[&pago=1]  — the client's booking (pago=1: check the deposit with Mercado Pago first)
export async function GET(request: Request) {
  const url = new URL(request.url);
  const data = await citaByToken(url.searchParams.get("t") ?? "", url.searchParams.get("pago") === "1");
  return data ? ok(data) : fail("Enlace no válido.", 404);
}

// POST { token, answer: "voy" | "cancelar" }
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (body?.answer === "pagar") {
    const url = new URL(request.url);
    const origin = `${request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")}://${request.headers.get("x-forwarded-host") ?? url.host}`;
    const paid = await payAgain(body.token, origin).catch((error) => { console.error("pay again failed:", error instanceof Error ? error.message : "error"); return "Mercado Pago no respondió. Inténtalo de nuevo."; });
    return typeof paid === "string" ? fail(paid) : ok(paid);
  }
  const result = await respond(body?.token, body?.answer);
  return typeof result === "string" ? fail(result, result === "Enlace no válido." ? 404 : 400) : ok(result);
}
