# AGENT BRIEF: LuminaUltra, from "works on my photos" to "defensible"

Read this whole file before touching code. It is the result of a senior-level audit of the repo on 2026-12-13
(commit `4cf4da6`, 695 commits, 572 tracked files). Facts below were verified by running things, not assumed.

## 0. Who and what

- Owner: Mohamed Abushamia, a dentist (endodontics/composites) who builds software. He is the clinician and product owner; you are the engineer.
- Product: a browser-native smile analysis and Digital Smile Design (DSD) tool (React + TypeScript + Vite, Express/Postgres optional, ONNX models run in the browser).
- Owner's stated goals: the software draws the DSD itself like a real dentist would; numbers must not change with lighting, camera, camera angle, oral cavity status, tooth type or facial structure; it must cope with decay, missing teeth, brackets and tooth angulation; he wants it deployed to try himself.
- Design principle that is already in the code and must be kept: **refuse rather than guess.** A metric that cannot be supported is `null`/"n/a", never a plausible number. `INSUFFICIENT_VISUAL_EVIDENCE` is a valid output.

## 1. Ground rules (non-negotiable)

1. Never commit secrets, patient photos, label exports, or real `.env` files. `.gitignore` already blocks them; do not weaken it.
2. Before every commit: `npx tsc --noEmit && npm test` must pass (37 suites incl. `test:security`). Do not skip or delete a failing test to make it pass; fix the cause or ask.
3. Do not tune any threshold, constant or rule against the locked evaluation set (section 4). Tune on the dev split only.
4. No destructive git operations (history rewrite, force-push) unless the owner has explicitly said yes in this session. Section 3, step 1 lists the human-only steps.
5. New dependencies need a one-line justification in the commit body. Prefer none.
6. Commit subjects: imperative, under 72 characters. Put the story in the body.
7. Plan first for anything over ~200 lines changed: write the plan, wait for approval, then implement in stages. No blind rewrites.
8. Never claim something works without running it. Say what you ran and what it printed.
9. Report honestly. If a number is bad, say it is bad.

## 2. Verified state of the repo

| Area | Finding |
|---|---|
| Typecheck / tests | `tsc` clean; all 36 original suites pass |
| Server auth | scrypt + timingSafeEqual, httpOnly cookie, queries scoped by user id (good) |
| Server gaps | fixed on this branch, see section 3 |
| Leaked credential | a real Neon `DATABASE_URL` (role `neondb_owner`) is in history at commit `436007c` (`.env`) |
| Validation | network trained on synthetic renders only; thresholds tuned on ~7 of the owner's own photos; no held-out real set |
| `studio.tsx` | 2,531 lines; one `Studio()` component of ~1,340 lines, ~99 hook calls |
| `autoDesign.ts` | 1,248 lines, ~244 float literals, module-level mutable state (`curFit`, `rulerPxPerMm`, `lastRefusal`) |
| Flag-parked dead code | `ARCH_DRAW_VALIDATED=false` (autoDesign.ts), `CROWN_SILHOUETTE_ON=false` (designDraw.ts) |
| Debug switches in prod code | localStorage `dbgGpu`, `dbgNoFire`, `dbgSamFail` |
| Repo weight | `.git` 126 MB; ~61 MB of ONNX/wasm tracked with no LFS; two training-data zips (32 MB, 13.7 MB) in history |
| `agent_work/` | 236 files of scratch patches and 10 near-identical 2,000-line `panelRender` copies |
| Unused deps | framer-motion, react-webcam, @hookform/resolvers, tailwindcss-animate, @jridgewell/trace-mapping |
| Root Python | `model/data/synth/gate/train/evaluate/export_onnx/run_synthetic_baseline/test_perception` are ONE connected stack. Do not delete or move piecemeal. |
| CI | runs `tsc` and `npm test`; does not run `vite build`, no accuracy evaluation |

## 3. Work order

### P0: human-only (do NOT do these yourself; remind the owner)

