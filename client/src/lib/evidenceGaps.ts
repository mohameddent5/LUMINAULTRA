/**
 * The evidence gaps: the five things a photo can fail to show, each with its own sentence.
 *
 * Item 4 of the Dec 9 build order. The reference file answered every one of these with a single sentinel
 * (`INSUFFICIENT_VISUAL_EVIDENCE`), so a dentist reading its output could not tell a frame with no pupils from a frame with
 * no scale from a frame where the lip hid the gum. The app already had five separate, half-wired answers to the same
 * question, and two of them were silence: `smileArcFindings` returns an empty array when the lower lip is not visible, so the
 * smile-arc row simply was not on the page, and a row that is absent reads exactly like a row that passed.
 *
 * So: one id per gap, one sentence per gap in both locales, and each entry states what the gap actually stops IN THIS APP.
 * That last field is the point. A gap that stops nothing must say so: `no_pupils` stops nothing here because the app never
 * turns an iris width into millimetres (M11: no assumed iris or central width), and a dentist who is told that can stop
 * worrying about the pupils.
 *
 * `gapRows` is the only place that turns a gap into a row, and it takes the row ids that were actually built, so a gap row
 * appears only where the missing row would have been. An uncalibrated frame does not get a "no scale" row on every photo:
 * `no_scale` is printed by the rows that asked for millimetres and did not get them.
 */
import type { ScreenFinding, ScreenInput } from "./screening";
import type { UiLang } from "./withholdText";

export type EvidenceGapId = "no_pupils" | "lip_not_visible" | "fewer_than_six_teeth" | "no_dental_contact" | "no_scale";

export interface EvidenceGap {
  readonly id: EvidenceGapId;
  /** The row ids this gap takes off the page. Empty when the gap costs nothing here, which the sentence must then say. */
  readonly stops: readonly string[];
  /** The sentence a dentist reads, in both locales. */
  readonly text: Readonly<Record<UiLang, string>>;
  /** How to close the gap, or null when the app has no route to it. */
  readonly fix: string | null;
  /** Whether this build prints a row for it. False entries are printed by the surface that owns the number instead. */
  readonly printsRow: boolean;
}

export const EVIDENCE_GAPS: Readonly<Record<EvidenceGapId, EvidenceGap>> = {
  no_pupils: {
    id: "no_pupils",
    stops: [],
    text: {
      en: "No pupil was found in this photo. Nothing on this page is scaled from the iris: the app never turns an iris width into millimetres, so a frame without a visible pupil loses no number here. Millimetres need the caliper entry.",
      ar: "لم يُعثر على بؤبؤ في هذه الصورة. لا شيء في هذه الصفحة يُقاس من القزحية: التطبيق لا يحوّل عرض القزحية إلى ملّيمترات أبداً، فالصورة التي لا يظهر فيها بؤبؤ لا تفقد أي رقم هنا. الملّيمترات تحتاج إدخال القياس بالقدم.",
    },
    fix: null,
    printsRow: false,
  },
  lip_not_visible: {
    id: "lip_not_visible",
    stops: ["smile-arc", "gum-show"],
    text: {
      en: "The lower lip is not visible in this photo, so the smile arc and the gum show are not read: both are measured against the lip. Neither is a fault on the photo, it is a measurement that was not made.",
      ar: "الشفة السفلى غير ظاهرة في هذه الصورة، لذلك لا يُقرأ قوس الابتسامة ولا ظهور اللثة: كلاهما يُقاس بالنسبة إلى الشفة. لا شيء منهما عيب في الصورة، بل قياس لم يُجرَ.",
    },
    fix: "Retake with the lips in frame and a posed smile.",
    printsRow: true,
  },
  fewer_than_six_teeth: {
    id: "fewer_than_six_teeth",
    stops: ["smile-arc"],
    text: {
      en: "Fewer than six upper front teeth were found, so the smile arc is not classed: it is read across the six front teeth, and a class taken from fewer would describe a different arc. Every row that needs only the teeth found is printed above.",
      ar: "وُجد أقل من ستة أسنان أمامية علوية، لذلك لا يُصنَّف قوس الابتسامة: يُقرأ عبر الأسنان الأمامية الستة، وتصنيف مأخوذ من عدد أقل يصف قوساً مختلفاً. كل صف يحتاج فقط إلى الأسنان الموجودة مطبوع أعلاه.",
    },
    fix: "Retake with the whole front six in frame.",
    printsRow: true,
  },
  no_dental_contact: {
    id: "no_dental_contact",
    stops: ["contacts", "embrasures"],
    text: {
      en: "No two neighbouring teeth were both verified on this photo, so no contact or embrasure row is printed. A contact needs both outlines confirmed; one unconfirmed outline is not a contact that is missing, it is a contact that was not read.",
      ar: "لم يُؤكَّد أي زوج من الأسنان المتجاورة في هذه الصورة، لذلك لا يُطبع أي صف للتلامس أو الفراغ بين الأسنان. التلامس يحتاج تأكيد المحيطين معاً؛ محيط غير مؤكَّد ليس تلامساً غائباً بل تلامساً لم يُقرأ.",
    },
    fix: null,
    printsRow: false,
  },
  no_scale: {
    id: "no_scale",
    stops: ["mm"],
    text: {
      en: "No caliper width was entered, so nothing here is in millimetres: widths are pixels and comparisons are ratios of a central width. That is a property of the frame, not a fault in the teeth.",
      ar: "لم يُدخَل عرض بالقدم، لذلك لا شيء هنا بالملّيمترات: العروض بالبكسل والمقارنات نسب من عرض القاطع الأوسط. هذا وصف للإطار لا عيب في الأسنان.",
    },
    fix: "Enter the measured width of one tooth to switch the millimetre column on.",
    printsRow: false,
  },
};

export function gapText(id: EvidenceGapId, lang: UiLang = "en"): string {
  return EVIDENCE_GAPS[id].text[lang];
}

const upperTeeth = (inp: ScreenInput) => inp.teeth.filter((t) => t.incisalDown).length;

/** Which of the five gaps this frame has, from the evidence the app already holds. No detection is run twice. */
export function detectGaps(inp: ScreenInput, opts: { pxPerMm?: number } = {}): EvidenceGapId[] {
  const out: EvidenceGapId[] = [];
  const f = inp.face;
  if (!f?.irisPx) out.push("no_pupils");
  if (!f?.lowerLip || f.lowerLip.length < 5 || !f.marks?.upperLip) out.push("lip_not_visible");
  const n = upperTeeth(inp);
  if (n < 6 && n >= 4) out.push("fewer_than_six_teeth");
  if (!opts.pxPerMm) out.push("no_scale");
  return out;
}

/**
 * The rows for the gaps that took a row off the page. `present` is the set of row ids the screen built, so this cannot
 * announce a gap for a row that is right there above it.
 */
export function gapRows(inp: ScreenInput, present: ReadonlySet<string>, opts: { pxPerMm?: number } = {}): ScreenFinding[] {
  const gaps = detectGaps(inp, opts);
  const out: ScreenFinding[] = [];
  for (const id of gaps) {
    const g = EVIDENCE_GAPS[id];
    if (!g.printsRow) continue;
    const lost = g.stops.filter((r) => !present.has(r));
    if (!lost.length) continue;
    out.push({
      id: `gap-${id.replace(/_/g, "-")}`,
      label: id === "lip_not_visible" ? "Lip not visible" : "Fewer than six front teeth",
      value: "n/a",
      level: "note",
      note: `${g.text.en}${g.fix ? ` ${g.fix}` : ""}`,
    });
  }
  return out;
}
