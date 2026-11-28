// Landing hero for step 1. Pure SVG and CSS: no images, no faces, no network.
// The overlay "draws itself" once (stroke animation); reduced-motion users see it static.
const COPY = {
  en: {
    kicker: "Digital smile design",
    title: "Design the smile. Read it in seconds.",
    sub: "Point the camera, get tooth tracing, a proposed design and a printable report. A visual aid for the dentist, who reviews every result.",
    chips: ["Live camera", "Tracing", "Design", "Report"],
  },
  // Arabic: not natively reviewed.
  ar: {
    kicker: "تصميم الابتسامة الرقمي",
    title: "صمّم الابتسامة. اقرأها في ثوانٍ.",
    sub: "وجّه الكاميرا لتحصل على تتبّع الأسنان وتصميم مقترح وتقرير قابل للطباعة. أداة بصرية مساعدة للطبيب، والطبيب يراجع كل نتيجة.",
    chips: ["كاميرا مباشرة", "التتبّع", "التصميم", "التقرير"],
  },
} as const;

export default function Hero({ lang }: { lang: "en" | "ar" }) {
  const c = COPY[lang] ?? COPY.en;
  const teeth = [
    [92, 98, 20, 40], [118, 90, 24, 52], [148, 84, 30, 62], [186, 84, 30, 62], [216, 90, 24, 52], [246, 98, 20, 40],
  ];
  return (
    <div className="hero rise relative overflow-hidden rounded-3xl p-6 sm:p-10 mb-6" data-testid="hero">
      <div className="hero-orb hero-orb-a" aria-hidden />
      <div className="hero-orb hero-orb-b" aria-hidden />
      <div className="relative grid gap-6 sm:grid-cols-[1.2fr_1fr] items-center">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] uppercase hero-kicker">{c.kicker}</p>
          <h1 className="mt-2 text-3xl sm:text-5xl font-bold leading-[1.05] text-balance hero-title">{c.title}</h1>
          <p className="mt-3 text-base sm:text-lg hero-sub max-w-prose">{c.sub}</p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {c.chips.map((x) => (
              <li key={x} className="glass-chip px-3 py-1.5 rounded-full text-sm">{x}</li>
            ))}
          </ul>
        </div>
        <svg viewBox="0 0 340 170" role="img" aria-label="" className="w-full max-w-sm mx-auto hero-art" aria-hidden>
          <defs>
            <linearGradient id="hg" x1="0" x2="1">
              <stop offset="0" stopColor="#7dd3fc" />
              <stop offset="1" stopColor="#a78bfa" />
            </linearGradient>
          </defs>
          <path className="draw" pathLength={1} d="M30 110 Q170 20 310 110" stroke="url(#hg)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path className="draw d2" pathLength={1} d="M170 30 V150" stroke="#fde68a" strokeWidth="1.5" strokeDasharray="4 5" fill="none" />
          {teeth.map(([x, y, w, h], i) => (
            <rect key={i} className="tooth" style={{ animationDelay: `${0.5 + i * 0.12}s` }} x={x} y={y} width={w} height={h} rx={w / 2.4} fill="rgba(255,255,255,.1)" stroke="url(#hg)" strokeWidth="1.5" />
          ))}
          <path className="draw d3" pathLength={1} d="M70 120 H270" stroke="#f87171" strokeWidth="1.2" fill="none" />
        </svg>
      </div>
    </div>
  );
}