1. **Rotate the Neon database password now.** The old password is public wherever this repo was public. Check that database for unexpected rows or users.
2. After rotating, scrub history (owner runs it): `tools/maintenance/scrub-history.sh <repo-url>` on a fresh mirror clone, then force-push and re-clone everywhere. Rewriting history does not un-leak the old password; rotation is what fixes it.

### P0: apply and verify this branch (agent)

This branch already contains, tested (`npm run test:security`, 14 checks):

- `server/security.ts`: fail-closed `SESSION_SECRET` (no public fallback; min 32 chars in production), dependency-free rate limiter, baseline security headers, 100 kB JSON limit everywhere with the 25 MB limit only on authenticated `PUT /api/data/:key`.
- `server/auth.ts`: login limited to 10/15 min per IP+username, register 5/hour per IP, registration closed after the first account unless `ALLOW_REGISTRATION=true`.
- `storage.countUsers()` in both storages.
- `.env.example` and `docs/DEPLOY.md` updated to match.
- `tools/maintenance/cleanup-repo.sh` (dry run by default; `--apply` to run): parks unreferenced `pipeline.ts`/`models.ts` in `legacy/`, archives and removes `agent_work/`, uninstalls the five unused deps, renames the package from `rest-express` to `luminaultra`.
- `tools/maintenance/scrub-history.sh` (human-run, see above).
- `.gitattributes.proposed` (Git LFS rules for `*.onnx *.wasm *.task`; rename to `.gitattributes` only after the owner agrees to LFS).
- `vercel.json` for the client-only test build (sends COOP/COEP headers; verified `vite build` succeeds, output ~105 MB).

Your tasks: run the full suite, run `cleanup-repo.sh` as a dry run, show the owner the output, then `--apply` only with a yes. Then `npm run build` and `sh script/build-pages.sh /tmp/pages` to confirm both build paths still work. Open items for this step: add `npm run build` and the static build to `.github/workflows/ci.yml`.

### P1: build a real validation set (this is the most important work)

Today "better" means "looks better on my examples". Fix that.

Dataset
- Target at least 100 real frontal smile photos from consenting patients or volunteers, de-identified (crop to the lower face if possible), stored OUTSIDE git (`/private/` is already ignored). Record consent and source in a private manifest.
- Cover the conditions the owner cares about: lighting (warm/cool/low/backlit), camera (at least 3 phones), angle (frontal, ±10°, ±20°), and teeth status (normal, decay, missing tooth, brackets, restorations, crowding, tooth angulation).

Annotation
- Two annotators (the owner plus one other dentist). Per photo: tooth boundaries for the six anterior teeth (polygons), midline, gingival zenith points, incisal edge points, and "not assessable" flags.
- Store as JSON next to a manifest; keep annotators separate so inter-rater agreement can be computed.

Splits
- Split by patient, never by photo: 60% dev, 20% val, 20% locked test. The locked test set is touched only to publish a release number. Write `docs/validation/PROTOCOL.md` stating this before looking at results.

