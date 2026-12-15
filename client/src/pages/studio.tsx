import { LogoMark, Wordmark } from "@/components/Logo";
import Hero from "@/components/Hero";
import { lesionFlags, INVESTIGATIONAL } from "@/lib/lesionFlags";
import { StabilityCheck } from "@/components/StabilityCheck";
import { stabilityNote, type StabilityResult } from "@/lib/stability";
import { gumLineCheck } from "@/lib/gumLine";
import { rowContacts } from "@/lib/contacts";
import { summarizeFrames, type FrameSample, type FrameStats } from "@/lib/frameStats";
import { DsdFlow, reportRows, GOAL, SRC } from "@/components/DsdFlow";
import { renderDentistReport } from "@/lib/dentistReport";
import { autoDesign, getRulerScale, setRulerScale, type AutoDesign, type RatioSetId } from "@/lib/autoDesign";
import { renderExportDesign } from "@/lib/designDraw";
import { buildCaseSidecar, caseId as makeCaseId, teethFromDesign, toPhotoSpace, SHARE_PANEL_W, SHARE_BAR_H, type CaseCalibration } from "@/lib/casePair";
import { designForExport } from "@/lib/autoDesign";
import { makePatientKey, confidenceOf, profileId, validReview, readStoredReview, proposalSignature, proposalTag, writeStoredReview, contourKeyPrefix, idealReason, toothSignature, readPatients, writePatients, newPatientRecord, patientById, nextSaveIdentity, type ReviewMap, type DataOrigin, type PatientRecord } from "@/lib/review";
import { ReviewPanel, type ReviewPanelTooth } from "@/components/ReviewPanel";
import { RefLinesEditor } from "@/components/RefLinesEditor";
import { spacingNotes, crowdingNotes } from "@/lib/spacingGeometry";
import { suggestCaptureType } from "@/lib/captureType";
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
import { perfLog, getPerf } from "@/lib/samTeeth";
import { getSamMode, setSamMode, samRead, preloadSam, resetSam, samReportText, samReport } from "@/lib/samClient";
import { TECHNICAL_LABEL, READING_TOO_LONG, READING_ENGINE_FAILED, PHOTO_UNREADABLE, REPORT_BUILD_FAILED, readingNotSeparated, technicalTrace } from "@/lib/readingNotice";
import { ensureSamFiles, onSamProgress, samDlState } from "@/lib/modelStore";
import { designExport, manualContourNear } from "@/lib/designDraw";
import { startLive, drawLive, getImageLandmarker, type LM as LiveLM } from "@/lib/liveFace";
import { warmFace } from "@/lib/liveFace";
import { LiveCam } from "@/components/LiveCam";
import { geometryChecks, geometrySummary } from "@/lib/geometryChecks";
import { openCamera, describeCameraError, watchStreamEnded } from "@/lib/camera";
import { proposeOutline, PROPOSAL_LABEL, type Proposal } from "@/lib/proposedOutline";
import { segmentTeeth, renderTeeth, whitenInPlace, type TeethEngine, type ToothEdit, type ShapeOptions } from "@/lib/smileEngine";
import { measureRefineShift } from "@/lib/refineShift";
import { jpegToPdf } from "@/lib/pdf";
import { conditionsLine, type CaptureConditions } from "@/lib/captureGuide";
import { SessionPanel } from "@/components/SessionPanel";
import type { ShotReading } from "@/lib/sessionReport";
import type { GuideShot } from "@/components/LiveCam";
import { evaluateCapture, type CaptureQuality } from "@/lib/captureQuality";
import { rowEvenness } from "@/lib/rowEvenness";
import { identifyAnterior } from "@/lib/toothIdentity";
import { checkUploadedPhoto, MIN_FACE_POINTS } from "@/lib/uploadFaceGate";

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
    reading: "Finding the smile...",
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
    seedPrompt: "No face in this photo, so the mouth was found by tooth colour instead. If the outline does not start on the teeth, tap the middle of the tooth row to move it.",
    seedPromptPartial: "Only part of a face is in this photo, so the mouth was found by tooth colour instead. If the outline does not start on the teeth, tap the middle of the tooth row to move it.",
    seedPromptEngine: "The face check could not run on this device, so the mouth was found by tooth colour instead. If the outline does not start on the teeth, tap the middle of the tooth row to move it. Reload the page to try the face check again.",
    seedPromptDone: "Seed moved. The reading now starts from the tooth row you tapped.",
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
    seedPrompt: "لا يوجد وجه في هذه الصورة، لذلك حُدِّد الفم بلون الأسنان. إذا لم يبدأ التحديد على الأسنان، اضغط على منتصف صف الأسنان لنقله.",
    seedPromptPartial: "جزء من الوجه فقط ظاهر في هذه الصورة، لذلك حُدِّد الفم بلون الأسنان. إذا لم يبدأ التحديد على الأسنان، اضغط على منتصف صف الأسنان لنقله.",
    seedPromptEngine: "تعذّر تشغيل فحص الوجه على هذا الجهاز، لذلك حُدِّد الفم بلون الأسنان. إذا لم يبدأ التحديد على الأسنان، اضغط على منتصف صف الأسنان لنقله. أعد تحميل الصفحة لمحاولة فحص الوجه مرة أخرى.",
    seedPromptDone: "تم نقل نقطة البداية. تبدأ القراءة الآن من صف الأسنان الذي حددته.",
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
  lipRing?: Pt[];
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
    lipRing: INNER_LIP.map(P),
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
    if (f && f.length > MIN_FACE_POINTS) {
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

/** Paint the photo into the tap canvas with the current seed marked. Called from the ref so it also runs
 *  on the render where the canvas first appears (an effect keyed on state alone can miss that render). */
function paintSeed(cv: HTMLCanvasElement, src: HTMLCanvasElement | null, pt: Pt | null) {
  if (!src) return;
  const k = Math.min(1, 720 / Math.max(src.width, src.height));
  cv.width = Math.max(1, Math.round(src.width * k));
  cv.height = Math.max(1, Math.round(src.height * k));
  const g = cv.getContext("2d");
  if (!g) return;
  g.drawImage(src, 0, 0, cv.width, cv.height);
  if (pt) {
    g.strokeStyle = "#22d3ee";
    g.lineWidth = Math.max(2, cv.width / 220);
    g.beginPath();
    g.arc(pt.x * k, pt.y * k, Math.max(12, cv.width / 34), 0, Math.PI * 2);
    g.stroke();
  }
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
    // Reuse the region the caller built. For a no-face photo that is the colour-seeded region on the tooth
    // row, not the whole-frame rectangle in analysis.polygon; rebuilding it here threw the seed away and the
    // refined read then disagreed with the classical one.
    const region = g.region ?? buildRegion(c, g.analysis.polygon);
    if (!region) { perfLog("smile region could not be built from the face outline"); return { ...g, sam: null }; }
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
    // tag each tooth: ratio-filled teeth carry "ratio", traced ones "traced" (small, above the tooth)
    g.font = `bold ${Math.max(10, Math.round(o.width / 90))}px sans-serif`;
    g.textAlign = "center";
    for (const tt of design.teeth) {
      const ys = tt.pts.map((q) => q.y), xs = tt.pts.map((q) => q.x);
      g.fillStyle = tt.src === "ratio" ? "#fde047" : "#e9d5ff";
      const tw = Math.max(...xs) - Math.min(...xs);
      const word = g.measureText(tt.src).width <= tw * 0.95 ? tt.src : tt.src === "ratio" ? "R" : "T"; // narrow tooth: one letter (T traced, R ratio) so tags never overlap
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

/**
 * The six box widths the app actually selected, left to right, as the evenness check wants them.
 * Must be the row identifyAnterior keeps, not every incisalDown tooth: on production the detector
 * returns 7, 10 and 11 upper teeth on photos where the design uses six, and passing the raw list
 * made the check return "not a six-tooth row" on four of the five that draw.
 */
function upperRowWidths(e: TeethEngine | null): number[] {
  const rawUp = (e?.teeth ?? []).filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  const id = identifyAnterior(rawUp);
  if (id.status !== "established") return [];
  return id.selected.map((q) => q.tooth.bw);
}

function tierOf(q: CaptureQuality | null, e: TeethEngine | null, closeUp = false): "A" | "B" | "C" {
  if ((e as { rowSuspect?: boolean } | null)?.rowSuspect) return "C";
  if (bracesSuspected(e)) return "C";
  if (!q || !q.acceptable) return "C";
  // visible decay or fracture-like dark patches: the shape tools assume sound crowns, so refuse them
  // caries colour prompt is report-only: it no longer changes the tier
  // a mouth-only crop has no face to check viewing angle, midline or age of dentition against: never A
  // the two canines disagree: the row's two sides do not match, so the preview is usable with care at best.
  // A B keeps the design drawn and the guides on; only C hides them.
  if (rowEvenness(upperRowWidths(e)).cap === "B") return "B";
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
  // The dentist's review, and the opaque local key that ties this case to the patient it belongs to. The key is made on
  // the device and reused for the same patient name inside this browser profile; it is never derived from the name.
  const [reviews, setReviews] = useState<ReviewMap>({});
  // what kind of evidence this case is. Starts unspecified and is only ever set by a person: the app does not look at the
  // photo and decide a smile is a patient.
  const [dataOrigin, setDataOrigin] = useState<DataOrigin>("unspecified");
  const [patientKey, setPatientKey] = useState<string>(() => makePatientKey());
  // A case belongs to a patient RECORD the dentist selected, not to typed text. Two records may carry the same name and are
  // still two patients; renaming a record changes neither its id nor its key. No record selected means no patient: the case
  // still works, but nothing is restored from another patient and it is not reported as patient-disjoint.
  const [patients, setPatients] = useState<PatientRecord[]>(() => readPatients(typeof localStorage === "undefined" ? null : localStorage));
  const [patientRecordId, setPatientRecordId] = useState<string>("");
  const selectedPatient = patientById(patients, patientRecordId);
  const namedPatientKey = selectedPatient ? selectedPatient.key : "";
  const [proposalChanged, setProposalChanged] = useState(false);
  // what the Design view actually drew with: the case export is built from this, so a calibration or fit change made on
  // the Design step reaches the file. Without it the export kept the parameters of the first render.
  const [designParams, setDesignParams] = useState<{ calMm: number | null; ratioSet: string; fit: "own" | "ideal"; rulerPpm?: number | null } | null>(null);
  const [keptElsewhere, setKeptElsewhere] = useState(0);
  const [unattached, setUnattached] = useState(0);
  const [clearToken, setClearToken] = useState(0);
  const proposalSigRef = useRef("");
  const sigChecked = useRef("");
  // Forget everything this device kept for this case and THIS patient record: the review of every design, and the retrace
  // of every design. The record is part of the key, so a clear never reaches another patient's case on the same photo.
  const contourKeysForCase = () => {
    const prefix = contourKeyPrefix(patientRecordId, caseId);
    try { return Object.keys(localStorage).filter((k) => k.startsWith(prefix)); } catch { return []; }
  };
  const clearSavedReview = () => {
    try {
      localStorage.removeItem(reviewStore);
      contourKeysForCase().forEach((k) => localStorage.removeItem(k));
    } catch { /* storage blocked: state is still cleared below */ }
    setReviews({});
    setProposalChanged(false);
    setKeptElsewhere(0);
    setUnattached(0);
    setClearToken((n) => n + 1);
    reviewRestored.current = reviewStore;
  };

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
  const afterRef = useRef<HTMLCanvasElement>(null);
  const beforeShow = useRef<HTMLCanvasElement>(null);
  const seedRef = useRef<HTMLCanvasElement>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [level, setLevel] = useState(0); // whitening removed from the product: never applied
  const [split, setSplit] = useState(50);
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState("");
  /** the reading's own trace, behind the Technical details expander: never in the sentence a dentist reads */
  const [techDetail, setTechDetail] = useState("");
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
  // a photo with no face is read from a colour seed on the tooth row; the dentist can move that seed with one tap
  const [noFaceSeed, setNoFaceSeed] = useState(false);
  /** the sentence for the seed fallback: which one depends on why the face check did not give a face */
  const [seedNote, setSeedNote] = useState("");
  const [seedPt, setSeedPt] = useState<Pt | null>(null);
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
  // The review belongs to the case, so it is kept on this device under the case id: going Design -> Share -> Design
  // remounts the panel, and a reload remounts the whole page. It comes back with the case. Nothing leaves the browser:
  // clearing this profile, or opening the same photo on another device, starts empty, and the panel says so.
  const reviewStore = caseId ? `luminaReview:${patientRecordId || "none"}:${caseId}` : "";
  const reviewRestored = useRef("");
  const runRef = useRef(0); // bumped by every new analysis and by Back, so a cancelled analysis cannot pull the user forward
  const sourceRef = useRef<"file" | "camera-guided" | "camera-single" | "camera-burst">("file");
  /** A8.4: wall-clock seconds of the last reading, for the report line. Includes model load on the first photo of a session. */
  const timingRef = useRef<{ total: number; face: number } | null>(null);
  // merged neighbours (very wide blobs) or slivers (very flat blobs) mean the outlines are not real single teeth.
  // One such mask used to veto the whole row: on the owner's photos a single tooth at 1.31 to 1.62 against a 1.3 cut
  // refused rows whose other five to seven teeth were sound. Now the implausible teeth are dropped from the design row
  // and named in the design note as not measurable; the row stands while at least six plausible upper teeth remain.
  const toothShapeOk = (t: { bw: number; bh: number }) => t.bh > 0 && t.bw / t.bh <= 1.3 && t.bw / t.bh >= 0.2;
  const upAll = (engine?.teeth ?? []).filter((t) => t.incisalDown);
  const upPlausible = upAll.filter(toothShapeOk);
  const droppedUp = upAll.filter((t) => !toothShapeOk(t));
  /** the teeth the design may use: the whole row when nothing was dropped, the plausible ones when at least six are left */
  const designRow = droppedUp.length && upPlausible.length >= 6 ? upPlausible : upAll;
  // The area clause that used to sit here (max tooth area <= 2.2 * the row median) is removed. Measured on the owner's
  // photos it fired on the two central incisors of 3ec59bb9 (2.35x and 2.47x the row median, fills 0.61 and 0.72 against
  // a median tooth's 0.62) and of d3d843e5 (2.42x, fills 0.69): ordinary, well-formed, simply the largest teeth in the row.
  // A merged pair lands in the same 2.0 to 2.5x band as a legitimate central pair, so the test cannot separate the two
  // cases it exists for, and the width-against-height cut above already detects a merge (a merged pair reads about 1.6).
  const shapesPlausible = !!engine && designRow.every(toothShapeOk);
  const rowSuspect = !!(engine as { rowSuspect?: boolean } | null)?.rowSuspect;
  const shapeOk = !rowSuspect && !!engine && engine.teeth.length >= 4 && engine.medianSolidity >= 0.9 && shapesPlausible && !!quality && quality.signals.find((x) => x.id === "sharpness")!.ok;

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
    setRegion(g.region);
    setEngine(g.engine);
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
      setTechDetail("");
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
        try {
          if (dlErr) throw new Error("download");
          g = await withTimeout(refineWithSam(g, (f) => { if (live && runRef.current === myRun) setRefining(f > 1 ? { text: "Looking again at a closer crop of the mouth", pct: 100 } : { text: `Reading each tooth ${Math.round(f * 100)}%`, pct: Math.round(f * 100) }); }), SAM_LIMIT_MS);
          const tC = performance.now();
          setTiming({ face: (tB - tA) / 1000, teeth: (tC - tB) / 1000 });
        } catch {
          live = false;
          resetSam();
          g = { ...g, sam: null };
          if (dlErr) { note = `The tooth models could not be downloaded. Nothing is wrong with your photo. No design is drawn. Check the connection and tap "Try the tooth reading again".`; setTechDetail(technicalTrace([dlErr])); } else { note = READING_TOO_LONG; setTechDetail(technicalTrace([samReportText()])); }
        }
        if (runRef.current !== myRun) return; // user went Back or started another photo: drop this result
        setEngineDown(samEngineFailed);
        timingRef.current = { total: (performance.now() - tA) / 1000, face: (tB - tA) / 1000 };
        if (!g.sam && !note && !samEngineFailed) {
          const pg = g.analysis.polygon, pxs = pg.map((q) => q.x), pys = pg.map((q) => q.y), mw = Math.max(...pxs) - Math.min(...pxs), mh = Math.max(...pys) - Math.min(...pys);
          if (mw / g.c.width < 0.16 || mh / Math.max(1, mw) < 0.09) { note = "Smile too narrow to read. Only a thin strip of teeth shows. Try a wider smile with the lips apart, closer to the camera, and tap to try again. No design is drawn."; perfLog("refused: mouth too small or too thin"); }
        }
        if (!g.sam && !note && !samEngineFailed) { note = readingNotSeparated(getSamMode() === "fast"); setTechDetail(technicalTrace([...samReport.perf, ...getPerf()])); }
        if (samEngineFailed) { note = READING_ENGINE_FAILED; setTechDetail(technicalTrace([samReportText()])); }
        apply(g);
        setMsg(note);
        setRefining(null);
      } catch (e) {
        if (runRef.current !== myRun) return;
        setRefining(null);
        setMsg(PHOTO_UNREADABLE);
        setTechDetail(technicalTrace([String((e as Error)?.message ?? e).slice(0, 400)]));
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
      const c = toCanvas(im, im.naturalWidth, im.naturalHeight, 1280);
      // An imported photo with no face is refused here, before any tooth reading runs. Without this the reading
      // falls back to a whole-image tooth-colour ROI, which seeds the mouth from a locator measured about 10% of
      // the frame width off on real close-ups. The camera path is gated separately (captureGuide / liveFace) and
      // this check does not run on it.
      const faceCheckMs = 20000; // the same start limit findSmile allows the face engine
      const face = await checkUploadedPhoto(async () => {
        const L = await Promise.race([
          getLandmarker(),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`the face engine did not answer within ${faceCheckMs / 1000} s`)), faceCheckMs)),
        ]);
        const f0 = L.detect(c)?.faceLandmarks?.[0] ?? null;
        return { facePoints: f0 ? f0.length : null };
      });
      if (!face.accepted) {
        // A close-up or a retracted view has no face to place the mouth from. It is read anyway: findSmile
        // falls back to close:true, gradeFrame seeds a colour region on the tooth row (autoSeed) and the
        // dentist can move that seed with one tap. The message says so instead of stopping the read.
        // Three different facts, three different sentences. The face check throwing (no WebGL, a model that did not
        // load, a check that timed out) is not "there is no face in this photo": the dentist's next action differs.
        perfLog(`imported photo, face check: ${face.state}${face.state === "engine" ? ` (${face.reasons[0] ?? ""})` : ""}; reading from a colour seed on the tooth row`);
        setNoFaceSeed(true);
        setSeedNote(face.state === "engine" ? t.seedPromptEngine : face.state === "partial" ? t.seedPromptPartial : t.seedPrompt);
        setMsg(face.state === "engine" ? t.seedPromptEngine : face.state === "partial" ? t.seedPromptPartial : t.seedPrompt);
      }
      await process(c);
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
    setTechDetail("");
    setMsg("Reading each tooth...");
    let live = true;
    let bestSam: Graded = best;
    let note = "";
    try {
      bestSam = await withTimeout(refineWithSam(best, (f) => { if (live) setMsg(f > 1 ? "Looking again at a closer crop of the mouth..." : `Reading each tooth... ${Math.round(f * 100)}%`); }), SAM_LIMIT_MS);
    } catch {
      live = false;
      bestSam = { ...best, sam: null };
      note = READING_TOO_LONG;
      setTechDetail(technicalTrace([samReportText()]));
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
    const capOf = (inp: { face: any }) => { const lo5 = inp.face?.lowerLip && inp.face.lowerLip.length > 5 ? inp.face.lowerLip[5] : null, up0 = inp.face?.marks?.upperLip; return suggestCaptureType({ hasFace: !!inp.face, lipGapIris: lo5 && up0 && inp.face?.irisPx ? Math.hypot(lo5.x - up0.x, lo5.y - up0.y) / inp.face.irisPx : null }).type; };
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

  /* seed tap preview: repaint when the seed or the photo changes */
useEffect(() => {
  if (seedRef.current) paintSeed(seedRef.current, originalRef.current, seedPt);
}, [noFaceSeed, seedPt, step, hasPhoto]);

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
      const upT = designRow;
      design = rowSuspect
        ? { ok: false, reason: "The tool may have picked up the lower front teeth instead of the upper ones, because another tooth-sized shape sits above the teeth it found. No design is drawn. Retake with the upper front teeth fully visible and in focus, or check the upper teeth by eye." }
        : !shapeOk
        ? { ok: false, reason: "The teeth are not clear and separate enough to draw a design honestly (damaged, merged or crowded outlines). No design is drawn." }
        : proposeOutline(upT, region, gumVisibleShare(o, region, upT) >= 0.5, true, analysis && !analysis.close && analysis.outerLip ? analysis.polygon : null, checkTeeth(engine));
      if (design.ok && checkMode(quality, engine)) design = { ...design, notes: ["CHECK: " + checkCue(engine) + " was flagged on this photo, so outlines on the marked teeth are less reliable. Verify each marked tooth clinically before using the design. Decay flags: " + INVESTIGATIONAL.en + " " + INVESTIGATIONAL.ar, ...design.notes] };
      if (design.ok && analysis?.close) design = { ...design, notes: ["No face in frame: the facial midline and lips were not checked, so the dental midline is used as the reference.", ...design.notes] };
      if (design.ok && droppedUp.length) design = { ...design, notes: [`${droppedUp.length === 1 ? "One tooth outline was" : `${droppedUp.length} tooth outlines were`} not measurable, so ${droppedUp.length === 1 ? "it is" : "they are"} left out of the design; ${droppedUp.length === 1 ? "its" : "their"} width and height are not reported.`, ...design.notes] };
    } else if (engine && region && (engine as { rowSuspect?: boolean }).rowSuspect) design = { ok: false, reason: "The tool may have picked up the lower front teeth instead of the upper ones, because another tooth-sized shape sits above the teeth it found. No design is drawn. Retake with the upper front teeth fully visible and in focus, or check the upper teeth by eye." };
    else if (engine && region) design = { ok: false, reason: "The photo checks did not pass, so no design is drawn." };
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
  }, [step, region, level, hasPhoto, engine, smooth, straighten, balance, enamel, edits, showGuides, sel, showFace, analysis, lowerBoxes, showDetect, shapeOk, quality]);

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

  // A refused reading is never grade A: the badge and the report must not say "all checks passed" about a
  // photo the app declined to draw on.
  // One source of truth, evaluated here where the badge renders: the design object the Design tab draws, from the same
  // call and the same state the tab gets. Empty state means no design on screen, so the grade is C and the badge says
  // "No design is drawn", whatever any note says. Keying this off a flag set earlier let the badge read A while the
  // Design tab refused on the arch-fit gate.
  const designTab = useMemo(() => {
    if (!engine || !region || !hasPhoto) return null;
    // the same ratio set and caliper scale the Design view draws with, recorded there when it draws: otherwise the case
    // export would reproduce a polygon nobody saw whenever the session is not on the defaults
    return designForExport({ face: analysis?.face || null, teeth: engine.teeth, region, refineShift: engine.refineShift }, originalRef.current, designParams ?? {});
  }, [engine, region, analysis, hasPhoto, photoVersion, designParams]);
  const proposalSig = useMemo(() => (designTab ? proposalSignature(designTab.teeth.filter((t) => !t.extra).map((t) => ({ fdi: t.fdi, outline: t.poly }))) : ""), [designTab]);
  // A REVIEW BELONGS TO THE PROPOSAL IT WAS MADE ON. The store holds every proposal's review for this case, kept apart
  // under its own fingerprint, so a change of design neither applies an old verdict to a new outline nor destroys it: the
  // panel shows what is on screen, and the work made against the other design stays here, inactive, until that design is
  // back on screen or the dentist clears it. Only the proposal on screen is ever written, read or exported.
  useEffect(() => {
    if (!reviewStore || !proposalSig) return;
    reviewRestored.current = "";
    proposalSigRef.current = proposalSig;
    let saved: unknown = null;
    try { saved = JSON.parse(localStorage.getItem(reviewStore) || "null"); } catch { saved = null; }
    const back = readStoredReview(saved, proposalSig);
    setReviews(back.reviews);
    setProposalChanged(!!back.proposalChanged);
    setKeptElsewhere(back.keptElsewhere ?? 0);
    setUnattached(back.unattached ?? 0);
    setDataOrigin(back.dataOrigin);
    if (back.patientKey) setPatientKey(back.patientKey);
    reviewRestored.current = reviewStore;
  }, [reviewStore, proposalSig]);
  useEffect(() => {
    if (!reviewStore || !proposalSig || reviewRestored.current !== reviewStore) return;
    writeStoredReview(localStorage, reviewStore, { reviews, patientKey, dataOrigin, sig: proposalSig });
  }, [reviews, patientKey, dataOrigin, reviewStore, proposalSig]);
  // the retrace is kept per proposal too: a hand-drawn outline belongs to the design it was drawn on, and the editor's own
  // store key carries the proposal tag, so a different design starts with no retrace and the earlier one is still there
  const contourCaseKey = `${patientRecordId || "none"}-${caseId}-${photoVersion}-${proposalSig ? proposalTag(proposalSig) : "nodesign"}`;
  const tier = designTab ? tierOf(quality, engine, !!analysis?.close) : "C";
  // a tooth with no drawn ideal says why, so "withheld for planning" and "inside the measurement tolerance" never look alike
  // the fingerprint of each tooth's displayed outline, so an acceptance can bind to the outline he actually saw
  // The fingerprint is of the OUTLINE he is looking at, which is his retrace when he has made one and the proposed crown
  // otherwise. Taking it from the parametric crown alone would leave the fingerprint unchanged by the very retrace that
  // makes an acceptance stale, so the second look could never be asked for.
  // bumped whenever a contour changes by hand, so the panel re-reads the outline an acceptance was made against
  const [contourTick, setContourTick] = useState(0);
  const reviewTeeth = useMemo<ReviewPanelTooth[]>(() => (designTab?.teeth ?? []).filter((d) => !d.extra).map((d) => {
    const cx = d.poly.reduce((a, q) => a + q.x, 0) / Math.max(1, d.poly.length);
    const cy = d.poly.reduce((a, q) => a + q.y, 0) / Math.max(1, d.poly.length);
    const manual = manualContourNear(cx, cy, Math.max(1, d.wPx ?? (d.wMm || 1) * 10));
    return { fdi: d.fdi, label: d.name, displayed: true, lowConfidence: d.lowConfidence, idealNote: idealReason(d.idealLayer, d.idealNotDrawn), sig: toothSignature(manual ?? d.poly),
      traceNote: d.traceVsProportion && d.traceVsProportion.state === "disagree_kept_proportion"
        ? `Trace and proportion disagree: the traced top sits ${Math.abs(d.traceVsProportion.delta_pct)} per cent ${d.traceVsProportion.delta_pct > 0 ? "below" : "above"} the proportional one, so the height stays at the proportion.`
        : undefined };
  }), [designTab, contourTick]);

  /* One tap on the tooth row: rebuild the colour region from that point and re-read the row from it. */
  const applySeed = useCallback((pt: Pt) => {
    const c = originalRef.current;
    if (!c || !analysis) return;
    const next = buildSeeded(c, pt);
    if (!next) return;
    const g = regrade(c, analysis, next);
    setSeedPt(pt);
    setRegion(g.region);
    setEngine(g.engine);
    setQuality(g.quality);
    setMsg(t.seedPromptDone);
  }, [analysis, t]);
  const levelWord = t.levelOf[Math.min(4, Math.floor(level * 5))];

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
    // the same numbers the sidecar records under design_render.share_picture, so the file describes this exact image
    const w = SHARE_PANEL_W;
    const h = Math.round((o.height / o.width) * w);
    const bar = SHARE_BAR_H;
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
    x.fillText("Before", 18, 34);
    x.fillText("Design", w + 18, 34);
    x.font = "22px sans-serif";
    x.fillStyle = "#cbd5e1";
    const clinic = clinicName();
    x.fillText(`${clinic ? clinic + "  |  " : ""}Visual preview made by software. Not a guarantee of the final result.`, 18, h + 40);
    x.fillText(`${quality?.acceptable ? "Capture verified" : "Low-confidence capture"} (confidence ${tier})  |  Consent recorded${caseId ? "  |  Case " + caseId : ""}`, 18, h + 72);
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
      if (cs.length >= 2) {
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
      clinic: clinicName() || "", patient: name.trim(), caseId: caseId || "", date: new Date().toLocaleDateString(),
      captureLine: `Photo capture: ${quality?.acceptable ? "passed all checks" : "did not pass all checks, treat as a rough idea"} Overall confidence ${tier}. Source: ${sourceRef.current === "camera-guided" ? "guided capture (locked shutter)" : "imported photo, not captured under the guide"}.${timingRef.current ? ` Reading time on this device: ${timingRef.current.total.toFixed(0)} s (face ${timingRef.current.face.toFixed(0)} s; includes loading the tooth models on the first photo of a session). Memory use is not measured.` : ""}`,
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
      setMsg(REPORT_BUILD_FAILED);
      setTechDetail(technicalTrace([String((e as Error)?.message ?? e)]));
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

  /** Rebuild the design render from the design that is on screen now, so the picture cannot describe an older proposal. */
  const refreshDesignExport = () => {
    const o = originalRef.current;
    if (!o || !designTab) return;
    const fresh = renderExportDesign(o, designTab);
    if (fresh) { designExport.canvas = fresh.canvas; designExport.crop = fresh.crop; }
  };
  const download = () => {
    refreshDesignExport();
    const c = composite();
    if (!c) return;
    const a = document.createElement("a");
    a.download = `smile-preview-${Date.now()}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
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
    // the ruler scale changes the proposal (the millimetre terms are drawn at this scale), so the export must rebuild with it
    setDesignParams((p) => ({ ...(p ?? { calMm: null, ratioSet: "red75", fit: "own" as const }), rulerPpm: ppm }));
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
      kind: "lumina-reading-data", version: 1, at: new Date().toISOString(), frame: { w: o.width, h: o.height }, crop: { x0, y0, w, h },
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
      mouthCropJpegBase64: cc.toDataURL("image/jpeg", 0.92).split(",")[1],
    };
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const file = new File([blob], `lumina-reading-${Date.now()}.json`, { type: "application/json" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try { if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: "Lumina reading data" }); return; } } catch { /* fall back to download */ }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  /**
   * Write one case pair: the source photo, the rendered design of the same frame at the same pixel size, and a sidecar.
   * Everything stays on this device. The design canvas is the full-resolution render the Design tab keeps for the saved image
   * and the PDF; if it is missing the pair is not written, because a photo without its design is not a pair.
   */
  const saveCasePair = async () => {
    const o = originalRef.current;
    if (!o) { setMsg("No photo to save."); return; }
    refreshDesignExport();
    const dc = designExport.canvas;
    if (!dc) { setMsg("Open the Design tab once, then save the pair: the render is made there."); return; }
    const at = new Date();
    const id = makeCaseId(at, Math.random().toString(36).slice(2, 6));
    // captureType is a suggestion and the sidecar says so in view_basis; calibration is recorded only when he set a scale on a ruler
    const lo5 = analysis?.face?.lowerLip && analysis.face.lowerLip.length > 5 ? analysis.face.lowerLip[5] : null;
    const up0 = analysis?.face?.marks?.upperLip;
    const view = suggestCaptureType({ hasFace: !!analysis?.face, lipGapIris: lo5 && up0 && analysis?.face?.irisPx ? Math.hypot(lo5.x - up0.x, lo5.y - up0.y) / analysis.face.irisPx : null });
    const ruler = getRulerScale();
    const calibration: CaseCalibration | null = ruler
      ? { mm_per_px: Math.round((1 / ruler) * 10000) / 10000, method: "manual", confidence: 0.98, reference_px: null, label: "clinician ruler scale" }
      : null;
    // autoDesign already returns photo pixels, so the origin is zero; toPhotoSpace keeps the convention explicit and tested
    const origin = { x0: 0, y0: 0 };
    const lowByFdi = new Map((designTab?.teeth ?? []).map((d) => [d.fdi, d.lowConfidence]));
    const reviewIssues: { fdi: number; reason: string }[] = [];
    // A verdict and the completed edit are separate facts. The verdict is his call; the count is what the app did. A review
    // that contradicts itself (accept unchanged, but the outline was retraced) is not written, and says so.
    const reviewedFor = (fdi: number, manual?: unknown, sig?: string) => {
      const r = reviews[fdi];
      if (!r) return null;
      // AN ACCEPTANCE BINDS TO THE OUTLINE HE SAW. If the design changed after he accepted it, the verdict is kept and
      // flagged for a second look: it is never dropped into review_issues, where it would vanish from the case.
      if (r.verdict === "accept_unchanged") {
        const changed = !!manual && !!r.accepted_sig && !!sig && r.accepted_sig !== sig;
        return { ...r, effort: { edit_actions: 0 }, ...(changed ? { needs_reaccept: true } : {}) };
      }
      const withEffort = { ...r, effort: { edit_actions: r.effort.edit_actions + (manual ? 1 : 0) } };
      if (validReview(withEffort)) return withEffort;
      reviewIssues.push({ fdi, reason: "the verdict and the edit disagree (a retrace was recorded, so the verdict and the outline do not match)" });
      return null;
    };
    const teeth = teethFromDesign(designTab, (c, w) => manualContourNear(c.x, c.y, w)).map((t) => ({
      ...t,
      design: toPhotoSpace(t.design, origin),
      parametric: toPhotoSpace(t.parametric, origin),
      traced: t.traced ? toPhotoSpace(t.traced, origin) : undefined,
      manual: t.manual ? toPhotoSpace(t.manual, origin) : undefined,
      // the dentist's verdict, and the app's own confidence flag beside it. Neither is derived from the other.
      // The verdict says what he decided; the edit count says what the app actually did. A retrace is one meaningful action,
      // counted here and never inferred from the clock.
      review: reviewedFor(t.fdi, t.manual, toothSignature(t.manual ?? t.design)),
      confidence: confidenceOf(!!lowByFdi.get(t.fdi), lowByFdi.get(t.fdi) ? ["clipped_mask"] : []),
    }));
    // The observation identity for this save: a random local id made when this case was first opened, and a save counter.
    // The storage key uses the internal case key for lookup only; the exported id is random and not derived from the photo.
    const caseIdentityKey = `luminaCaseId:${patientRecordId || "none"}:${caseId}`;
    const ident = nextSaveIdentity(typeof localStorage === "undefined" ? null : localStorage, caseIdentityKey);
    const sidecar = buildCaseSidecar({
      id, at, appVersion: typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev",
      frame: { w: o.width, h: o.height }, photoName: `${id}-photo.jpg`, designName: `${id}-design.jpg`,
      view: { value: view.type, basis: view.basis }, calibration, grade: tier, ageYears: null, teeth,
      designCrop: designExport.crop ? { x: designExport.crop.sx, y: designExport.crop.sy, w: designExport.crop.sw, h: designExport.crop.sh, scale: Math.min(2, 1400 / designExport.crop.sw) } : null,
      patientKey: selectedPatient ? selectedPatient.key : null,
      // the widest scope inside which this key can be trusted: this browser profile, this origin. Not an account, not a fingerprint.
      collection: { profile: profileId(), origin: typeof window !== "undefined" ? window.location.origin : "" },
      proposalSource: { kind: "rules", id: typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev" },
      reviewIssues,
      dataOrigin,
      patientRecordSelected: !!selectedPatient,
      localId: ident.local_id,
      saveSeq: ident.save_seq,
      incisal: designTab ? { basis: designTab.incBasis, rejected: designTab.incisalRejects } : null,
      gum: designTab ? { line: "follows the gum margins measured on the photo; a tooth whose margin was not visible is interpolated across and named", interpolated: designTab.gumInterpolated, levelled: designTab.heightLevelled } : null,
    });
    const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((res) => c.toBlob((b) => res(b), "image/jpeg", q));
    const photoBlob = await toBlob(o, 0.95);
    // the render is drawn into a canvas of the photo's own dimensions, so the pair always matches pixel for pixel
    const same = document.createElement("canvas");
    same.width = o.width; same.height = o.height;
    same.getContext("2d")!.drawImage(dc, 0, 0, same.width, same.height);
    const designBlob = await toBlob(same, 0.95);
    const jsonBlob = new Blob([JSON.stringify(sidecar, null, 1)], { type: "application/json" });
    if (!photoBlob || !designBlob) { setMsg("The pair could not be encoded on this device."); return; }
    const files = [
      new File([photoBlob], `${id}-photo.jpg`, { type: "image/jpeg" }),
      new File([designBlob], `${id}-design.jpg`, { type: "image/jpeg" }),
      new File([jsonBlob], `${id}-case.json`, { type: "application/json" }),
    ];
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try { if (nav.canShare?.({ files })) { await nav.share({ files, title: "Lumina case pair" }); setMsg(`Case pair saved: ${id}`); return; } } catch { /* fall back to downloads */ }
    for (const f of files) {
      const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      await new Promise((r) => setTimeout(r, 250));
    }
    setMsg(`Case pair saved: ${id} (photo, design, case.json)`);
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
      // the same patient keeps the same opaque key: reuse the one already recorded for this name in this browser profile
      const prior = (archive as { patientName?: string; key?: string }[]).find((e) => e && e.patientName === (name.trim() || "") && typeof e.key === "string");
      const key = prior?.key ?? patientKey;
      if (key !== patientKey) setPatientKey(key);
      archive.push({
        id: Date.now(),
        date: when.toLocaleDateString(),
        patientName: name.trim() || `Unnamed patient ${archive.length + 1}`,
        // opaque, made on the device, reused for this patient; never derived from the name and never exported as identity
        key,
        harmony: 0,
        measurements: {},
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
    setTechDetail("");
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
  const canNext = step === 0 ? consent : step === 2 ? !refining && samOk : false;

  return (
    <div className={`min-h-screen ${bg} ${fs}`} data-testid="studio">
      <header className="sticky top-0 z-20 backdrop-blur bg-black/40 border-b border-white/10 px-3 sm:px-6 pr-16 py-2 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 me-auto">
          <LogoMark size={36} />
          <Wordmark ar={lang === "ar"} />
        </div>
        <button className={iconBtn} onClick={() => setLang(lang === "en" ? "ar" : "en")} aria-label="Language">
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

        <div aria-live="polite" className="sr-only">
          {t.step(step + 1, 4)}: {t.steps[step]}
        </div>

        {/* STEP 1 */}
        {!busy && msg && (step === 1 || step === 2) && (
          <p role="alert" data-testid="notice" className="text-base text-amber-200 border border-amber-300/40 rounded-xl p-3 mb-3 whitespace-pre-wrap break-words">{msg}</p>
        )}
        {techDetail && (
          <details data-testid="technical-details" className="text-sm text-slate-300 border border-white/15 rounded-xl p-3 mb-3">
            <summary className="cursor-pointer underline min-h-[44px] flex items-center">{TECHNICAL_LABEL}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed select-text">{techDetail}</pre>
          </details>
        )}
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
              <div className="mt-4 flex flex-wrap items-end gap-2" data-testid="patient-record">
                <label className="text-sm">
                  <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">Patient record</span>
                  <select
                    value={patientRecordId}
                    onChange={(e) => setPatientRecordId(e.target.value)}
                    className="mt-1 min-h-[44px] rounded border border-white/30 bg-transparent px-2 text-sm"
                    data-testid="patient-record-select"
                  >
                    <option value="" className="text-black">no record selected (this case is not tied to a patient)</option>
                    {patients.map((r) => (
                      <option key={r.id} value={r.id} className="text-black">
                        {r.name || "unnamed record"} · {r.id.slice(0, 6)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg border border-white/30 px-3 text-sm"
                  data-testid="patient-record-new"
                  onClick={() => {
                    const rec = newPatientRecord(name || "unnamed record");
                    const next = [rec, ...patients];
                    setPatients(next);
                    writePatients(typeof localStorage === "undefined" ? null : localStorage, next);
                    setPatientRecordId(rec.id);
                  }}
                >
                  New patient record for this name
                </button>
              </div>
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
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <button className="min-h-[44px] text-sm underline underline-offset-4" onClick={() => fileRef.current?.click()}>
                    <ImagePlus className="me-1 inline w-4 h-4" aria-hidden />
                    {t.choosePhoto}
                  </button>
                  <button className="min-h-[44px] text-sm underline underline-offset-4" onClick={() => setSessionOpen((x) => !x)} data-testid="session-toggle">
                    {sessionOpen ? "Hide the guided session" : "Guided session: one mouth, several phones and lights"}
                  </button>
                </div>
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
            {designNote && !designNote.ok && engine && samOk && !refining && !quality && (
              <p role="status" className="text-base text-amber-200">Rough idea only: the photo checks did not all pass. Check the design by eye.</p>
            )}
            {designNote && !designNote.ok && !engine && (
              <p role="status" className="text-base text-amber-200">{`No design drawn: ${designNote.text}`}</p>
            )}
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
                  {cond ? <details><summary className="cursor-pointer underline decoration-dotted">Capture diagnostics</summary><span className="block">{conditionsLine(cond)}</span></details> : (
                    <span>Imported photo, not captured under the guide. Photo conditions are unknown.</span>
                  )}
                </p>
                {noFaceSeed && originalRef.current && (
                  <section className={`${card} p-3`} data-testid="seed-tap">
                    <p className="text-sm">{seedNote || t.seedPrompt}</p>
                    <canvas
                      ref={(el) => {
                        seedRef.current = el;
                        if (el) paintSeed(el, originalRef.current, seedPt);
                      }}
                      className="mt-2 w-full h-auto rounded-xl cursor-crosshair touch-manipulation"
                      aria-label={seedNote || t.seedPrompt}
                      onPointerDown={(e) => {
                        const cv = seedRef.current;
                        const o = originalRef.current;
                        if (!cv || !o || !cv.width) return;
                        const r = cv.getBoundingClientRect();
                        if (!r.width || !r.height) return;
                        applySeed({
                          x: ((e.clientX - r.left) / r.width) * o.width,
                          y: ((e.clientY - r.top) / r.height) * o.height,
                        });
                      }}
                    />
                  </section>
                )}
                {samOk && engine && region && originalRef.current && (
                  <>
                  <DesignGuard><DsdFlow mouth={analysis && !analysis.close && analysis.face ? analysis.polygon : null} guided={!!cond} agree={agree} frameStats={frameStats} src={originalRef.current} input={{ face: analysis?.face || null, teeth: engine.teeth, region, refineShift: engine.refineShift }} caseKey={`${patientRecordId || "none"}-${caseId}-${photoVersion}`} contourKey={contourCaseKey} clearToken={clearToken} onDesignParams={setDesignParams} onContourEdit={() => setContourTick((n) => n + 1)} muted={muted} card={card}
                    flags={[
                      ...(quality ? quality.signals.filter((x) => !x.ok).map((x) => `photo check "${x.id}" did not pass, so tooth boxes may be off`) : []),
                      ...(lesionFlags(engine).length ? [`${lesionFlags(engine).length} tooth/teeth with dark patches: possible, needs clinical exam. ${INVESTIGATIONAL.en}`] : []),
                      ...(checkMode(quality, engine) ? [`${checkCue(engine)}. Outlines on those teeth are less reliable, verify clinically`] : []),
                    ]} /></DesignGuard>
                    <ReviewPanel teeth={reviewTeeth} reviews={reviews} onChange={setReviews} target="rules" muted={muted} card={card} dataOrigin={dataOrigin} onDataOrigin={setDataOrigin} proposalChanged={proposalChanged} keptElsewhere={keptElsewhere} unattached={unattached} onClear={clearSavedReview} />
                  </>
                )}
                {quality && (
                  <div role="status" className="py-1">
                    <p className="flex items-center gap-2 text-base">
                      <span
                        className={`rounded px-2 py-0.5 text-sm font-bold ${
                          tier === "A" ? "bg-emerald-300 text-black" : tier === "B" ? "bg-amber-200 text-black" : "bg-red-300 text-black"
                        }`}
                      >
                        {tier}
                      </span>
                      <span className="font-semibold">{!designTab ? "No design is drawn" : tier !== "C" ? t.relGood : t.relLow}</span>
                      <span className={`text-sm ${muted}`}>{!designTab ? "The Design tab above says why. Nothing is previewed on a photo with no design, so there is nothing here to grade as reliable." : tier === "A" ? t.tierA : tier === "B" ? t.tierB : t.tierC}</span>
                    </p>
                    {designTab && rowEvenness(upperRowWidths(engine)).cap !== null ? (
                      <p className={`text-base ${muted}`} data-testid="flag-evenness">{rowEvenness(upperRowWidths(engine)).reason}</p>
                    ) : null}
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
                        <p className={`text-base ${muted}`}>{t.relLowWhy}</p>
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
                        <span className="block text-xs opacity-60">face and smile {timing.face.toFixed(1)} s, tooth reading {timing.teeth.toFixed(1)} s.{samReport.perf.length ? ` ${samReport.perf.join("; ")}` : ""}</span>
                      </details>
                    </p>
                  )}
                  {timing && <details className="text-xs opacity-60"><summary className="cursor-pointer min-h-[44px] flex items-center underline">Timing</summary><p data-testid="timing">Analysis time on this device: face and smile {timing.face.toFixed(1)} s, tooth reading {timing.teeth.toFixed(1)} s.{samReport.perf.length ? ` Detail: ${samReport.perf.join("; ")}.` : ""}</p></details>}
                {!samOk && !refining && originalRef.current && (
                  <div className="space-y-2">
                    <ModePicker />
                    <button className={primary} data-testid="retry-reading" onClick={() => void process(originalRef.current!, quickLm.current)}>Re-run the tooth reading</button>
                  </div>
                )}
                {!shapeOk && <p role="status" className={`text-sm ${muted}`}>{t.shapeRefused}</p>}

              </>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <p className={`flex items-center gap-2 ${muted}`}>
                  <ShieldCheck className="w-5 h-5 text-emerald-300" aria-hidden />
                  {t.consentOn}
                  {name.trim() ? ` · ${name.trim()}` : ""}
                  {caseId ? ` · ${t.caseId} ${caseId}` : ""}
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button className={primary} onClick={save} disabled={saved}>
                    {saved ? <Check className="w-5 h-5" aria-hidden /> : <Save className="w-5 h-5" aria-hidden />}
                    {saved ? t.saved : t.save}
                  </button>
                  <button className={ghost} onClick={() => void openReport(true)} data-testid="report-pdf" disabled={!!repBusy}>
                    <Download className="w-5 h-5" aria-hidden />
                    {repBusy || "Dentist report"}
                  </button>
                </div>
                <details className="rounded-xl" data-testid="more-actions"><summary className="cursor-pointer min-h-[44px] flex items-center underline">More</summary>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button className={ghost} onClick={download}>
                    <Download className="w-5 h-5" aria-hidden />
                    {t.download}
                  </button>
                  <button className={ghost} onClick={share}>
                    <Share2 className="w-5 h-5" aria-hidden />
                    {t.share}
                  </button>
                  <button className={ghost} onClick={() => { setRulerPts([]); setRulerOpen(true); }} data-testid="ruler-open">
                    <Ruler className="w-5 h-5" aria-hidden />
                    {getRulerScale() ? "Ruler scale set (change)" : "Optional: mm from a ruler"}
                  </button>
                  <button className={ghost} onClick={() => void saveReadingData()} data-testid="save-reading-data">
                    <Download className="w-5 h-5" aria-hidden />
                    Save reading data (mouth only)
                  </button>
                  <button className={ghost} onClick={() => void saveCasePair()} data-testid="save-case-pair">
                    <Download className="w-5 h-5" aria-hidden />
                    Save case pair (photo + design + case.json)
                  </button>
                </div></details>
                <p role="status" className="min-h-[1.5rem] text-emerald-300">
                  {msg}
                </p>
        {techDetail && (
          <details data-testid="technical-details" className="text-sm text-slate-300 border border-white/15 rounded-xl p-3 mb-3">
            <summary className="cursor-pointer underline min-h-[44px] flex items-center">{TECHNICAL_LABEL}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed select-text">{techDetail}</pre>
          </details>
        )}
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
                          <button className={ghost} onClick={() => { setRulerScale(null); setDesignParams((p) => (p ? { ...p, rulerPpm: null } : p)); setRulerNote(""); setRulerOpen(false); }}>Clear scale</button>
                          <button className={ghost} onClick={() => setRulerOpen(false)}>Close</button>
                        </div>
                      </div>
                    </div>
                  )}
                {rep && (
                  <div className="fixed inset-0 z-50 bg-black/90 overflow-auto p-3" data-testid="report-view">
                    <div className="max-w-3xl mx-auto space-y-3">
                      <div className="flex gap-2 sticky top-0 bg-black/80 py-2">
                        <button className={primary} onClick={() => downloadReport()} data-testid="report-download"><Download className="w-5 h-5" aria-hidden />Download PDF</button>
                        {rep.full && <button className={ghost} onClick={() => downloadReport(true)} data-testid="report-download-full">Download full</button>}
                        <button className={ghost} onClick={shareReport}><Share2 className="w-5 h-5" aria-hidden />Share</button>
                        <button className={ghost} onClick={() => void openReport(!!rep.full)} data-testid="report-toggle">{rep.full ? "Short view" : "Full details"}</button>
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
