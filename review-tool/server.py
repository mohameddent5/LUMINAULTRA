#!/usr/bin/env python3
"""Read-only review page for the LuminaUltra mask queue.

Serves one HTML page plus JSON read from Neon. No writes, no auth, local only.

    python3 server.py --dsn-file /path/to/secret [--port 8765]

The DSN file may be a bare postgresql:// URI or a KEY="value" env block
containing DATABASE_URL. It is read once at startup and never logged.
"""
import argparse, decimal, json, os, re, sys, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
IMAGES = os.path.join(HERE, "images")
QUEUE_LIMIT = 250


def load_dsn(path):
    raw = open(path).read()
    m = re.search(r'DATABASE_URL\s*=\s*"([^"]+)"', raw)
    return m.group(1) if m else raw.strip()


def clean(row):
    """Decimal and date values are not JSON serialisable."""
    out = {}
    for k, v in dict(row).items():
        if isinstance(v, decimal.Decimal):
            out[k] = float(v)
        else:
            out[k] = v
    return out


def connect(dsn):
    import psycopg2
    return psycopg2.connect(dsn, connect_timeout=20, application_name="lumina-review-page")


def image_manifest():
    """frame_id -> (width, height) for images actually on disk."""
    out = {}
    if not os.path.isdir(IMAGES):
        return out
    try:
        from PIL import Image
    except ImportError:
        return out
    for fn in os.listdir(IMAGES):
        if not fn.lower().endswith((".jpg", ".jpeg", ".png")):
            continue
        try:
            with Image.open(os.path.join(IMAGES, fn)) as im:
                out[os.path.splitext(fn)[0]] = im.size
        except Exception:
            continue
    return out


class Handler(BaseHTTPRequestHandler):
    dsn = None
    manifest = {}

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def _send(self, code, body, ctype):
        if isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj), "application/json; charset=utf-8")

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        path = u.path
        try:
            if path in ("/", "/index.html"):
                return self._send(200, open(os.path.join(HERE, "index.html"), "rb").read(),
                                  "text/html; charset=utf-8")
            if path == "/api/queue":
                return self._json(self.queue())
            if path == "/api/frames":
                return self._json(self.frames())
            if path.startswith("/api/frame/"):
                return self._json(self.frame(urllib.parse.unquote(path[len("/api/frame/"):])))
            if path.startswith("/images/"):
                fn = os.path.basename(urllib.parse.unquote(path))
                full = os.path.join(IMAGES, fn)
                if os.path.isfile(full):
                    return self._send(200, open(full, "rb").read(), "image/jpeg")
                return self._send(404, "no image", "text/plain")
            return self._send(404, "not found", "text/plain")
        except Exception as e:
            sys.stderr.write("ERROR %s\n" % e)
            return self._json({"error": str(e)}, 500)

    def query(self, sql, params=None):
        import psycopg2.extras
        conn = connect(self.dsn)
        try:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(sql, params or ())
                return cur.fetchall()
        finally:
            conn.close()

    def queue(self):
        rows = self.query("""
            SELECT tooth_id, frame_id, slot, fdi_machine, confidence, detector_source,
                   box_w, box_h, overshoot_px, severity
            FROM v_review_queue LIMIT %s
        """, (QUEUE_LIMIT,))
        return [dict(clean(r), has_image=(str(r["frame_id"]) in self.manifest)) for r in rows]

    def frames(self):
        rows = self.query("""
            SELECT f.image_id AS frame_id, f.split,
                   (SELECT count(*) FROM teeth t WHERE t.frame_id=f.image_id) AS teeth
            FROM frames f ORDER BY f.image_id
        """)
        return [dict(clean(r), has_image=(str(r["frame_id"]) in self.manifest)) for r in rows]

    def frame(self, fid):
        meta = self.query("""
            SELECT image_id AS frame_id, subject_key, split, archive_path, published
            FROM frames WHERE image_id = %s
        """, (fid,))
        if not meta:
            return {"error": "no such frame"}
        teeth = self.query("""
            SELECT q.tooth_id, q.slot, q.fdi_machine, q.confidence, q.detector_source,
                   q.overshoot_px, q.severity, q.box_w, q.box_h,
                   t.polygon::text AS polygon,
                   t.box_x1, t.box_y1, t.box_x2, t.box_y2
            FROM v_review_queue q JOIN teeth t ON t.id = q.tooth_id
            WHERE q.frame_id = %s ORDER BY q.slot
        """, (fid,))
        dims = self.manifest.get(str(fid))
        out = dict(meta[0])
        out["width"], out["height"] = (dims if dims else (None, None))
        out["image_url"] = ("/images/%s.jpg" % fid) if dims else None
        out["teeth"] = []
        for t in teeth:
            d = dict(t)
            d["polygon"] = json.loads(d["polygon"])
            for k in ("confidence", "overshoot_px", "severity", "box_w", "box_h",
                      "box_x1", "box_y1", "box_x2", "box_y2"):
                if d.get(k) is not None:
                    d[k] = float(d[k])
            d["tooth_id"] = int(d["tooth_id"])
            out["teeth"].append(d)
        return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dsn-file", default=os.environ.get("NEON_DSN_FILE"))
    ap.add_argument("--port", type=int, default=8765)
    a = ap.parse_args()
    if not a.dsn_file:
        sys.exit("need --dsn-file or NEON_DSN_FILE")
    Handler.dsn = load_dsn(a.dsn_file)
    Handler.manifest = image_manifest()
    print("images on disk: %d frames %s" % (len(Handler.manifest), sorted(Handler.manifest)[:5]))
    print("serving http://127.0.0.1:%d/" % a.port)
    ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
