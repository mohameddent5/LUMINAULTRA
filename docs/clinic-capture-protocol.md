# Clinic capture protocol (M12.1) and annotator kit (A3.3)

Purpose: produce the real-world evidence the audit says does not exist. It measures repeatability and reproducibility of this app's numbers. It does not establish accuracy or clinical validity (that needs a reference standard).

## Capture set (one session per subject, about 10 minutes)
- Subjects: at least 20, mixed face shapes, skin tones, lip thickness, some crowding, some with braces, some with missing or restored teeth. Written consent for research use. Photos stay private, never in git.
- Phones: 3 different phones (ideally 1 iPhone, 2 Android) held by the same person at 40 cm, lens at the mouth height, rear camera, no beauty mode, no HDR/portrait.
- Lighting: (L1) clinic ceiling light, (L2) window light, (L3) warm lamp. Same subject, same position.
- Pose: frontal (0 deg), then head turned about 10 deg left and right (use a marked floor or wall line).
- Smile: posed smile, natural, teeth showing. One extra relaxed (lips at rest) shot per phone. Retracted shots only if taken as a separate set.
- Scale: hold a ruler or the printed 50 mm reference card flat at the incisal plane in one extra shot per condition. Do not crop it from the analysed shot.
- Files: name `S01_phoneA_L1_yaw0.jpg` (subject, phone, light, yaw). Put them in one folder with the CSV below.
- Total: 20 subjects x 3 phones x 3 lights x 3 poses = 540 shots (can be halved by using 2 lights and 2 poses first).

## Analysis (one command each)
1. Run the app's eval hook on the folder (private harness `m12gate.mjs` pattern) and write `captures.csv` with columns `subject,condition,metric,value`, where condition is e.g. `phoneA_L1_yaw0`.
2. `node script/agreement-stats.mjs captures.csv` prints per metric: n, k, ICC(2,1), mean within-subject CV%, and Bland-Altman bias and 95% limits against the first condition.
3. Report all metrics, including failures. A metric is called reproducible only if ICC and limits meet the target agreed in advance by Mohamed (the base prompt targets: angles within 1.5 deg, ratios within 5%). Nothing is tuned on this data after looking at it; keep 30% of subjects as untouched locked data.

## Second annotator kit
- Give the second dentist the same photos (dev set only) and the legend in docs/annotation-protocol.md. They mark the same 6 landmark types in any image tool and send the marks, without seeing the first annotator's marks.
- Agreement: compute per-landmark pixel differences between annotators, report median and 95th percentile in units of central-tooth width, and the ICC of angles derived from each set. Disagreements above 0.1 central widths go to adjudication by a third reading. The first annotator's labels are not changed silently.

Status: tooling written and self-tested on synthetic data only. No real captures or second annotator exist yet.
