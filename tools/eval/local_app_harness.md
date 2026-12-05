# Running the real app locally with the finder's diagnosis exposed

The deployed app is the only faithful harness for finder numbers, but its finder runs in a web worker, so page
globals never reach it and nothing inside the worker is readable from the page. This harness fixes that and runs
the same app code locally.

## What is patched (branch luminultra/diag-relay, debug only, never deployed)

- `client/src/lib/samTeeth.ts` keeps the eval-only diagnosis it builds behind `__samDiag` in a module variable and
  exports `getDiag()`. The solidity floor reads `globalThis.__solFloor` (default 0.55, the shipped value).
- `client/src/lib/samWorker.ts` sets `__samDiag` in the worker when the cfg message carries `diag: 1`, and posts
  `diag` back with the result.
- `client/src/lib/samClient.ts` sends `diag` in the cfg when the page has `__samDiag = 1`, and copies the result's
  `perf` and `diag` onto `window.__samPerf` and `window.__samDiagOut`.

## Run it

```bash
cd /home/sandbox/lum && VITE_STATIC=1 npm run build      # static test build: no sign-in, no server
python3 /tmp/cdp/serve_iso.py &                          # serves dist/public on 8099 with COOP/COEP so wasm threads work
cd /tmp/cdp && SOL=0.50 timeout 90 node run2.mjs ex4     # one plate per call, ~40-70 s
```

`run2.mjs` sets `__samEP='wasm'` (headless has no webgpu, and the webgpu path is what makes the page fall back to the
main thread and hang), installs the canvas path hook, uploads the plate, and writes `/tmp/cdp/plates_<name>.json` with
`perf` (the worker's log, including the pool line, the row line and every hygiene drop) and `diag` (every distinct
mask with its box, area, luminance, redness and the gate that rejected it).

## Check the harness before trusting a number

The local build must reproduce the deployed app on the same plate. Measured on ex4: 25 candidates, 14 distinct,
11 tooth-shaped, 11 bright enough, 9 in the pool, row of 6, hygiene drops x54-130, five outlines. If any of those
differ from the deployed app, the build or the plate is wrong, not the finder.

## What it showed on ex4 (2026-12-05)

The narrow outer tooth has its own mask, x9-62 y72-170, area 2748, solidity 0.514, mean luma 176. At the shipped
solidity floor 0.55 it is rejected as sparse; at 0.50 it is rejected as dark, because lt = 177. A mask spanning that
tooth and its neighbour (x11-130, solidity 0.59) passes, and the hygiene step then drops the neighbour's own mask
(x54-130) as a duplicate. That is the missing border at truth 148 on this plate.
