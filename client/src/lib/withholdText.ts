/**
 * ONE source for every refusal string the dentist can read, in both locales.
 *
 * Why this file exists: the app has a language toggle, so a hardcoded English "not verified" made Arabic mode a way
 * around the guard - the number was withheld in English and the screen simply said nothing in Arabic. Every surface that
 * prints a refusal (the photo chip, the per-tooth table, the report, the PDF, the grade line) reads this table, so the
 * same tooth cannot be "not verified" in one language and unlabelled in the other.
 *
 * The language comes from the same localStorage key the toggle writes, so a canvas draw or a report build gets the
 * current locale without threading a prop through every component.
 */

export type UiLang = "en" | "ar";

/**
 * CLAUSE 5 OF THE WRITTEN CONTRACT, verbatim, and not to be paraphrased or re-punctuated: the em dash is U+2014 with a space
 * either side, there is no tooth number in it and no trailing advice. It is the whole sentence a dentist sees where a width
 * would otherwise be.
 */
export const NOT_MEASURABLE = "Not measurable on this frame — anatomical boundary could not be reliably identified.";

/**
 * THE NOTE ON A ROW WHERE NO BOUNDARY WAS IDENTIFIED. Clause 5's sentence is printed where a detection box exists and the
 * anatomical boundary could not be identified on this frame. A slot where nothing was detected at all is a different state
 * with its own sentence, so it keeps the word rather than borrowing a sentence about a boundary nothing was found at.
 */
export function notMeasuredNote(code: "no_contour" | "no_detection" | null): string {
  return code === "no_contour" ? NOT_MEASURABLE : "outline not confirmed";
}

/** The withholding codes the resolved object uses, plus the two table-only words. */
export type RefusalState = "not_verified" | "not_found" | "not_read" | "no_reference";

const TEXT: Record<RefusalState, Record<UiLang, string>> = {
  not_verified: { en: "outline not confirmed", ar: "لم يُؤكَّد المحيط" },
  not_found: { en: "not found", ar: "لم يُعثر عليه" },
  not_read: { en: "not read", ar: "لم يُقرأ" },
  no_reference: { en: "no reference", ar: "لا يوجد مرجع" },
};

