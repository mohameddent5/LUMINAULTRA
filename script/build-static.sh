#!/bin/sh
# Build the static app that the test harness serves, and stamp it with the commit it came from.
#
# Why the stamp exists: a run against a stale directory looks exactly like a run against the current code, and one night was
# spent measuring the frozen Pages build. Every run now asserts the served stamp equals the commit just built.
# Usage: sh script/build-static.sh   (from the repo root; outDir is resolved from the vite root, which is client/)
set -e
BUILD_ID=${BUILD_ID:-$(git rev-parse --short HEAD 2>/dev/null || echo dev)}
export BUILD_ID
VITE_STATIC=1 npx vite build --outDir dist-static --emptyOutDir
printf '{"id":"%s"}' "$BUILD_ID" > client/dist-static/build.json
echo "client/dist-static built with build id $BUILD_ID"
