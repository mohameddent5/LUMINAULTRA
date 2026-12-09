import { LogoMark, Wordmark } from "@/components/Logo";
import Hero from "@/components/Hero";
import { lesionFlags, INVESTIGATIONAL } from "@/lib/lesionFlags";
import { marginVerdict } from "@/lib/captureMargin";
import { StabilityCheck } from "@/components/StabilityCheck";
import { stabilityNote, type StabilityResult } from "@/lib/stability";
import { gumLineCheck } from "@/lib/gumLine";
import { rowContacts } from "@/lib/contacts";
import { studioContactExport, type ContactExport } from "@/lib/contactExport";
import { summarizeFrames, type FrameSample, type FrameStats } from "@/lib/frameStats";
import { DsdFlow, reportRows, GOAL, SRC } from "@/components/DsdFlow";
import { renderDentistReport } from "@/lib/dentistReport";
import { noContactSentence } from "@/lib/evidenceGaps";
import { resolveFromDesign, whSurface } from "@/lib/resolvedValues";
import { gradeLine as assembleGradeLine } from "@/lib/gradeLine";
import { withheldWidthFdis } from "@/lib/toothRowStatus";
import { countLine, gradeCapLine, gradeCapReason, gradeCapWithPartials, noOutlinesLine, previewLabels, readRefusedLine, shareFooterText } from "@/lib/withholdText";
import { RESOLUTION_RECORD_VERSION, resolutionFrom, resolutionLine, resolutionVerdict, type AnalysisResolution } from "@/lib/analysisResolution";
import { autoDesign, getRulerScale, setRulerScale, type AutoDesign } from "@/lib/autoDesign";
import { RefLinesEditor } from "@/components/RefLinesEditor";
import { spacingNotes, crowdingNotes } from "@/lib/spacingGeometry";
import { suggestCaptureType, lipEdgeClearanceCrowns } from "@/lib/captureType";
import { bracesSuspected, tooth_hardware, bracketProxy } from "@/lib/bracesCheck";
import { engineConfidence, LOW_CONFIDENCE } from "@/lib/toothConfidence";
import { INTENDED_USE } from "@/lib/intendedUse";
import { PeakTracker, measureFrame } from "@/lib/peakGum";
import { estimatePose, type PoseEstimate } from "@/lib/poseDepth";
import { poseFromMatrix } from "@/lib/headPose";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Contrast,
  Moon,
  Sun,
  Download,
  FolderOpen,
  ImagePlus,
  Languages,
  RefreshCw,
  Ruler,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  Type,
  UserRound,
} from "lucide-react";
import { consensus, type Consensus, type FrameRes } from "@/lib/consensus";
import { autoLines, measureLines, smileArcFindings } from "@/lib/screening";
import { applyTheme, initialTheme, saveTheme, type Theme } from "@/lib/theme";
import type { SamTeeth } from "@/lib/samTeeth";
import { DesignGuard } from "@/components/DesignGuard";
import { perfLog, getPerf, getSamCrop } from "@/lib/samTeeth";
import { refusalNoteLines } from "@/lib/refusalNote";
/** measurement only: see __sizes */
let lastRegionInfo: unknown = null;
import { getSamMode, setSamMode, samRead, preloadSam, resetSam, samReportText, samReport, samStages } from "@/lib/samClient";
import { ensureSamFiles, onSamProgress, samDlState } from "@/lib/modelStore";
import { designExport, tracedContours } from "@/lib/designDraw";
import { startLive, drawLive, getImageLandmarker, type LM as LiveLM } from "@/lib/liveFace";
import { warmFace } from "@/lib/liveFace";
import { LiveCam } from "@/components/LiveCam";
import { geometryChecks, geometrySummary } from "@/lib/geometryChecks";
import { openCamera, describeCameraError, watchStreamEnded } from "@/lib/camera";
import { proposeOutline, PROPOSAL_LABEL, type Proposal } from "@/lib/proposedOutline";
import { segmentTeeth, renderTeeth, whitenInPlace, type TeethEngine, type ToothEdit, type ShapeOptions } from "@/lib/smileEngine";
import { IMPORT_PROMPT, differenceHash, matchExport, provenanceText, recordExport } from "../lib/exportProvenance";
import { measureRefineShift } from "@/lib/refineShift";
import { jpegToPdf } from "@/lib/pdf";
import { conditionsLine, type CaptureConditions } from "@/lib/captureGuide";
import { SessionPanel } from "@/components/SessionPanel";
import type { ShotReading } from "@/lib/sessionReport";
import type { GuideShot } from "@/components/LiveCam";
import { captureRefusalText } from "@/lib/captureQuality";
import { canAdvance, documentActionsClosed, shareClosedLine } from "@/lib/stepGate";
import { evaluateCapture, type CaptureQuality } from "@/lib/captureQuality";

/* ------------------------------------------------------------------ text */

type Lang = "en" | "ar";

const T = {
  en: {
    brand: "Lumina Ultra",
    steps: ["Patient", "Photo", "Design", "Share"],
    step: (i: number, n: number) => `Step ${i} of ${n}`,
    next: "Next",
    back: "Back",
    tools: "All tools",
    archive: "Patient files",
    lang: "العربية",
    textSize: "Text size",
    contrast: "High contrast",
    p1Title: "Who is this smile for?",
    p1Name: "Patient name",
    p1NamePh: "Type the name (optional)",
    p1ConsentTitle: "Patient consent",
    p1Consent:
      "The patient was told what is captured (a photo of the face and smile), why (to preview a smile design), and how long it is kept. They agreed, and can withdraw and ask for deletion at any time.",
    p1Assist: "A visual aid for the dentist. It does not diagnose anything, and the dentist reviews every result.",
    p1Need: "Tick the consent box to continue.",
    p2Title: "Take a smile photo",
    p2Hint: "Ask the patient to smile and show their teeth. Face the camera, level head, good light.",
    openCamera: "Open camera",
    choosePhoto: "Choose a photo",
    shutter: "Take photo",
    flip: "Flip camera",
    cancel: "Cancel",
    cameraError: "The camera could not open. Allow camera access, or choose a photo instead.",
    reading: "ScreenFinding the smile...",
    p3Title: "Design the smile",
    before: "Before",
    after: "After",
    drag: "Drag to compare before and after",
    looks: "Look",
    natural: "Natural",
    fresh: "Fresh",
    bright: "Bright",
    fine: "Fine tune",
    subtle: "Softer",
    strong: "Brighter",
    notes: "What we see",
    foundMouth: "Smile found.",
    retake: "Retake photo",
    levelOf: ["Very subtle", "Natural", "Fresh", "Bright", "Very bright"],
    optTitle: "Compare options",
    optWhiten: "Whitening",
    optWhitenHint: "Colour only",
    optBond: "Bonding",
    optBondHint: "Repairs edges, natural shine",
    optVeneer: "Veneers style",
    optVeneerHint: "Edges, alignment, sizes, bright",
    optRefused: "Bonding and veneers previews need a clear, sharp photo with separate teeth.",
    optNoOverlay: "The design overlay is not drawn on this photo. The previews above are colour and shape suggestions only.",
    natural_depth: "Natural depth",
    natural_depthHint: "Translucent edges, warmer necks",
    guides: "Show guides",
    guidesHint: "Midline and edge curve",
    guideLegend: "Cyan dashed: dental midline. White: smooth edge curve. Yellow: current edge line. Red: incisal edge. Blue: mesial side. Black: distal side. Cyan: cervical edge (only where gum shows). Pink dots: gum line (only where gum shows).",
    tapTeeth: "Tap a tooth to adjust it.",
    editTitle: "Adjust this tooth",
    longer: "Longer",
    shorter: "Shorter",
    wider: "Wider",
    narrower: "Narrower",
    turnL: "Turn left",
    turnR: "Turn right",
    resetTooth: "Reset tooth",
    done: "Done",
    replay: "Replay reveal",
    report: "Patient report (PDF)",
    reportShare: "Share report",
    tierA: "All checks passed.",
    tierB: "Usable with care. Some checks are borderline.",
    tierC: "Rough idea only. Check every tooth by eye.",
    clinician: "Clinician details",
    chipOk: "passed",
    chipNo: "not passed",
    teethFound: "Separate teeth found",
    outlineQ: "Outline quality",
    offline: "Works offline once installed (add to home screen).",
    shapeTitle: "Shape tools",
    smooth: "Smooth edges",
    smoothHint: "Closes chips and uneven edges",
    straighten: "Straighten",
    straightenHint: "Turns tilted teeth toward the row",
    balance: "Balance sizes",
    balanceHint: "Grows small teeth toward their neighbours",
    shapeRefused: "Shape tools are off: not enough clear, separate teeth in this photo to reshape them honestly.",
    relGood: "Reliable preview",
    relGoodWhy: "Sharp, well lit, teeth clearly visible.",
    relLow: "Low-confidence preview",
    relLowWhy: "Treat this as a rough idea only. Retake for a reliable one:",
    rotate: "Rotate photo",
    live_ready: "Ready. Hold still.",
    live_light: "More light, please.",
    live_dark: "Too bright or too dark. Change the light.",
    live_blur: "Hold still. The picture is soft.",
    live_teeth: "Show the teeth: smile wider or retract the lips.",
    live_closer: "Move closer.",
    burstBtn: "Capture best smile",
    burstHint: "Takes a 2 second burst and keeps the best frame.",
    singleBtn: "Single photo",
    bursting: "Smile! Hold still...",
    picking: "Choosing the best frame...",
    caseId: "Case ID",
    verified: "Capture verified",
    unverified: "Low-confidence capture",
    n_close: "No whole face found, so the teeth were located by colour only. For a reliable result, step back until your whole face is in view, look straight at the camera and smile.",
    n_teeth_ok: "Teeth are visible.",
    n_teeth_no: "Few teeth are showing. Ask for a bigger smile and retake for a better preview.",
    n_tilt: "The head is tilted. Retake with a level head for the best preview.",
    n_level: "The head is level.",
    n_warm: "Teeth have a warm, yellow tone. Whitening will make a clear difference.",
    n_mid: "Teeth have a slightly warm tone.",
    n_light: "Teeth are already light. A subtle look will keep them natural.",
    n_dark: "The mouth is in shadow. Better light gives a more accurate preview.",
    p4Title: "Save and share",
    save: "Save to patient file",
    saved: "Saved to the patient file.",
    download: "Download picture",
    share: "Share with patient",
    shareFail: "Sharing is not available here. Use Download instead.",
    newPatient: "New patient",
    disclaimer: "Visual preview made by software. Not a guarantee of the final result.",
    consentOn: "Consent recorded",
    preview: "Your smile preview",
  },
  ar: {
    brand: "لومينا ألترا",
    steps: ["المريض", "الصورة", "التصميم", "المشاركة"],
    step: (i: number, n: number) => `الخطوة ${i} من ${n}`,
    next: "التالي",
    back: "رجوع",
    tools: "كل الأدوات",
    archive: "ملفات المرضى",
    lang: "English",
    textSize: "حجم الخط",
    contrast: "تباين عالٍ",
    p1Title: "لمن هذه الابتسامة؟",
    p1Name: "اسم المريض",
    p1NamePh: "اكتب الاسم (اختياري)",
    p1ConsentTitle: "موافقة المريض",
    p1Consent:
      "تم إبلاغ المريض بما يتم التقاطه (صورة للوجه والابتسامة) ولماذا (لمعاينة تصميم الابتسامة) ومدة الاحتفاظ بها. وافق المريض، وله الحق في سحب موافقته وطلب الحذف في أي وقت.",
    p1Assist: "أداة بصرية مساعدة للطبيب. لا تشخّص أي حالة، والطبيب يراجع كل نتيجة.",
    p1Need: "فعّل خانة الموافقة للمتابعة.",
    p2Title: "التقط صورة للابتسامة",
    p2Hint: "اطلب من المريض أن يبتسم ويُظهر أسنانه. وجه للكاميرا، رأس مستقيم، إضاءة جيدة.",
    openCamera: "افتح الكاميرا",
    choosePhoto: "اختر صورة",
    shutter: "التقاط",
    flip: "قلب الكاميرا",
    cancel: "إلغاء",
    cameraError: "تعذّر فتح الكاميرا. اسمح بالوصول إلى الكاميرا أو اختر صورة.",
    reading: "جارٍ البحث عن الابتسامة...",
    p3Title: "صمّم الابتسامة",
    before: "قبل",
    after: "بعد",
    drag: "اسحب للمقارنة بين قبل وبعد",
    looks: "المظهر",
    natural: "طبيعي",
    fresh: "منتعش",
    bright: "ناصع",
    fine: "ضبط دقيق",
    subtle: "أهدأ",
    strong: "أكثر نصاعة",
    notes: "ما نراه",
    foundMouth: "تم إيجاد الابتسامة.",
    retake: "إعادة التقاط",
    levelOf: ["هادئ جداً", "طبيعي", "منتعش", "ناصع", "ناصع جداً"],
    optTitle: "خيارات المقارنة",
    optWhiten: "تبييض",
    optWhitenHint: "اللون فقط",
    optBond: "ترميم بالحشو التجميلي",
    optBondHint: "يصلح الحواف ويعطي لمعاناً طبيعياً",
    optVeneer: "نمط القشور",
    optVeneerHint: "الحواف والمحاذاة والأحجام والإشراق",
    optRefused: "معاينة الحشو التجميلي والقشور تحتاج صورة واضحة وحادة بأسنان منفصلة.",
    optNoOverlay: "لم يُرسم تصميم المحيطات على هذه الصورة. المعاينات أعلاه مجرد اقتراحات للون والشكل.",
    natural_depth: "عمق طبيعي",
    natural_depthHint: "حواف شفافة وعنق أدفأ",
    guides: "إظهار الخطوط الإرشادية",
    guidesHint: "خط المنتصف ومنحنى الحافة",
    guideLegend: "Cyan dashed: dental midline. White: smooth edge curve. Yellow: current edge line. Red: incisal edge. Blue: mesial side. Black: distal side. Cyan: cervical edge (only where gum shows). Pink dots: gum line (only where gum shows).",
    tapTeeth: "المس سناً لتعديله.",
    editTitle: "عدّل هذا السن",
    longer: "أطول",
    shorter: "أقصر",
    wider: "أعرض",
    narrower: "أضيق",
    turnL: "أدر لليسار",
    turnR: "أدر لليمين",
    resetTooth: "إعادة السن",
    done: "تم",
    replay: "إعادة العرض",
    report: "تقرير المريض (PDF)",
    reportShare: "مشاركة التقرير",
    tierA: "ثقة المعاينة A: نجحت كل الفحوص وتم العثور على عدد كافٍ من الأسنان الواضحة.",
    tierB: "ثقة المعاينة B: صالحة مع الحذر. بعض الفحوص حدّية.",
    tierC: "ثقة المعاينة C: فكرة تقريبية فقط. لا تعتمد على أدوات الشكل.",
    clinician: "تفاصيل للطبيب",
    chipOk: "نجح",
    chipNo: "لم ينجح",
    teethFound: "أسنان منفصلة تم العثور عليها",
    outlineQ: "جودة المحيط",
    offline: "يعمل دون اتصال بعد التثبيت (أضفه إلى الشاشة الرئيسية).",
    shapeTitle: "أدوات الشكل",
    smooth: "تنعيم الحواف",
    smoothHint: "يغلق التشوّهات والحواف غير المنتظمة",
    straighten: "تعديل الميلان",
    straightenHint: "يميل بالأسنان المائلة نحو الصف",
    balance: "موازنة الأحجام",
    balanceHint: "يكبّر الأسنان الصغيرة نحو جاراتها",
    shapeRefused: "أدوات الشكل متوقفة: لا توجد أسنان واضحة ومنفصلة بما يكفي في هذه الصورة لإعادة تشكيلها بأمانة.",
    relGood: "معاينة موثوقة",
    relGoodWhy: "حادة ومضاءة جيداً والأسنان ظاهرة بوضوح.",
    relLow: "معاينة منخفضة الثقة",
    relLowWhy: "اعتبرها فكرة تقريبية فقط. أعد التصوير للحصول على معاينة موثوقة:",
    rotate: "تدوير الصورة",
    live_ready: "جاهز. ثبّت الهاتف.",
    live_light: "نحتاج إضاءة أكثر.",
    live_dark: "الإضاءة قوية جداً أو ضعيفة جداً. غيّر الإضاءة.",
    live_blur: "ثبّت الهاتف. الصورة غير حادة.",
    live_teeth: "أظهر الأسنان: ابتسم أوسع أو اسحب الشفتين.",
    live_closer: "اقترب أكثر.",
    burstBtn: "التقاط أفضل ابتسامة",
    burstHint: "يلتقط تسلسلاً لمدة ثانيتين ويحتفظ بأفضل لقطة.",
    singleBtn: "صورة واحدة",
    bursting: "ابتسم! ثبّت الهاتف...",
    picking: "جارٍ اختيار أفضل لقطة...",
    caseId: "رقم الحالة",
    verified: "تم التحقق من الالتقاط",
    unverified: "التقاط منخفض الثقة",
    n_close: "صورة مقرّبة: تم إيجاد الأسنان بحسب اللون. تأكد أن المعاينة تبدو سليمة.",
    n_teeth_ok: "الأسنان ظاهرة.",
    n_teeth_no: "الأسنان قليلة الظهور. اطلب ابتسامة أكبر وأعد التقاط الصورة لمعاينة أفضل.",
    n_tilt: "الرأس مائل. أعد التقاط الصورة برأس مستقيم لأفضل معاينة.",
    n_level: "الرأس مستقيم.",
    n_warm: "الأسنان بلون أصفر دافئ. التبييض سيُحدث فرقاً واضحاً.",
    n_mid: "الأسنان بلون دافئ قليلاً.",
    n_light: "الأسنان فاتحة أصلاً. المظهر الهادئ يُبقيها طبيعية.",
    n_dark: "الفم في الظل. إضاءة أفضل تعطي معاينة أدق.",
    p4Title: "احفظ وشارك",
    save: "احفظ في ملف المريض",
    saved: "تم الحفظ في ملف المريض.",
    download: "تنزيل الصورة",
    share: "مشاركة مع المريض",
    shareFail: "المشاركة غير متاحة هنا. استخدم التنزيل.",
    newPatient: "مريض جديد",
    disclaimer: "معاينة بصرية من إنتاج البرنامج. لا تضمن النتيجة النهائية.",
    consentOn: "تم تسجيل الموافقة",
    preview: "معاينة ابتسامتك",
  },
} as const;

/* ------------------------------------------------------------ face engine */

// Inner lip loop, in order.
// MediaPipe face mesh outer lip ring (upper lip left to right, then lower lip right to left)
const OUTER_LIP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const INNER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

function getLandmarker(): Promise<any> {
  return getImageLandmarker();
}

type Pt = { x: number; y: number };
export type Analysis = {
  polygon: Pt[];
  auto: boolean;
  close?: boolean;
  seed?: Pt;
  tiltDeg: number | null;
  face?: FaceGuides;
  /** outer lip ring from the face mesh (only when a whole face was found) */
  outerLip?: Pt[];
};

/** Lines worked out automatically from the 478 face landmarks. All in canvas pixels. */
type FaceGuides = {
  ipl: [Pt, Pt]; // pupil to pupil
  mid: [Pt, Pt]; // forehead point to chin, perpendicular drop used for display
  com: [Pt, Pt]; // mouth corner to mouth corner
  lipMid: Pt;
  comCantDeg: number; // commissure line angle relative to the eye line
  midOffsetPct: number; // mouth centre vs facial midline, % of mouth width (+ = patient's left)
  /** landmark points for the facial thirds */
  marks?: { glabella: Pt; subnasale: Pt; stomion: Pt; menton: Pt; upperLip?: Pt };
  irisPx?: number;
  lowerLip?: Pt[];
  mouthInner?: [Pt, Pt];
  /** head pose estimate from the face mesh (heuristic, not validated); M11 reposition guidance */
  pose?: PoseEstimate;
  /**
   * The landmarker's own head transform (4x4 face-to-camera), decomposed. Zero-centred, so it has no per-person
   * anchor, which is why the report reads this one and keeps `pose` (mesh geometry) as a cross-check only.
   */
  matrixPose?: { yawDeg: number; pitchDeg: number; rollDeg: number } | null;
};

