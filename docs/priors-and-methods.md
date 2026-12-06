# Literature priors and methods for the landmark-first engine

Soft priors only. They shape which candidates are believable; they never override pixels, and
they are never shown as a target the patient "should" match. All are population averages with
large spread, and several are ethnicity dependent. Evidence level is stated for each.

## Tooth width priors (frontal view, apparent width)
- Apparent widths in natural dentition, digital photographs: central incisor about 22%, lateral about 15%, canine about 13% of the six-tooth width (per side pair summed to 100%). Golden proportion (62% steps) held in only 14 to 25% of subjects, RED proportion was not constant and rose distally. Cross-sectional photo study, no ethnic adjustment. https://pmc.ncbi.nlm.nih.gov/articles/PMC2813089/
- Width to height ratio on 2304 teeth of 384 subjects (casts and photos): central 92.4%, lateral 87.2%, canine 89.8%; men and women differ significantly, and lateral width could not be predicted from central width in women. Cross-sectional, one population. https://www.nature.com/articles/s41598-018-36770-w
- A narrative review states that ideal proportions are only partly found in natural dentition and vary with population. https://www.mdpi.com/2304-6767/12/1/3 (title "Maxillary Anterior Teeth Dimensions and Relative Width Proportions", narrative review, low evidence level)
Use in the engine: a candidate row whose width pattern is far from these (for example one tooth over 40% of the row) is flagged as likely merged or fragmented, not corrected.

## Gingival zenith priors
- The zenith of the central incisor and canine sits slightly distal to the tooth long axis, and the lateral incisor zenith is typically at or slightly below the line joining central and canine zeniths. Several cast and photo studies (J Esthet Restor Dent 2009; J Periodontol 2008). The exact millimetre values were not read in full here, so none are used as numbers yet.

## Methods for few labels
- SegmentAnyTooth (YOLO11 plus HQ-SAM on 5000 intraoral photos, open): https://pmc.ncbi.nlm.nih.gov/articles/PMC11993027/ . Needs retracted intraoral views, not smile photos.
- Per-tooth detection from unretracted smile photographs: https://pmc.ncbi.nlm.nih.gov/articles/PMC13689640/ . The task closest to ours. Licensing of weights not checked yet.
- IOSSAM, label-efficient prompt-driven tooth segmentation with SAM (MICCAI 2024): https://papers.miccai.org/miccai-2024/paper/2519_paper.pdf . Idea reused: prompts from a cheap detector into SAM, which is what the engine already does zero-shot.
Open: none of these is validated on our photos. Any model fit on his labeled photos stays leave-one-photo-out, and scores on his third-party photos stay evaluation only.

## Verified literature values added 2026-11-27 (fetched, not recalled)

| Rule | Value | Source (URL fetched) | Level |
|---|---|---|---|
| Gingival zenith (GZ) of maxillary central incisor sits distal to the tooth long axis | all 20 patients' centrals distal; mean 1 mm (about 0.11 of a typical 8.6 mm central width), 240 sites, 20 healthy adults, calipers on casts | Chu et al, J Esthet Restor Dent 2009, PMID 19368601: https://pubmed.ncbi.nlm.nih.gov/19368601/ ; summary on https://www.drstephenchu.com/dr-stephen-chu-literature-research-articles/gingival-zenith-positions-and-levels-of-the-maxillary-anterior-dentition-8zrez | study, n=20 |
| GZ distal / on axis / mesial share | centrals 96% / 3% / 1%; laterals 84% / 14% / 1%; canines 43% / 44% / 5%; lateral GZ level with the central-canine line in 82% | Martins et al, J Prosthet Dent 2024 meta-analysis, DOI 10.1016/j.prosdent.2024.03.031: https://www.thejpd.org/article/S0022-3913(24)00225-7/abstract (authors rate evidence certainty very low) | meta-analysis, very low certainty |
| Upper central width/length ratio | mean 80 to 85% across populations; males 8.63 x 10.17 mm, females 8.32 x 9.36 mm | Abad Coronel et al, review of 19 studies, 2025: https://www.genesispub.org/jomdr/anthropometry-of-the-upper-central-incisor-a-review-of-the-literature | review |
| Preferred W/L of central | 78% preferred by dentists surveyed (shipped value 77.5%) | Proportional Smile Design, Dent Clin North Am: https://www.dental.theclinics.com/article/S0011-8532(15)00018-X/abstract | survey |

