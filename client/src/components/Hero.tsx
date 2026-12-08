import { crownPoly, type CrownFit } from "@/lib/crownShape";

// Landing hero (Dec 3): one line about what the tool does, and the drawing vocabulary the design view actually uses,
// drawn by the same crown code the app draws with. No gradient, no glow, no orbs, no scan animation, no marketing
// paragraph, no three-card row: Mohamed's rule is nothing overstuffed and nothing that reads as AI-designed. Arabic
// copy is carried over unchanged and not re-authored.
const COPY = {
  en: {
    kicker: "Digital smile design",
    head: "Design the smile. Read it in seconds.",
    sub: "Point the camera. Lumina Ultra traces the teeth, proposes a design and prints the report. A visual aid for the dentist, who reviews every result.",
    steps: [
      ["01", "Trace", "tooth borders, midline, smile line"],
      ["02", "Design", "a proposal, with the differences listed apart"],
      ["03", "Report", "one page, PNG and SVG"],
    ],
    live: "The outline, the midline and the smile arc, as the design view draws them",
  },
  ar: {
    kicker: "تصميم الابتسامة الرقمي",
    head: "صمّم الابتسامة. اقرأها في ثوانٍ.",
    sub: "وجّه الكاميرا. لومينا ألترا تتتبّع الأسنان وتقترح تصميمًا وتطبع التقرير. أداة بصرية مساعدة للطبيب، والطبيب يراجع كل نتيجة.",
    steps: [
      ["01", "التتبّع", "حدود الأسنان والخط الأوسط وخط الابتسامة"],
      ["02", "التصميم", "اقتراح مثالي، مع الفروق المقاسة في قائمة منفصلة"],
      ["03", "التقرير", "صفحة واحدة للطباعة، وتصدير PNG وSVG"],
    ],
    live: "الحدود والخط الأوسط وقوس الابتسامة، كما يرسمها عرض التصميم",
  },
} as const;

const TEETH: { cx: number; w: number; h: number }[] = [
  { cx: 62, w: 27, h: 54 },
  { cx: 94, w: 24, h: 48 },
  { cx: 126, w: 31, h: 58 },
  { cx: 159, w: 31, h: 58 },
  { cx: 191, w: 24, h: 48 },
  { cx: 223, w: 27, h: 54 },
];

const path = (cx: number, w: number, h: number) => {
  // Named as a CrownFit rather than written out inline: a hand-written five of the six fields type-checks against nothing and
  // goes stale the moment the fit grows a field, which is how this call site lost tiltPrincipalDeg in the first place.
  const fit: CrownFit = { cx, cy: 78, w, h, tiltDeg: 0, tiltPrincipalDeg: 0 };
  const pts = crownPoly(fit, "central", 10);
  return `M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L")} Z`;
};

export default function Hero({ lang }: { lang: "en" | "ar" }) {
  const c = COPY[lang] ?? COPY.en;
  return (
    <section className="lhero rounded-lg mb-8 px-5 py-6 sm:px-8 sm:py-7" data-testid="hero">
      <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr] items-center">
        <div>
          <p className="lhero-kicker text-xs font-semibold tracking-[0.2em] uppercase">{c.kicker}</p>
          <h1 className="mt-3 font-heading text-2xl sm:text-[2.1rem] font-semibold leading-tight tracking-tight">{c.head}</h1>
          <p className="mt-3 text-base lhero-sub max-w-prose">{c.sub}</p>
        </div>
        <figure className="lhero-stage m-0 hidden sm:block">
          <svg viewBox="0 0 280 150" className="w-full h-auto" aria-hidden>
            {TEETH.map((t) => (
              <path key={t.cx} d={path(t.cx, t.w, t.h)} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            ))}
            <path d="M34 108 Q141 96 248 108" fill="none" stroke="#c9a227" strokeWidth="1.2" />
            <line x1="141" y1="34" x2="141" y2="122" stroke="#c9a227" strokeWidth="1" strokeDasharray="3 4" />
          </svg>
        </figure>
      </div>
      <ol className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-sm lhero-sub">
        {c.steps.map(([n, h, d]) => (
          <li key={n}>
            <span className="lhero-kicker font-semibold">{n}</span> {h} <span className="lhero-live">· {d}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
