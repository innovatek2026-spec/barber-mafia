import { fail, ok } from "@/lib/http";
import { citaByToken, respond } from "@/lib/rsvp";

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
  const result = await respond(body?.token, body?.answer);
  return typeof result === "string" ? fail(result, result === "Enlace no válido." ? 404 : 400) : ok(result);
}