### Where his photos disagree with the literature (zenith)
His hand-placed zenith dots sit at the tooth centre: median offset 0.03 (ex26, n=7, sd 0.16) and 0.00 (ex27, n=7, sd 0.05) of tooth width toward distal, plus the earlier set (median 0.00, sd 0.18, n about 29). Literature says centrals are distal by about 0.11 of width. Differences in method: his dots are drawn on photos by eye (about +-5% of width), the paper measured casts with calipers.
DECISION (relayed by the main agent as Mohamed's instruction, Telegram 26050818, "papers know better than me"; I did not read the original message myself): the design follows the literature for the zenith, not a blend. Central zenith 1 mm distal = 0.116 of a typical 8.6 mm central width. Lateral zenith 0.4 mm distal (Chu 2009, mean; fetched from https://www.saaad.co.za/images/Stories/Downloads/Articles/Chu_et_al.pdf) = about 0.06 of lateral width (lateral width = 0.75 x 8.6 = 6.45 mm by the RED step). Canine: 97.5% centralized along the long axis (same paper), so centre. Lateral gingival level is about 1 mm more coronal than the line joining central and canine zeniths (same paper). His own measured offsets (about 0.00 to 0.03 of width, n=14 on ex26/ex27, sd 0.05 to 0.16, earlier set about 0.00) are kept here as a recorded disagreement: his dots are by eye on photos, about +-5% of width, so a 0.06 to 0.12 shift is only 1 to 2 label widths. Not deleted.

## The size floor is not located (measured 2026-12-06)

173 px is not the contact finder's floor. It is the narrowest tooth of any class the chain has
ever measured, and that tooth is a lateral on 3ec67f9a. Both centrals the chain has ever
measured are 326 px and 334 px (c4278a6f, ex5x, ex6x).

What was measured instead: downscaling the two central plates (c4278a6f, ex5x) and re-running
the finder puts all three contacts within 14 px of their full-scale positions at every scale
down to 0.40, which is a tooth width of 131 px, and still 2 or 3 of 3 at 0.20 (66 px). So on
plate-quality images the finder's floor is below 131 px. On a phone photograph with 168 px
centrals (image-e8bf96e4) it finds no contact at all. Downscaling a plate is not the same test
as a photograph at that magnification: the plate keeps its optics, lighting and no compression,
so 131 px bounds the floor from above and does not set it.

The honest statement: the floor is somewhere between 170 and 326 px and is unknown, because
the chain fails on real photographs before it reaches the size question. 173 px must not be
quoted as a floor, and the coach's size check carries it only as a named placeholder.

## What separates a plate from a phone photograph (measured 2026-12-06)

Size does not. On the plates the contact finder holds its three contacts within 14 px of their
full-scale positions down to a 131 px tooth, and on a phone photograph with 168 px centrals it
finds nothing. So the discriminator was measured instead of guessed: the same image properties
over the tooth region, on three central plates and on four of his own photographs, with the
plates downscaled to a 164-166 px tooth so the comparison is at matched magnification and the
properties are computed on the brightest 40 percent of pixels (enamel) so lip and shadow do not
dominate.

| image | tooth px | local contrast (11 px) | gradient rms / sd | laplacian / sd | snr | specular fraction |
| c4278a6f at half | 166 | 5.90 | 0.287 | 0.119 | 44 | 0.058 |
| ex5x at half | 164 | 5.91 | 0.259 | 0.116 | 40 | 0.060 |
| ex6x at half | 166 | 5.90 | 0.292 | 0.122 | 43 | 0.058 |
| image-e8bf96e4 | 168 | 2.83 | 0.113 | 0.078 | 30 | 0.000 |
| image-c8ec4373 | - | 3.44 | 0.070 | 0.055 | 49 | 0.001 |
| image-9afee1fd | - | 3.23 | 0.104 | 0.079 | 38 | 0.002 |
| image-d3384b8b | - | 4.75 | 0.053 | 0.049 | 47 | 0.0002 |

What separates: edge structure on the enamel. Local contrast is 5.90 on all three plates and
2.83 to 4.75 on the photographs; gradient energy over contrast is 0.26 to 0.29 against 0.05 to
0.11. What does not: size (controlled for), noise and signal-to-noise (30 to 49 on both sides),
jpeg blockiness (0.9 to 1.8 on both), and specular saturation, which points the other way: the
plates carry 5.8 percent specular pixels and still measure, while his photographs carry
essentially none. So flash hot spots are not what stops his photographs, and neither is distance.
They are soft and flat at the pixel level, which is what a phone camera at arm's length does.

Sample: three plates are one mouth and four photographs are one mouth, so this is a candidate
threshold and not a rule. A cut at local contrast 5.0 sits 5 percent above the best photograph
and 15 percent below the worst plate; it needs a second mouth on each side before it is trusted,
and it must be expressed as a percentile of the plate's own photometry rather than as this
absolute number.

## Two frames, not one (architecture)

A face landmark model needs a whole face in the frame, and a measuring frame cannot have one:
MediaPipe Face Mesh (Apache 2.0, licence checked for commercial use) finds 478 landmarks on
image-d3384b8b.jpg and returns nothing on the three closest photographs at any detection
confidence down to 0.15, because those frames hold only the mouth. So the product is two frames.
The wide frame carries localisation: the face mesh gives the inner lip contour, and the tooth row
is searched only inside it, which also means skin and lip cannot be read as enamel. The close
frame is positioned relative to that lip contour rather than found from scratch, and the two are
registered on the inner lip. A photograph that can only design is half the input, not an error.

### Saliva: not tested

No claim is made about saliva. The only fraction measurable in a tooth box is a pink fraction, and
on his photographs that fraction is lip inside the box, not saliva. An untested guess written
down becomes a fact by next week, so it stays out.

### Mouth localisation on his frames: both routes measured and neither works (2026-12-06)

Hand-built band finding. The photometric band is a whole-row statistic: it takes the median over
the full width of each row and keeps the rows that are bright and not red. On a close-up plate the
teeth fill the row and the band is the teeth. On a portrait the teeth are a minority of every row
they occupy, so no tooth row qualifies, and the bands that do qualify are the forehead, the chin
and the beard. Measured candidate bands on image-d3384b8b: rows 0-358 (forehead), 604-726 (lower
lip), 738-877 (chin and beard), 468-570 (upper lip and nose). The teeth, at rows 550-760, are in
no candidate at all. Replacing the whole-row median with the median over each row's brightest
quarter keeps the plates where they were (c4278a6f 111-492 against 192-490, ex5x 64-438 against
76-416) and still does not find the mouth on any of the four photographs.

Landmark model. MediaPipe Face Detection (model_selection 1, confidence 0.3) returns no face box
on any of the four photographs, including the one Face Mesh sees. Face Mesh returns 478 landmarks
on image-d3384b8b, and on that frame the inner lip contour is 378 by 32 px at rows 703-749: about
100 px below the teeth, and shaped like a closed mouth rather than an open aperture. Masking the
frame to that contour removes the teeth entirely and the finder returns no contact. So the contour
can exclude skin and lip, and it cannot register or bound an open mouth.

Consequence for the capture spec, not for the code: localisation on a phone photograph is not
solved by either route at this quality. If registration needs a wide frame with the lips apart and
no teeth filling the aperture, that belongs in the spec as a requirement, since the spec is where
being demanding costs nothing.

## What his hand can and cannot supply (2026-12-06)

His annotations supply contacts and widths, and never heights. Measured on the same tooth in two frames:
78.5 px wide with a 73.5 px height in image-5a6a0b05, and 78.0 px wide with a 51.0 px height in
image-de2975e7. Widths agree to 0.6 percent; heights disagree by 44 percent, because his incisal line
is drawn at the incisal edge in one frame and above it in another. Within a single frame his two
centrals agree to 0.003 in height over width, so the disagreement is between frames and not his
steadiness of hand.

The consequence, and it should be said plainly before anyone quotes a height to a patient: every crown
height this system reports rests on the papers plus our own estimator, and on nothing of his hand. His
hand gives the contacts, which place the ladder, and the widths, which repeat to about one percent.

## The midline is not a symmetry search (2026-12-06)

The dental midline is the contact between the two central incisors carried along the arch axis, as the
papers define it. It is not the axis of symmetry of anything. Measured, the symmetry axis with the smile's
cant allowed is 2 px from the truth on the plate and 244, 307, 81 and 578 px from the implied axis on his
four native frames, so it is retired on his frames rather than tuned: the band carries lip, cheek and beard,
and the axis of symmetry of the band is the face's, not the teeth'. `shadow.midline_tilted` stays for the
plate and for any frame where the crowns dominate the band, and it is not used to find the midline anywhere
else.

That makes the central contact the keystone: it carries the midline, and with it the width, the proportion
and the smile curve.

## Why his contacts are missed, and the two different fixes (2026-12-06)

`script/contact_diagnosis.py` asks two questions per contact and keeps them apart. If the shadow score has no
peak at his contact, the signal is absent and no selection rule recovers it; if a peak exists and the chain
drops it, the fix is in the selection. Measured on the four native frames:

    smile2_annotated    5 of 9 in chain, and the separation is clean: every contact in the chain scored 0.41
                        or more, every contact missed scored 0.07 or less
    20261206_045504     12 of 21 in chain, but the split is not clean: contacts at strength 1.15, 1.00, 0.45,
                        0.35, 0.16 and 0.18 have a candidate the chain refuses, while nine have no peak at all
    smile3_annotated    8 of 18 in chain, most of his marks being edge strokes rather than contacts

So there are two populations and they need different work: a signal population, where the shadow is absent at
his contact, and a selection population, where the candidate is there and the spacing gate or the total-score
rule drops it. The second is cheaper and is the one to fix first.

And the segmentation-free test does not work yet: "enamel on both sides of the candidate", which is the local
version of a gap between two crowns, gives a median of 0.52, 0.46, 0.68 and 0.00 on his four frames, and the
chain's own contacts score the same as his. On the full-face frame the median is 0.00, because the enamel
mask itself fails there. So a contact cannot be judged two-sided until the enamel mask holds on a phone frame,
and that is the dependency rather than a rule about contacts.
