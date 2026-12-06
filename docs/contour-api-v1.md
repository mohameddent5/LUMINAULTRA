# Contour API, version 1.2.1

This is the seam between the app and whatever produces the contour. It is written down and versioned
because the thing behind it is temporary and the interface is not: today the Python chain answers it,
later a trained model answers it, and the app must not be able to tell which one replied. The chain is
a label factory. Its job is to produce trustworthy labels from his plates, and the endpoint is the
part that survives when the model replaces the chain's insides.

Two rules follow from that, and they are the whole design:

1. The response never says how the answer was made, except in `engine`, which names the engine and
   its version so a label set can be traced. Everything else is the measurement.
2. Nothing is left implicit. Every number carries its estimator and, where it is in millimetres, the
   calibration it came from. A quantity that was not measured is `null` with a reason, never `0`, and
   never absent.

## POST /api/v1/contour

Request, `application/json`:

```json
{
  "image": { "b64": "<base64>", "mime": "image/jpeg" },
  "calibration_hint": { "mm_per_px": 0.02612, "source": "labelled" },
  "options": { "arch": "upper", "return_curves": true }
}
```

`calibration_hint` is optional and is only ever the hint. The plate's own labelled calibration wins;
with no calibration anywhere, every millimetre field comes back `null` and the pixel fields carry the
answer, because a millimetre without a labelled source is not a measurement.

Response, `200`, `application/json`, schema in `shared/contour-api.v1.json`:

```json
{
  "api_version": "1.2.0",
  "request_id": "req_...",
  "engine": { "kind": "chain", "name": "final_inv", "version": "1.0.0", "commit": "765ad94" },
  "image": { "width": 1280, "height": 640 },
  "calibration": { "mm_per_px": 0.02612, "source": "labelled", "plate": "c4278a6f" },
  "role": "measure",
  "role_reason": "This photograph can be measured: the arch is readable and at least one tooth has its cervical margin and its incisal edge in the frame.",
  "refusals": [],
  "teeth": [
    {
      "id": "t1",
      "arch": "upper",
      "span_px": [260, 594],
      "width_px": 334,
      "width_mm": 8.66,
      "class": { "value": 1, "basis": "nearest paper apparent width", "paper_width_mm": 8.5 },
      "contour": [[260, 430], [261, 429], "..."],
      "margin": {
        "curve": [[260, 165.1], "..."],
        "columns": { "measured": 262, "mirrored": 20, "paper": 53 },
        "zenith_frac_from_distal": 0.375,
        "exponent": 1.0,
        "residual_px": 4.5,
        "source": "measured, then the partner across the midline scaled by the pair width ratio, then the paper scallop"
      },
      "height": {
        "primary_mm": 9.20,
        "primary_basis": "median of the per-column margin height over the columns that carry a measurement",
        "cross_check_mm": 9.76,
        "cross_check_basis": "width x paper height/width ratio, paper spread and contact error in quadrature",
        "spread_mm": 1.78,
        "diff_mm": -0.56,
        "flagged": false
      },
      "flags": []
    }
  ],
  "pairs": [
    {
      "teeth": ["t1", "t2"],
      "gap_mm": 0.76,
      "expected": "a near mirror pair should read a near mirror height",
      "verdict": "disagrees",
      "proposal": { "tooth": "t1", "delta_mm": 0.38, "direction": "increase", "basis": "split the gap evenly, the smaller tooth is the one the photograph shows short" }
    }
  ],
  "excluded": [{ "span_px": [319, 562], "reason": "merged span, a contact inside it is missing" }],
  "unmeasured": [{ "name": "specular height", "reason": "gloss covers 2 to 14 per cent of the columns" }],
  "notes": ["the top edge is the cervical margin, about a millimetre apical to the free gingival margin"]
}
```

## Role and refusals (1.1.0)

A photograph is either measurable, design-only, or unusable, and the response says which and why.
`role` is `measure`, `design` or `none`; `role_reason` is one sentence written for a dentist standing
with a phone, not for a log; `refusals` carries what is missing and what to do about it. A design-only
photograph is half the input, not an error: a smile design needs a retracted or lip-lifted frontal for
measurement and a smile photograph for design. When `role` is not `measure`, no margin is drawn, no
pair is compared, and the app says so plainly.

Unknown arch refuses. If the arch cannot be read, no margin is drawn, because a margin walked the wrong
way round on a view from below is a confident line in the gum.

## A crown height is refused, not flagged (1.2.1)

A crown height requires two things: measured margin columns, and enamel at the cervical third of the
tooth. When either is missing, `height.available` is false, every millimetre and pixel field is `null`,
and `height.refusal` carries what is missing and what to do. No number is printed with a flag beside it,
because a flagged number is still a number and it is read first.

