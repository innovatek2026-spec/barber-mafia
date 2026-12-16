// Fake Google OAuth token endpoint + Google Wallet REST API (walletobjects/v1) for local tests.
//   node scripts/test/mock-wallet.mjs <port> <public-key.pem> <issuerId>
// Checks what the real API checks that matters here: a JWT-bearer assertion signed by the service account's
// key with the wallet scope, a Bearer token on every call, ids under the issuer, objects pointing at an
// existing class, 409 on duplicate inserts, 404 on unknown ids. Test hooks: GET /__state, POST /__fail.
import { createServer } from "node:http";
import { createVerify } from "node:crypto";
import { readFileSync } from "node:fs";

const [port, keyFile, issuer] = [Number(process.argv[2] || 3997), process.argv[3], process.argv[4]];
const publicKey = readFileSync(keyFile, "utf8");
const TOKEN = "mock-wallet-access-token";
const classes = new Map();
const objects = new Map();
const calls = [];
const failures = []; // { method, match, status, times }

function verifyJwt(jwt) {
  const [h, p, s] = String(jwt).split(".");
  if (!h || !p || !s) return null;
  const ok = createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url"));
  return ok ? JSON.parse(Buffer.from(p, "base64url").toString("utf8")) : null;
}
const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
const err = (res, status, message) => send(res, status, { error: { code: status, message } });

createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, "http://x");
  const path = url.pathname;
  if (path === "/__state") return send(res, 200, { classes: [...classes.values()], objects: [...objects.values()], calls });
  if (path === "/__fail" && req.method === "POST") { const f = JSON.parse(raw); if (f.clear) failures.length = 0; else failures.push(f); return send(res, 200, { ok: true }); }
  if (path === "/token") {
    const form = new URLSearchParams(raw);
    const claims = verifyJwt(form.get("assertion"));
    calls.push({ method: "POST", path, ok: Boolean(claims) });
    if (form.get("grant_type") !== "urn:ietf:params:oauth:grant-type:jwt-bearer" || !claims) return send(res, 400, { error: "invalid_grant" });
    if (claims.scope !== "https://www.googleapis.com/auth/wallet_object.issuer") return send(res, 400, { error: "invalid_scope" });
    return send(res, 200, { access_token: TOKEN, expires_in: 3600, token_type: "Bearer" });
  }
  const m = path.match(/^\/walletobjects\/v1\/(loyaltyClass|loyaltyObject)(?:\/([^/]+))?(?:\/(addMessage))?$/);
  if (!m) return err(res, 404, "not found");
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return err(res, 401, "unauthenticated");
  const body = raw ? JSON.parse(raw) : {};
  const [, kind, rawId, extra] = m;
  const id = rawId ? decodeURIComponent(rawId) : body.id;
  calls.push({ method: req.method, kind, id, extra: extra || null, body });
  const fail = failures.find((f) => f.times > 0 && f.method === req.method && (!f.kind || f.kind === kind) && (!f.extra || f.extra === extra));
  if (fail) { fail.times -= 1; return err(res, fail.status, "simulated failure"); }
  if (!id || !String(id).startsWith(`${issuer}.`)) return err(res, 403, "id not under this issuer");
  const store = kind === "loyaltyClass" ? classes : objects;
  if (req.method === "POST" && !rawId) {
    if (store.has(id)) return err(res, 409, "already exists");
    if (kind === "loyaltyObject" && !classes.has(body.classId)) return err(res, 404, "class not found");
    store.set(id, body);
    return send(res, 200, body);
  }
  if (!store.has(id)) return err(res, 404, "not found");
  if (req.method === "GET") return send(res, 200, store.get(id));
  if (req.method === "PUT") { store.set(id, { ...body, id }); return send(res, 200, store.get(id)); }
  if (req.method === "PATCH") { store.set(id, { ...store.get(id), ...body, id }); return send(res, 200, store.get(id)); }
  if (req.method === "POST" && extra === "addMessage") {
    const current = store.get(id);
    current.messages = [...(current.messages || []), body.message];
    return send(res, 200, { resource: current });
  }
  return err(res, 405, "method");
}).listen(port, "127.0.0.1");