/** The current UI language: the key the studio's toggle writes, English when nothing is stored. */
export function uiLang(): UiLang {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("studioLang") === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

export function refusalText(state: RefusalState, lang: UiLang = uiLang()): string {
  return TEXT[state][lang];
}

/** The state behind one resolved tooth, or null when it printed a value. */
export function refusalOfIdentity(identity: unknown): RefusalState | null {
  // No contour was identified at all: the tooth was not verified, and it was not "not found" either - the two states the
  // resolver now carries apart (no_contour / no_detection) both land on this one word, which is the only claim they share.
  if (identity && typeof identity === "object" && "notMeasured" in identity) return "not_verified";
  if (identity && typeof identity === "object" && "withheld" in identity) {
    return (identity as { withheld: string }).withheld === "not_detected" ? "not_found" : "not_verified";
  }
  return null;
}

/** Why the grade is capped: the count and the teeth, so the reason always travels with the letter. */
export function gradeCapReason(refused: number[], notFound: number[], total: number, lang: UiLang = uiLang()): string {
  const sep = lang === "ar" ? "، " : ", ";
  const parts: string[] = [];
  // A tooth whose outline was refused and a tooth the finder never detected are two different states, and the table and the
  // chip already say so. The grade reason must not collapse them into one word.
  if (refused.length) parts.push(lang === "ar" ? `${refused.length} من ${total} لم يُؤكَّد محيطها: ${refused.join(sep)}` : `${refused.length} of ${total} outlines not confirmed: ${refused.join(sep)}`);
  if (notFound.length) parts.push(lang === "ar" ? `${notFound.length} لم يُعثر ${notFound.length === 1 ? "عليه" : "عليها"}: ${notFound.join(sep)}` : `${notFound.length} not found: ${notFound.join(sep)}`);
  return parts.join("; ");
}

/** The sentence that sits next to the grade. The reason is always the first half of it, in both locales. */
export function gradeCapLine(reason: string, lang: UiLang = uiLang()): string {
  // "until these are confirmed" needs an antecedent. When the cap came from a check that could not run rather than from
  // named teeth, the sentence names the check instead of dangling.
  const namesTeeth = /\d/.test(reason);
  // ONE FULL STOP. The reason arrives as a fragment from gradeCapReason and as a full sentence when partial placements are
  // named beside it (gradeCapWithPartials), and the old assembly appended a second stop to the second case, which printed
  // "..". A trailing stop here is dropped and the one that follows is this sentence's own.
  const body = reason.replace(/[.\s]+$/, "");
  // "verified" is the word this product retired: the identity word is "outline not confirmed", and the teeth named in the
  // reason are the ones whose outlines were not confirmed. A reader must not be told to verify something the app has
  // already told them is unconfirmed.
  return lang === "ar"
    ? `${body}. التقييم محدود دون "صالحة مع الحذر"${namesTeeth ? " حتى تُؤكَّد هذه المحيطات." : "."}`
    : namesTeeth
      ? `${body}. The grade is capped below "usable with care" until these outlines are confirmed.`
      : `${body}. The grade is capped below "usable with care" because that check could not be completed.`;
}

/**
 * THE CAP LINE, ASSEMBLED IN ONE PLACE.
 *
 * studio.tsx joined the reason and the partial-placement sentence with a bare space, so a reader got
 * "3 of 6 outlines not confirmed: 13, 22, 23 Tooth 12 was placed and rated partial" - two sentences with nothing between
 * them, and the tooth list ran into the next sentence. The join is a full stop, made here so it is one decision rather than
 * a concatenation at a call site.
 */
export function gradeCapWithPartials(reason: string, partialFdis: number[], lang: UiLang = uiLang()): string {
  const body = reason.replace(/[.\s]+$/, "");
  return partialFdis.length ? `${body}. ${partialPlacedLine(partialFdis, lang)}` : body;
}

/**
 * THE COUNT LINE. A detected tooth with no traced contour is named on every surface that prints the count, from one function,
 * so the Share card and the grade reason cannot drift apart and a reader never sees the number without the tooth beside it.
 * It names teeth, so it is bilingual like every other refusal string: an Arabic card that lists teeth in an English sentence is
 * the same guard failing in the other direction.
 */
export function countLine(fdis: number[], lang: UiLang = uiLang()): string {
  if (!fdis.length) return "";
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  return lang === "ar" ? `مكشوف، غير مقيس: ${list}` : `Detected, not measured: ${list}`;
}

/** A correction row for a refused tooth: no number, no direction, no amount. */
export function correctionRefusedText(fdis: number[], lang: UiLang = uiLang()): string {
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  return lang === "ar"
    ? `لا يوجد تصحيح للأسنان ${list}: لم يتم التحقق من محيطها، فرُفض القياس. لا يُعرض أي عرض ولا اتجاه ولا مقدار لهذه الأسنان.`
    : `No correction for ${list}: the outline was not confirmed, so the measurement was refused. No width, no direction and no amount is offered for those teeth.`;
}

/**
 * The grade's line when the READING itself was refused (his ruling, 2026-12-07): the headline is the binding claim, so the
 * grade may not carry a per-tooth count that reads as "four teeth were verified" on a photo where nothing was read. The
 * boxes the finder still had are named as boxes, which is what they are, rather than hidden behind a matching sentence.
 */
export function readRefusedLine(boxes: number, lang: UiLang = uiLang()): string {
  if (lang === "ar") {
    return boxes > 0
      ? `لم يُقس أي شيء: لم تصل قراءة صالحة من هذه الصورة. وجد الفاحص ${boxes} صناديق، والصندوق ليس قراءة.`
      : "لم يُقس أي شيء: لم تصل قراءة صالحة من هذه الصورة.";
  }
  return boxes > 0
    ? `Nothing is measured: no usable reading came off this photo. The finder had ${boxes} box${boxes === 1 ? "" : "es"} on it, and a box is not a reading.`
    : "Nothing is measured: no usable reading came off this photo.";
}

/**
 * The cant row when the cant is withheld, in Arabic (clause 5 and 14). The English row is built in screening.ts, where the
 * finding is made, and is left there rather than duplicated here. The Arabic sentence carries the same claim. It does not
 * carry the machine reason string that the English row interpolates, because those reasons are English until the resolver's
 * reasons are bilingual too: stated here so the gap is recorded, not hidden.
 */
export function cantRefusedRowAr(): { label: string; value: string; note: string } {
  return {
    label: "ميل المستوى القاطع مقابل الخط الأفقي للصورة",
    value: "لم يُقس",
    note:
      "لا يُطبع أي ميل: يُرسم الميل على كل تاج مساهم، وأحدها على الأقل غير مُتحقَّق منه. الخط على الصورة مرسوم متقطعًا لأنه مؤقت، وليس قياسًا حتى يتم التحقق من المحيطات التي يستند إليها.",
  };
}

/**
 * The patient-facing share footer, and the per-tooth table's caption. Both are here rather than in the component because they
 * name refused teeth: an Arabic card that says "no measurement for 22, 23" in English is the same guard failing in the other
 * direction. Digits stay Western in both locales, as they do everywhere else in the Arabic strings, and the Arabic comma
 * separates the list so a right-to-left sentence does not carry a left-to-right list separator.
 */
export function shareFooterText(o: { acceptable: boolean; tier: string; capReason?: string | null; caseId?: string | null; refused: number[]; detectedNotMeasured?: number[]; nothingTraced?: boolean; resolution?: string | null; designRefused?: string | null; designDrawn?: number[]; designWithheld?: number[]; cardLayer?: string | null; lang?: UiLang }): string {
  const lang = o.lang ?? uiLang();
  const sep = lang === "ar" ? "، " : ", ";
  const head = o.acceptable ? (lang === "ar" ? "تم التحقق من الالتقاط" : "Capture verified") : lang === "ar" ? "التقاط منخفض الثقة" : "Low-confidence capture";
  const conf = lang === "ar" ? `(الثقة ${o.tier}${o.capReason ? `، محدودة: ${o.capReason}` : ""})` : `(confidence ${o.tier}${o.capReason ? `, capped: ${o.capReason}` : ""})`;
  const consent = lang === "ar" ? "تم تسجيل الموافقة" : "Consent recorded";
  const cse = o.caseId ? (lang === "ar" ? `الحالة ${o.caseId}` : `Case ${o.caseId}`) : "";
  // The design segment is chosen from what was DRAWN, not from what was refused: a card whose picture carries crowns may not
  // say no design is drawn, and a card with no crowns must still name the reason. His wording, verbatim.
  const drawn = (o.designDrawn ?? []).slice().sort((a, b) => a - b);
  const allWithheld = (o.designWithheld ?? []).slice().sort((a, b) => a - b);
  // The sentence for a frame that draws nothing names the tooth that stopped it, and that tooth can be the same one the width
  // check's segment names: on the clinical sample both say 13. The sentence is fixed wording, so the earlier segment yields and
  // does not name it again. A crown is named once, wherever the first sentence that names it happens to be.
  const offDesignLayer = o.cardLayer === "traced" || o.cardLayer === "map";
  const noDesignText = drawn.length || offDesignLayer ? "" : o.designRefused ?? "";
  const inNoDesign = new Set<number>(fdisIn(noDesignText));
  const refusedList = drawn.length ? o.refused : o.refused.filter((f) => !inNoDesign.has(f));
  const detectedList = drawn.length ? o.detectedNotMeasured ?? [] : (o.detectedNotMeasured ?? []).filter((f) => !inNoDesign.has(f));
  // The count line comes from countLine(), the same function the grade reason uses, so the patient card names the detected
  // tooth that no row can use instead of carrying its own copy of the sentence. His ruling: Share reads the count object.
  const count = countLine(detectedList, lang);
  const refused = refusedList.length ? (lang === "ar" ? `لا قياس للأسنان ${refusedList.join(sep)}: لم يُؤكَّد المحيط` : `No measurement for ${refusedList.join(sep)}: outline not confirmed`) : "";
  // A card for a case with nothing traced must carry the reason, not a footer that only says low confidence.
  const none = o.nothingTraced ? noOutlinesLine(lang) : "";
  // The analysis resolution travels with the card under its own name, so it cannot be read as the confidence letter.
  const res = o.resolution ? o.resolution : "";
  // ONE NAME PER TOOTH. Every withheld crown is named exactly once across the footer, and no crown is named in two segments: a
  // card that says "No measurement for 13" and then "13, 22 and 23 are withheld" reads as two complaints about one tooth. So the
  // segments that already name a crown are collected first, and the design segments only carry what is left.
  const base = [head, conf, consent, cse, count, refused, none, res].filter(Boolean);
  const named = new Set<number>(fdisIn(base.join(" ")));
  const remaining = allWithheld.filter((f) => !named.has(f));
  let design = "";
  if (offDesignLayer) {
    // The footer describes what is visible on the card. A card showing the traced outlines or the add/reduce map does not show the
    // design layer at all, so it says so, and the withheld crowns it has not named yet are still named once, after it.
    design = designNotShownLine(o.cardLayer as "traced" | "map", lang);
    const rest = allWithheld.filter((f) => !named.has(f) && !fdisIn(design).includes(f));
    if (rest.length) design = [design, designWithheldLine(rest, lang)].filter(Boolean).join("  |  ");
  } else if (drawn.length) {
    // Drawn and withheld: the drawn teeth first, then the withheld ones this card has not already named.
    design = remaining.length ? designDrawnLine(drawn, remaining, lang) : "";
  } else {
    // Nothing drawn: the sentence for the reason that stopped it stays exactly as it was, and the withheld crowns it does not
    // name still get named, in their own segment after it. They used to vanish.
    design = noDesignText;
    for (const f of fdisIn(design)) named.add(f);
    const rest = remaining.filter((f) => !named.has(f));
    if (rest.length) design = [design, designWithheldLine(rest, lang)].filter(Boolean).join("  |  ");
  }
  return [...base, design].filter(Boolean).join("  |  ");
}

/**
 * The sentence a surface prints when a case reaches it with nothing traced. His rule: a refusal that says nothing is the one
 * shape of failure that is not allowed, because an empty panel reads to a dentist as the app being broken rather than the frame
 * being unusable. So this names the cause and what to do about it, in both locales, from the same table as every other refusal.
 */
export function noOutlinesLine(lang: UiLang = uiLang()): string {
  return lang === "ar"
    ? "لم يرسم الفاحص أي حدّ سنّ على هذه الصورة، لذلك لا يوجد صف ولا رقم. أعد التصوير والخط اللثوي والأسنان أوضح، أو أضف الأسنان بيدك من لوحة حدود الأسنان."
    : "The finder drew no tooth outline on this photo, so there is no row and no number. Retake the photo with the gum line and the teeth clearer, or add the teeth by hand in the Tooth outlines panel.";
}

/**
 * The analysis resolution as a sentence, in both locales, from the one table every other string comes from. An Arabic card
 * carrying an English fragment is the same hole as an English refusal in Arabic mode.
 */
export function resolutionLineText(px: number | null | undefined, lang: UiLang = uiLang()): string {
  if (!px) return lang === "ar" ? "التحليل عند: غير مُسجَّل" : "Analysis at: not recorded";
  return lang === "ar" ? `التحليل عند ${px} بكسل` : `Analysis at ${px} px`;
}

/**
 * Why no design is drawn at all. His ruling: a design drawn from a placement the system did not accept is not a design, and
 * showing one is worse than showing nothing. So the surface names the tooth that holds it up and the action that fixes it,
 * and the same sentence travels to the Share card so the card cannot draw what the panel refused.
 */
/** The FDI numbers a string names, so the footer can see which teeth it has already spoken about. */
const fdisIn = (s: string): number[] => (s.match(/\b(1[1-9]|2[1-9]|3[0-9])\b/g) ?? []).map(Number);

/**
 * What the card shows when it is not showing the design layer. His rule: the footer describes what is visible on the card, so a
 * traced-outline or add/reduce card says the design layer is not shown, and names the layer it does show.
 */
export function designNotShownLine(layer: "traced" | "map", lang: UiLang = uiLang()): string {
  if (lang === "ar") return layer === "traced" ? "لا تُعرَض طبقة التصميم: تعرض هذه البطاقة المحيطات المرسومة من الصورة." : "لا تُعرَض طبقة التصميم: تعرض هذه البطاقة خريطة الإضافة والتقليل.";
  return layer === "traced" ? "The design layer is not shown: this card shows the traced outlines." : "The design layer is not shown: this card shows the add/reduce map.";
}

/** The share card's segment for withheld crowns the card has not named yet, when nothing is drawn. */
export function designWithheldLine(withheld: number[], lang: UiLang = uiLang()): string {
  if (!withheld.length) return "";
  const list = (a: number[]) =>
    a.length <= 1 ? a.join("") : lang === "ar" ? `${a.slice(0, -1).join("، ")} و${a[a.length - 1]}` : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
  if (lang === "ar") return `${list(withheld)} محجوبة.`;
  return `${list(withheld)} ${withheld.length === 1 ? "is" : "are"} withheld.`;
}

/**
 * The share card's design segment when some crowns were drawn and some withheld. It goes to whoever receives the card, not to
 * the operator, so it names no panel and gives no instruction: the drawn teeth first, the withheld ones second, in the word the
 * rest of the product already uses for a withheld measurement.
 */
export function designDrawnLine(drawn: number[], withheld: number[], lang: UiLang = uiLang()): string {
  // It describes a design that was partly drawn: with one list empty there is nothing to say, and an empty half would print as
  // "drawn for ; 13 is withheld". The caller picks a different sentence for those two states.
  if (!drawn.length || !withheld.length) return "";
  // "11 and 21", "13, 22 and 23": the same list style the rest of the product's sentences use, so the card reads as prose.
  const list = (a: number[]) =>
    a.length <= 1 ? a.join("") : lang === "ar" ? `${a.slice(0, -1).join("، ")} و${a[a.length - 1]}` : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
  if (lang === "ar") return `يُرسَم التصميم للأسنان ${list(drawn)}؛ ${list(withheld)} محجوبة.`;
  return `The design is drawn for ${list(drawn)}; ${list(withheld)} ${withheld.length === 1 ? "is" : "are"} withheld.`;
}

export function designRefusedLine(o: { fdi: number | null; width?: boolean }, lang: UiLang = uiLang()): string {
  if (o.width) {
    return lang === "ar"
      ? "لا يُرسم أي تصميم من هذا الوضع: فحص العرض فشل، فلا يوجد مرجع عرض مُتحقَّق منه. اضبط المحيطات في لوحة حدود الأسنان حتى يُقبل المرجع، ثم يُرسم التصميم من وضع قبله النظام."
      : "No design is drawn from this placement: the width check failed, so no verified width reference exists. Set the outlines in the Tooth outlines panel until the reference is accepted, and the design is drawn from a placement the system accepted.";
  }
  const fdi = o.fdi ?? 0;
  return lang === "ar"
    ? `لا يُرسم أي تصميم من هذا الوضع: محيط السن ${fdi} غير مُتحقَّق منه، والفحص لا يقبله. ضع السن ${fdi} في لوحة حدود الأسنان، ثم يُرسم التصميم من وضع قبله النظام.`
    : `No design is drawn from this placement: the outline of tooth ${fdi} is not confirmed, so the check does not accept it. Place tooth ${fdi} in the Tooth outlines panel, and the design is drawn from a placement the system accepted.`;
}

/**
 * The capture gate. When the cervical margin is behind the lip, the crown has no height, so it cannot carry a height, a ratio
 * or a design form. This says that in the terms a dentist uses and names the action, rather than leaving a shorter crown that
 * reads as a measurement.
 */
export function cervicalNotVisibleLine(lang: UiLang = uiLang()): string {
  return lang === "ar"
    // ARABIC: the cause clause ("the lip covers the cervical third of the front teeth") was REMOVED here on 8 Dec 2026, not
    // translated, so this string makes the same claim as the English one and no more. It keeps what it already said about the
    // margin not being visible and loses only the cause. Marked for native review; no new Arabic was written.
    ? "الخط اللثوي غير مرئي على هذه الصورة. لذلك التصميم في هذه اللوحة اقتراح لا قياس. مقيس من الصورة: عرض كل تاج وموضعه. مقترح من التشريح: شكل التاج وطوله، بمقياس العرض المقيس. غير محدَّد إطلاقًا: الخط اللثوي، فلا يُطبع طول تاج ولا نسبة عرض إلى ارتفاع لأي سن. أعد التصوير مع إبعاد الشفة عن اللثة ليصبح الطول مقيسًا."
    // THE SYMPTOM, NOT A CAUSE. This used to open "The gingival margin is not visible on this photo: the lip covers the
    // cervical third of the front teeth." Nothing in the app detects the lip covering the gum: no module measures it, and
    // the rule that would is imported by no app code (gumMargin.ts). Naming it sent the dentist to fix a cause the app had
    // not established. The words below are the ones the capture-margin verdict already uses (captureMargin.ts:57).
    : "The gum margin was not visible in this photograph. So the design on this panel is a proposal, not a measurement. Measured from the photo: each crown's width and position. Proposed from anatomy: the crown form and the height, scaled to the measured width. Not resolved at all: the gingival margin, so no crown height and no width-over-height ratio is printed for any tooth. Retake with the lip held clear of the gum.";
}

/**
 * The placement refusal, per tooth rather than per panel. A crown whose placement failed is drawn as its own dashed trace with
 * no form and no number; the crowns that verified still get their forms, and this line says how many failed and which. His
 * ruling was that no design is drawn from a placement the system has not accepted - not that one failed tooth blanks the mouth.
 */
export function placementRefusedListLine(fdis: number[], total: number, lang: UiLang = uiLang()): string {
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  const n = fdis.length;
  if (lang === "ar") {
    return `${n} من ${total} تيجان غير مُتحقَّق منها: السن ${list}. تُرسم هذه الأسنان كخط متقطع فقط، بلا شكل تصميم وبلا رقم. ضعها في لوحة حدود الأسنان ثم يُرسم شكلها من وضع قبله النظام.`;
  }
  return `${n} of ${total} crowns are unverified: tooth ${list}. Those teeth are drawn as a dashed trace only, with no design form and no number. Place them in the Tooth outlines panel and their form is drawn from a placement the system accepted.`;
}

/**
 * Two states, two sentences, never one standing in for the other. NOT PLACED is the normal state of a fresh case and is an
 * invitation; PLACED AND REJECTED is the system doing its job and names what to change. A panel that describes the first as the
 * second is asserting a check that never ran.
 */
export function notPlacedLine(fdis: number[], total: number, lang: UiLang = uiLang()): string {
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  return lang === "ar"
    ? `${fdis.length} من ${total} لم يُوضع بعد: السن ${list}. ضعه في لوحة حدود الأسنان ويُرسم شكله من وضعك.`
    : `${fdis.length} of ${total} crowns have not been placed yet: tooth ${list}. Place it in the Tooth outlines panel and its form is drawn from your placement.`;
}

export function placedRejectedLine(fdis: number[], total: number, lang: UiLang = uiLang()): string {
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  return lang === "ar"
    ? `${fdis.length} من ${total} وُضعت ولم يجتز الفحص: السن ${list}. لا يُرسم لها شيء، ولا يُطبع لها رقم. صحّح المحيط في لوحة حدود الأسنان ليُعاد الفحص.`
    : `${fdis.length} of ${total} crowns were placed and did not pass the check: tooth ${list}. Nothing is drawn for those crowns: no outline and no number. Correct the outline in the Tooth outlines panel and the check runs again.`;
}

/**
 * THE SAME SENTENCE, WITH EACH TOOTH'S OWN VERDICT BESIDE IT.
 *
 * The count and the list used to come from the refusals alone, so a tooth the edge check had placed and rated PARTIAL was in
 * neither the list nor the count: the card said "3 of 6" while four had failed to pass, and the tooth it dropped was the one
 * sitting bare on the canvas. The caller now passes every tooth that did not pass with the word the expansion prints for it, so
 * a reader who reads only the bold line gets the same set as a reader who opens the details.
 */
/**
 * A PARTIAL PLACEMENT, NAMED WHERE THE GRADE LINE IS READ.
 *
 * The grade is capped by the identity refusals, not by the edge tier: a partial crown prints no form but its width is traced and
 * printed, so it does not cap. That means "3 of 6 outlines not confirmed: 13, 22, 23" is true, and a reader who stops there can
 * conclude the fourth tooth passed. This sentence names the partial teeth and says plainly that they do not cap the grade, so the
 * count and the reader's conclusion agree.
 */
export function partialPlacedLine(fdis: number[], lang: UiLang = uiLang()): string {
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  const one = fdis.length === 1;
  if (lang === "ar") {
    return `${one ? "السن" : "الأسنان"} ${list} وُضعت وصُنّفت جزئية: محيطها يتبع حد المينا في بعض المواضع فقط، فلا يُرسم لها شكل، ويُتتبَّع عرضها ولا يُؤكَّد. ${one ? "وهو ليس من الأسنان التي تخفض التقدير" : "وهي ليست من الأسنان التي تخفض التقدير"}.`;
  }
  // "This does not cap the grade" sat immediately before "The grade is capped below ..." and read as a contradiction. The
  // claim is about these teeth, not about the grade, so the sentence names them: they are not the teeth that cap it.
  return `${one ? "Tooth" : "Teeth"} ${list} ${one ? "was" : "were"} placed and rated partial: ${one ? "its" : "their"} contour follows the enamel edge in places only, so no crown is drawn for ${one ? "it" : "them"} and ${one ? "its" : "their"} width is traced rather than confirmed. ${one ? "It is not one of the teeth that caps the grade" : "They are not the teeth that cap the grade"}.`;
}

export function placedRejectedDetailLine(items: { fdi: number; word: string }[], total: number, lang: UiLang = uiLang()): string {
  if (lang === "ar") {
    return `${items.length} من ${total} تيجان وُضعت ولم يجتز الفحص: ${items.map((i) => `${i.fdi} (${i.word})`).join("، ")}. لا يُرسم لها شيء، ولا يُطبع لها رقم. صحّح المحيط في لوحة حدود الأسنان ليُعاد الفحص.`;
  }
  return `${items.length} of ${total} crowns were placed and did not pass the check: ${items.map((i) => `tooth ${i.fdi} (${i.word})`).join(", ")}. Nothing is drawn for those crowns: no outline and no number. Correct the outline in the Tooth outlines panel and the check runs again.`;
}

/** The third state: a contour exists but no check has run for that tooth. True, and not a failure - nobody has judged it yet. */
export function checkNotRunLine(fdis: number[], total: number, lang: UiLang = uiLang()): string {
  const list = fdis.join(lang === "ar" ? "، " : ", ");
  return lang === "ar"
    ? `${fdis.length} من ${total} لها محيط ولم يُجرَ عليها الفحص بعد: السن ${list}. لا يُطبع رقم ولا يُرسم شكل حتى يجري الفحص.`
    : `${fdis.length} of ${total} have an outline and the check has not run on them yet: tooth ${list}. No number is printed and no form is drawn until it runs.`;
}

/** The caption over the per-tooth table. */
export function tableCaption(calibrated: boolean, lang: UiLang = uiLang()): string {
  return lang === "ar"
    ? `متتبَّع لكل سن (كما كُشف، لا كما يُفترض؛ ${calibrated ? "معايَر بالقدمية" : "بكسل، بلا مقياس مم"})`
    : `Traced per tooth (as detected, not idealized; ${calibrated ? "caliper calibrated" : "pixels, no mm scale"})`;
}

/**
 * The rest of the patient's preview card: the two panel labels and the disclaimer under the image. They were the last English
 * words on an Arabic card, and they are the kind of sentence a patient reads first.
 */
export function previewLabels(lang: UiLang = uiLang()): { before: string; design: string; disclaimer: string } {
  return lang === "ar"
    ? { before: "قبل", design: "التصميم", disclaimer: "معاينة بصرية أنشأها برنامج. ليست ضمانًا للنتيجة النهائية." }
    : { before: "Before", design: "Design", disclaimer: "Visual preview made by software. Not a guarantee of the final result." };
}
