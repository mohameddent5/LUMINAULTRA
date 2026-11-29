#!/bin/sh
# Static test build for GitHub Pages: no server, no database, no sign-in. Output in $1 (default /tmp/pages-build).
# Usage: sh script/build-pages.sh [outdir]   (repo name is the URL path, default /LUMINAULTRA/)
set -e
OUT=${1:-/tmp/pages-build}; BASE=${VITE_BASE:-/LUMINAULTRA/}
rm -rf "$OUT"
VITE_BASE=$BASE VITE_STATIC=1 npx vite build --outDir "$OUT" --emptyOutDir
rm -f "$OUT/sw.js"
sed -i 's#"start_url": *"/"#"start_url": "./"#; s#"scope": *"/"#"scope": "./"#; s#"src": *"/icons/#"src": "icons/#' "$OUT/manifest.webmanifest"
touch "$OUT/.nojekyll"
