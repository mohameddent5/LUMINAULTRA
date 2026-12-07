/**
 * The left-right width comparison, as a pure function.
 *
 * Why it is not inline in the report any more: the report used to compute a percentage for a pair whose width it had just
 * refused to print, and nothing could test that because the code lived inside a canvas draw. A refused side now names the
 * pair and computes no difference, and this function is what the test asserts against.
 */
export type PairComparison = { wide: string[]; refusedPairs: string[] };

export function compareHomologousPairs(
  traced: { fdi: number; wMm: number }[],
  refused: Set<number> | number[],
  opts?: { ratio?: number },
): PairComparison {
  const bad = refused instanceof Set ? refused : new Set(refused);
  const pairs: [number, number][] = [[11, 21], [12, 22], [13, 23]];
  const ratio = opts?.ratio ?? 1.2;
  const wide: string[] = [];
  const refusedPairs: string[] = [];
  for (const [a, b] of pairs) {
    const ta = traced.find((t) => t.fdi === a), tb = traced.find((t) => t.fdi === b);
    if (!ta || !tb) continue;
    // A percentage built from a width the table just refused hands the reader the number the refusal withheld.
    if (bad.has(a) || bad.has(b)) { refusedPairs.push(`${a}/${b}`); continue; }
    const mx = Math.max(ta.wMm, tb.wMm), mn = Math.min(ta.wMm, tb.wMm);
    if (mn > 0 && mx / mn > ratio) wide.push(`${a} and ${b} differ by ${Math.round((mx / mn - 1) * 100)}% in width`);
  }
  return { wide, refusedPairs };
}