Metrics (report with 95% bootstrap confidence intervals, and per stratum)
- Landmark error as a percentage of the central incisor width (lighting/camera independent).
- Tooth outline IoU.
- Refusal rate and, among refused photos, how many were genuinely unassessable (a good refusal is a feature).
- Stability: same patient, different lighting/camera/angle; report the spread of each DSD metric (the owner's "numbers must not shift" requirement).
- Inter-rater agreement (ICC / Bland-Altman) so the model is judged against human disagreement, not against one person.

Harness
- Reuse `evaluate.py`, `shared/benchmark-selftest.*` and `script/agreement-stats.mjs`. Add `script/eval-real.ts` that loads the private manifest, runs the browser pipeline headless via `vite.eval.config.ts`, and writes `docs/validation/results-<date>.md`. No photo or label ever enters git.
- CI cannot see private data; run the harness locally and commit only the aggregate numbers.

Acceptance: a results file with the metrics above, per stratum, on dev/val; one locked-test run recorded; README states the honest numbers and "not validated for clinical use" until they are good enough.

### P1: safe deployment

- Fast test path (no accounts): Vercel using `vercel.json`. Camera needs HTTPS (Vercel provides it). Cases stay in the browser. Not for patient records.
- Full path (accounts + sync): needs a host that runs Node (Render/Railway/Fly) and a NEW Postgres. See `docs/DEPLOY.md`. Required env: `DATABASE_URL`, `SESSION_SECRET` (32+ chars), `NODE_ENV=production`.
- Add a Content-Security-Policy as a separate, browser-tested step (wasm, workers, blob URLs and CDN model hosts make a wrong CSP break the app silently). Start in `Content-Security-Policy-Report-Only`.
- Encrypt patient data at rest at the database level and write down the retention policy. Patient data in `localStorage` (`careJourney.ts`, `ContourEditor.tsx`) is unencrypted; either encrypt it with a user passphrase or stop persisting identifiers there.
- If real patients are involved, check Egypt's personal-data-protection requirements with a lawyer. This is not legal advice.

### P2: code health (only after P1 data exists, so refactors can be verified against numbers)

1. Split `Studio()` in `client/src/pages/studio.tsx` into step components (patient, photo, design, report) and custom hooks. Behaviour-preserving; the 37 suites plus the eval harness are the safety net. One PR per step.
2. Remove module-level mutable state in `autoDesign.ts` / `samTeeth.ts`: pass a context object in. Add a test that two interleaved analyses do not influence each other.
3. Move the ~244 magic numbers in `autoDesign.ts` into one named, documented config object with the source (paper or measurement) for each value.
4. Delete flag-parked dead code (`ARCH_DRAW_VALIDATED`, `CROWN_SILHOUETTE_ON`) or finish and validate it; do not leave it half-on.
5. Remove the `dbg*` localStorage switches from production builds (gate on `import.meta.env.DEV`).
6. Replace the 24 `any`/`as any` in client/server/shared with real types.

### P3: structure and weights

- Move the Python ML stack into `ml/` in one commit, updating every path in `gate.py`, `run_synthetic_baseline.py`, `script/make_selftest_fixture.py`, the README and docs together. Verify with `python run_synthetic_baseline.py` before and after.
- Move model binaries to Git LFS (owner agrees first; then `git lfs migrate import --include="*.onnx,*.wasm,*.task"` on a fresh clone) or to release assets with a hash-pinned download step. Keep `test:models` / `test:modelhash`.
- Rewrite the README opening (remove the stray "25 mgb" note; add what it is, quick start, and the limits).
- Confirm the licence and provenance of the training-data zips (`teethfrontview_*`) before anything public.

### P4: the product vision (only on top of a validated base)

- The `dentalkb` Python package (anatomy knowledge, gingival zenith high-low-high scoring, Kendall-style shape model) and the rule engine that draws the DSD like a dentist: port rules into TypeScript behind confidence tiers, each rule citing its source, each tested against the dev split, each able to refuse.
- Extend robustness to decay, missing teeth, brackets and angulation, measured by the stratified metrics in P1, not by eyeballing.

## 4. Definition of done for v1.1

- [ ] Neon password rotated; history scrubbed; no secret in any commit.
- [ ] Hardening branch merged; CI also runs the production build and static build.
- [ ] Real-photo validation set exists, protocol written, locked test used once; aggregate results in `docs/validation/`.
- [ ] README states real accuracy numbers and the "not for clinical decisions" scope.
- [ ] `studio.tsx` under ~600 lines per file; no module-level mutable analysis state; no dead flag code.
- [ ] Deployed (test build on Vercel; full build on a Node host with a new Postgres).

## 5. Commands

```
npm ci
npx tsc --noEmit
npm test                      # 37 suites
npm run test:security         # 14 server hardening checks
bash tools/maintenance/cleanup-repo.sh            # dry run
bash tools/maintenance/cleanup-repo.sh --apply    # after the owner says yes
sh script/build-pages.sh /tmp/pages               # static test build
VITE_BASE=/ VITE_STATIC=1 npx vite build --outDir /tmp/dist-static --emptyOutDir   # what vercel.json runs
```

## 6. What this audit did not check

The app was never opened in a browser, model accuracy was not measured, and not every one of the 77k lines was read. Treat the findings as a map, not a proof of absence.
