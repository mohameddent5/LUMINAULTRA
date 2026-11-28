import { useEffect, useRef } from "react";
// Lumina Ultra landing hero. Pure SVG/CSS + one pointer handler (CSS variables, no re-render).
// Abstract smile only: no photos, no faces. Reduced-motion: static. Arabic copy not natively reviewed.
const COPY = {
  en: {
    kicker: "Digital smile design",
    words: ["Design", "the", "smile.", "Read", "it", "in", "seconds."],
    sub: "Point the camera. Lumina Ultra traces the teeth, proposes a design and prints the report. A visual aid for the dentist, who reviews every result.",
    steps: [
      ["01", "Trace", "Tooth borders, midline and smile line from the live camera."],
      ["02", "Design", "An idealized proposal, with the measured differences listed apart."],
      ["03", "Report", "Ranges with their basis, one printable page, PNG and SVG export."],
    ],
    live: "Live trace",
  },
  ar: {
    kicker: "تصميم الابتسامة الرقمي",
    words: ["صمّم", "الابتسامة.", "اقرأها", "في", "ثوانٍ."],
    sub: "وجّه الكاميرا. لومينا ألترا تتتبّع الأسنان وتقترح تصميمًا وتطبع التقرير. أداة بصرية مساعدة للطبيب، والطبيب يراجع كل نتيجة.",
    steps: [
      ["01", "التتبّع", "حدود الأسنان والخط الأوسط وخط الابتسامة من الكاميرا المباشرة."],
      ["02", "التصميم", "اقتراح مثالي، مع الفروق المقاسة في قائمة منفصلة."],
      ["03", "التقرير", "نطاقات مع أساسها، صفحة واحدة للطباعة، وتصدير PNG وSVG."],
    ],
    live: "تتبّع مباشر",
  },
} as const;

export default function Hero({ lang }: { lang: "en" | "ar" }) {
  const c = COPY[lang] ?? COPY.en;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const mv = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--px", String(((e.clientX - r.left) / r.width - 0.5).toFixed(3)));
      el.style.setProperty("--py", String(((e.clientY - r.top) / r.height - 0.5).toFixed(3)));
    };
    el.addEventListener("pointermove", mv);
    const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && x.target.classList.add("in")), { threshold: 0.2 });
    el.querySelectorAll(".reveal").forEach((n) => io.observe(n));
    return () => { el.removeEventListener("pointermove", mv); io.disconnect(); };
  }, [lang]);
  const teeth = [[88, 112, 22, 42, "6.1"], [114, 100, 26, 54, "7.0"], [146, 92, 32, 64, "8.4"], [186, 92, 32, 64, "8.5"], [222, 100, 26, 54, "7.0"], [252, 112, 22, 42, "6.0"]] as const;
  return (
    <div ref={ref} className="lhero relative overflow-hidden rounded-[2rem] mb-8" data-testid="hero">
      <div className="lhero-grid" aria-hidden />
      <div className="lhero-orb a" aria-hidden /><div className="lhero-orb b" aria-hidden /><div className="lhero-orb c" aria-hidden />
      <div className="relative grid gap-8 lg:grid-cols-[1.15fr_1fr] items-center p-6 sm:p-12">
        <div>
          <p className="lhero-kicker inline-flex items-center gap-2 text-xs font-semibold tracking-[0.2em] uppercase">
            <span className="lhero-dot" aria-hidden />{c.kicker}
          </p>
          <h1 className="mt-4 font-heading font-extrabold text-[2.6rem] sm:text-7xl leading-[0.98] tracking-tight">
            {c.words.map((w, i) => (
              <span key={i} className="inline-block overflow-hidden align-bottom me-[0.25em]">
                <span className="kin inline-block" style={{ animationDelay: `${0.1 + i * 0.09}s` }}>
                  <span className={i === c.words.length - 1 || w === "smile." || w === "الابتسامة." ? "lhero-grad" : ""}>{w}</span>
                </span>
              </span>
            ))}
          </h1>
          <p className="mt-5 text-base sm:text-lg lhero-sub max-w-prose rise" style={{ animationDelay: ".9s" }}>{c.sub}</p>
        </div>
        <div className="lhero-stage" style={{ transform: "perspective(900px) rotateX(calc(var(--py,0)*-6deg)) rotateY(calc(var(--px,0)*8deg))" }}>
          <svg viewBox="0 0 340 190" className="w-full h-auto" aria-hidden>
            <defs>
              <linearGradient id="lg1" x1="0" x2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset=".6" stopColor="#8b5cf6" /><stop offset="1" stopColor="#f0abfc" /></linearGradient>
              <linearGradient id="scan" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#22d3ee" stopOpacity="0" /><stop offset=".5" stopColor="#22d3ee" stopOpacity=".55" /><stop offset="1" stopColor="#22d3ee" stopOpacity="0" /></linearGradient>
              <clipPath id="clipT">{teeth.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx={w / 2.3} />)}</clipPath>
            </defs>
            <path className="draw" pathLength={1} d="M24 128 Q170 16 316 128" stroke="url(#lg1)" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path className="draw d3" pathLength={1} d="M60 136 H280" stroke="#f87171" strokeWidth="1.3" fill="none" />
            <line className="fadeline" x1="170" y1="30" x2="170" y2="172" stroke="#fde68a" strokeWidth="1.4" strokeDasharray="4 5" />
            {teeth.map(([x, y, w, h, m], i) => (
              <g key={i}>
                <rect className="tooth" style={{ animationDelay: `${0.6 + i * 0.12}s` }} x={x} y={y} width={w} height={h} rx={w / 2.3} fill="rgba(255,255,255,.14)" stroke="url(#lg1)" strokeWidth="1.6" />
                <text className="mm" style={{ animationDelay: `${1.4 + i * 0.12}s` }} x={x + w / 2} y={y + h + 14} textAnchor="middle" fontSize="9" fill="currentColor">{m}</text>
              </g>
            ))}
            <g clipPath="url(#clipT)"><rect className="scanbar" x="70" y="80" width="210" height="46" fill="url(#scan)" /></g>
            <rect className="scanline" x="70" y="0" width="210" height="1.5" fill="#22d3ee" />
          </svg>
          <span className="lhero-live"><span className="lhero-dot" aria-hidden />{c.live}</span>
        </div>
      </div>
      <ol className="relative grid gap-3 sm:grid-cols-3 px-6 sm:px-12 pb-8">
        {c.steps.map(([n, h, d], i) => (
          <li key={n} className="reveal lstep rounded-2xl p-4" style={{ transitionDelay: `${i * 90}ms` }}>
            <span className="lstep-n font-heading font-bold">{n}</span>
            <h3 className="mt-1 font-semibold text-lg">{h}</h3>
            <p className="text-sm lhero-sub mt-1">{d}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
