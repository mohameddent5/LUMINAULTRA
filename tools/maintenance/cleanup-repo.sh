#!/usr/bin/env bash
# Repo cleanup. DRY RUN by default: prints what it would do. Pass --apply to do it.
# Safe to re-run. Never touches git history (see scrub-history.sh for that).
# Verified 2026-12-13: the root Python files (model, data, synth, gate, train, evaluate, export_onnx,
# run_synthetic_baseline, test_perception) form ONE connected stack and the root json/png files are read by
# gate.py, run_synthetic_baseline.py, make_selftest_fixture.py and the docs. They are NOT moved here.
# Moving them into ml/ is a separate task that must update those paths and README commands together.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
APPLY=0; SKIP_NPM=0
for a in "$@"; do [ "$a" = "--apply" ] && APPLY=1; [ "$a" = "--skip-npm" ] && SKIP_NPM=1; done
run() { if [ $APPLY = 1 ]; then echo "+ $*"; "$@"; else echo "[dry-run] $*"; fi; }

# 1. TS files at the root that are outside tsconfig "include" and imported by nothing: park them, don't delete.
run mkdir -p legacy
for f in pipeline.ts models.ts; do [ -f "$f" ] && run git mv "$f" "legacy/$f"; done

# 2. agent scratch history (patches + 10 near-identical panelRender copies). Archive outside git, drop from the tree.
if [ -d agent_work ]; then
  run tar czf "../agent_work-archive-$(date +%Y%m%d).tar.gz" agent_work
  run git rm -rq agent_work
fi

# 3. unused dependencies and the leftover Replit template package name
if [ $SKIP_NPM = 0 ]; then
  run npm uninstall framer-motion react-webcam @hookform/resolvers tailwindcss-animate @jridgewell/trace-mapping
  run npm pkg set name=luminaultra
fi

echo; [ $APPLY = 1 ] && echo "Done. Now run: npx tsc --noEmit && npm test" || echo "Dry run only. Re-run with --apply."
