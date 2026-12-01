# Ground-truth annotation protocol (M14)

Status: v1, single annotator (Mohamed). Labels are hand marks on photos,
transcribed by us into machine form. A second annotator and inter-annotator
agreement measurement are pending (Mohamed's call).

## What gets annotated

Per photo, any subset of:

| Mark | Color (as drawn) | Meaning |
|---|---|---|
| mesial border | blue | tooth's mesial outline point/line |
| distal border | black | tooth's distal outline point/line |
| zenith | yellow | gingival zenith (highest gum point of the tooth) |
| cervical | cyan | cervical line / cementoenamel junction area |
| gingival | orange | free gingival margin point |
| incisal | red | incisal edge point/line |
| decay | purple | suspected caries / decay region (confirmed by Mohamed, Nov 30) |
| unconfirmed | purple (gum-edge) | one gum-edge purple mark, meaning unconfirmed |

Protocol additions needed from Mohamed or a second annotator:
full tooth contours, FDI numbering per tooth, facial/dental midline,
smile arc reference points, appliance (bracket/wire) regions, restoration
regions. Until those exist, derived metrics treat them as unlabeled, never
as absent.

## Rules (binding)

1. Ground truth is only what a human annotator marked. Generated, predicted
   or model-suggested labels are never ground truth.
2. Labels are versioned. The frozen transcription used for regression
   testing lives outside git (private) with a recorded version/date.
   Any correction creates a NEW version; the old version is kept. Ground
   truth is never silently edited; every change is logged with date,
   annotator, photo, mark, old -> new, and reason.
3. Transcription tolerance: hand marks are points/short strokes, so
   transcribed coordinates carry +-10-30 px uncertainty (single annotator).
   Evaluation gates (14 px border hit window) are chosen with this in mind
   and must be stated next to every number they produce.
4. Splits are subject-level. Dev (19) and locked (13) are recorded in the
   private split file with subject-overlap notes; the locked set is never
   used to choose thresholds, weights, prompts, or postprocessing.
5. Inter-annotator agreement: when a second annotator exists, measure
   per-mark-type displacement statistics before merging; report both.
6. Photos and labels are consented but private: never committed to git,
   never attached to messages, never returned to anyone but Mohamed
   (and third-party photos never leave the evaluation environment at all).

## Known gaps (honest state)

- Single annotator only; agreement unknown.
- ex9 labels are 20-40 px off and ex9 is excluded from the border pass bar
  until re-annotated.
- Subject identities of several photos are unconfirmed (listed in
  open-items.md), which weakens the subject-level split guarantee.
- No contour-level annotations yet; border points only.

## Limitation: single annotator (decision recorded Nov 30)
Mohamed decided to skip a second annotator. All labels remain single-annotator hand marks (about +/-10 to 30 px). No inter-annotator agreement exists, so tolerances and pass bars are not backed by agreement data and every score is an agreement with ONE person's marks, not with a clinical ground truth. Do not describe any number as validated accuracy.

## Intra-rater pass (Dec 1, substitute for a second annotator)
Pick 5 to 8 labelled photos. Wait at least 3 days (the longer the better). Label them again in /annotate WITHOUT loading the first file (the first marks are never drawn). Then press "Compare with a first-pass file" and load the first export. The page prints median and 90th percentile point shift in px, share within the 14 px border tolerance, refusal disagreements and tooth outline IoU. Report it as intra-rater consistency, never as inter-annotator agreement. Photos whose points shift by more than the tolerance are candidates for adjudication by eye.
