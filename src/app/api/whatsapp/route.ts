import { handleWebhook, validSignature, verifyTokenValue } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Meta's webhook check: GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=… → echo the challenge.
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = verifyTokenValue();
  if (token && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === token) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  }
  return new Response("Forbidden", { status: 403 });
}

// Incoming messages. Only accepted with a valid X-Hub-Signature-256 (WA_APP_SECRET); without the secret nothing is accepted.
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-hub-signature-256"))) return new Response("Invalid signature", { status: 401 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  try {
    await handleWebhook(payload);
  } catch (error) {
    // Answer 200 anyway so Meta doesn't retry forever; the error is in the logs.
    console.error("whatsapp webhook failed", error);
  }
  return new Response("OK", { status: 200 });
}