function faceGuides(f: { x: number; y: number }[], w: number, h: number): FaceGuides {
  const P = (i: number): Pt => ({ x: f[i].x * w, y: f[i].y * h });
  const mean = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // iris centres when present (478 points), else the middle of each eye's corners
  const eyeR = f.length > 473 ? P(468) : mean(P(33), P(133));
  const eyeL = f.length > 473 ? P(473) : mean(P(263), P(362));
  const brow = mean(P(168), P(168));
  const chin = P(152);
  const cL = P(61);
  const cR = P(291);
  const ang = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const iplAng = ang(eyeR, eyeL);
  const comAng = ang(cL, cR);
  // facial midline: line through the bridge of the nose and the chin
  const lipMid = mean(P(13), P(14));
  const dx = chin.x - brow.x;
  const dy = chin.y - brow.y;
  const t = ((lipMid.x - brow.x) * dx + (lipMid.y - brow.y) * dy) / (dx * dx + dy * dy);
  const foot = { x: brow.x + t * dx, y: brow.y + t * dy };
  const mouthW = Math.hypot(cR.x - cL.x, cR.y - cL.y) || 1;
  const sign = Math.sign((lipMid.x - foot.x) * (cR.x - cL.x) + (lipMid.y - foot.y) * (cR.y - cL.y));
  return {
    ipl: [eyeR, eyeL],
    mid: [brow, chin],
    com: [cL, cR],
    lipMid,
    lowerLip: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308].map(P),
    mouthInner: [P(78), P(308)],
    irisPx: f.length > 477 ? (Math.hypot(P(469).x - P(471).x, P(469).y - P(471).y) + Math.hypot(P(474).x - P(476).x, P(474).y - P(476).y)) / 2 : undefined,
    marks: { glabella: P(9), subnasale: P(2), stomion: lipMid, menton: chin, upperLip: P(13) },
    comCantDeg: comAng - iplAng,
    midOffsetPct: (sign * Math.hypot(lipMid.x - foot.x, lipMid.y - foot.y) * 100) / mouthW,
  };
}

export async function findSmile(canvas: HTMLCanvasElement): Promise<Analysis> {
  const w = canvas.width;
  const h = canvas.height;
  try {
    const lm = await Promise.race([
      getLandmarker(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 20000)),
    ]);
    const res = lm.detect(canvas);
    const f = res?.faceLandmarks?.[0];
    if (f && f.length > 400) {
      const polygon = INNER_LIP.map((i) => ({ x: f[i].x * w, y: f[i].y * h }));
      const a = f[33];
      const b = f[263];
      const tilt = (Math.atan2((b.y - a.y) * h, (b.x - a.x) * w) * 180) / Math.PI;
      const outerLip = OUTER_LIP.map((i) => ({ x: f[i].x * w, y: f[i].y * h }));
      return { polygon, outerLip, auto: true, tiltDeg: tilt, face: { ...faceGuides(f, w, h), pose: estimatePose(f), matrixPose: poseFromMatrix((res as { facialTransformationMatrixes?: { data?: number[] }[] })?.facialTransformationMatrixes?.[0]?.data ?? null) } };
    }
  } catch (e) {
    console.warn("Face engine unavailable:", e);
  }
  // No whole face in the photo (a close-up of the teeth): look for teeth by colour across the picture.
  return { polygon: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], auto: true, close: true, tiltDeg: null };
}

function ellipse(cx: number, cy: number, rx: number, ry: number): Pt[] {
  return Array.from({ length: 24 }, (_, i) => {
    const t = (i / 24) * Math.PI * 2;
    return { x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry };
  });
}

/* ------------------------------------------------------------ tooth mask */

type Region = {
  x0: number;
  y0: number;
  w: number;
  h: number;
  base: ImageData;
  mask: Float32Array;
  yellow: number;
  luma: number;
  toothShare: number;
};

function buildRegion(src: HTMLCanvasElement, polygon: Pt[], close = false): Region | null {
  const pad = 6;
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - pad);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - pad);
  const x1 = Math.min(src.width, Math.ceil(Math.max(...xs)) + pad);
  const y1 = Math.min(src.height, Math.ceil(Math.max(...ys)) + pad);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 8 || h < 4) return null;

  const m = document.createElement("canvas");
  m.width = w;
  m.height = h;
  const mc = m.getContext("2d")!;
  mc.fillStyle = "#fff";
  mc.beginPath();
  polygon.forEach((p, i) => (i ? mc.lineTo(p.x - x0, p.y - y0) : mc.moveTo(p.x - x0, p.y - y0)));
  mc.closePath();
  mc.fill();
  const poly = mc.getImageData(0, 0, w, h).data;

  const base = src.getContext("2d")!.getImageData(x0, y0, w, h);
  const d = base.data;
  const mask = new Float32Array(w * h);
  let inside = 0;
  let teeth = 0;
  let sy = 0;
  let sl = 0;
  for (let i = 0; i < w * h; i++) {
    if (poly[i * 4 + 3] < 128) continue;
    inside++;
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    // Teeth: bright enough and not red like gum, lip or tongue.
    const ok = close
      ? mx > 105 && r - g < 40 && b < r + 4 && sat < 0.62 && g > 0.7 * r
      : mx > 85 && r - g < 62 && sat < 0.6;
    if (ok) {
      mask[i] = 1;
      teeth++;
      sy += (r + g) / 2 - b;
      sl += 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }
  // Soften the edge so the effect never shows a hard outline.
  blur(mask, w, h, 2);
  blur(mask, w, h, 2);
  return {
    x0,
    y0,
    w,
    h,
    base,
    mask,
    yellow: teeth ? sy / teeth : 0,
    luma: teeth ? sl / teeth : 0,
    toothShare: inside ? teeth / inside : 0,
  };
}

/** Close-up photos: grow the tooth colour from one seed point (auto-picked, or tapped by the dentist). */
function autoSeed(src: HTMLCanvasElement): Pt {
  const w = src.width;
  const h = src.height;
  const d = src.getContext("2d")!.getImageData(0, 0, w, h).data;
  const step = Math.max(8, Math.round(w / 90));
  let best = { x: w / 2, y: h / 2 };
  let bestScore = -1e9;
  for (let y = step * 2; y < h - step * 2; y += step)
    for (let x = step * 2; x < w - step * 2; x += step) {
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let dy = -step; dy <= step; dy += step / 2)
        for (let dx = -step; dx <= step; dx += step / 2) {
          const i = (Math.round(y + dy) * w + Math.round(x + dx)) * 4;
          sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++;
        }
      sr /= n; sg /= n; sb /= n;
      const lum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
      if (sb > sr || sg < 0.7 * sr) continue;
      const score = lum - 3 * (sr - sg) - 0.2 * Math.abs(x - w / 2) * (255 / w) - 0.2 * Math.abs(y - h / 2) * (255 / h);
      if (lum > 110 && score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  return best;
}

function buildSeeded(src: HTMLCanvasElement, seed: Pt): Region | null {
  const w0 = src.width;
  const h0 = src.height;
  const rx = w0 * 0.42;
  const ry = w0 * 0.3;
  const x0 = Math.max(0, Math.floor(seed.x - rx));
  const y0 = Math.max(0, Math.floor(seed.y - ry));
  const x1 = Math.min(w0, Math.ceil(seed.x + rx));
  const y1 = Math.min(h0, Math.ceil(seed.y + ry));
  const w = x1 - x0;
  const h = y1 - y0;
  const base = src.getContext("2d")!.getImageData(x0, y0, w, h);
  const d = base.data;
  // seed colour = mean of a small patch
  let sr = 0, sg = 0, sb = 0, n = 0;
  const pr = Math.max(3, Math.round(w0 / 200));
  for (let dy = -pr; dy <= pr; dy++)
    for (let dx = -pr; dx <= pr; dx++) {
      const xx = Math.round(seed.x - x0 + dx);
      const yy = Math.round(seed.y - y0 + dy);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const i = (yy * w + xx) * 4;
      sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++;
    }
  if (!n) return null;
  sr /= n; sg /= n; sb /= n;
  const sl = 0.299 * sr + 0.587 * sg + 0.114 * sb;
  const sd = sr - sg;
  const sy = sg - sb;
  const mask = new Float32Array(w * h);
  let teeth = 0, yel = 0, lum = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ex = (x + x0 - seed.x) / rx;
      const ey = (y + y0 - seed.y) / ry;
      if (ex * ex + ey * ey > 1) continue;
      const i = (y * w + x) * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      if (Math.abs(l - sl) < 48 && Math.abs(r - g - sd) < 13 && Math.abs(g - b - sy) < 26 && Math.max(r, g, b) > 90) {
        mask[y * w + x] = 1;
        teeth++;
        yel += (r + g) / 2 - b;
        lum += l;
      }
    }
  blur(mask, w, h, 1);
  blur(mask, w, h, 1);
  return { x0, y0, w, h, base, mask, yellow: teeth ? yel / teeth : 0, luma: teeth ? lum / teeth : 0, toothShare: teeth / (w * h) };
}

function blur(a: Float32Array, w: number, h: number, r: number) {
  const t = new Float32Array(a.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < w) {
          s += a[y * w + xx];
          n++;
        }
      }
      t[y * w + x] = s / n;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < h) {
          s += t[yy * w + x];
          n++;
        }
      }
      a[y * w + x] = s / n;
    }
}

/** level 0..1. Removes yellow and lifts brightness inside the tooth mask only. */
function renderAfter(original: HTMLCanvasElement, out: HTMLCanvasElement, region: Region | null, level: number) {
  out.width = original.width;
  out.height = original.height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(original, 0, 0);
  if (!region || level <= 0) return;
  const img = new ImageData(new Uint8ClampedArray(region.base.data), region.w, region.h);
  for (let i = 0; i < region.w * region.h; i++) img.data[i * 4 + 3] = Math.round(region.mask[i] * 255);
  whitenInPlace(img.data, level);
  // put back with full alpha so the photo underneath is replaced, not blended
  for (let i = 0; i < region.w * region.h; i++) {
    const m = region.mask[i];
    if (m <= 0.01) {
      img.data[i * 4] = region.base.data[i * 4];
      img.data[i * 4 + 1] = region.base.data[i * 4 + 1];
      img.data[i * 4 + 2] = region.base.data[i * 4 + 2];
    }
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, region.x0, region.y0);
}

/* ------------------------------------------------------------ utilities */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error("image"));
    im.src = src;
  });
}

function toCanvas(img: CanvasImageSource, iw: number, ih: number, maxW = 1000): HTMLCanvasElement {
  const s = Math.min(1, maxW / iw);
  const c = document.createElement("canvas");
  c.width = Math.round(iw * s);
  c.height = Math.round(ih * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function thumb(c: HTMLCanvasElement, maxW = 480): string {
  const s = Math.min(1, maxW / c.width);
  const t = document.createElement("canvas");
  t.width = Math.round(c.width * s);
  t.height = Math.round(c.height * s);
  t.getContext("2d")!.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL("image/jpeg", 0.8);
}

function clinicName(): string {
  try {
    return JSON.parse(localStorage.getItem("clinicSettings") || "{}").clinicName || "";
  } catch {
    return "";
  }
}

/* ------------------------------------------------------------- component */

function lumaOf(c: HTMLCanvasElement): Uint8Array {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  const out = new Uint8Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return out;
}

export type Graded = {
  c: HTMLCanvasElement;
  analysis: Analysis;
  region: Region | null;
  engine: TeethEngine | null;
  quality: CaptureQuality;
  teethPx: number;
  sam?: SamTeeth | null;
  /** lower-arch tooth boxes in full canvas px (analysis from the SAM pass) */
  lower?: { x0: number; x1: number; y0: number; y1: number }[];
};

export function regrade(c: HTMLCanvasElement, analysis: Analysis, region: Region | null, inst?: Int32Array): Graded {
  const engine = region ? segmentTeeth(region, inst) : null;
  let pts: { x: number; y: number }[] | undefined;
  if (analysis.close && engine && region) {
    const x0 = Math.min(...engine.teeth.map((t) => t.bx)) + region.x0;
    const x1 = Math.max(...engine.teeth.map((t) => t.bx + t.bw)) + region.x0;
    pts = [
      { x: x0 / c.width, y: 0.5 },
      { x: x1 / c.width, y: 0.5 },
    ];
  } else if (!analysis.close) {
    pts = analysis.polygon.map((p) => ({ x: p.x / c.width, y: p.y / c.height }));
  }
  const kS = 640 / c.width;
  const sc640 = document.createElement("canvas");
  sc640.width = 640;
  sc640.height = Math.max(8, Math.round(c.height * kS));
  const sctx = sc640.getContext("2d", { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(c, 0, 0, sc640.width, sc640.height);
  const quality = evaluateCapture({
    sharpLuma: { luma: lumaOf(sc640), width: sc640.width, height: sc640.height },
    luma: lumaOf(c),
    width: c.width,
    height: c.height,
    mouthPoints: pts,
    teethCount: engine ? engine.teeth.length : 0,
  });
  return { c, analysis, region, engine, quality, teethPx: engine ? engine.teeth.reduce((a, t) => a + t.area, 0) : 0 };
}

export async function gradeFrame(c: HTMLCanvasElement): Promise<Graded> {
  const a = await findSmile(c);
  let region: Region | null;
  if (a.close) {
    a.seed = autoSeed(c);
    region = buildSeeded(c, a.seed);
  } else region = buildRegion(c, a.polygon);
  return regrade(c, a, region);
}

/** One careful pass on the chosen frame: one mask per tooth (MobileSAM, zero-shot). Slow, so never run on live frames. */
/** Give up on a step that takes too long, so the screen never sticks on "Reading each tooth". */
/** Crop the photo and the design to the mouth for the saved image and the report, so the drawing is readable. */
function cropBoth(o: HTMLCanvasElement, a: HTMLCanvasElement): { o: HTMLCanvasElement; a: HTMLCanvasElement } {
  const k = designExport.crop;
  if (!k || a !== designExport.canvas) return { o, a };
  const sc = Math.min(2, 1400 / k.sw);
  const mk = (src: HTMLCanvasElement) => { const c = document.createElement("canvas"); c.width = Math.round(k.sw * sc); c.height = Math.round(k.sh * sc); c.getContext("2d")!.drawImage(src, k.sx, k.sy, k.sw, k.sh, 0, 0, c.width, c.height); return c; };
  return { o: mk(o), a: mk(a) };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(id); resolve(v); }, (e) => { clearTimeout(id); reject(e); });
  });
}
const GRADE_LIMIT_MS = 60000; // face + smile reading; a slow phone needs more than 25 s the first time (face engine start)
const SAM_LIMIT_MS = 720000; // the ladder in samClient has its own stall watchdog (no sign of life) and a 240 s cap per try

/** How many end teeth the brightness profile added on the most recent reading (0 when it did not run). */
let lastEndProfileAdded = 0;

