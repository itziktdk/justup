import json, os, time, threading, urllib.request, urllib.parse, sys
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
EP = os.environ["AOAI_ENDPOINT"].rstrip("/")
DEPLOY = os.environ.get("AOAI_DEPLOYMENT", "gpt-4.1-mini")
CAP = int(os.environ.get("TENANT_DAILY_TOKEN_CAP", "300000"))
TENANT_ID = os.environ["AZURE_TENANT_ID"]; CLIENT_ID = os.environ["AZURE_CLIENT_ID"]
TOKFILE = os.environ["AZURE_FEDERATED_TOKEN_FILE"]
_tok = {"v": None, "exp": 0}; _lock = threading.Lock()
usage = {}  # tenant -> {"day":..., "prompt":..., "completion":..., "requests":...}
def token():
    with _lock:
        if _tok["v"] and time.time() < _tok["exp"] - 300: return _tok["v"]
        data = urllib.parse.urlencode({"client_id": CLIENT_ID, "scope": "https://cognitiveservices.azure.com/.default",
            "grant_type": "client_credentials", "client_assertion_type": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
            "client_assertion": open(TOKFILE).read().strip()}).encode()
        j = json.load(urllib.request.urlopen(urllib.request.Request(
            "https://login.microsoftonline.com/%s/oauth2/v2.0/token" % TENANT_ID, data=data), timeout=30))
        _tok["v"] = j["access_token"]; _tok["exp"] = time.time() + int(j.get("expires_in", 3600))
        return _tok["v"]
def tenant_of(h):
    t = h.headers.get("X-JustUp-Tenant")
    return t or h.client_address[0]
def account(t, p, c):
    d = time.strftime("%Y-%m-%d"); u = usage.setdefault(t, {"day": d, "prompt": 0, "completion": 0, "requests": 0})
    if u["day"] != d: u.update(day=d, prompt=0, completion=0, requests=0)
    u["prompt"] += p; u["completion"] += c; u["requests"] += 1
    print(json.dumps({"ts": time.time(), "tenant": t, "prompt": p, "completion": c, "day_total": u["prompt"] + u["completion"]}), flush=True)
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _send(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path.startswith("/healthz"): return self._send(200, {"ok": True})
        if self.path.startswith("/v1/models"): return self._send(200, {"object": "list", "data": [{"id": DEPLOY, "object": "model", "owned_by": "justup"}]})
        if self.path.startswith("/usage"): return self._send(200, usage)
        self._send(404, {"error": "not found"})
    def do_POST(self):
        if not self.path.startswith("/v1/chat/completions"): return self._send(404, {"error": "not found"})
        t = tenant_of(self); u = usage.get(t)
        if u and u["day"] == time.strftime("%Y-%m-%d") and u["prompt"] + u["completion"] >= CAP:
            return self._send(429, {"error": {"message": "JustUp tenant daily token cap reached", "type": "cap"}})
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        body["model"] = DEPLOY
        stream = bool(body.get("stream"))
        if stream: body.setdefault("stream_options", {})["include_usage"] = True
        req = urllib.request.Request(EP + "/openai/v1/chat/completions", data=json.dumps(body).encode(), method="POST",
            headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
        try:
            resp = urllib.request.urlopen(req, timeout=300)
        except urllib.error.HTTPError as e:
            b = e.read(); self.send_response(e.code); self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
            print(json.dumps({"tenant": t, "upstream_error": e.code}), flush=True); return
        if not stream:
            b = resp.read(); j = json.loads(b); us = j.get("usage") or {}
            account(t, us.get("prompt_tokens", 0), us.get("completion_tokens", 0))
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b)))
            self.end_headers(); self.wfile.write(b); return
        self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Cache-Control", "no-cache")
        self.send_header("Transfer-Encoding", "chunked"); self.end_headers()
        p = c = 0
        for line in resp:
            if line.startswith(b"data: {") and b'"usage"' in line:
                try:
                    us = json.loads(line[6:]).get("usage") or {}; p, c = us.get("prompt_tokens", p) or p, us.get("completion_tokens", c) or c
                except Exception: pass
            self.wfile.write(b"%x\r\n%s\r\n" % (len(line), line)); self.wfile.flush()
        self.wfile.write(b"0\r\n\r\n"); account(t, p, c)
ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
