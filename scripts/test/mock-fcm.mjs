// Fake Firebase for local tests: Google OAuth token exchange + FCM HTTP v1 messages:send.
// Every accepted message is appended to the log file (JSON lines). Tokens starting with "dead" answer 404
// UNREGISTERED (the app must drop them); a token starting with "slow" waits 2 s.
//   node scripts/test/mock-fcm.mjs <port> <log.jsonl>
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";

const [port, log] = [Number(process.argv[2] || 3996), process.argv[3] || "/tmp/fcm.jsonl"];
const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => { raw += c; });
  req.on("end", async () => {
    if (req.method === "POST" && req.url === "/token") {
      const form = new URLSearchParams(raw);
      const assertion = form.get("assertion") || "";
      const claims = JSON.parse(Buffer.from(assertion.split(".")[1] || "", "base64url").toString() || "{}");
      if (claims.scope !== "https://www.googleapis.com/auth/firebase.messaging") return send(res, 400, { error: "invalid_scope" });
      return send(res, 200, { access_token: "fake-fcm-access", expires_in: 3600 });
    }
    const m = req.url.match(/^\/v1\/projects\/([^/]+)\/messages:send$/);
    if (req.method === "POST" && m) {
      if (req.headers.authorization !== "Bearer fake-fcm-access") return send(res, 401, { error: { status: "UNAUTHENTICATED" } });
      const body = JSON.parse(raw || "{}");
      const token = body?.message?.token || "";
      if (token.startsWith("dead")) return send(res, 404, { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } });
      if (token.startsWith("slow")) await new Promise((r) => setTimeout(r, 2000));
      appendFileSync(log, `${JSON.stringify({ project: m[1], at: Date.now(), message: body.message })}\n`);
      return send(res, 200, { name: `projects/${m[1]}/messages/${Date.now()}` });
    }
    send(res, 404, { error: "not found" });
  });
}).listen(port, "127.0.0.1", () => console.log(`fake FCM on :${port}`));