export async function refineWithSam(g: Graded, onProgress?: (f: number) => void): Promise<Graded> {
  try {
    const c = g.c;
    // samTeethRobust retries a refused frame at 0.8x and 1.25x and, with no face ROI, inside an automatic tooth-colour ROI
    const k0 = Math.min(1, 1280 / Math.max(c.width, c.height));
    let sc = c;
    if (k0 < 1) {
      sc = document.createElement("canvas");
      sc.width = Math.round(c.width * k0);
      sc.height = Math.round(c.height * k0);
      sc.getContext("2d")!.drawImage(c, 0, 0, sc.width, sc.height);
    }
    let roi: { x: number; y: number; w: number; h: number } | null = null;
    if (!g.analysis.close) {
      const xs = g.analysis.polygon.map((p) => p.x * k0);
      const ys = g.analysis.polygon.map((p) => p.y * k0);
      const mw = Math.max(...xs) - Math.min(...xs);
      const mh = Math.max(...ys) - Math.min(...ys);
      roi = { x: Math.min(...xs) - mw * 0.1, y: Math.min(...ys) - mh * 0.3, w: mw * 1.2, h: mh * 1.6 };
    }
    // End teeth by brightness profile: only on a capture where a face was found. A retracted clinical view has no face and
    // bright plastic retractors exactly where the row ends, and the profile cannot tell them from a shadowed premolar
    // (measured on ex13: it added three teeth on the retractor). So that case keeps the old reading.
    (globalThis as { __samEndProfile?: number }).__samEndProfile = g.analysis.face && !g.analysis.close ? 1 : 0;
    // the inner-lip contour lets the reading tell a shadowed corner tooth from cheek past the lip corner
    const mouth = g.analysis.face && !g.analysis.close ? g.analysis.polygon.map((p) => ({ x: p.x * k0, y: p.y * k0 })) : null;
    const sam = await samRead(sc, roi, onProgress, mouth);
    lastEndProfileAdded = sam?.endProfileAdded ?? 0;
    const k = k0 * (sam?.scale ?? 1);
    if (!sam) { perfLog("reading ended with no usable tooth row on any pass"); return { ...g, sam: null }; }
    const region = buildRegion(c, g.analysis.polygon);
    if (!region) { perfLog("smile region could not be built from the face outline"); return { ...g, sam: null }; }
    // measurement only: the region the engine draws in, its origin and the single factor that maps it to the canvas,
    // so the photo distance of one label unit can be printed per axis instead of derived by hand.
    lastRegionInfo = { w: region.w, h: region.h, x0: region.x0, y0: region.y0, k, k0, samScale: sam?.scale ?? 1, samW: sam.w, samH: sam.h, canvasW: c.width, canvasH: c.height };
    const inst = new Int32Array(region.w * region.h);
    for (let y = 0; y < region.h; y++) {
      const sy = Math.min(sam.h - 1, Math.floor((y + region.y0) * k));
      for (let x = 0; x < region.w; x++) {
        const sx = Math.min(sam.w - 1, Math.floor((x + region.x0) * k));
        inst[y * region.w + x] = sam.labels[sy * sam.w + sx];
      }
    }
    const r = regrade(c, g.analysis, region, inst);
    if (r.engine && sam.upperRowSuspect) (r.engine as { rowSuspect?: boolean }).rowSuspect = true;
    // M16: measure how far the refined contours moved from the classical read.
    // Only when both reads share the same region space (same w/h); a seeded
    // close-up region cannot be compared and is skipped instead of guessed.
    if (r.engine && g.engine && g.engine.w === r.engine.w && g.engine.h === r.engine.h) {
      r.engine.refineShift = measureRefineShift(g.engine.teeth, r.engine.teeth);
      const rs = r.engine.refineShift;
      perfLog(`refinement moved contours: mean ${rs.meanShiftPx}px, max ${rs.maxShiftPx}px, ${rs.flagged} of ${rs.matched} teeth substantially adjusted, +${rs.added}/-${rs.removed} teeth`);
    }
    const lower = sam.lowerBoxes.map((b) => ({ x0: b.x0 / k, x1: b.x1 / k, y0: b.y0 / k, y1: b.y1 / k }));
    if (!r.engine) perfLog(`teeth read (${sam.count}) but the grading step rejected them`);
    return r.engine ? { ...r, sam, lower } : { ...g, sam: null };
  } catch (e) {
    console.warn("SAM unavailable:", e);
    perfLog(`exception after reading: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
    samEngineFailed = true;
    return { ...g, sam: null };
  }
}

function ModePicker({ onChange }: { onChange?: () => void }) {
  const [m, setM] = useState(getSamMode());
  const pick = (v: "fast" | "accurate") => { setSamMode(v); setM(v); onChange?.(); };
  const b = (v: "fast" | "accurate", label: string) => (
    <button type="button" data-testid={`mode-${v}`} aria-pressed={m === v} onClick={() => pick(v)}
      className={`flex-1 rounded-lg px-3 py-2 text-sm border ${m === v ? "border-white/60 font-semibold" : "border-white/15 opacity-70"}`}>{label}</button>
  );
  return (
    <div className="space-y-1" data-testid="mode-picker">
      <div className="flex gap-2">{b("accurate", "Accurate")}{b("fast", "Fast")}</div>
      <p className="text-xs opacity-70">{m === "fast" ? "Fast: shorter wait, but it can miss or mis-trim teeth on some photos. If it refuses, switch to Accurate." : "Accurate: the full reading we validated. Slower on a phone (about 1.5 minutes)."}</p>
    </div>
  );
}

/** set when the tooth-reading engine threw (model load, wasm, memory): the photo is not at fault, so the notice must not tell the user to retake it */
let samEngineFailed = false;

async function sha256(c: HTMLCanvasElement): Promise<string> {
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
  if (!blob) return "";
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type PresetKey = "whiten" | "bonding" | "veneers";
const PRESETS: Record<PresetKey, { level: number; smooth: boolean; straighten: boolean; balance: boolean; enamel: boolean }> = {
  whiten: { level: 0.6, smooth: false, straighten: false, balance: false, enamel: false },
  bonding: { level: 0.4, smooth: true, straighten: false, balance: false, enamel: true },
  veneers: { level: 0.85, smooth: true, straighten: true, balance: true, enamel: true },
};

function paintAfter(
  o: HTMLCanvasElement,
  out: HTMLCanvasElement,
  region: Region | null,
  engine: TeethEngine | null,
  opt: ShapeOptions,
) {
  const hasEdits = !!opt.edits && Object.values(opt.edits).some((e) => e.len || e.wid || e.rot);
  if (engine && region && (opt.smooth || opt.straighten || opt.balance || opt.enamel || hasEdits)) {
    out.width = o.width;
    out.height = o.height;
    const ctx = out.getContext("2d")!;
    ctx.drawImage(o, 0, 0);
    renderTeeth(engine, ctx, region.x0, region.y0, opt);
  } else renderAfter(o, out, region, opt.level);
}

/** Share of upper teeth with visible pink gum right above them. Lip is darker and redder, so only light, low-saturation pink counts. */
function gumVisibleShare(o: HTMLCanvasElement, region: Region, up: { cx: number; bw: number; by: number; bh: number }[]): number {
  const g = o.getContext("2d");
  if (!g || !up.length) return 0;
  let seen = 0;
  for (const t of up) {
    const h = Math.max(4, Math.round(t.bh * 0.2));
    const w = Math.max(4, Math.round(t.bw * 0.5));
    const x = Math.round(t.cx + region.x0 - w / 2), y = Math.round(t.by + region.y0 - h);
    if (x < 0 || y < 0 || x + w > o.width || y + h > o.height) continue;
    const d = g.getImageData(x, y, w, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], sat = (r - gg) / Math.max(1, r);
      if (r > 150 && sat > 0.18 && sat < 0.5 && b > gg * 0.8 && b < r) n++;
    }
    if (n / (w * h) > 0.35) seen++;
  }
  return seen / up.length;
}

function drawGuides(
  cv: HTMLCanvasElement,
  o: HTMLCanvasElement,
  region: Region | null,
  engine: TeethEngine | null,
  showGuides: boolean,
  selected: number | null,
  face?: FaceGuides | null,
  lower: { x0: number; x1: number; y0: number; y1: number }[] = [],
  lips: { inner: Pt[]; outer: Pt[] } | null = null,
  design: Proposal | null = null,
) {
  cv.width = o.width;
  cv.height = o.height;
  const g = cv.getContext("2d")!;
  g.clearRect(0, 0, cv.width, cv.height);
  if (face) {
    const fl = Math.max(2, o.width / 500);
    const ext = (a: Pt, b: Pt, k: number): [Pt, Pt] => [
      { x: a.x - (b.x - a.x) * k, y: a.y - (b.y - a.y) * k },
      { x: b.x + (b.x - a.x) * k, y: b.y + (b.y - a.y) * k },
    ];
    const line = (a: Pt, b: Pt, col: string) => {
      g.strokeStyle = col;
      g.lineWidth = fl;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    };
    const [i0, i1] = ext(face.ipl[0], face.ipl[1], 0.35);
    line(i0, i1, "rgba(226,232,240,0.85)");
    const [m0, m1] = ext(face.mid[0], face.mid[1], 0.25);
    line(m0, m1, "rgba(226,232,240,0.85)");
    const [c0, c1] = ext(face.com[0], face.com[1], 0.3);
    line(c0, c1, "rgba(252,211,77,0.95)");
  }
  if (!engine || !region) return;
  const lw = Math.max(2, o.width / 400);
  if (showGuides) {
    // one outline per tooth, plus each upper tooth's width as a share of the widest one
    const upAll = engine.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
    const widest = Math.max(1, ...upAll.map((t) => t.bw));
    // legend (his): red incisal edge, blue mesial side (towards the midline), black distal side, cyan cervical edge (only where gum is visible)
    const midX = upAll.length ? upAll.map((t) => t.cx).sort((a, b) => a - b)[Math.floor(upAll.length / 2)] : 0;
    const gumSeen = gumVisibleShare(o, region, upAll) >= 0.5;
    for (const t of engine.teeth) {
      const W = t.own.width, H = t.own.height, a = t.own.data;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          if (a[(y * W + x) * 4 + 3] < 128) continue;
          const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1 || a[(y * W + x - 1) * 4 + 3] < 128 || a[(y * W + x + 1) * 4 + 3] < 128 || a[((y - 1) * W + x) * 4 + 3] < 128 || a[((y + 1) * W + x) * 4 + 3] < 128;
          if (!edge) continue;
          const fy = y / H, fx = x / W;
          const incisal = t.incisalDown ? fy > 0.86 : fy < 0.14;
          const cervical = t.incisalDown ? fy < 0.16 : fy > 0.84;
          if (cervical && !gumSeen) continue;
          const mesialRight = t.cx < midX;
          const mesial = fx > 0.5 === mesialRight;
          // his legend: red incisal, cyan cervical, blue mesial, black distal (distal gets a white halo so it shows on dark teeth and gums)
          g.fillStyle = incisal ? "#ef4444" : cervical ? "#22d3ee" : mesial ? "#3b82f6" : "#000000";
          const sz = Math.max(1, lw * 0.9);
          if (!incisal && !cervical && !mesial) { g.fillStyle = "rgba(255,255,255,0.8)"; g.fillRect(t.bx + x + region.x0 - 1, t.by + y + region.y0 - 1, sz + 2, sz + 2); g.fillStyle = "#000000"; }
          g.fillRect(t.bx + x + region.x0, t.by + y + region.y0, sz, sz);
        }
    }
    g.font = `600 ${Math.max(11, Math.round(o.width / 55))}px sans-serif`;
    g.textAlign = "center";
    for (const t of upAll) {
      const txt = `${Math.round((t.bw / widest) * 100)}%`;
      const x = t.cx + region.x0, y = t.by + t.bh + region.y0 + Math.max(14, o.width / 45);
      g.lineWidth = 3;
      g.strokeStyle = "rgba(0,0,0,0.7)";
      g.strokeText(txt, x, y);
      g.fillStyle = "#fff";
      g.fillText(txt, x, y);
    }
    const up = engine.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
    if (up.length >= 3) {
      const pts = up.map((t) => ({ x: t.cx + region.x0, y: t.by + t.bh + region.y0 }));
      // least squares parabola y = a x^2 + b x + c
      const n = pts.length;
      let sx = 0, sx2 = 0, sx3 = 0, sx4 = 0, sy = 0, sxy = 0, sx2y = 0;
      const mx = pts.reduce((a, p) => a + p.x, 0) / n;
      for (const p of pts) {
        const x = p.x - mx;
        sx += x; sx2 += x * x; sx3 += x ** 3; sx4 += x ** 4; sy += p.y; sxy += x * p.y; sx2y += x * x * p.y;
      }
      // solve 3x3
      const M = [
        [sx4, sx3, sx2, sx2y],
        [sx3, sx2, sx, sxy],
        [sx2, sx, n, sy],
      ];
      for (let i = 0; i < 3; i++) {
        let piv = i;
        for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[piv][i])) piv = k;
        [M[i], M[piv]] = [M[piv], M[i]];
        if (Math.abs(M[i][i]) < 1e-9) continue;
        for (let k = 0; k < 3; k++) {
          if (k === i) continue;
          const f = M[k][i] / M[i][i];
          for (let c = i; c < 4; c++) M[k][c] -= f * M[i][c];
        }
      }
      const A = M[0][3] / M[0][0] || 0, B = M[1][3] / M[1][1] || 0, C = M[2][3] / M[2][2] || 0;
      g.lineWidth = lw;
      g.strokeStyle = "#fde047";
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
      g.strokeStyle = "#ffffff";
      g.setLineDash([lw * 4, lw * 3]);
      g.beginPath();
      const xa = pts[0].x - 10, xb = pts[pts.length - 1].x + 10;
      for (let x = xa; x <= xb; x += 6) {
        const y = A * (x - mx) ** 2 + B * (x - mx) + C;
        x === xa ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
      g.setLineDash([]);
      // gum line only when gum is actually visible in this smile; hidden gum means no line and no guess
      if (gumVisibleShare(o, region, up) >= 0.5) {
      g.strokeStyle = "#f472b6";
      g.fillStyle = "#f472b6";
      g.lineWidth = lw;
      g.beginPath();
      up.forEach((t, i) => {
        const x = t.cx + region.x0, y = t.by + region.y0;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.stroke();
      for (const t of up) {
        g.beginPath();
        g.arc(t.cx + region.x0, t.by + region.y0, lw * 2.2, 0, Math.PI * 2);
        g.fill();
      }
      }
    }
    // lip borders (orange): face-mesh lip rings, a real detection, drawn only when a whole face was found
    if (lips) {
      g.strokeStyle = "#f97316";
      g.lineWidth = lw;
      for (const ring of [lips.outer, lips.inner]) {
        g.beginPath();
        ring.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        g.closePath();
        g.stroke();
      }
    }
    // lower arch (analysis only): tooth edges from the lower-row boxes, drawn in the same legend. Edges within 6 px are merged. Incisal edge is the top of the box.
    if (lower.length >= 3 && upAll.length >= 3) {
      const xs = lower.flatMap((b) => [b.x0, b.x1]).sort((a, b) => a - b);
      const merged: number[] = [];
      let grp: number[] = [];
      for (const x of xs) {
        if (grp.length && x - grp[grp.length - 1] > 6) { merged.push(grp.reduce((a, b) => a + b, 0) / grp.length); grp = []; }
        grp.push(x);
      }
      if (grp.length) merged.push(grp.reduce((a, b) => a + b, 0) / grp.length);
      const ytop = lower.reduce((a, b) => a + b.y0, 0) / lower.length, ybot = lower.reduce((a, b) => a + b.y1, 0) / lower.length;
      g.lineWidth = lw;
      for (const b of lower) {
        const mesialLeft = (b.x0 + b.x1) / 2 > midX + region.x0;
        g.strokeStyle = mesialLeft ? "#3b82f6" : "#000000";
        g.beginPath(); g.moveTo(b.x0, b.y0 + (b.y1 - b.y0) * 0.1); g.lineTo(b.x0, b.y1 - (b.y1 - b.y0) * 0.15); g.stroke();
        g.strokeStyle = mesialLeft ? "#000000" : "#3b82f6";
        g.beginPath(); g.moveTo(b.x1, b.y0 + (b.y1 - b.y0) * 0.1); g.lineTo(b.x1, b.y1 - (b.y1 - b.y0) * 0.15); g.stroke();
        g.strokeStyle = "#ef4444";
        g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(b.x1, b.y0); g.stroke();
      }
      void merged; void ytop; void ybot;
    }
    // dental midline between the two most central teeth
    const all = [...engine.teeth].sort((a, b) => a.cx - b.cx);
    if (all.length >= 2) {
      const med = all.reduce((a, t) => a + t.cx, 0) / all.length;
      let best = 0;
      for (let i = 0; i < all.length - 1; i++) {
        if (Math.abs((all[i].cx + all[i + 1].cx) / 2 - med) < Math.abs((all[best].cx + all[best + 1].cx) / 2 - med)) best = i;
      }
      const mxl = (all[best].cx + all[best + 1].cx) / 2 + region.x0;
      g.strokeStyle = "#22d3ee";
      g.lineWidth = lw;
      g.setLineDash([lw * 5, lw * 4]);
      g.beginPath();
      g.moveTo(mxl, region.y0);
      g.lineTo(mxl, region.y0 + region.h);
      g.stroke();
      g.setLineDash([]);
    }
  }
  if (design && design.ok) {
    // design layer: proposed outline per upper tooth (violet, white halo)
    for (const [col, wd] of [["rgba(255,255,255,0.9)", lw * 2.6], ["#c026d3", lw * 1.4]] as const) {
      g.strokeStyle = col;
      g.lineWidth = wd;
      g.lineJoin = "round";
      for (const tt of design.teeth) {
        g.beginPath();
        tt.pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        if (tt.closed) g.closePath();
        g.stroke();
      }
    }
    // tag each tooth with where its outline is anchored: "box" = the detected tooth box set its anchors, "ratio" = the ratios stood in.
    // No outline here is traced from the image, so no tag says so.
    g.font = `bold ${Math.max(10, Math.round(o.width / 90))}px sans-serif`;
    g.textAlign = "center";
    for (const tt of design.teeth) {
      const ys = tt.pts.map((q) => q.y), xs = tt.pts.map((q) => q.x);
      g.fillStyle = tt.src === "ratio" ? "#fde047" : "#e9d5ff";
      const tw = Math.max(...xs) - Math.min(...xs);
      const word = g.measureText(tt.src).width <= tw * 0.95 ? tt.src : tt.src === "ratio" ? "R" : "B"; // narrow tooth: one letter (B box, R ratio) so tags never overlap
      g.fillText(word, (Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys) - 3);
    }
  }
  if (selected !== null) {
    const t = engine.teeth.find((x) => x.id === selected);
    if (t) {
      g.strokeStyle = "#22d3ee";
      g.lineWidth = lw * 1.5;
      g.strokeRect(t.bx + region.x0 - 2, t.by + region.y0 - 2, t.bw + 4, t.bh + 4);
    }
  }
}

function tierOf(q: CaptureQuality | null, e: TeethEngine | null, closeUp = false): "A" | "B" | "C" {
  if ((e as { rowSuspect?: boolean } | null)?.rowSuspect) return "C";
  if (bracesSuspected(e)) return "C";
  if (!q || !q.acceptable) return "C";
  // visible decay or fracture-like dark patches: the shape tools assume sound crowns, so refuse them
  // caries colour prompt is report-only: it no longer changes the tier
  // a mouth-only crop has no face to check viewing angle, midline or age of dentition against: never A
  if (!closeUp && e && e.teeth.length >= 6 && e.medianSolidity >= 0.92) return "A";
  return "B";
}

/** Teeth to mark "check": every tooth when braces are suspected, else the colour-flagged ones. Empty when the photo is plain. */
/** Which cue raised the check flag, for the wording. Braces cue is a screening guess (one braces example, no validation): check by eye. */
function checkCue(e: TeethEngine | null): string {
  if (!e) return "";
  const br = bracesSuspected(e);
  if (br) return "braces-like edges (hardware cue; a screening guess that also fires on some natural edges, check by eye)";
  return "";
}

/** M10.3: teeth whose outline the engine itself rates weak. Advisory: never changes the tier. */
function weakTeeth(e: TeethEngine | null): { id: number; score: number }[] {
  return engineConfidence(e).filter((c) => c.low).map((c) => ({ id: c.id, score: c.score }));
}

function checkTeeth(e: TeethEngine | null): number[] {
  if (!e) return [];
  if (bracesSuspected(e)) return e.teeth.map((t) => t.id);
  return [];
}
/** Photo checks passed (sharp, lit, teeth visible) but braces or decay flags made it tier C: draw the design with a CHECK banner instead of refusing. */
function checkMode(q: CaptureQuality | null, e: TeethEngine | null): boolean {
  return !!q && q.acceptable && checkTeeth(e).length > 0;
}

/** Which failing photo check costs the read most, so the one line names the thing worth changing. A full-smile frame
 *  that fails is almost never failing on resolution, so id order is the wrong order: an unclear mouth, a soft frame or a
 *  blown exposure each cost more than a small file. The weights are our own ordering, not a measured cost. */
const CHECK_COST: Record<string, number> = { mouthVisibility: 4, sharpness: 3, exposure: 2, resolution: 1 };
const costliestCheck = (q: { signals: { id: string; ok: boolean; note: string }[] } | null | undefined) =>
  q ? [...q.signals.filter((x) => !x.ok)].sort((a, b) => (CHECK_COST[b.id] ?? 0) - (CHECK_COST[a.id] ?? 0))[0] ?? null : null;

const RETAKE_TIPS: Record<Lang, Record<string, string>> = {
  en: {
    resolution: "The photo is too small to see the teeth. Use the phone's back camera and hold it about an arm's length away, so the whole smile fills the frame.",
    sharpness: "The photo is blurry. Hold the phone still with both hands, tap the teeth on the screen to focus, and wipe the lens.",
    exposure: "The light is too dark or too bright. Face a window or a lamp, and avoid flash and strong light from behind.",
    mouthVisibility: "The teeth are not clear. Smile wide so the upper teeth show, and look straight at the camera.",
  },
  ar: {
    resolution: "الصورة صغيرة جدا ولا تظهر الأسنان بوضوح. استخدم الكاميرا الخلفية وأبقها على بعد ذراع تقريبا ليملأ الابتسام الإطار.",
    sharpness: "الصورة غير واضحة. ثبّت الهاتف بكلتا اليدين، المس الأسنان على الشاشة للتركيز، وامسح العدسة.",
    exposure: "الإضاءة ضعيفة أو قوية جدا. واجه نافذة أو مصباحا وتجنب الفلاش والضوء من الخلف.",
    mouthVisibility: "الأسنان غير واضحة. ابتسم ابتسامة واسعة لتظهر الأسنان العليا وانظر مباشرة إلى الكاميرا.",
  },
};

const LOOKS = [
  { key: "natural", level: 0.35 },
  { key: "fresh", level: 0.6 },
  { key: "bright", level: 0.85 },
] as const;

export default function Studio() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("studioLang") === "ar" ? "ar" : "en"));
  const [big, setBig] = useState(() => localStorage.getItem("studioBig") === "1");
  const [hc, setHc] = useState(() => localStorage.getItem("studioHc") === "1");
  const [theme, setTheme] = useState<Theme>(() => initialTheme());
  useEffect(() => { applyTheme(theme, hc); }, [theme, hc]);
  const t = T[lang];

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const consentAt = useRef<string | null>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [camError, setCamError] = useState(false);
  // start the small face-tracking download as soon as the photo step opens, so it is ready when the camera is
  useEffect(() => { if (step === 1) void warmFace().catch(() => {}); }, [step]);
  // while the live camera runs (face files already on the device), fetch the tooth models in the background: download only, nothing starts, so tracking is not slowed
  useEffect(() => { if (cameraOn) void warmFace().then(() => ensureSamFiles()).catch(() => {}); }, [cameraOn]);
  const [ro, setRo] = useState<import("@/lib/liveFace").LiveReadout | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const originalRef = useRef<HTMLCanvasElement | null>(null);
  /** Serialisation only: the coordinates document for the frame on screen. No measured value is read back from it. */
  const coordsRef = useRef<ContactExport | null>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);
  const beforeShow = useRef<HTMLCanvasElement>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  // Ruling 6: the case's one analysis resolution, snapshotted when the finder finishes, not re-read per render.
  const [analysisRes, setAnalysisRes] = useState<AnalysisResolution | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [level, setLevel] = useState(0); // whitening removed from the product: never applied
  const [split, setSplit] = useState(50);
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState("");
  // An import that matches an export this device wrote. Its own line, because a notice written into msg is wiped by the read.
  const [provNotice, setProvNotice] = useState("");
  const [engineDown, setEngineDown] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [engine, setEngine] = useState<TeethEngine | null>(null);
  const [lowerBoxes, setLowerBoxes] = useState<{ x0: number; x1: number; y0: number; y1: number }[]>([]);
  const [quality, setQuality] = useState<CaptureQuality | null>(null);
  const [smooth, setSmooth] = useState(false);
  const [straighten, setStraighten] = useState(false);
  const [balance, setBalance] = useState(false);
  const [enamel, setEnamel] = useState(false);
  const [edits, setEdits] = useState<Record<number, ToothEdit>>({});
  const [sel, setSel] = useState<number | null>(null);
  const [showGuides, setShowGuides] = useState(false);
  const [showDetect, setShowDetect] = useState(false); // detected structure lines: advanced, off by default
  const [designNote, setDesignNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [showFace, setShowFace] = useState(true);
  const [preset, setPreset] = useState<PresetKey | null>(null);
  const [thumbs, setThumbs] = useState<Partial<Record<PresetKey, string>>>({});
  const [photoVersion, setPhotoVersion] = useState(0);
  /** last agreement-between-re-reads result for this photo, so the printed report can state it (null until the check is run) */
  const [stability, setStability] = useState<StabilityResult | null>(null);

  const [frameStats, setFrameStats] = useState<FrameStats | null>(null);
  const [agree, setAgree] = useState<{ c: Consensus | null; running: boolean } | null>(null);
  const guideRef = useRef<HTMLCanvasElement>(null);
  const revealed = useRef(0);
  const [live, setLive] = useState<{ ok: boolean; text: string } | null>(null);
  const [burstMsg, setBurstMsg] = useState("");
  const [caseId, setCaseId] = useState("");
  const runRef = useRef(0); // bumped by every new analysis and by Back, so a cancelled analysis cannot pull the user forward
  const sourceRef = useRef<"file" | "camera-guided" | "camera-single" | "camera-burst">("file");
  /** A8.4: wall-clock seconds of the last reading, for the report line. Includes model load on the first photo of a session. */
  const timingRef = useRef<{ total: number; face: number } | null>(null);
  // merged neighbours (very wide blobs) or slivers (very flat blobs) mean the outlines are not real single teeth
  const shapesPlausible = !!engine && engine.teeth.every((t) => t.bw / t.bh <= 1.3 && t.bw / t.bh >= 0.2) && Math.max(...engine.teeth.map((t) => t.area)) <= 2.2 * engine.medianArea;
  const rowSuspect = !!(engine as { rowSuspect?: boolean } | null)?.rowSuspect;
  const shapeOk = !rowSuspect && !!engine && engine.teeth.length >= 4 && engine.medianSolidity >= 0.9 && shapesPlausible && !!quality && quality.signals.find((x) => x.id === "sharpness")!.ok;
  // FAIL CLOSED, ONE RESULT. A frame whose photo checks failed draws no design anywhere on this page, and the same
  // sentence is the design step's head line and the design panel's refusal: computed once here, read by both. A
  // verdict that does not exist (no quality yet) is not a failure, so the report and the panel fixtures, which have
  // no capture verdict at all, keep drawing exactly as they did.
  // ONE SENTENCE, FROM lib, AND IT DOES NOT DEPEND ON THE GATE HAVING EXPLAINED ITSELF. This required `reasons.length > 0`,
  // so a capture that failed a check and recorded no reason produced no refusal and the design was drawn on a rejected frame.
  const captureRefusal = captureRefusalText(quality);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    localStorage.setItem("studioLang", lang);
    return () => {
      document.documentElement.dir = "ltr";
      document.documentElement.lang = "en";
    };
  }, [lang]);
  useEffect(() => localStorage.setItem("studioBig", big ? "1" : "0"), [big]);
  useEffect(() => localStorage.setItem("studioHc", hc ? "1" : "0"), [hc]);

  /* camera */
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  const startCamera = useCallback(
    async (mode: "user" | "environment") => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      setCamError(false);
      try {
        const { stream: s } = await openCamera({ facingMode: mode, portrait: window.innerHeight > window.innerWidth });
        streamRef.current = s;
        watchStreamEnded(s, () => { setCamError(true); stopCamera(); });
        setCameraOn(true);
        setFacing(mode);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            void videoRef.current.play();
          }
        });
      } catch {
        setCamError(true);
        setCameraOn(false);
      }
    },
    [],
  );

  /* process a photo */
  const apply = useCallback((g: Graded) => {
    originalRef.current = g.c;
    setHasPhoto(true);
    setSamOk(!!g.sam);
    setAnalysis(g.analysis);
    setAnalysisRes(resolutionFrom(samStages));
    setRegion(g.region);
    setEngine(g.engine);
    // Measurement only, no behaviour: the engine's per-tooth mask extents and per-stage mask bottoms in working coordinates,
    // so a lost cusp tip can be attributed to the stage that removed it.
    const eng = g.engine;
    (window as unknown as { __masks?: () => unknown }).__masks = () =>
      eng ? eng.teeth.map((t) => {
        const ext = (img?: ImageData) => {
          if (!img) return null;
          let top = -1, bot = -1, lx = -1, rx = -1;
          for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 127) { if (top < 0) top = y; bot = y; if (lx < 0 || x < lx) lx = x; if (x > rx) rx = x; }
          if (top < 0) return null;
          let botCols = 0, spanL = -1, spanR = -1, area = 0;
          for (let x = 0; x < img.width; x++) { const on = img.data[((bot) * img.width + x) * 4 + 3] > 127; if (on) { botCols++; if (spanL < 0) spanL = x; spanR = x; } }
          for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 127) area++;
          return { top: t.by + top, bot: t.by + bot, lx: t.bx + lx, rx: t.bx + rx, botCols, botSpan: spanL < 0 ? null : [t.bx + spanL, t.bx + spanR], fill: area / (img.width * img.height) };
        };
        return { bx: t.bx, by: t.by, bw: t.bw, bh: t.bh, own: ext(t.own), full: ext(t.full) };
      }) : null;
    (window as unknown as { __stages?: () => unknown }).__stages = () => (eng && eng.debugStages) || null;
    (window as unknown as { __lab?: () => unknown }).__lab = () => (eng && eng.debugLab) || null;
    // measurement only: every canvas in the chain, so a resolution question is answered by a print and not an estimate
    (window as unknown as { __sizes?: () => unknown }).__sizes = () => ({ region: lastRegionInfo, crop: (globalThis as unknown as { __samCropOut?: unknown }).__samCropOut ?? getSamCrop(), lab: eng && eng.debugLab && eng.debugLab[0] ? { stage: eng.debugLab[0].stage, w: eng.debugLab[0].w, h: eng.debugLab[0].h } : null });
    setLowerBoxes(g.lower ?? []);
    setQuality(g.quality);
    setSmooth(false);
    setStraighten(false);
    setBalance(false);
    setEnamel(false);
    setEdits({});
    setSel(null);
    setShowGuides(!!g.sam && (tierOf(g.quality, g.engine, !!g.analysis.close) !== "C" || checkMode(g.quality, g.engine))); // no lines on a frame the checks rejected
    setPreset("whiten");
    setPhotoVersion((v) => v + 1);
    setCaseId("");
    void sha256(g.c).then((h) => setCaseId(h.slice(0, 10)));
  }, []);

  const [timing, setTiming] = useState<{ face: number; teeth: number } | null>(null);
  const [samOk, setSamOk] = useState(false);
  const [refining, setRefining] = useState<{ text: string; pct?: number } | null>(null);
  /** Conditions stored with a guided capture; null means the photo was imported, so it was not taken under the guide. */
  const [cond, setCond] = useState<CaptureConditions | null>(null);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [shot, setShot] = useState<GuideShot | null>(null);
  /** The current reading as one session shot, so a guided session can record it against the shot it was taken for. */
  const sessionReading = useMemo<ShotReading | null>(() => {
    if (!engine || !region) return null;
    try {
      const L = measureLines(autoLines({ face: analysis?.face || null, teeth: engine.teeth, region }).lines);
      const nm = (id: string) => { const x = L.find((y) => y.id === id); return x && typeof x.num === "number" ? x.num : null; };
      return { refused: !quality?.acceptable, count: engine.teeth.filter((x) => x.incisalDown).length, cant: nm("incisal-plane"), midline: nm("midline"), gum: null, arc: null, yawEst: cond?.yawDeg ?? null, quality: null };
    } catch { return null; }
  }, [engine, region, analysis, quality, cond]);
  const [refSec, setRefSec] = useState(0);
  useEffect(() => { if (!refining) { setRefSec(0); return; } const t0 = Date.now(); const id = setInterval(() => setRefSec(Math.round((Date.now() - t0) / 1000)), 1000); return () => clearInterval(id); }, [!!refining]); // eslint-disable-line react-hooks/exhaustive-deps
  const [vDims, setVDims] = useState<[number, number]>([4, 3]);
  const [fps, setFps] = useState(0);
  const liveCv = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<{ stop: () => void; last: () => LiveLM | null } | null>(null);
  const quickCv = useRef<HTMLCanvasElement>(null);
  const quickLm = useRef<LiveLM | null>(null);
  const process = useCallback(
    async (c: HTMLCanvasElement, lm?: LiveLM | null) => {
      setBusy(false);
      setSaved(false);
      setMsg("");
      const myRun = ++runRef.current;
      // show the photo with the live-style overlay at once; the real tooth reading refines it in the background
      originalRef.current = c;
      quickLm.current = lm ?? null;
      setHasPhoto(true);
      setEngine(null); setRegion(null); setQuality(null); setAnalysis(null); setTiming(null); setSamOk(false);
      designExport.canvas = null;
      setRefining({ text: "Reading the face" });
      setStep(2);
      try {
        const tA = performance.now();
        if (!lm) { try { const L = await getLandmarker(); quickLm.current = L.detect(toCanvas(c, c.width, c.height, 640))?.faceLandmarks?.[0] ?? null; } catch { /* no quick overlay */ } }
        let g = await withTimeout(gradeFrame(c), GRADE_LIMIT_MS);
        const tB = performance.now();
        if (runRef.current !== myRun) return;
        let note = "";
        samEngineFailed = false;
        let live = true; // late progress from a run that timed out must not overwrite the notice
        // step 1: make sure the tooth models are on the device, with MB progress and a stall timeout of its own (not counted in the reading limit)
        let dlErr = "";
        setRefining({ text: "Preparing the tooth models" });
        const unsub = onSamProgress(() => { if (runRef.current !== myRun) return; const d = samDlState(); if (d.pct < 100) setRefining({ text: `Downloading the tooth models: ${d.loadedMB.toFixed(1)} of ${d.totalMB.toFixed(0)} MB${d.note && !/downloading|ready/.test(d.note) ? ` (${d.note})` : ""}` }); });
        try { await ensureSamFiles(); } catch (e) { dlErr = String((e as Error)?.message ?? e); } finally { unsub(); }
        if (runRef.current !== myRun) return;
        setRefining({ text: "Reading each tooth" });
        // The bar may not read 100 per cent while the reading is still running. It sat at "Reading each tooth 100%" for the
        // 45 seconds it took to give up on the guard frame, and a completion figure over unfinished work is the same lie as
        // claiming a number it does not have. 100 is reserved for the reading having resolved; a second pass has no
        // meaningful percentage, so it shows the pulsing bar instead of a number.
        try {
          if (dlErr) throw new Error("download");
          g = await withTimeout(refineWithSam(g, (f) => { if (live && runRef.current === myRun) setRefining(f > 1 ? { text: "Looking again at a closer crop of the mouth" } : { text: `Reading each tooth ${Math.min(99, Math.round(f * 100))}%`, pct: Math.min(99, Math.round(f * 100)) }); }), SAM_LIMIT_MS);
          const tC = performance.now();
          setTiming({ face: (tB - tA) / 1000, teeth: (tC - tB) / 1000 });
        } catch {
          live = false;
          resetSam();
          g = { ...g, sam: null };
          if (dlErr) note = `The tooth models could not be downloaded: ${dlErr}. Nothing is wrong with your photo. No design is drawn. Check the connection and tap "Try the tooth reading again".`; else note = `The detailed tooth reading took too long, so only a quick estimate is shown and no design is drawn. Retake the photo closer and in better light, or try again.${samReportText() ? "\n" + samReportText() : ""}`;
        }
        if (runRef.current !== myRun) return; // user went Back or started another photo: drop this result
        setEngineDown(samEngineFailed);
        timingRef.current = { total: (performance.now() - tA) / 1000, face: (tB - tA) / 1000 };
        if (!g.sam && !note && !samEngineFailed) {
          const pg = g.analysis.polygon, pxs = pg.map((q) => q.x), pys = pg.map((q) => q.y), mw = Math.max(...pxs) - Math.min(...pxs), mh = Math.max(...pys) - Math.min(...pys);
          if (mw / g.c.width < 0.16 || mh / Math.max(1, mw) < 0.09) { note = "Smile too narrow to read. Only a thin strip of teeth shows. Try a wider smile with the lips apart, closer to the camera, and tap to try again. No design is drawn."; perfLog("refused: mouth too small or too thin"); }
        }
        if (!g.sam && !note && !samEngineFailed) note = `The reading finished (${((performance.now() - tB) / 1000).toFixed(0)} s) but no design is drawn.${getSamMode() === "fast" ? " You are in Fast mode: scroll down, tap Accurate and re-run." : ""} Reason: ${refusalNoteLines(getPerf()).join("; ") || "unknown"}.`;
        if (samEngineFailed) note = `The tooth-reading engine failed on this device. This is not a problem with your photo, and no design is drawn. All three tries failed (worker, smaller input, page):\n${samReportText()}`;
        apply(g);
        setMsg(note);
        setRefining(null);
      } catch (e) {
        if (runRef.current !== myRun) return;
        setRefining(null);
        setMsg(`This photo could not be read (${String((e as Error)?.message ?? e).slice(0, 160)}). Retake it, or choose a different photo. If it keeps happening, reload the page.`);
        setStep(1);
      }
    },
    [apply],
  );

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    sourceRef.current = "file";
    setCond(null); // an imported photo was not taken under the guide, and the report says so
    setFrameStats(null); setAgree(null);
    const url = URL.createObjectURL(f);
    try {
      const im = await loadImage(url);
      const c0 = toCanvas(im, im.naturalWidth, im.naturalHeight, 1280);
      // EXPORT PROVENANCE, NOT A COLOUR DETECTOR. His ruling 2026-12-08: the colour guard is retired and ships no output on any
      // surface, because no cut-off on that measure sits below a clean frame and above an inked one - it missed thin outlines
      // (0.159 % on an inked frame, under the 0.2 % cut-off) and fired on blue nitrile gloves (0.273 % on a clean one, over it).
      // This asks a different question: did this device write this picture? Its limit is stated to the reader: it does not
      // catch a screenshot, another device, or another tool.
      try {
        const m = matchExport(differenceHash(c0.getContext("2d")!.getImageData(0, 0, c0.width, c0.height)));
        setProvNotice(m ? provenanceText(m) : "");
      } catch { /* a canvas that cannot be read is not evidence of provenance */ }
      await process(c0);
    } catch {
      setMsg("This file could not be opened as a photo. Choose a JPG or PNG photo, or use the camera.");
      setBusy(false);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const snap = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    sourceRef.current = "camera-single";
    setFrameStats(null); setAgree(null);
    const c = toCanvas(v, v.videoWidth, v.videoHeight, 1280);
    const lm0 = liveRef.current?.last() ?? null;
    liveRef.current?.stop();
    stopCamera();
    await process(c, lm0);
  };

  const burst = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const frames: HTMLCanvasElement[] = [];
    setBurstMsg(t.bursting);
    for (let i = 0; i < 10; i++) {
      frames.push(toCanvas(v, v.videoWidth, v.videoHeight, 1280));
      await new Promise((r) => setTimeout(r, 200));
    }
    stopCamera();
    setBusy(true);
    setBurstMsg(t.picking);
    const graded: Graded[] = [];
    for (const f of frames) graded.push(await gradeFrame(f));
    const good = graded.filter((g) => g.quality.acceptable);
    const pool = good.length ? good : graded;
    const peak = (g: Graded) => g.quality.score * 0.6 + Math.min(1, g.teethPx / (g.c.width * g.c.height) / 0.08) * 0.4;
    let best = pool[0];
    for (const g of pool) if (peak(g) > peak(best)) best = g;
    sourceRef.current = "camera-burst";
    setFrameStats(null); setAgree(null);
    setBurstMsg("");
    setSaved(false);
    setMsg("");
    setMsg("Reading each tooth...");
    let live = true;
    let bestSam: Graded = best;
    let note = "";
    try {
      bestSam = await withTimeout(refineWithSam(best, (f) => { if (live) setMsg(f > 1 ? "Looking again at a closer crop of the mouth..." : `Reading each tooth... ${Math.min(99, Math.round(f * 100))}%`); }), SAM_LIMIT_MS);
    } catch {
      live = false;
      bestSam = { ...best, sam: null };
      note = `The detailed tooth reading took too long, so only a quick estimate is shown and no design is drawn. Retake the photo closer and in better light, or try again.${samReportText() ? "\n" + samReportText() : ""}`;
    }
    setMsg(note);
    apply(bestSam);
    setBusy(false);
    setStep(2);
  };

  const rotate = async () => {
    const o = originalRef.current;
    if (!o) return;
    const c = document.createElement("canvas");
    c.width = o.height;
    c.height = o.width;
    const x = c.getContext("2d")!;
    x.translate(c.width, 0);
    x.rotate(Math.PI / 2);
    x.drawImage(o, 0, 0);
    setBusy(true);
    apply(await gradeFrame(c));
    setBusy(false);
  };

  const burstRef = useRef<() => Promise<void>>(async () => {});
  burstRef.current = burst;

  /** Watch the smile for up to 8 s, keep the natural frame with the most gum showing, then run the design on it. */
  const trackPeak = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    setBurstMsg("Smile naturally, hold it...");
    const tr = new PeakTracker<HTMLCanvasElement>();
    const samples: FrameSample[] = [];
    let prev: Uint8Array | null = null;
    const t0 = Date.now();
    const tilts: number[] = [];
    const extras: HTMLCanvasElement[] = [];
    let fn = 0;
    const onTilt = (e: DeviceOrientationEvent) => { if (typeof e.gamma === "number" && Number.isFinite(e.gamma)) tilts.push(e.gamma); };
    window.addEventListener("deviceorientation", onTilt);
    try {
      const lm = await getLandmarker();
      while (Date.now() - t0 < 8000 && !tr.done) {
        const small = toCanvas(v, v.videoWidth, v.videoHeight, 640);
        const f = lm.detect(small)?.faceLandmarks?.[0];
        if (f && f.length > 400) {
          const r = measureFrame(small, f, prev);
          prev = r.small;
          try { const g = faceGuides(f, small.width, small.height); samples.push({ eyeDeg: (Math.atan2(g.ipl[1].y - g.ipl[0].y, g.ipl[1].x - g.ipl[0].x) * 180) / Math.PI, comDeg: g.comCantDeg, midPct: g.midOffsetPct, irisRel: (g.irisPx || NaN) / small.width, conf: Number.isFinite(r.m.move) ? 1 / (1 + r.m.move) : undefined }); } catch { /* frame skipped */ }
          tr.add(r.m, () => toCanvas(v, v.videoWidth, v.videoHeight, 1280));
          if (r.m.ok && fn++ % 8 === 0) { extras.push(toCanvas(v, v.videoWidth, v.videoHeight, 1280)); if (extras.length > 4) extras.splice(1, 1); }
        }
        await new Promise((r) => setTimeout(r, 60));
      }
    } catch (e) {
      console.warn("peak tracker unavailable, using burst", e);
    }
    const pick = tr.pick;
    if (!pick) return burstRef.current();
    stopCamera();
    setBusy(true);
    setBurstMsg("");
    sourceRef.current = "camera-burst";
    window.removeEventListener("deviceorientation", onTilt);
    const fsum = summarizeFrames(samples);
    const tsorted = [...tilts].sort((a, b) => a - b);
    setFrameStats(fsum ? { ...fsum, tiltDeg: tsorted.length >= 5 ? tsorted[tsorted.length >> 1] : null } : fsum);
    setSaved(false);
    setMsg("Reading each tooth...");
    const g = await gradeFrame(pick.frame);
    const withSam = await refineWithSam(g, (x) => setMsg(x > 1 ? "Looking again at a closer crop of the mouth..." : `Reading each tooth... ${Math.round(x * 100)}%`));
    const rg = tr.range;
    setMsg("");
    apply(withSam);
    console.info("[peak] gum ratio of picked frame (median of 5)", pick.ratio.toFixed(2), "range seen", rg?.map((x) => x.toFixed(2)).join("-"), "natural frames", tr.natural);
    setBusy(false);
    setStep(2);
    // extra frames of the same smile, analysed after the first result is on screen; the Report shows their agreement when ready
    const capOf = (inp: { face: any; teeth?: any[]; region?: any }) => { const lo5 = inp.face?.lowerLip && inp.face.lowerLip.length > 5 ? inp.face.lowerLip[5] : null, up0 = inp.face?.marks?.upperLip; return suggestCaptureType({ hasFace: !!inp.face, lipGapIris: lo5 && up0 && inp.face?.irisPx ? Math.hypot(lo5.x - up0.x, lo5.y - up0.y) / inp.face.irisPx : null, clearanceCrowns: lipEdgeClearanceCrowns({ lowerLip: inp.face?.lowerLip, ipl: inp.face?.ipl, teeth: inp.teeth || [], region: inp.region }) }).type; };
    const toRes = (g: Graded): FrameRes | null => {
      if (!g.engine || !g.region) return null;
      const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
      const a = autoLines(inp), fs2 = measureLines(a.lines);
      const arc = smileArcFindings(inp).find((x) => x.id === "smile-arc")?.value.split(" ")[0] ?? null;
      return { nUp: g.engine.teeth.filter((t) => t.incisalDown).length, midMm: a.trusted ? fs2.find((x) => x.id === "midline")?.num ?? null : null, gumMm: fs2.find((x) => x.id === "gum-show")?.num ?? null, arc, flagged: checkTeeth(g.engine).length > 0, conf: g.quality ? g.quality.score : null, cap: capOf(inp) };
    };
    const first = toRes(withSam);
    if (first && extras.length >= 2) {
      setAgree({ c: null, running: true });
      const res: FrameRes[] = [first];
      for (const c of extras.slice(0, 3)) {
        try { const r = toRes(await refineWithSam(await gradeFrame(c))); if (r) res.push(r); } catch { /* frame skipped */ }
      }
      setAgree({ c: consensus(res), running: false });
    }
  };
  const trackRef = useRef<() => Promise<void>>(async () => {});
  trackRef.current = trackPeak;

  /* quick view: photo cropped to the mouth with the live-style overlay, shown while the tooth reading runs */
  useEffect(() => {
    if (!refining || step !== 2) return;
    const c = originalRef.current, cv = quickCv.current, lm = quickLm.current;
    if (!c || !cv) return;
    let sx = 0, sy = 0, sw = c.width, sh = c.height;
    if (lm && lm.length > 400) {
      const xs = [61, 291, 78, 308].map((i) => lm[i].x * c.width), ys = [0, 17, 13, 14].map((i) => lm[i].y * c.height);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      sw = Math.min(c.width, (Math.max(...xs) - Math.min(...xs)) * 1.9); sh = Math.min(c.height, sw * 0.6);
      sx = Math.max(0, Math.min(c.width - sw, cx - sw / 2)); sy = Math.max(0, Math.min(c.height - sh, cy - sh / 2));
    }
    const k = Math.min(2, 900 / sw);
    cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
    const g = cv.getContext("2d")!;
    g.drawImage(c, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    // no template overlay on the quick view: a fitted template can look like a wrong trace of the teeth, so show the clean photo and the stage
  }, [refining, step]);

  /* redraw */
  useEffect(() => {
    const o = originalRef.current;
    if (step !== 2 && step !== 3) return;
    if (!o || !afterRef.current || !beforeShow.current) return;
    beforeShow.current.width = o.width;
    beforeShow.current.height = o.height;
    beforeShow.current.getContext("2d")!.drawImage(o, 0, 0);
    if (step === 3) paintAfter(o, afterRef.current, region, engine, { level, smooth, straighten, balance, enamel, edits });
    let design: Proposal | null = null;
    if (engine && region && showGuides) {
      const upT = engine.teeth.filter((t) => t.incisalDown);
      design = rowSuspect
        ? { ok: false, reason: "The tool may have picked up the lower front teeth instead of the upper ones, because another tooth-sized shape sits above the teeth it found. No design is drawn. Retake with the upper front teeth fully visible and in focus, or check the upper teeth by eye." }
        : !shapeOk
        ? { ok: false, reason: "The teeth are not clear and separate enough to draw a design honestly (damaged, merged or crowded outlines). No design is drawn." }
        : proposeOutline(upT, region, gumVisibleShare(o, region, upT) >= 0.5, analysis && !analysis.close && analysis.outerLip ? analysis.polygon : null, checkTeeth(engine));
      if (design.ok && checkMode(quality, engine)) design = { ...design, notes: ["CHECK: " + checkCue(engine) + " was flagged on this photo, so outlines on the marked teeth are less reliable. Verify each marked tooth clinically before using the design. Decay flags: " + INVESTIGATIONAL.en + " " + INVESTIGATIONAL.ar, ...design.notes] };
      if (design.ok && analysis?.close) design = { ...design, notes: ["No face in frame: the facial midline and lips were not checked, so the dental midline is used as the reference.", ...design.notes] };
    } else if (engine && region && (engine as { rowSuspect?: boolean }).rowSuspect) design = { ok: false, reason: "The tool may have picked up the lower front teeth instead of the upper ones, because another tooth-sized shape sits above the teeth it found. No design is drawn. Retake with the upper front teeth fully visible and in focus, or check the upper teeth by eye." };
    else if (engine && region) {
      // TRUTHFULNESS AND FAIL CLOSED. This sentence is the design step's head line and it must describe the panel
      // rendered below it. The panel now refuses on the same string (input.captureRefusal), so when the photo checks
      // failed, both say the same thing and nothing is drawn. When the tier is C for another reason (braces-like
      // edges with the four checks passing) the sentence says only what was graded.
      design = { ok: false, reason: captureRefusal ?? `No design outline is proposed on this photo: the photo was graded ${tierOf(quality, engine, !!analysis?.close)} for a design outline.` };
    }
    const dn = design ? (design.ok ? { ok: true, text: design.notes.join(" ") } : { ok: false, text: design.reason }) : null;
    setDesignNote((p) => (p && dn && p.ok === dn.ok && p.text === dn.text ? p : dn));
    if (guideRef.current) drawGuides(guideRef.current, o, region, engine, showDetect, sel, showFace ? analysis?.face : null, lowerBoxes, analysis && !analysis.close && analysis.outerLip ? { inner: analysis.polygon, outer: analysis.outerLip } : null, design);
    if (guideRef.current && engine && region && design && design.ok && checkMode(quality, engine)) {
      const g2 = guideRef.current.getContext("2d");
      const ids = new Set(checkTeeth(engine));
      if (g2) {
        g2.font = `bold ${Math.max(12, Math.round(o.width / 70))}px sans-serif`;
        g2.fillStyle = "#facc15";
        g2.textAlign = "center";
        for (const t of engine.teeth) if (ids.has(t.id)) g2.fillText(g2.measureText("check").width <= t.bw * 0.95 ? "check" : "!", t.bx + region.x0 + t.bw / 2, t.by + region.y0 - 4);
      }
    }
  }, [step, region, level, hasPhoto, engine, smooth, straighten, balance, enamel, edits, showGuides, sel, showFace, analysis, lowerBoxes, showDetect, shapeOk, quality, captureRefusal]);

  /* option previews (whitening / bonding / veneers style) */
  useEffect(() => {
    const o = originalRef.current;
    if (step !== 3 || !o || !region) return; // option thumbnails are only needed for the report image
    const next: Partial<Record<PresetKey, string>> = {};
    const tmp = document.createElement("canvas");
    (Object.keys(PRESETS) as PresetKey[]).forEach((k) => {
      if (k !== "whiten" && !shapeOk) return;
      paintAfter(o, tmp, region, engine, { ...PRESETS[k] });
      next[k] = thumb(tmp, 360);
    });
    setThumbs(next);
  }, [step, region, engine, shapeOk, photoVersion]);

  const choosePreset = (k: PresetKey) => {
    const pz = PRESETS[k];
    setLevel(0);
    setSmooth(pz.smooth);
    setStraighten(pz.straighten);
    setBalance(pz.balance);
    setEnamel(pz.enamel);
    setEdits({});
    setSel(null);
    setPreset(k);
  };

  /* animated reveal */
  const playReveal = useCallback(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setSplit(50);
      return;
    }
    const t0 = performance.now();
    const dur = 1600;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      setSplit(100 - e * 50);
      if (p < 1) requestAnimationFrame(tick);
    };
    setSplit(100);
    requestAnimationFrame(tick);
  }, []);
  useEffect(() => {
    if (false && step === 2 && hasPhoto && revealed.current !== photoVersion) {
      revealed.current = photoVersion;
      const id = setTimeout(playReveal, 350);
      return () => clearTimeout(id);
    }
  }, [step, hasPhoto, photoVersion, playReveal]);

  const dragMoves = useRef(false);
  const toothAt = (e: React.PointerEvent<HTMLDivElement>): number | null => {
    const o = originalRef.current;
    if (!o || !engine || !region || !shapeOk) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * o.width - region.x0);
    const y = Math.round(((e.clientY - r.top) / r.height) * o.height - region.y0);
    for (const t of [...engine.teeth].sort((a, b) => a.area - b.area)) {
      const lx = x - t.bx;
      const ly = y - t.by;
      if (lx < 0 || ly < 0 || lx >= t.bw || ly >= t.bh) continue;
      if (t.own.data[(ly * t.bw + lx) * 4 + 3] > 100) return t.id;
    }
    return null;
  };
  const bump = (k: keyof ToothEdit, d: number) => {
    if (sel === null) return;
    setPreset(null);
    setEdits((m) => {
      const cur = m[sel] ?? { len: 0, wid: 0, rot: 0 };
      return { ...m, [sel]: { ...cur, [k]: Math.max(-6, Math.min(6, cur[k] + d)) } };
    });
  };
  const notes = useMemo(() => {
    if (!analysis) return [] as string[];
    const out: string[] = [];
    if (analysis.tiltDeg !== null) out.push(Math.abs(analysis.tiltDeg) > 5 ? t.n_tilt : t.n_level);
    if (!region || region.toothShare < (analysis.close ? 0.02 : 0.12)) {
      out.push(t.n_teeth_no);
    } else {
      out.push(t.n_teeth_ok);
      if (region.luma < 110) out.push(t.n_dark);
      else if (region.yellow > 58) out.push(t.n_warm);
      else if (region.yellow > 38) out.push(t.n_mid);
      else out.push(t.n_light);
    }
    return out;
  }, [analysis, region, t]);

  // The grade is a function of the same resolved table the per-tooth widths come from. A refused tooth or a withheld width
  // reference caps it below "usable with care", and the reason is printed beside it. Without this the page graded a case
  // "Reliable preview, usable with care" while two of six teeth were refused directly above it.
  const gradeInfo = useMemo(() => {
    const src = originalRef.current;
    if (!engine || !region || !src) return { reason: null as string | null, refusedCx: [] as number[], measured: {} as Record<string, number>, refused: [] as number[], detectedNotMeasured: [] as number[] };
    try {
      const dd = autoDesign({ face: analysis?.face || null, teeth: engine.teeth, region, refineShift: engine.refineShift }, src);
      if (!dd) return { reason: null as string | null, refusedCx: [] as number[], measured: {} as Record<string, number>, refused: [] as number[], detectedNotMeasured: [] as number[] };
      const rv = resolveFromDesign({ design: dd });
      // THE COUNT GATE: the denominator and the refusal below read one object, computed once inside autoDesign, instead of
      // this block counting teeth off whatever list it happened to hold. It printed "of 7" beside a six-row table before.
      const count = dd.count;
      // A REFUSED TOOTH IS ONE WHOSE CONTOUR WAS FOUND AND DID NOT PASS THE IDENTITY CHECK. This read "everything that is not
      // not_detected", so a tooth with no contour at all arrived here too: it was named once as detected-not-measured and again
      // in the "teeth not verified" count, and a slot with no box was described as though something there had been verified.
      // THE GRADE LINE IS ASSEMBLED IN lib/gradeLine.ts, not here: a rule that has been wrong twice needs a test that can reach
      // it, and a component's inline branch cannot be reached by one. This call is the whole of the page's involvement.
      const gl = assembleGradeLine({ count, rv, lang });
      const refused = gl.refused;
      const notFound = gl.notFound;
      // The same refusal travels to the screening rows as the centre of each refused tooth, so the edge line and the cant are
      // fitted through verified teeth only instead of through a box the table has already disowned.
      const bad = new Set([...rv.unverified, ...rv.notDetected]);
      const refusedCx = tracedContours(dd).filter((t) => bad.has(t.fdi)).map((t) => t.pts.reduce((a, q) => a + q.x, 0) / t.pts.length);
      const why = gl.lines;
      // What the table actually printed, kept for the archive and its export. A refused tooth contributes nothing here:
      // the same bad set that withholds its row withholds its numbers, so a saved case cannot carry a figure the page refused.
      const measured: Record<string, number> = {};
      // A WIDTH THE TABLE WITHHOLDS IS NOT SAVED AS A NUMBER. The archive read the identity refusal alone, so a tooth whose
      // width the per-tooth table refuses for want of a boundary was still written as "21 width vs reference (percent) 101.4":
      // a figure the page beside it withheld, surviving into the file a dentist keeps. The state comes from the table's own
      // function, never from a second rule here.
      const widthWithheld = withheldWidthFdis(dd, rv.teeth.map((x) => ({ fdi: x.fdi, identity: x.identity })));
      // rv.teeth carries Resolved fields ({value} or {withheld}), not plain numbers: read .value and nothing else, so a
      // withheld cell stores nothing rather than a zero. widthPctMeasured is the measured column (traced mm over the
      // reference's denominator), not the proposal's width ratio, which would store the outline's number as a measurement.
      const val = (r: unknown) => (r && typeof r === "object" && "value" in r ? (r as { value: unknown }).value : undefined);
      for (const t of count.disagree ? [] : rv.teeth) {
        if (bad.has(t.fdi) || widthWithheld.has(t.fdi)) continue;
        const wp = val(t.widthPctMeasured);
        const wh = whSurface(t.wh).entry;
        if (typeof wp === "number" && Number.isFinite(wp)) measured[`${t.fdi} width vs reference (percent)`] = wp;
        if (typeof wh === "number" && Number.isFinite(wh)) measured[`${t.fdi} width / crown height`] = wh;
      }
      return { reason: why.length ? why.join("; ") : null, refusedCx, measured, refused: gl.refusedOrNotFound, detectedNotMeasured: count.detectedNotMeasured, tracedNone: rv.teeth.length === 0 };
    } catch {
      // FAIL CLOSED: a resolver failure used to return no reason, which reads as "nothing wrong" and left the grade
      // uncapped. It now carries a reason, so the tier is capped and the page says the check itself failed.
      return { reason: "the grade check could not run on this photo", refusedCx: [] as number[], measured: {} as Record<string, number>, refused: [] as number[], detectedNotMeasured: [] as number[], tracedNone: false };
    }
  }, [engine, region, analysis, photoVersion, lang]);
  // PARTIAL DOES NOT CAP THE GRADE (gradeLine.ts reads the identity refusals only), so the line keeps its three and names the
  // partial teeth beside them: a reader who stops at "3 of 6 outlines not confirmed" must not conclude the fourth tooth was fine.
  const partialPlaced = designExport.partial.slice();
  const gradeCap = gradeInfo.reason ? gradeCapWithPartials(gradeInfo.reason, partialPlaced, lang) : null;
  // THE HEADLINE IS THE BINDING CLAIM. When the reading itself was refused, the grade reason above still counts teeth off the
  // design object that autoDesign built from whatever boxes survived, which on frame 135125 printed "2 not found: 13, 23"
  // beside a banner saying nothing could be read: the reader takes the weaker of the two as permission. The refused reading
  // gets its own line, and the boxes the finder still had are named as boxes.
  const readRefused = /reading ended with no usable tooth row|pass \d+x\d+: refused/.test(msg);
  const finderBoxes = (engine?.teeth ?? []).filter((x) => x.incisalDown).length;
  // A case with nothing traced prints the reason on every surface that would otherwise be blank, never an empty panel.
  const nothingTraced = !!gradeInfo.tracedNone && !readRefused;
  // FAIL CLOSED, ONE PLACE. The grade-cap sentence names teeth whose outlines are unverified and caps a grade that exists to
  // describe a design. On a frame whose photo checks failed no design is drawn, so the sentence would describe a drawing that
  // does not exist: the refusal card is the only thing that speaks about this frame's design. The no-outline and refused-read
  // lines stay, because those frames have no outlines to draw from at all.
  const gradeLine = nothingTraced ? noOutlinesLine(lang) : readRefused ? readRefusedLine(finderBoxes, lang) : captureRefusal ? "" : gradeCap ? gradeCapLine(gradeCap, lang) : "";
  const tier = gradeCap || readRefused ? ("C" as const) : tierOf(quality, engine, !!analysis?.close);
  const levelWord = t.levelOf[Math.min(4, Math.floor(level * 5))];

  // THE PATIENT FOOTER, computed once. Both the card that is downloaded or shared and the Share step that shows it read this
  // one string, so what the dentist sees before sending is exactly what goes out, and the count line comes from the same count
  // object the Design, Tracing and Report surfaces read rather than from a copy of the sentence.
  // The panel publishes the crowns it stroked on an event, because it is a canvas: without this the footer memo keeps the
  // sentence it computed before the design existed, and a card can go out describing a design that was drawn after it.
  const [designDrawnVersion, setDesignDrawnVersion] = useState(0);
  useEffect(() => {
    const bump = () => setDesignDrawnVersion((v) => v + 1);
    window.addEventListener("lumina:design-drawn", bump);
    return () => window.removeEventListener("lumina:design-drawn", bump);
  }, []);
  const patientFooter = useMemo(
    () => shareFooterText({ acceptable: !!quality?.acceptable, tier, capReason: captureRefusal ?? gradeCap, caseId, refused: gradeInfo.refused, detectedNotMeasured: gradeInfo.detectedNotMeasured, nothingTraced, resolution: resolutionLine(analysisRes, lang === "ar" ? "ar" : "en"), designRefused: designExport.refused?.sentence ?? null, designDrawn: designExport.drawn, designWithheld: designExport.withheld, cardLayer: designExport.layer, lang: lang === "ar" ? "ar" : "en" }),
    [quality, tier, gradeCap, captureRefusal, caseId, gradeInfo, nothingTraced, analysisRes, lang, designDrawnVersion],
  );

  /* compare slider */
  const dragging = useRef(false);
  const setFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };

  /* outputs */
  const composite = (): HTMLCanvasElement | null => {
    const o0 = originalRef.current;
    const a0 = designExport.canvas || afterRef.current;
    const { o, a } = o0 && a0 ? cropBoth(o0, a0) : { o: o0 as HTMLCanvasElement, a: a0 as HTMLCanvasElement };
    if (!o || !a) return null;
    const w = 900;
    const h = Math.round((o.height / o.width) * w);
    const bar = 90;
    const c = document.createElement("canvas");
    c.width = w * 2;
    c.height = h + bar;
    const x = c.getContext("2d")!;
    x.fillStyle = "#0b1220";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(o, 0, 0, w, h);
    x.drawImage(a, w, 0, w, h);
    x.fillStyle = "rgba(0,0,0,0.55)";
    x.fillRect(0, 0, 150, 48);
    x.fillRect(w, 0, 150, 48);
    x.fillStyle = "#fff";
    x.font = "bold 28px sans-serif";
    const pv = previewLabels(lang === "ar" ? "ar" : "en");
    x.fillText(pv.before, 18, 34);
    x.fillText(pv.design, w + 18, 34);
    x.font = "22px sans-serif";
    x.fillStyle = "#cbd5e1";
    const clinic = clinicName();
    // Arabic canvas text needs its own direction and anchor, or the sentence wraps with its full stop on the wrong side.
    const rtl = lang === "ar";
    x.direction = rtl ? "rtl" : "ltr";
    x.textAlign = rtl ? "right" : "left";
    const fx = rtl ? c.width - 18 : 18;
    x.fillText(`${clinic ? clinic + "  |  " : ""}${pv.disclaimer}`, fx, h + 40);
    // This footer is what the patient receives, so it carries the cap reason and names the teeth with no measurement.
    // Every word of the patient's footer comes from the shared string list, so an Arabic card cannot name a refused tooth in English.
    x.fillText(patientFooter, fx, h + 72);
    // Provenance: the card the patient receives is an export this device wrote, so its hash is kept and a re-import of it is
    // recognised. This is the check that replaces the colour guard, and its limit is stated wherever it fires.
    try { recordExport("patient preview card", x.getImageData(0, 0, c.width, c.height)); } catch { /* an unreadable canvas records nothing */ }
    x.direction = "ltr";
    x.textAlign = "left";
    return c;
  };

  const coverDraw = (x: CanvasRenderingContext2D, im: CanvasImageSource, iw: number, ih: number, dx: number, dy: number, dw: number, dh: number) => {
    const sc = Math.max(dw / iw, dh / ih);
    const sw = dw / sc;
    const sh = dh / sc;
    x.save();
    x.beginPath();
    x.roundRect(dx, dy, dw, dh, 18);
    x.clip();
    x.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, dy, dw, dh);
    x.restore();
  };

  const wrap = (x: CanvasRenderingContext2D, text: string, mx: number, y: number, maxW: number, lh: number): number => {
    const words = text.split(" ");
    let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (x.measureText(test).width > maxW && line) {
        x.fillText(line, mx, y);
        y += lh;
        line = w;
      } else line = test;
    }
    if (line) {
      x.fillText(line, mx, y);
      y += lh;
    }
    return y;
  };

  const buildReport = async (compact = true): Promise<HTMLCanvasElement | null> => {
    const o0 = originalRef.current;
    const a0 = designExport.canvas || afterRef.current;
    if (!o0 || !a0) throw new Error("the design image is not ready yet (the tooth reading has not finished)");
    if (!engine || !region) throw new Error("no tooth reading to report on");
    const { o, a } = cropBoth(o0, a0);
    const input = { face: analysis?.face || null, teeth: engine.teeth, region, refineShift: engine.refineShift };
    const rows = reportRows(input, o0, undefined, agree, frameStats);
    let d3: AutoDesign | null = null;
    try { d3 = autoDesign(input, o0, undefined); } catch { d3 = null; }
    // Serialisation only: the same AutoDesign the report already has, written out as numbers (lumina.contacts/1). Nothing
    // below reads it, so no measured value can move because of it.
    coordsRef.current = d3 ? await studioContactExport(o0, d3, { commit: __BUILD_ID__ }) : null;
    const sc = d3 ? (d3.scaleTag === "calibrated" ? "caliper calibrated" : "no millimetre scale (pixels and percent of a central width only; enter a caliper width for mm)") : "scale not available";
    const flags: string[] = [];
    if (quality) for (const sg of quality.signals) if (!sg.ok && !sg.warnOnly) flags.push(`photo check "${sg.id}" did not pass, so tooth boxes may be off`);
    if (engine && bracesSuspected(engine)) {
      const nHw = engine.teeth.filter((t) => tooth_hardware(t) >= 0.12).length;
      flags.push(`Braces or brackets look present on about ${nHw} of ${engine.teeth.length} teeth: outlines are less reliable there.${bracketProxy(engine).length ? ` Bracket-like marks (proxy, smoke test only, not validated localization) on ${bracketProxy(engine).length} teeth.` : ""}`);
    }
    if (engine && weakTeeth(engine).length) flags.push(`Weak outline on ${weakTeeth(engine).length} of ${engine.teeth.length} teeth (heuristic confidence under ${LOW_CONFIDENCE}, from mask solidity, edge contrast, size and grain): ${weakTeeth(engine).map((t) => `#${t.id}`).join(", ")}. Check those outlines by eye.`);
    if (stability) {
      // Only when the check was actually run on this photo: it measures agreement between re-reads, not accuracy, and the
      // report says so rather than presenting a stable count as a verified one.
      flags.push(`Agreement between re-reads (run by hand, optional): ${stabilityNote(stability)}`);
    }
    // Dental midline direction: the report used to say it is not measured. The two central outlines carry a trusted axis
    // (three independent readings agreeing within 12 deg, otherwise null), so their mean is an estimate worth stating, with
    // the spread, while the line drawn on the design stays vertical.
    if (d3) {
      const cents = d3.traced.filter((x) => (x.fdi === 11 || x.fdi === 21) && x.axisDeg !== null);
      if (cents.length === 2) {
        const a = cents[0].axisDeg as number, b = cents[1].axisDeg as number;
        const mean = Math.round(((a + b) / 2) * 10) / 10;
        const spread = Math.round(Math.abs(a - b) * 10) / 10;
        flags.push(`Dental midline direction (estimate): the two central outlines lean ${a}° and ${b}° from the facial midline (mean ${mean}°, they differ by ${spread}°). Positive means the biting edge leans toward the image right. The midline line on the drawing is still drawn vertical, so check the tilt by eye against this number.`);
      }
    }
    if (d3) {
      // Contact points from the traced outlines. A contact is where two neighbouring outlines come closest; the pair is
      // taken in the order the outlines sit across the photo, so nothing is invented for a tooth that was not traced.
      const outs = d3.teeth.filter((t) => t.real && t.real.length >= 3).map((t) => ({ fdi: t.fdi, poly: t.real as { x: number; y: number }[] }));
      const cs = rowContacts(outs);
      if (cs.length < 2) {
        // ABSENCE READ AS A PASS. With fewer than two traced neighbouring pairs this block pushed nothing, so the report said
        // nothing about contacts at all, and a reader cannot tell "no contact was found" from "no contact was read". The gap
        // is named in the vocabulary the screening rows use, with the count it was read from.
        flags.push(`Contacts between neighbours: ${noContactSentence(outs.length, d3.teeth.length, cs.length)}`);
      } else {
        const meet = cs.filter((r) => r.contact.gapPx <= 2);
        const apart = cs.filter((r) => r.contact.gapPx > 2);
        const hs = meet.map((r) => r.contact.heightShare).sort((x, y) => x - y);
        const medH = hs.length ? Math.round(hs[Math.floor(hs.length / 2)] * 100) : null;
        flags.push(`Contacts between neighbours (read from the traced outlines; no contact point is drawn on the design): the contact between two neighbouring teeth is where their outlines come closest. ${meet.length} of ${cs.length} neighbouring pairs meet, meaning the two outlines touch or overlap by up to 2 px${medH === null ? "" : `, at a median height of ${medH}% of the traced crown above the biting edge`}.${apart.length ? ` ${apart.length} pair${apart.length === 1 ? " stands" : "s stand"} further apart (${apart.map((r) => `${r.a}/${r.b} by ${Math.round(r.contact.gapPx)} px`).join(", ")}), so no contact is read there; check by eye whether that is a real gap between the teeth or a shadow between two outlines.` : ""}`);
      }
    }
    if (lastEndProfileAdded > 0) {
      // The ends of the row came from a brightness profile, so their outlines are boxes rather than traced shapes.
      flags.push(`${lastEndProfileAdded} tooth/teeth at the ends of the row were found by a brightness profile, not by the tooth model: their outline is a box, so treat the shape and width of ${lastEndProfileAdded === 1 ? "that tooth" : "those teeth"} as approximate, and check the gum and contact edges by eye.`);
    }
    if (engine) {
      // Gum-line consistency: the mask top IS the gum line where the gum is visible (measured), but as a line it can be
      // uneven enough that crown height and the width/height ratio should not be read off it. Named, never corrected.
      const gl = gumLineCheck(engine.teeth.filter((t) => t.incisalDown).map((t) => ({ cx: t.cx, yTop: t.by, bh: t.bh })));
      if (gl) flags.push(gl.label);
    }
    if (engine) {
      // Our own geometry checks over the outlines we already have: a contradiction is named on the report instead of
      // passing as a clean result. Nothing here adds a tooth, moves an outline or changes a number.
      const geo = geometryChecks(engine.teeth.filter((t) => t.incisalDown).map((t) => ({ id: t.id, cx: t.cx, bw: t.bw, bh: t.bh })));
      if (geo.length) { flags.push(geometrySummary(geo)); for (const g of geo) flags.push(g.label); }
    }
    else if (engine && lesionFlags(engine).length) flags.push(`Possible decay colour cue on ${lesionFlags(engine).length} tooth/teeth: possible, needs clinical exam (colour only, not a diagnosis; ~29% of non-decay dev photos also carry a flag). ${INVESTIGATIONAL.en}`);
    return renderDentistReport({
      before: o, design: a, rows, goals: GOAL, sources: SRC, design3: d3, flags,
      // One resolved object for the whole report: the width column, its reference and the named message all read from it.
      resolved: resolveFromDesign({ design: d3 ?? { teeth: [] } }),
      clinic: clinicName() || "", patient: name.trim(), caseId: caseId || "", date: new Date().toLocaleDateString(),
      captureLine: `Photo capture: the four checks it makes are sharpness, even lighting, resolution and mouth framing; ${quality?.acceptable ? "all four passed" : "at least one did not pass, treat as a rough idea"}. The gum margin is not one of those four: the capture step does not look at the gum margin, the lip or the gingival display, so a passed capture is not a claim that the crowns are fully visible. This report does check the gum margin once the outlines exist, and says on each tooth where it could not.${cond && typeof cond.sharpness === "number" && cond.sharpness < 3 ? ` Focus reading is low (${cond.sharpness}); the photo may be soft, and only the edge-energy test passed.` : ""} Source: ${sourceRef.current === "camera-guided" ? "guided capture (locked shutter)" : "imported photo, not captured under the guide"}.${cond ? ` ${conditionsLine(cond)}` : ""}${timingRef.current ? ` Reading time on this device: ${timingRef.current.total.toFixed(0)} s (face ${timingRef.current.face.toFixed(0)} s; includes loading the tooth models on the first photo of a session). Memory use is not measured.` : ""} ${marginVerdict(d3).sentence}`,
          resolutionLine: resolutionLine(analysisRes, lang === "ar" ? "ar" : "en"),
      scaleLine: sc, consentRecorded: !!consentAt.current, calibrated: !!d3 && d3.scaleTag === "calibrated", compact,
    });
  };

  const [rep, setRep] = useState<{ url: string; pdf: Blob; full?: boolean; pdfCompact?: Blob } | null>(null);
  const [repBusy, setRepBusy] = useState("");
  const openReport = async (compact = true) => {
    if (repBusy) return;
    setRepBusy("Building the report...");
    try {
      await new Promise((r) => setTimeout(r, 30)); // let the status paint first
      const c = await buildReport(compact);
      if (!c) throw new Error("nothing to report on");
      const jpg: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
      if (!jpg) throw new Error("could not encode the report image");
      const pdf = jpegToPdf(new Uint8Array(await jpg.arrayBuffer()), c.width, c.height, "Smile analysis report");
      if (rep) URL.revokeObjectURL(rep.url);
      setRep({ url: URL.createObjectURL(jpg), pdf, full: !compact, pdfCompact: compact ? pdf : rep?.pdfCompact });
      setRepBusy("");
    } catch (e) {
      setRepBusy("");
      setMsg(`Report failed at the build step: ${String((e as Error)?.message ?? e)}. Tap Report to try again.`);
    }
  };
  const downloadReport = (full = false) => {
    if (!rep) return;
    const url = URL.createObjectURL(full ? rep.pdf : (rep.pdfCompact ?? rep.pdf));
    const a = document.createElement("a");
    a.href = url;
    a.download = `smile-report-${caseId || Date.now()}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const shareReport = async () => {
    if (!rep) return;
    const file = new File([rep.pdfCompact ?? rep.pdf], "smile-report.pdf", { type: "application/pdf" });
    const nav: any = navigator;
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: "Smile analysis report" }); } catch { /* cancelled */ }
    } else setMsg(t.shareFail);
  };

  const download = () => {
    const c = composite();
    if (!c) return;
    const a = document.createElement("a");
    a.download = `smile-preview-${Date.now()}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
    const coords = coordsRef.current;
    if (coords) {
      // The coordinates that belong to this picture, as numbers beside it: the frame hash and the contacts, no name, no case ID.
      const b = new Blob([JSON.stringify(coords, null, 2)], { type: "application/json" });
      const j = document.createElement("a");
      j.href = URL.createObjectURL(b);
      j.download = `${coords.frame.id}.contacts.json`;
      j.click();
      setTimeout(() => URL.revokeObjectURL(j.href), 5000);
    }
  };

  /** Ruler calibration: tap two marks of a ruler in the photo, enter their distance in mm. Gives mm at the ruler's own depth only. */
  const [rulerOpen, setRulerOpen] = useState(false);
  const [rulerPts, setRulerPts] = useState<{ x: number; y: number }[]>([]);
  const [rulerMm, setRulerMm] = useState("10");
  const [rulerNote, setRulerNote] = useState("");
  const rulerImg = useMemo(() => { const o = originalRef.current; if (!rulerOpen || !o) return ""; const t = toCanvas(o, o.width, o.height, 1200); return t.toDataURL("image/jpeg", 0.85); }, [rulerOpen]);
  const applyRuler = () => {
    const o = originalRef.current;
    const mm = Number(rulerMm);
    if (!o || rulerPts.length !== 2 || !(mm > 0.5 && mm < 200)) { setRulerNote("Tap two marks and enter a distance between 0.5 and 200 mm."); return; }
    const k = o.width / Math.min(1200, o.width);
    const px = Math.hypot(rulerPts[1].x - rulerPts[0].x, rulerPts[1].y - rulerPts[0].y) * k;
    const ppm = px / mm;
    if (px < 40) { setRulerNote("The two marks are too close together to give a reliable scale. Pick marks further apart (at least 40 px in the photo)."); return; }
    setRulerScale(ppm);
    setRulerNote(`Scale set: ${ppm.toFixed(1)} px per mm (${px.toFixed(0)} px for ${mm} mm). mm values are valid for teeth at the ruler's own depth; teeth set back from the ruler read slightly low.`);
    setRulerOpen(false);
  };
  /** One tap: save this capture's mouth crop and the finder's own log as a file on the device, so a failure can be replayed exactly. Nothing is uploaded. */
  const saveReadingData = async () => {
    const o = originalRef.current;
    if (!o) return;
    const r = region as unknown as { x0: number; y0: number; w: number; h: number } | null;
    const x0 = Math.max(0, Math.round(r?.x0 ?? 0)), y0 = Math.max(0, Math.round(r?.y0 ?? 0));
    const w = Math.min(o.width - x0, Math.round(r?.w ?? o.width)), h = Math.min(o.height - y0, Math.round(r?.h ?? o.height));
    const cc = document.createElement("canvas"); cc.width = Math.max(1, w); cc.height = Math.max(1, h);
    cc.getContext("2d")!.drawImage(o, x0, y0, w, h, 0, 0, cc.width, cc.height);
    const data = {
      kind: "lumina-reading-data", version: 2, at: new Date().toISOString(), frame: { w: o.width, h: o.height }, crop: { x0, y0, w, h },
      source: sourceRef.current, conditions: cond,
      teeth: engine?.teeth.map((t) => {
        // final mask: 1 bit per pixel of the tooth box (row by row), base64, plus the shape scores the gates use
        const px = t.own.data, nb = Math.ceil((t.bw * t.bh) / 8), bits = new Uint8Array(nb);
        for (let i = 0; i < t.bw * t.bh; i++) if (px[i * 4 + 3] > 127) bits[i >> 3] |= 1 << (i & 7);
        let bin = ""; for (let i = 0; i < bits.length; i++) bin += String.fromCharCode(bits[i]);
        return { id: t.id, bx: t.bx, by: t.by, bw: t.bw, bh: t.bh, area: t.area, solidity: Math.round(t.solidity * 100) / 100, maskBits: btoa(bin) };
      }) ?? [],
      refineShift: engine?.refineShift ?? null,
      finderLog: ((globalThis as { __samPerf?: string[] }).__samPerf ?? []).slice(-200),
      // Ruling 6: the case's one analysis resolution, each stage's actual resolution, why the ladder stepped down, and the
      // confidence grade under its own name so neither can be read for the other.
      analysis_resolution_px: analysisRes?.px ?? 0,
      analysis_stages: analysisRes?.stages ?? null,
      resolution_step_down: analysisRes?.stepDown ?? [],
      resolution_verdict: resolutionVerdict(analysisRes),
      confidence_grade: tier,
      mouthCropJpegBase64: cc.toDataURL("image/jpeg", 0.92).split(",")[1],
    };
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const file = new File([blob], `lumina-reading-${Date.now()}.json`, { type: "application/json" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try { if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: "Lumina reading data" }); return; } } catch { /* fall back to download */ }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const share = async () => {
    const c = composite();
    if (!c) return;
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], "smile-preview.png", { type: "image/png" });
    const nav: any = navigator;
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: t.preview, text: t.disclaimer });
        return;
      } catch {
        return;
      }
    }
    setMsg(t.shareFail);
  };

  const save = () => {
    const o0 = originalRef.current;
    const a0 = designExport.canvas || afterRef.current;
    const { o, a } = o0 && a0 ? cropBoth(o0, a0) : { o: o0 as HTMLCanvasElement, a: a0 as HTMLCanvasElement };
    if (!o || !a) return;
    try {
      const archive = JSON.parse(localStorage.getItem("patientArchive") || "[]");
      const when = new Date();
      archive.push({
        id: Date.now(),
        date: when.toLocaleDateString(),
        patientName: name.trim() || `Unnamed patient ${archive.length + 1}`,
        // Nothing computes a prioritisation index on this path, so none is stored. A stored 0 printed as "0/100",
        // which a reader takes as a score of zero rather than as "not computed".
        harmony: null,
        measurements: gradeInfo.measured,
        consent: {
          confirmedAt: consentAt.current,
          statement:
            "Clinician confirmed the patient was told what is captured, why, and how long it is kept, and agreed.",
        },
        studio: { before: thumb(o), after: thumb(a), look: "design", lookLevel: 0 },
        audit: {
          engine: "smile-studio/1",
          capturedAt: when.toISOString(),
          source: sourceRef.current,
          photoSha256Prefix: caseId,
          consentAt: consentAt.current,
          capture: quality
            ? { verified: quality.acceptable, reasons: quality.reasons, signals: quality.signals.map((x) => ({ id: x.id, ok: x.ok })) }
            : null,
          guide: cond,
          tier,
          // Ruling 6: the case's one analysis resolution travels with the case, with each stage's value and the step-down
          // reasons. The old `tier` above stays as it is: it is the confidence letter, and renaming it would break saved cases.
          recordVersion: RESOLUTION_RECORD_VERSION,
          analysis_resolution_px: analysisRes?.px ?? 0,
          analysis_stages: analysisRes?.stages ?? null,
          resolution_step_down: analysisRes?.stepDown ?? [],
          resolution_verdict: resolutionVerdict(analysisRes),
          confidence_grade: tier,
          // The letter is never stored alone. The claim the page printed is stored with it, plus why the tier was
          // capped and whether the reading itself was refused, so a saved case cannot be read later as a grade whose
          // reason was lost. Empty claim means the tier was not capped and nothing was withheld.
          grade: {
            tier,
            claim: gradeLine,
            capped: !!gradeCap,
            capReason: gradeCap,
            readingRefused: readRefused,
          },
          option: preset,
          edits: { smooth, straighten, balance, enamel, tooth: edits },
        },
        notes: "Lumina Ultra design",
        clinicalNotes: "",
        visitHistory: [{ date: when.toLocaleDateString(), harmony: 0, notes: "Lumina Ultra design" }],
      });
      localStorage.setItem("patientArchive", JSON.stringify(archive));
      setSaved(true);
      setMsg(t.saved);
    } catch (e) {
      console.error(e);
      setMsg("Could not save: browser storage is full or blocked.");
    }
  };

  const reset = () => {
    setStep(0);
    setName("");
    setConsent(false);
    consentAt.current = null;
    originalRef.current = null;
    setHasPhoto(false);
    setAnalysis(null);
    setRegion(null);
    setSaved(false);
    setMsg("");
  };

  /* look and feel */
  const fs = big ? "text-xl" : "text-lg";
  const bg = hc ? "bg-black text-white" : "studio-bg text-slate-100";
  const card = hc ? "border-2 border-white bg-black" : "border border-white/15 bg-white/5";
  const muted = hc ? "text-white" : "text-slate-300";
  const btnBase =
    "min-h-[56px] px-6 rounded-2xl font-semibold inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200 disabled:opacity-40 disabled:cursor-not-allowed transition-transform active:scale-[0.98]";
  const primary = `${btnBase} ${hc ? "bg-amber-200 text-black" : "lu-btn text-white"}`;
  const ghost = `${btnBase} ${hc ? "border-2 border-white text-white" : "border border-white/25 text-white hover:bg-white/10"}`;
  const iconBtn = `min-h-[44px] min-w-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-sm focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200 ${
    hc ? "border-2 border-white" : "border border-white/20 hover:bg-white/10"
  }`;

  const Next = lang === "ar" ? ArrowLeft : ArrowRight;
  const Prev = lang === "ar" ? ArrowRight : ArrowLeft;
  const needRetake = step === 2 && !!quality && !quality.acceptable;
  // A REFUSED CAPTURE DOES NOT ADVANCE. The design step already refuses this photo in its own sentence; the flow used to hand it
  // to the share step anyway, which then printed outline counts and offered to save a report for the same refused frame, with a
  // different reason. One decision, and it gates the next step.
  const canNext = canAdvance({ step, consent, refining, samOk, captureRefusal });

  return (
    <div className={`min-h-screen ${bg} ${fs}`} data-testid="studio">
      <header className="sticky top-0 z-20 backdrop-blur bg-black/40 border-b border-white/10 px-3 sm:px-6 pr-16 py-2 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 me-auto">
          <LogoMark size={36} />
          <Wordmark ar={lang === "ar"} />
        </div>
        <button className={iconBtn} onClick={() => { const nx = lang === "en" ? "ar" : "en"; /* written before the state change so every surface that reads the locale without a prop - canvases, the report, the refusals - sees it on the very next render */ try { localStorage.setItem("studioLang", nx); } catch { /* private mode */ } setLang(nx); }} aria-label="Language">
          <Languages className="w-4 h-4" aria-hidden />
          {t.lang}
        </button>
        <button className={iconBtn} onClick={() => setBig(!big)} aria-pressed={big} aria-label={t.textSize}>
          <Type className="w-4 h-4" aria-hidden />
          <span className="hidden sm:inline">{t.textSize}</span>
        </button>
        <button className={iconBtn} onClick={() => { const n: Theme = theme === "dark" ? "light" : "dark"; setTheme(n); saveTheme(n); }} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} data-testid="theme-toggle">
          {theme === "dark" ? <Sun className="w-4 h-4" aria-hidden /> : <Moon className="w-4 h-4" aria-hidden />}
          <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
        <button className={iconBtn} onClick={() => setHc(!hc)} aria-pressed={hc} aria-label={t.contrast}>
          <Contrast className="w-4 h-4" aria-hidden />
          <span className="hidden sm:inline">{t.contrast}</span>
        </button>
        <Link href="/patient-archive" className={iconBtn} aria-label={t.archive}>
          <FolderOpen className="w-4 h-4" aria-hidden />
          <span className="hidden md:inline">{t.archive}</span>
        </Link>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-40" id="main">
        {/* progress */}
        <nav aria-label={t.step(step + 1, 4)} className="mb-6">
          <ol className="flex items-center gap-2">
            {t.steps.map((s, i) => (
              <li key={s} className="flex-1" aria-current={i === step ? "step" : undefined}>
                <div
                  className={`h-2 rounded-full ${
                    i <= step ? (hc ? "bg-amber-200" : "lu-accent-bg") : hc ? "bg-white/30" : "bg-white/15"
                  }`}
                />
                <p className={`mt-1 text-sm ${i === step ? "font-bold text-white" : muted}`}>{s}</p>
              </li>
            ))}
          </ol>
        </nav>

        {provNotice && (
          <p data-testid="provenance" className="mb-4 rounded-xl border border-amber-300/40 p-3 text-base text-amber-200">
            {provNotice}
          </p>
        )}

        <div aria-live="polite" className="sr-only">
          {t.step(step + 1, 4)}: {t.steps[step]}
        </div>

        {/* STEP 1 */}
        {!busy && msg && (step === 1 || step === 2) && (() => {
          // Mohamed's dead end: on a frame whose outlines are unusable, the first thing on screen was the pass log
          // ("pass 1024x302: refused, only 1 tooth/teeth in the row (3 needed)" a dozen times) with the two sentences that
          // help him below it. Same text, moved: the photo advice comes first at full size with Retake beside it, and the
          // pass diagnostics fold behind Details, closed. Nothing is softened and nothing new is written.
          const diag = /reading ended with no usable tooth row|pass \d+x\d+: refused/.test(msg);
          if (!diag) return (
            <p role="alert" data-testid="notice" className="text-base text-amber-200 border border-amber-300/40 rounded-xl p-3 mb-3 whitespace-pre-wrap break-words">{msg}</p>
          );
          const first = costliestCheck(quality);
          const tip = first ? RETAKE_TIPS[lang][first.id] ?? first.note : null;
          return (
            <div role="alert" data-testid="no-design" className={`${card} lu-refusal-card p-3 mb-3 space-y-2`}>
              <p className="text-base text-white">
                <span className="font-semibold lu-refusal-head">No tooth outline could be read from this photo, so nothing here is measured.</span>{" "}
                {tip ?? "Fill the frame with the upper front teeth: teeth slightly parted, both canines inside the picture, light from the front."}
              </p>
              <button
                className={ghost}
                data-testid="retake-from-refusal"
                onClick={() => {
                  runRef.current++;
                  setBusy(false);
                  setRefining(null);
                  liveRef.current?.stop();
                  stopCamera();
                  setStep(1);
                  setHasPhoto(false);
                }}
              >
                <Prev className="w-5 h-5" aria-hidden />
                {t.retake}
              </button>
              <details data-testid="read-details" className="text-xs opacity-70">
                <summary className="cursor-pointer underline min-h-[44px] flex items-center">Details</summary>
                <p className="whitespace-pre-wrap break-words">{msg}</p>
              </details>
            </div>
          );
        })()}
        {step === 0 && (
          <section className="space-y-5">
            <Hero lang={lang === "ar" ? "ar" : "en"} />
            <div className="mt-8">
              <h2 className="text-2xl sm:text-3xl font-bold rise">{t.p1Title}</h2>
              <label htmlFor="pname" className="mt-5 block text-sm font-semibold">
                {t.p1Name}
              </label>
              <input
                id="pname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.p1NamePh}
                autoComplete="off"
                className="mt-1 w-full min-h-[56px] rounded-none border-0 border-b-2 border-white/25 bg-transparent px-0 text-2xl focus:border-[var(--lu-accent)] focus:outline-none placeholder:text-slate-400"
              />
            </div>
            <div className="mt-10 border-t border-white/10 pt-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] lhero-kicker">{t.p1ConsentTitle}</p>
              <label className="mt-3 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    consentAt.current = e.target.checked ? new Date().toISOString() : null;
                  }}
                  className="mt-0.5 w-6 h-6 shrink-0 accent-[var(--lu-accent)]"
                />
                <span className={`text-sm ${muted}`}>{t.p1Consent}</span>
              </label>
              <p className={`mt-2 text-xs ${muted}`}>{t.p1Assist}</p>
              {!consent && <p className="mt-2 text-sm text-amber-200">{t.p1Need}</p>}
            </div>
          </section>
        )}

        {/* STEP 2 */}
        {step === 1 && (
          <section className="space-y-5">
            <h1 className="text-3xl sm:text-4xl font-bold">{t.p2Title}</h1>
            <p className={muted}>{t.p2Hint}</p>

            {cameraOn ? (
              <LiveCam
                error={camError}
                shot={shot ?? undefined}
                onClose={() => setCameraOn(false)}
                onSnapshot={(frame, lm, conditions) => {
                  // a guided capture keeps the photo's own resolution (up to 1920 px wide): the outline of a small tooth
                  // is traced on the pixels the camera actually delivered, not on a 1280 px reduction of them
                  const c = toCanvas(frame, frame.width, frame.height, 1920);
                  sourceRef.current = "camera-guided";
                  setCond(conditions);
                  setFrameStats(null); setAgree(null);
                  setCameraOn(false);
                  preloadSam(); // the heavy tooth models start only now, never competing with the face model
                  void process(c, lm);
                }}
              />
            ) : busy ? (
              <div className="py-12 text-center" role="status">
                <div className="mx-auto mb-4 w-10 h-10 rounded-full border-2 border-white/20 border-t-[var(--lu-accent)] animate-spin" />
                {msg || t.reading}
              </div>
            ) : (
              <div>
                <button className={`${primary} w-full min-h-[84px] text-xl`} onClick={() => { setCamError(false); setCameraOn(true); }}>
                  <Camera className="w-7 h-7" aria-hidden />
                  {t.openCamera}
                </button>
                <p className={`mt-2 text-sm ${muted}`} data-testid="guide-explainer">
                  The shutter stays locked until head angle, distance, framing, light, sharpness and a parted smile all hold, then it fires by itself. That narrows the conditions a photo is taken under; it does not make two sessions give the same numbers.
                </p>
                {/* The second layer, and only a second layer: it cannot misfire on a glove or a light, and it cannot catch a
                    screenshot either, so it sits beside provenance rather than replacing it. */}
                <p className={`mt-2 text-sm ${muted}`} data-testid="import-prompt">
                  {IMPORT_PROMPT}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <button className="min-h-[44px] text-sm underline underline-offset-4" onClick={() => fileRef.current?.click()}>
                    <ImagePlus className="me-1 inline w-4 h-4" aria-hidden />
                    {t.choosePhoto}
                  </button>
                  <button
                    className="min-h-[44px] text-sm underline underline-offset-4"
                    data-testid="load-sample"
                    onClick={async () => {
                      // A real clinical photograph, so anyone who opens the app has something that is not a 192x128
                      // network thumbnail. CC BY 4.0: the attribution is printed under the button and in
                      // docs/sample-attribution.md, and the licence permits redistribution with that attribution.
                      try {
                        const r = await fetch(`${import.meta.env.BASE_URL}samples/clinical-sample.png`);
                        if (!r.ok) throw new Error(String(r.status));
                        const b = await r.blob();
                        await onFile(new File([b], "clinical-sample.png", { type: "image/png" }));
                      } catch (err) {
                        setMsg(`The sample photograph could not be loaded: ${String((err as Error)?.message ?? err)}.`);
                      }
                    }}
                  >
                    <ImagePlus className="me-1 inline w-4 h-4" aria-hidden />
                    Load the sample photograph
                  </button>
                  <button className="min-h-[44px] text-sm underline underline-offset-4" onClick={() => setSessionOpen((x) => !x)} data-testid="session-toggle">
                    {sessionOpen ? "Hide the guided session" : "Guided session: one mouth, several phones and lights"}
                  </button>
                </div>
                <p className="mt-2 max-w-md text-xs text-white/50">
                  The sample is a published clinical photograph: Maltagliati et al., Dentistry 14(4):427, 2026, CC BY
                  4.0, cropped from Figure 1A. Source and licence: https://doi.org/10.3390/dj14070427
                </p>
                <div className="mt-6 max-w-sm"><ModePicker /></div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  data-testid="photo-input"
                  onChange={(e) => {
                    void onFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
            )}
            {sessionOpen && !cameraOn && (
              <SessionPanel
                reading={sessionReading}
                onShoot={(spec, subj) => {
                  setShot(spec ? { targetYawDeg: spec.yaw, sessionShot: spec.name, shotLabel: `${subj} \u00b7 ${spec.name} \u00b7 ${spec.phone}, ${spec.light}` } : null);
                  if (spec) { setCamError(false); setCameraOn(true); }
                }}
                onClose={() => setSessionOpen(false)}
              />
            )}
            {camError && (
              <p role="alert" className="text-amber-200">
                {t.cameraError}
              </p>
            )}
          </section>
        )}

        {/* STEP 3 and 4 share the preview */}
        {(step === 2 || step === 3) && (
          <section className="space-y-5">
            <h1 className="text-3xl sm:text-4xl font-bold">{step === 2 ? t.p3Title : t.p4Title}</h1>

            <div hidden aria-hidden>
              <canvas ref={afterRef} />
              <canvas ref={beforeShow} />
              <canvas ref={guideRef} />
            </div>
            {engineDown && !msg && (
              <p role="alert" data-testid="engine-down" className="text-base text-amber-200">The tooth-reading engine could not start (check the connection and try again). This is not a problem with your photo, so there is no need to retake it.</p>
            )}
            {/* WHY `!quality` STAYS OFF THE REFUSAL CARD'S CONDITION BELOW: `quality` is truthy once a quality verdict exists, and a
                verdict is what the photo-advice line in that card reads. With no verdict there is no advice to give, so this
                caveat is its own line and the card is not shown twice for the same read. */}
            {designNote && !designNote.ok && engine && samOk && !refining && !quality && (
              <p role="status" className="text-base text-amber-200">Rough idea only: the photo checks did not all pass. Check the design by eye.</p>
            )}
            {designNote && !designNote.ok && samOk && !refining && !(engine && samOk && !quality) && (() => {
              // Mohamed's dead end: the read finishes, the outlines are unusable, and the first thing on screen was a wall
              // of pass diagnostics with the two sentences that help him collapsed below it. Same text, moved: the photo
              // advice (the wording the design step already uses) comes first at full size with Retake beside it, and the
              // pass diagnostics fold away behind Details, closed.
              const first = costliestCheck(quality);
              const tip = first ? RETAKE_TIPS[lang][first.id] ?? first.note : null;
              return (
                <div role="status" data-testid="no-design" className={`${card} lu-refusal-card p-3 space-y-2`}>
                  {/* ONE CARD, A SENTENCE PER CAUSE. This is the design step's only refusal card: it shows whenever the reading
                      has resolved and the design step is drawing nothing, and it names the cause the run actually has - the
                      gate's own words when a design was attempted and refused, and the no-outline sentence when the reading
                      never produced outlines to attempt. A cause with no sentence of its own is not given a second silent
                      path; it is named here or it does not exist. */}
                  {/* KNOWN LIMIT, NOT EXERCISED: the cause "the engine ran and every crown was refused" has no sentence of its own
                      here. It reaches this card only through designNote.text (the gate's own words) and has not been reproduced
                      on a frame I hold, so whether that text is non-empty in that case is unverified. If it is empty the card
                      prints the no-outline sentence, which names a different cause. designNote is local to this page: no other
                      file reads it, so the report panel does not render this text. */}
                  <p className="text-base text-white">
                    {designNote.text && designNote.text.trim() ? (
                      <span className="font-semibold lu-refusal-head">{designNote.text}</span>
                    ) : (
                      <>
                        <span className="font-semibold lu-refusal-head">No tooth outline could be read from this photo, so nothing here is measured.</span>{" "}
                        {tip ?? "Fill the frame with the upper front teeth: teeth slightly parted, both canines inside the picture, light from the front."}
                      </>
                    )}
                  </p>
                  <button
                    className={ghost}
                    data-testid="retake-from-refusal"
                    onClick={() => {
                      runRef.current++;
                      setBusy(false);
                      setRefining(null);
                      liveRef.current?.stop();
                      stopCamera();
                      setStep(1);
                      setHasPhoto(false);
                    }}
                  >
                    <Prev className="w-5 h-5" aria-hidden />
                    {t.retake}
                  </button>
                  <details data-testid="read-details" className="text-xs opacity-70">
                    <summary className="cursor-pointer underline min-h-[44px] flex items-center">Details</summary>
                    <p className="whitespace-pre-wrap break-words">{designNote.text}</p>
                  </details>
                </div>
              );
            })()}
            {step === 2 && refining && (
              <section className={`${card} p-3`} data-testid="quick-look" role="status">
                <canvas ref={quickCv} className="w-full h-auto rounded-xl" />
                <p className="mt-2 font-semibold flex items-center gap-2"><span className="inline-block shrink-0 w-4 h-4 rounded-full border-2 border-sky-300 border-t-transparent animate-spin" aria-hidden />{refining.text}. {refSec} s</p>
                <div className="h-2 rounded-full bg-white/15 overflow-hidden mt-1" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={refining.pct ?? undefined} data-testid="reading-bar"><div className={`h-full bg-sky-300 ${refining.pct === undefined ? "animate-pulse w-1/3" : ""}`} style={refining.pct === undefined ? undefined : { width: `${refining.pct}%`, transition: "width .4s" }} /></div>
                <p className={`text-sm ${muted}`}>The design appears here when the reading is done.</p>
                <p className={`text-sm ${muted}`}>Your photo, cropped to the mouth. Nothing is drawn on it until the reading is done.</p>
              </section>
            )}
            {step === 2 && !refining && (
              <>
                {/* One line, not a paragraph: the caveat is kept word for word behind the disclosure, but on a phone the
                    block used to push the design canvas a third of a screen down the page. */}
                <p className={`text-sm ${muted}`} data-testid="capture-source">
                  {cond ? conditionsLine(cond) : (
                    <span>
                      Imported photo, not captured under the guide.{" "}
                      <details className="inline">
                        <summary className="inline cursor-pointer underline decoration-dotted">Details</summary>
                        <span className="block">The existing photo checks still apply, but the conditions it was taken under are unknown.</span>
                      </details>
                    </span>
                  )}
                </p>
                {samOk && engine && region && originalRef.current && (
                  <>
                  <DesignGuard><DsdFlow mouth={analysis && !analysis.close && analysis.face ? analysis.polygon : null} guided={!!cond} agree={agree} frameStats={frameStats} src={originalRef.current} input={{ face: analysis?.face || null, teeth: engine.teeth, region, refineShift: engine.refineShift, captureRefusal }} caseKey={`${caseId}-${photoVersion}`} muted={muted} card={card} analysisResolution={analysisRes}
                    flags={[
                      ...(quality ? quality.signals.filter((x) => !x.ok).map((x) => `photo check "${x.id}" did not pass, so tooth boxes may be off`) : []),
                      ...(lesionFlags(engine).length ? [`${lesionFlags(engine).length} tooth/teeth with dark patches: possible, needs clinical exam. ${INVESTIGATIONAL.en}`] : []),
                      ...(checkMode(quality, engine) ? [`${checkCue(engine)}. Outlines on those teeth are less reliable, verify clinically`] : []),
                    ]} /></DesignGuard>
                  </>
                )}
                {quality && (
                  <div role="status" className="py-1">
                    {/* A GRADE DESCRIBES A DESIGN. On a frame whose photo checks failed no design is drawn, so the letter, the
                        "Low-confidence preview" label and "Rough idea only. Check every tooth by eye" would all point at a drawing
                        that is not there. Suppressed on that frame only, on every tab; unchanged on every frame with a design. */}
                    {!captureRefusal && (
                      <p className="flex items-center gap-2 text-base">
                        <span
                          className={`rounded px-2 py-0.5 text-sm font-bold ${
                            tier === "A" ? "bg-emerald-300 text-black" : tier === "B" ? "bg-amber-200 text-black" : "bg-red-300 text-black"
                          }`}
                        >
                          {tier}
                        </span>
                        <span className="font-semibold">{tier !== "C" ? t.relGood : t.relLow}</span>
                        <span className={`text-sm ${muted}`}>{tier === "A" ? t.tierA : tier === "B" ? t.tierB : t.tierC}</span>
                      </p>
                    )}
                    <p className="text-sm text-slate-600" data-testid="analysis-resolution">{resolutionLine(analysisRes, lang === "ar" ? "ar" : "en")}</p>
                    {gradeLine && (
                      <p className="text-sm text-amber-700" data-testid="grade-cap">
                        {gradeLine}
                      </p>
                    )}
                    <details className="mt-1" open={!quality.acceptable} data-testid="photo-notes"><summary className="cursor-pointer min-h-[44px] flex items-center text-sm underline">Photo notes</summary>
                    <StabilityCheck src={originalRef.current} originalCount={(engine?.teeth ?? []).filter((x) => x.incisalDown).length} caseKey={`${caseId}-${photoVersion}`} muted={muted} onResult={setStability}
                      read={async (cv) => { const gg = await refineWithSam(await gradeFrame(cv)); if (!gg.engine) return null; const nn = gg.engine.teeth.filter((x) => x.incisalDown).length; const rr = gg.region ? measureLines(autoLines({ face: gg.analysis.face || null, teeth: gg.engine.teeth, region: gg.region }).lines).find((x) => x.id === "incisal-plane")?.num : undefined; return { n: nn, cant: rr ?? null }; }} originalCant={(() => { try { const rr = measureLines(autoLines({ face: analysis?.face || null, teeth: engine!.teeth, region: region! }).lines).find((x) => x.id === "incisal-plane")?.num; return rr ?? null; } catch { return null; } })()} />
                    {!bracesSuspected(engine) && quality.acceptable && spacingNotes(engine, weakTeeth(engine).map((w) => w.id)).filter((n) => !n.lowSide).length > 0 && (
                      <p className={`text-base ${muted}`} data-testid="flag-spacing">
                        {spacingNotes(engine, weakTeeth(engine).map((w) => w.id)).some((n) => !n.lowSide && n.kind === "missing") ? "Possible missing tooth or a wide gap between two teeth. " : "Possible spacing between two teeth. "}
                        Geometry only, not validated. Verify clinically.
                      </p>
                    )}
                    {!bracesSuspected(engine) && quality.acceptable && spacingNotes(engine, weakTeeth(engine).map((w) => w.id)).some((n) => n.lowSide) && (
                      <p className={`text-base ${muted}`} data-testid="flag-spacing-lowside">Not enough visible detail at this side ({spacingNotes(engine, weakTeeth(engine).map((w) => w.id)).filter((n) => n.lowSide).map((n) => n.lowSide).join(" and ")} end of the row): no gap is claimed there.</p>
                    )}
                    {!bracesSuspected(engine) && quality.acceptable && crowdingNotes(engine).length > 0 && (
                      <p className={`text-base ${muted}`} data-testid="flag-crowding">
                        Possible crowding or rotation between two teeth (their outlines overlap more than their neighbours'). Geometry only, not validated. Verify clinically.
                      </p>
                    )}
                    {engine && weakTeeth(engine).length > 0 && (
                      <p className={`text-base ${muted}`} data-testid="flag-weak-outline">
                        Weak outline on {weakTeeth(engine).length} of {engine.teeth.length} teeth (heuristic confidence under {LOW_CONFIDENCE}): {weakTeeth(engine).map((t) => `#${t.id}`).join(", ")}. The edge there is soft, low-contrast or grainy, so the outline may be a millimetre or two off. Check those by eye before using them; this is a quality score from the mask, not a clinical judgement.
                      </p>
                    )}
                    {/* Caries colour prompt is report-only (Mohamed, Nov 30): not shown on the live screen. */}
                    {bracesSuspected(engine) ? (
                      <p className={`text-base ${muted}`} data-testid="flag-braces">Braces or brackets may be present. Check by eye. No decay flags are shown.{bracketProxy(engine).length > 0 && ` Bracket-like marks found on ${bracketProxy(engine).length} of ${engine?.teeth.length} teeth (proxy from colour and edge cues, smoke-tested on 3 braces photos only, not validated localization).`}</p>
                    ) : quality.acceptable && tier === "C" && rowSuspect ? (
                      <p className={`text-base ${muted}`}>The tool may have found the lower front teeth instead of the upper ones, so no design is drawn. Retake with the upper front teeth fully visible, or check them by eye.</p>
                    ) : quality.acceptable ? null : (
                      <>
                        {!captureRefusal && <p className={`text-base ${muted}`}>{t.relLowWhy}</p>}
                        <ul className={`text-base list-disc ps-6 ${muted}`} data-testid="retake-tips">
                          {quality.signals.filter((x) => !x.ok).map((x) => (
                            <li key={x.id}>{RETAKE_TIPS[lang][x.id] ?? x.note}{x.id === "exposure" ? ` (measured: ${x.note})` : ""}</li>
                          ))}
                        </ul>
                      </>
                    )}
                    {quality.acceptable && lang === "en" && (() => {
                      // shown only when the read is weak: few upper teeth read, or a head or phone tilt that shifts tooth widths. English only (Arabic wording is not natively reviewed).
                      const nUp = engine?.teeth.length ?? 0, tips: string[] = [];
                      const tilt = frameStats?.tiltDeg;
                      if (nUp > 0 && nUp < 6) tips.push(`Only ${nUp} upper teeth were read. Smile wider with the lips apart and hold the phone about an arm's length away, so the whole upper row shows.`);
                      if (tilt != null && Math.abs(tilt) > 8) tips.push(`The phone was tilted about ${Math.abs(Math.round(tilt))} degrees. Hold it level; a tilt shifts tooth widths and the midline.`);
                      const prox = quality.signals.find((x) => x.id === "proximity");
                      if (prox && !prox.ok) tips.push(`The mouth fills most of the frame, so this was shot very close. Phone wide lenses make the central teeth look bigger than the side ones at this distance; step back and zoom in instead.`);
                      if (!tips.length) return null;
                      return (
                        <div className={`mt-3 text-base ${muted}`} data-testid="capture-tips">
                          <p className="font-semibold">For a steadier read</p>
                          <ul className="list-disc ps-6">{tips.map((x) => <li key={x}>{x}</li>)}<li>Face the camera straight on, in even light. An angled view changes the tooth widths that the outline shows.</li></ul>
                        </div>
                      );
                    })()}
                    </details>
                    <details className="mt-3">
                      <summary className="cursor-pointer font-semibold min-h-[44px] flex items-center">{t.clinician}</summary>
                      <ul className={`mt-2 space-y-1 text-base ${muted}`}>
                        {quality.signals.map((x) => (
                          <li key={x.id}>
                            {x.label}: {x.ok ? t.chipOk : x.warnOnly ? `${t.chipNo} (advisory)` : t.chipNo}. {x.note}
                          </li>
                        ))}
                        <li>
                          {t.teethFound}: {engine ? engine.teeth.length : 0}
                        </li>
                        <li>
                          {t.outlineQ}: {engine ? Math.round(engine.medianSolidity * 100) + "%" : "-"}
                        </li>
                        <li>Shape tools: {shapeOk ? "enabled (at least 4 clear single teeth, outlines solid, photo sharp)" : "refused (needs at least 4 clear single teeth with no merged or sliver outlines, median outline quality 90% or more, and a sharp photo)"}</li>
                        <li>Measured values: {quality.signals.map((x) => `${x.label} ${Number.isFinite(x.value) ? Math.round(x.value * 10) / 10 : "-"}`).join(", ")}</li>
                        <li>Basis: 2D pixel analysis of this one photo. Not verified against measured clinical landmarks. The thresholds are not yet calibrated on real phone photos.</li>
                        <li>Use: a visual preview to talk with the patient. Not a diagnosis, and not a treatment plan.</li>
                        <li>
                          {t.caseId}: {caseId}
                        </li>
                      </ul>
                    </details>
                  </div>
                )}
                  {timing && (
                    <p className="text-sm" data-testid="read-time">
                      Read in {(timing.face + timing.teeth).toFixed(1)} s
                      <details className="inline-block ml-2 align-middle">
                        <summary className="cursor-pointer text-xs underline opacity-70 min-h-[44px] flex items-center">split</summary>
                        <span className="block text-xs opacity-60">face and smile {timing.face.toFixed(1)} s, tooth reading {timing.teeth.toFixed(1)} s.</span>
                      </details>
                    </p>
                  )}
                  {timing && <details className="text-xs opacity-60"><summary className="cursor-pointer min-h-[44px] flex items-center underline">Timing</summary><p data-testid="timing">Analysis time on this device: face and smile {timing.face.toFixed(1)} s, tooth reading {timing.teeth.toFixed(1)} s.</p></details>}
                {!samOk && !refining && originalRef.current && (
                  <div className="space-y-2">
                    <ModePicker />
                    <button className={primary} data-testid="retry-reading" onClick={() => void process(originalRef.current!, quickLm.current)}>Re-run the tooth reading</button>
                    {analysis?.face && (() => {
                      const fa: any = analysis.face;
                      const lo5 = fa.lowerLip && fa.lowerLip.length > 5 ? fa.lowerLip[5] : null, up0 = fa.marks?.upperLip;
                      const gap = lo5 && up0 && fa.irisPx ? Math.hypot(lo5.x - up0.x, lo5.y - up0.y) / fa.irisPx : null;
                      const clr = lipEdgeClearanceCrowns({ lowerLip: fa.lowerLip, ipl: fa.ipl, teeth: ((engine?.teeth || []) as any), region: region as any });
                      const sug = suggestCaptureType({ hasFace: true, lipGapIris: gap, clearanceCrowns: clr });
                      return <p data-testid="capture-type" className={`text-sm ${muted}`}>Photo type: {sug.type} (suggested from the face mesh: {sug.basis}). {clr === null ? "" : `Lip-to-edge clearance ${clr.toFixed(2)} central crown heights. `}This is a heuristic with no accuracy figure, and the tooth reading failed on this frame, so nothing else here is measured.</p>;
                    })()}
                  </div>
                )}
                {!shapeOk && <p role="status" className={`text-sm ${muted}`}>{t.shapeRefused}</p>}

              </>
            )}

            {step === 3 && (
              <div className="space-y-4">
                {captureRefusal && (
                  <p role="status" data-testid="share-refused" className="text-sm text-amber-300">
                    {shareClosedLine(captureRefusal)}
                  </p>
                )}
                <p className={`flex items-center gap-2 ${muted}`}>
                  <ShieldCheck className="w-5 h-5 text-emerald-300" aria-hidden />
                  {t.consentOn}
                  {name.trim() ? ` · ${name.trim()}` : ""}
                  {caseId ? ` · ${t.caseId} ${caseId}` : ""}
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button className={primary} onClick={save} disabled={saved || documentActionsClosed(captureRefusal)}>
                    {saved ? <Check className="w-5 h-5" aria-hidden /> : <Save className="w-5 h-5" aria-hidden />}
                    {saved ? t.saved : t.save}
                  </button>
                  <button className={ghost} onClick={() => void openReport(true)} data-testid="report-pdf" disabled={!!repBusy || documentActionsClosed(captureRefusal)}>
                    <Download className="w-5 h-5" aria-hidden />
                    {repBusy || "Dentist report"}
                  </button>
                </div>
                <details className="rounded-xl" data-testid="more-actions"><summary className="cursor-pointer min-h-[44px] flex items-center underline">More</summary>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button className={ghost} onClick={download} disabled={documentActionsClosed(captureRefusal)}>
                    <Download className="w-5 h-5" aria-hidden />
                    {t.download}
                  </button>
                  <button className={ghost} onClick={share} disabled={documentActionsClosed(captureRefusal)}>
                    <Share2 className="w-5 h-5" aria-hidden />
                    {t.share}
                  </button>
                  <button className={ghost} onClick={() => { setRulerPts([]); setRulerOpen(true); }} data-testid="ruler-open">
                    <Ruler className="w-5 h-5" aria-hidden />
                    {getRulerScale() ? "Ruler scale set (change)" : "Optional: mm from a ruler"}
                  </button>
                  <button className={ghost} onClick={() => void saveReadingData()} data-testid="save-reading-data" disabled={documentActionsClosed(captureRefusal)}>
                    <Download className="w-5 h-5" aria-hidden />
                    Save reading data (mouth only)
                  </button>
                </div></details>
                <p role="status" className="min-h-[1.5rem] text-emerald-300">
                  {msg}
                </p>
                {/* The patient's own footer, on screen before anything is sent: the same string the card carries. */}
                <p data-testid="share-footer" dir={lang === "ar" ? "rtl" : "ltr"} className={`text-sm ${muted}`}>
                  {patientFooter}
                </p>
                {rulerOpen && (
                    <div className="fixed inset-0 z-50 bg-black/90 overflow-auto p-3" data-testid="ruler-modal">
                      <div className="mx-auto max-w-3xl space-y-3 text-white">
                        <p className="text-sm">Tap two marks of the ruler (for example 0 and 10 mm), then enter the distance between them. The ruler must lie at the teeth, in the same plane.</p>
                        <div className="relative inline-block">
                          <img src={rulerImg} alt="Photo for ruler calibration" className="max-w-full rounded select-none" data-testid="ruler-img"
                            onClick={(e) => { const r = (e.currentTarget as HTMLImageElement).getBoundingClientRect(); const im = e.currentTarget as HTMLImageElement; const sx = im.naturalWidth / r.width; const pt = { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sx }; setRulerPts((p) => (p.length >= 2 ? [pt] : [...p, pt])); }} />
                          {rulerPts.map((p, i) => { const im = document.querySelector('[data-testid="ruler-img"]') as HTMLImageElement | null; const f = im ? im.getBoundingClientRect().width / im.naturalWidth : 1; return <span key={i} className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-cyan-400" style={{ left: p.x * f, top: p.y * f }} />; })}
                        </div>
                        <label className="flex items-center gap-2 text-sm">Distance between the two marks (mm)
                          <input value={rulerMm} onChange={(e) => setRulerMm(e.target.value)} inputMode="decimal" className="w-24 rounded bg-white/10 px-2 py-1" data-testid="ruler-mm" />
                        </label>
                        {rulerNote && <p className="text-xs text-amber-200">{rulerNote}</p>}
                        <div className="flex gap-2">
                          <button className={primary} onClick={applyRuler} data-testid="ruler-apply">Use this scale</button>
                          <button className={ghost} onClick={() => { setRulerScale(null); setRulerNote(""); setRulerOpen(false); }}>Clear scale</button>
                          <button className={ghost} onClick={() => setRulerOpen(false)}>Close</button>
                        </div>
                      </div>
                    </div>
                  )}
                {rep && (
                  <div className="fixed inset-0 z-50 bg-black/90 overflow-auto p-3" data-testid="report-view">
                    <div className="max-w-3xl mx-auto space-y-3">
                      <div className="flex gap-2 sticky top-0 bg-black/80 py-2">
                        <button className={primary} onClick={() => downloadReport()} data-testid="report-download" disabled={documentActionsClosed(captureRefusal)}><Download className="w-5 h-5" aria-hidden />Download PDF</button>
                        {rep.full && <button className={ghost} onClick={() => downloadReport(true)} data-testid="report-download-full" disabled={documentActionsClosed(captureRefusal)}>Download full</button>}
                        <button className={ghost} onClick={shareReport} disabled={documentActionsClosed(captureRefusal)}><Share2 className="w-5 h-5" aria-hidden />Share</button>
                        <button className={ghost} onClick={() => void openReport(!!rep.full)} data-testid="report-toggle" disabled={documentActionsClosed(captureRefusal)}>{rep.full ? "Short view" : "Full details"}</button>
                        <button className={ghost} onClick={() => { URL.revokeObjectURL(rep.url); setRep(null); }}>Close</button>
                      </div>
                      <img src={rep.url} alt="Dentist report" className="w-full rounded bg-white" data-testid="report-img" />
                    </div>
                  </div>
                )}
                <p className={`text-base ${muted}`}>{t.disclaimer}</p>
                <details className={`text-sm ${muted}`}>
                  <summary className="cursor-pointer underline underline-offset-2">Intended use and limits</summary>
                  <p className="mt-2 leading-relaxed">{INTENDED_USE}</p>
                </details>
                <button className={ghost} onClick={reset}>
                  <UserRound className="w-5 h-5" aria-hidden />
                  {t.newPatient}
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      {/* sticky nav */}
      <div className="fixed bottom-0 inset-x-0 z-20 bg-black/70 backdrop-blur border-t border-white/10 px-4 py-3">
        <div className="max-w-4xl mx-auto flex gap-3">
          <button
            className={needRetake ? `${primary} flex-1` : ghost}
            disabled={step === 0}
            onClick={() => {
              runRef.current++; // cancels any analysis still running
              setBusy(false);
              setRefining(null);
              liveRef.current?.stop();
              stopCamera(); // leaving the photo step must switch the camera off
              if (step === 2) {
                setStep(1);
                setHasPhoto(false);
              } else setStep(Math.max(0, step - 1));
            }}
          >
            <Prev className="w-5 h-5" aria-hidden />
            {step === 2 ? t.retake : t.back}
          </button>
          {step < 3 && step !== 1 && (
            <button className={needRetake ? `${ghost} flex-1` : `${primary} flex-1`} disabled={!canNext} onClick={() => setStep(step + 1)}>
              {t.next}
              <Next className="w-5 h-5" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
