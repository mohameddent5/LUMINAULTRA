"""The service behind the seam: one endpoint and one page, same origin.

Run:  python3 script/service.py [port]
The page is at /, the contract is POST /api/v1/contour (docs/contour-api-v1.md).
Nothing here touches the app's editor or its frozen build; this is a separate service that answers
the same request the model will answer later.
"""
import base64, io, json, os, sys, traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import contour_api

PAGE = open(os.path.join(HERE, "upload_page.html"), "rb").read()
SAMPLE_DIR = os.environ.get("LUMINA_SAMPLE_DIR")  # dev hook: /api/v1/sample?name=... only inside this dir
MAX_BYTES = 25 * 1024 * 1024

class Handler(BaseHTTPRequestHandler):
    server_version = "lumina-contour/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def _send(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, code, obj):
        self._send(code, json.dumps(obj).encode("utf-8"))

    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/", "/index.html"):
            return self._send(200, PAGE, "text/html; charset=utf-8")
        if u.path == "/api/v1/health":
            return self._json(200, {"ok": True, "engine": contour_api.engine()})
        if u.path == "/api/v1/sample":
            name = parse_qs(u.query).get("name", [""])[0]
            if not SAMPLE_DIR:
                return self._json(404, {"error": "no_sample_dir"})
            path = os.path.realpath(os.path.join(SAMPLE_DIR, os.path.basename(name)))
            if not path.startswith(os.path.realpath(SAMPLE_DIR)) or not os.path.exists(path):
                return self._json(404, {"error": "not_found"})
            if parse_qs(u.query).get("raw", [""])[0] == "1":
                with open(path, "rb") as fh:
                    body = fh.read()
                ctype = "image/png" if path.lower().endswith(".png") else "image/jpeg"
                return self._send(200, body, ctype)
            try:
                im = Image.open(path).convert("RGB")
                # a reference plate arrives with its own labelled calibration; an arbitrary upload does not
                mm, plate, src = None, None, None
                try:
                    from contact_finder import photo_for
                    import final_inv as FI
                    base = os.path.basename(path)
                    for pl in FI.G:
                        if photo_for(pl) == base:
                            mm = float(FI.G[pl]["mm_per_px_from_central"]); plate = pl; src = "labelled"; break
                    if mm is None:
                        for pl in ("c4278a6f", "ex5x", "ex6x", "3ec67f9a"):
                            if photo_for(pl) == base:
                                plate = pl
                                import json as _j
                                for row in _j.load(open("/tmp/final_inv.json")):
                                    if row["plate"] == pl: mm = row.get("mmpp"); break
                                src = "inferred"; break
                except Exception:
                    pass
                return self._json(200, contour_api.analyze(im, mmpp=mm, plate=plate, calib_source=src))
            except Exception:
                traceback.print_exc()
                return self._json(503, {"error": "engine_unavailable"})
        return self._json(404, {"error": "not_found"})

    def do_POST(self):
        if urlparse(self.path).path != "/api/v1/contour":
            return self._json(404, {"error": "not_found"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > MAX_BYTES:
            return self._json(400, {"error": "no_image"})
        raw = self.rfile.read(n)
        try:
            req = json.loads(raw.decode("utf-8"))
            b64 = req["image"]["b64"]
            data = base64.b64decode(b64, validate=False)
            im = Image.open(io.BytesIO(data)).convert("RGB")
        except Exception:
            return self._json(400, {"error": "no_image"})
        mm = None
        hint = (req.get("calibration_hint") or {}).get("mm_per_px")
        if isinstance(hint, (int, float)) and hint > 0 and (req.get("calibration_hint") or {}).get("source") == "labelled":
            mm = float(hint)
        try:
            out = contour_api.analyze(im, mmpp=mm, plate=None)
        except Exception:
            traceback.print_exc()
            return self._json(503, {"error": "engine_unavailable"})
        if not out["teeth"] and out["unmeasured"]:
            out["error"] = "nothing_measured"
            return self._json(422, out)
        return self._json(200, out)

def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", "8099"))
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("contour service on http://127.0.0.1:%d  (engine %s)" % (port, contour_api.engine()))
    srv.serve_forever()

if __name__ == "__main__":
    main()
