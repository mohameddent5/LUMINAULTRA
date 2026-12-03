// Lumina Ultra brand mark: a smile arc over a tooth, with a light spark. Pure SVG, one flat accent and white: no
// gradient (Dec 3, the mark was a cyan-to-purple gradient tile, which is the tell Mohamed asked to remove).
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <rect width="48" height="48" rx="10" fill="var(--lu-accent)" />
      <path d="M9 22 Q24 11 39 22" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity=".9" />
      <path d="M17 24 h14 v7 a7 7 0 0 1 -14 0 z" fill="#fff" />
      <path d="M36 8 l1.4 3.2 3.2 1.4 -3.2 1.4 -1.4 3.2 -1.4 -3.2 -3.2 -1.4 3.2 -1.4z" fill="#fff" />
    </svg>
  );
}
export function Wordmark({ ar }: { ar?: boolean }) {
  // One colour, two weights: the second word is set in the accent, not a gradient.
  return ar ? (
    <span className="font-heading font-extrabold text-xl wordmark">لومينا <span className="lhero-kicker">ألترا</span></span>
  ) : (
    <span className="font-heading font-extrabold text-xl tracking-[0.08em] wordmark">LUMINA <span className="lhero-kicker">ULTRA</span></span>
  );
}
