// Lumina Ultra brand mark: a smile arc over a tooth, with a light spark. Pure SVG.
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id="lm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" /><stop offset=".55" stopColor="#8b5cf6" /><stop offset="1" stopColor="#f0abfc" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#lm)" />
      <path d="M9 22 Q24 11 39 22" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity=".9" />
      <path d="M17 24 h14 v7 a7 7 0 0 1 -14 0 z" fill="#fff" />
      <path d="M36 8 l1.4 3.2 3.2 1.4 -3.2 1.4 -1.4 3.2 -1.4 -3.2 -3.2 -1.4 3.2 -1.4z" fill="#fff" />
    </svg>
  );
}
export function Wordmark({ ar }: { ar?: boolean }) {
  return ar ? (
    <span className="font-heading font-extrabold text-xl wordmark">لومينا <span className="wordmark-b">ألترا</span></span>
  ) : (
    <span className="font-heading font-extrabold text-xl tracking-[0.08em] wordmark">LUMINA <span className="wordmark-b">ULTRA</span></span>
  );
}
