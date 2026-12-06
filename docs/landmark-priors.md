# Landmark priors, bounds and the headline metric

Encoded 6 December 2026 from the literature review (`tooth_landmark_priors.csv`, 67 rows,
20 sources) and its clamp verdicts (`clamp_verdicts.csv`, 40 rows). Standing rule from the
user: work from the papers, and record the citation next to every clinical rule. Where the
papers disagree, use the wide bound and say so.

Code:

| file | what it holds |
|---|---|
| `client/src/lib/detectionPriors.data.ts` | the 67 prior rows, generated from the CSV |
| `client/src/lib/clampVerdicts.data.ts` | the 40 clamp verdicts, generated from the CSV |
| `client/src/lib/detectionPriors.ts` | the bounds layer: clamps, the one consistency check, the caveats |
| `client/src/lib/landmarkScore.ts` | the scalar metric (mean landmark error) |
| `client/src/lib/clinicalSequence.ts` | the clinical order of a case |
| `script/test-landmarkpriors.ts` | 43 checks, `npm run test:priors` |

## 1. What a prior is allowed to do

Norms are clamps and bounds, never targets. A prior answers one question: is this value
possible in a real mouth? It never pulls a measurement toward an average and never turns a
normal tooth into a wrong one.

- **Hard clamp**: only where anatomy forbids the value. Pulls the value into the possible
  range and reports that it did.
- **Soft prior**: reports the value as outside the usual range and changes nothing.
- **Score band**: belongs to a score, not a detector. Never clamps.
- **Not evaluable from a photo**: returns `usable: false` so nothing downstream quotes it.
- **Refused**: golden proportion and golden percentage. Not supported in natural dentition.

## 2. The one anatomical hard clamp

Clinical crown height / anatomical crown height must be **0.70-0.99**. A healthy free
gingival margin cannot sit apical to the CEJ, so a ratio outside that range means one of the
two landmarks is wrong. It is a cross-landmark consistency check (`cchAchRatio()`), not a
bound on either landmark alone, and it flags the case instead of correcting it.

Abdulkarim HH et al. Digital analysis of dentogingival factors influencing the gingival
margin position. J Esthet Restor Dent 2025;37(6):1474-1482.
https://pmc.ncbi.nlm.nih.gov/articles/PMC12087947/

## 3. Bounds that are wide on purpose

| landmark | bound | why |
|---|---|---|
| zenith position, central | -0.3 to 2.5 mm | study means 0.41-1.10, single-tooth max 2.5, 96% distal (Chu 2009, Ke 2018, Pankhem 2020, Zagar 2010, pooled Martins 2025) |
| zenith position, lateral | -0.3 to 1.8 mm | 84% distal / 14% coincident (Martins 2025) |
| zenith position, canine | -0.6 to 1.2 mm, no distal requirement | 43% distal / 44% coincident / 5% mesial pooled; Chu 97.5% coincident vs Zagar 60% distal |
| width/height, central | 0.65-1.05 | natural 0.86-0.92, anatomic unworn 0.78, worn 0.87 (Gallucci 2003); anything tighter rejects normal and worn teeth |
| width/height, lateral, canine | 0.60-1.00 | same source |
| clinical crown height, central | 7.4-11.9 mm | 9.67 SD 1.09, 252 teeth (Abdulkarim 2025) |
| crown tip angle | soft, -3 to 13 / 1 to 17 / 3 to 19 deg | Andrews 5 / 9 / 11 deg with several degrees of individual variation |

Soft prior only, no clamp: premolar zenith position and level, premolar crown heights,
papilla height, crown tip angle, contact area.
No clamp at all: canine zenith level (sources flip sign), incisal display and the E-sound
(needs lip landmarks), labial tangent (profile view; we work frontal).

## 4. Where the papers disagree

1. **Central zenith displacement spans 0.41 to 1.1 mm** (2.7x) across four studies. The
   bound is the full -0.3 to 2.5 mm rather than one study's mean.
2. **Canine zenith**: Chu 97.5% coincident vs Zagar 60% distal; pooled 43/44/5. No distal
   requirement is enforced.
3. **Canine level**: textbook "level or slightly apical" vs Ke 2018 +0.68 mm coronal
   (SD 0.91). Sign flips between cases, so no clamp.
