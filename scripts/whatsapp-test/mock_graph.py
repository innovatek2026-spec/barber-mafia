# Mock Meta Graph API: records every POST /v21.0/<id>/messages to sent.jsonl.
import json, http.server, sys
OUT = sys.argv[2] if len(sys.argv) > 2 else "sent.jsonl"
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0)); body = json.loads(self.rfile.read(n))
        with open(OUT, "a") as f: f.write(json.dumps({"path": self.path, "auth": self.headers.get("Authorization"), "body": body}, ensure_ascii=False) + "\n")
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(b'{"messaging_product":"whatsapp","messages":[{"id":"wamid.mock"}]}')
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