Two reasons, kept distinct:

| reason | when | what it means |
|---|---|---|
| `material_at_margin` | the enamel mask calls less than 60% of the cervical third enamel | caries, old restorative material or heavy calculus covers the cervical third: the enamel run stops there, so what is left measures enamel and not a crown, and a height taken from it would be short |
| `no_margin_columns` | fewer than ten measured margin columns | the cervical margin is not in the picture as a reading |

The paper's shape is never used to fill the gap: when a height is refused, the width x ratio
cross-check is withheld with it, and the numbers are kept under the refusal's evidence rather than
printed. The threshold is the enamel mask's own verdict, reported as the fraction of the cervical third
it calls enamel, not a separate cut of ours.

## The ladder beyond the pair (1.2.0)

`ladder` carries the teeth outside the measured central pair. From each central's distal contact the
paper's ratio predicts where the next tooth's contact should be, and the same locator confirms or
refuses it locally rather than searching the frame. `ladder.available` is false with a `reason` when
there is no central pair or no readable arch.

Which rule does which job is part of the response, because it is the sentence that makes the choice
defensible rather than arbitrary:

- `ladder.locate_rule` — the perceived ratios (golden proportion), a photographic rule: it describes
  how widths appear in a two-dimensional projection, and it is what places a contact in a photograph.
- `ladder.size_rule` — the anatomical ratios (crown table): real mesiodistal width, and what the
  millimetre cross-check and the height ratio are read against.

Each `ladder.sides[].teeth[]` entry has one of four statuses, and they are deliberately distinct so a
dentist can tell them apart from the message alone:

| status | meaning | what the app shows |
|---|---|---|
| `confirmed` | a contact held up across search scales | a measured tooth: span, width, provenance, height, and the note that no margin is drawn yet |
| `present_but_unmeasured` | the tooth should be there, no contact held up | the reason and what to do about it |
| `not_in_frame` | the photograph ends before this tooth's contact | that the photograph is cropped, not that the search failed, and to shoot wider, canine to canine |
| `not_reached` | the walk stopped at the tooth before it | that the tooth is measured from the one before it, so there is no anchor for it here |

A recovered tooth carries `margin_drawn: false` and says why: the constrained margin fit the centrals
use has not been run outside them, and an unfinished margin is worse than none. `height` on a recovered
tooth is the contiguous enamel run over the recovered span, the same function the centrals use, and it
is a projected height, not a mesiodistal one.

`anatomical_cross_check` reports, for each confirmed contact, where the anatomical ratio would have
placed the same contact. It is a cross-check, not a second opinion to choose from.

## What the app may rely on

- `teeth[].contour` is a closed polygon in image pixels, first point repeated at the end.
- `teeth[].height.primary_mm` is the number to show. `cross_check_mm` and `spread_mm` are the
  independent check; when `abs(diff_mm) > spread_mm`, `flagged` is true and the tooth must be shown
  flagged. A flag is never corrected silently.
- `pairs[].proposal` is the point of the response, not decoration: a number without a proposed
  correction is half the product. When a pair disagrees, the app says so and shows the proposal.
- `margin.columns` must add up to the span width plus one, and the app may draw provenance from
  `margin.curve` plus the per-column source labels in `margin.columns` order if `return_curves` asked
  for them.
- `excluded` and `unmeasured` must be shown. A missing tooth is named, never dropped.
- `ladder.sides[].teeth[].status` is shown for every tooth the walk considered, including the refusals.
  A refusal is part of the result, not an absence of one.

## Errors

| Status | Body | When |
|---|---|---|
| 400 | `{error: "no_image"}` | no image or unreadable bytes |
| 422 | `{error: "nothing_measured", unmeasured: [...]}` | the image was readable and nothing could be measured |
| 503 | `{error: "engine_unavailable"}` | the engine behind the seam is down |

## Versioning

`api_version` is `MAJOR.MINOR.PATCH`. Additive fields are a MINOR bump and the app must ignore fields
it does not know. A field's meaning never changes inside a major version. Removing a field or changing
its meaning is a new path, `/api/v2/contour`, and v1 keeps answering until the app has moved.

The engine's own version is separate and lives in `engine.version`. Swapping the chain for a model is
not an API change: same request, same response, different `engine`.

## Training labels

The same response is the label record. A label set written from this API carries, per tooth, the
contour, the margin curve with its per-column provenance, the height with its estimator, and the pair
verdict with its proposal. The judgement is part of the label: a model trained only on the contour
learns to draw, and a model trained on the contour plus the pair verdict learns the thing he actually
wants, which is to be told that these two should match and by how much they do not.
