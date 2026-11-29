#!/bin/sh
# Static test build for GitHub Pages: no server, no database, no sign-in. Output in $1 (default /tmp/pages-build).
# Usage: sh script/build-pages.sh [outdir]   (repo name is the URL path, default /LUMINAULTRA/)
set -e
OUT=${1:-/tmp/pages-build}; BASE=${VITE_BASE:-/LUMINAULTRA/}
rm -rf "$OUT"
BUILD_ID=${BUILD_ID:-$(git rev-parse --short HEAD 2>/dev/null || echo dev)-$(date -u +%d%H%M)}; export BUILD_ID
VITE_BASE=$BASE VITE_STATIC=1 npx vite build --outDir "$OUT" --emptyOutDir
rm -f "$OUT/sw.js"
sed -i 's#"start_url": *"/"#"start_url": "./"#; s#"scope": *"/"#"scope": "./"#; s#"src": *"/icons/#"src": "icons/#' "$OUT/manifest.webmanifest"
touch "$OUT/.nojekyll"
printf '{"id":"%s"}' "$BUILD_ID" > "$OUT/build.json"
# Cross-origin isolation for multi-threaded wasm (GitHub Pages cannot send COOP/COEP headers): a small service worker adds them.
# COEP "credentialless" keeps the CDN-hosted face model and fonts loading. Browsers without it stay on one thread, nothing breaks.
cat > "$OUT/coi-sw.js" <<'JS'
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.cache === "only-if-cached" && r.mode !== "same-origin") return;
  e.respondWith(fetch(r).then((res) => {
    if (res.status === 0) return res;
    const h = new Headers(res.headers);
    h.set("Cross-Origin-Embedder-Policy", "credentialless");
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  }).catch(() => fetch(r)));
});
JS
python3 - "$OUT/index.html" "$BASE" <<'PY'
import sys
p, base = sys.argv[1], sys.argv[2]
s = open(p).read()
tag = '<script>if(!window.crossOriginIsolated&&"serviceWorker" in navigator&&window.isSecureContext&&!sessionStorage.getItem("coi")){sessionStorage.setItem("coi","1");navigator.serviceWorker.register("' + base + 'coi-sw.js").then(function(){return navigator.serviceWorker.ready}).then(function(){location.reload()}).catch(function(){})}</script>'
s = s.replace("<head>", "<head>" + tag, 1)
open(p, "w").write(s)
PY
