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

/** How a lost row is named inside a gap sentence. Only the rows a gap can actually take need an entry. */
const ROW_NAME: Readonly<Record<string, Readonly<Record<UiLang, string>>>> = {
  "smile-arc": { en: "smile arc", ar: "قوس الابتسامة" },
  "gum-show": { en: "gum show", ar: "ظهور اللثة" },
  contacts: { en: "contact rows", ar: "صفوف التلامس" },
  embrasures: { en: "embrasure rows", ar: "صفوف الفراغات" },
  mm: { en: "millimetre values", ar: "القيم بالملّيمترات" },
};

/**
 * The sentence, worded for the rows that were ACTUALLY lost.
 *
 * The table's `text` is the sentence for the worst case, and printing it regardless was a false claim on the page: with the
 * lower lip missing but the upper-lip landmark found, the smile arc goes and the gum show stays (it is measured from the
 * upper lip and the box top), yet the row said both were not read. A gap sentence may only name what it took.
 */
export function sentenceFor(id: EvidenceGapId, lost: readonly string[], lang: UiLang = "en"): string {
  const g = EVIDENCE_GAPS[id];
  if (id === "lip_not_visible" && lost.length === 1) {
    const n = ROW_NAME[lost[0]]?.[lang] ?? lost[0];
    return lang === "ar"
      ? `الشفة السفلى غير ظاهرة في هذه الصورة، لذلك لا يُقرأ ${n}: يُقاس بالنسبة إلى الشفة. هذا قياس لم يُجرَ لا عيب في الأسنان.`
      : `The lower lip is not visible in this photo, so the ${n} is not read: it is measured against the lip. That is a measurement that was not made, not a fault in the teeth.`;
  }
  return g.text[lang];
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
 * The contact gap, worded for the surface that owns the contacts (the report's flags, built in studio.tsx). It carries the
 * count, because "no contact was read" without the number of outlines it was read from is a claim a reader cannot check.
 */
export function noContactSentence(traced: number, total: number, pairs = 0): string {
  // One pair is a real contact, so the "no two neighbours were verified" sentence would be false there: the count decides
  // which sentence is true, and neither of them claims a contact passed.
  if (pairs === 1) return `Only one neighbouring pair was read on this photo (${traced} of ${total} teeth had a traced outline), so no contact summary is printed: one pair is not a row, and this is a contact that was not read rather than a contact that passed.`;
  return `${gapText("no_dental_contact")} ${traced} of ${total} teeth had a traced outline on this photo.`;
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
      // NOT "n/a": the report's own list hides "n/a" rows from the reader (Report filters them out of what needs a look),
      // and a gap row that is hidden reads exactly like a pass, which is the defect this whole file exists to remove.
      // "not measured" is the word the other withheld rows already use.
      value: "not measured",
      level: "note",
      note: `${sentenceFor(id, lost)}${g.fix ? ` ${g.fix}` : ""}`,
    });
  }
  return out;
}