4. **Lateral level**: 0.5 to 1.0 mm coronal across studies, range up to 2.0 mm. Wide bound.
5. **Natural vs ideal width/height**: natural 0.86-0.92, pleasing-smile ideal 0.78-0.82
   (Bukhary 2012). Kept as two separate constants; the ideal is never a detection prior.
6. **Golden proportion** is not supported in natural smiles; RED around 70% (62-80%) is what
   is preferred (Ward 2001). Golden is refused in code.

## 5. Photo limits, stated wherever these numbers surface

- On a photograph the visible cervical landmark is the **free gingival margin**, not the CEJ.
  Roughly **1.3-1.8 mm** of anatomical crown sits under the margin and is invisible, so any
  cervical or CEJ value from a photo is an estimate (Abdulkarim 2025).
- The **zenith** is the most apical point of the free gingival margin (Martins 2025), not the
  cyan cervical line in the user's marks. Nothing is wired to cyan for the zenith.
- Contact-point-to-bone distance, biologic width, emergence profile and root convexity are
  not evaluable from a frontal photo.

## 6. Calibration and the headline metric

Convention, as asked: a known-size object in the frame, or a known tooth width; ratios only
when neither is available. No invented scale.

`scoreLandmarks()` returns one scalar, mean landmark error against the **2 mm** clinically
acceptable benchmark used across dental AI landmark work (state of the art: 65% of landmarks
within 1 mm, 81% within 2 mm). Without a scale it returns `meanErrorMm: null`, verdict
`no_scale`, and reports pixels plus error as a fraction of crown width. It never prints an
mm number it cannot support.

Open: which reference the user wants for the scale. Until he answers, plate scoring reports
pixels and the crown-width ratio.

## 7. Two truth sets, and the zero-moves finding

The user's marks are the annotation set and are never edited. `tools/eval/correct_truth.py`
writes a second, literature-corrected set beside them and logs every move (landmark, paper,
distance).

Run on the 9 verified plates: **0 moves, 9 ungrounded rows**. That is the correct result,
not an unfinished step. The plate truth is contact edges, and no paper bounds where a contact
edge sits: a contact edge is set by the neighbouring teeth, not by a norm. There is nothing
for the papers to disagree with.

The paper-grounded checks that can move a mark are the dimensionless ones:

- per-tooth width/height against 0.65-1.05 (central) and 0.60-1.00 (lateral, canine);
- zenith position as a fraction of crown width, about 13% of crown width on a central and 6%
  on a lateral (the papers report millimetres from the midline; the fraction is derived).

Both need a per-tooth incisal y and a per-tooth zenith apex read from the marks.

### Measured, 6 Dec: the cyan line cannot define a tooth border

The extraction works (per-tooth cyan arcs with their apex), and the width/height check
immediately rejected the plates whose borders had been taken from cyan arc endpoints. On
b7a0720e, W/H from those spans is 0.25, 0.32, 0.63, 0.82, 0.87, 0.58, 0.28, 0.31 against a
natural 0.86-0.92. Only the two centrals land inside, and they are the two widest spans.

The cause is geometric, not a bad mark: the cyan arc traces the **cervical** width, which is
narrower than the mesiodistal width at the contact. So a cyan arc endpoint is not a contact
edge, and a truth set built from arc endpoints is systematically too narrow. Two plates
(b7a0720e, dfde17fe) were built that way and are demoted to needs-re-read; they also turn out
to be the same photograph (mean absolute pixel difference 1.9/255, 0.2% of pixels differ).
23d3965c gives 12 upper arcs against 14 recorded teeth and is demoted for the same reason.

Verified plate count: 6 (c4278a6f, 36e79a73, 3ec67f9a, e1618ec4, aff43226, ec39b78c), all
built from the blue/black stroke pairs, which are contact edges.

## 8. Clinical order

`clinicalSequence.ts` holds the nine-step clinical workflow from the DSD Domain Guide for
Developers, section 1, with the app's covered steps marked (1-5). The order inside step 3
follows the guide's own sections: facial reference lines (3.1), lip and smile (3.2), photo set
(4.1), calibration (4.2), phonetics (4.3), then proportions (7.2). The app's four screens
(Patient, Photo, Design, Share) are a capture order, not a clinical one; anything the app
reports is emitted in clinical order.
