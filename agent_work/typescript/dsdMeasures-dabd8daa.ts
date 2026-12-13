/**
 * dsdMeasures.ts — the three measurements that need data we do not have yet, wired so they exist, are
 * tested on synthetic input, and REFUSE rather than guess. Nothing here is called from a path that draws a
 * tooth: agreement() needs a dentist's blind marks, targetFromCases() needs the clinician's own cases, and
 * trackStats() needs a real clip. Each is his own function from measurementGuards; this module is the one
 * place the rest of the tree may reach them, and it adds the refusal each one lacks when there is no data.
 */
import { agreement, targetFromCases, trackStats } from "./measurementGuards";
import { MIN_ESTABLISHED, type CaseMeasurement } from "./dsdProfiles";

export type Guarded<T> = { ok: true; value: T } | { ok: false; reason: string };
const refuse = <T>(reason: string): Guarded<T> => ({ ok: false, reason });

export interface MarkPair { algo: number; dentist: number }
export type Agreement = {
  n: number; bias: number; meanAbsError: number; limitsOfAgreement: [number, number];
};

/**
 * Algorithm against a dentist's blind marks on the same image, in the same pixel units. No marks means no
 * agreement figure: this refuses below two pairs instead of returning a bias of zero, which would read as
 * perfect agreement.
 */
export function agreementOnMarks(pairs: MarkPair[]): Guarded<Agreement> {
  const clean = pairs.filter(p => Number.isFinite(p.algo) && Number.isFinite(p.dentist));
  if (clean.length < 2)
    return refuse(`no agreement figure: ${clean.length} marked pair(s), need 2; nothing is claimed until the dentist's blind marks exist`);
  const a = agreement(clean);
  if (!a) return refuse(`no agreement figure: ${clean.length} marked pair(s) did not survive`);
  return { ok: true, value: a };
}

/**
 * The target proportion from the clinician's own cases, as a range (his Fix 5). Behind the profiles: below
 * the established case count it refuses, so a target can never be printed as sourced when it is not.
 */
export function targetFromProfileCases(cases: CaseMeasurement[]):
  Guarded<{ low: number; mid: number; high: number; n: number; status: "ESTABLISHED" }> {
  const ratios = cases.map(c => c.centralWL).filter(v => Number.isFinite(v));
  if (ratios.length < MIN_ESTABLISHED)
    return refuse(`target unsourced: ${ratios.length}/${MIN_ESTABLISHED} cases; the declared profile is a declaration, not this patient's own target`);
  const r = targetFromCases(ratios, MIN_ESTABLISHED);
  if (!r.ok) return refuse(r.reason);
  return { ok: true, value: { ...r.value, status: "ESTABLISHED" } };
}

/**
 * Tracker score on a real clip: one entry per frame, null where the landmark was lost. An empty clip is a
 * refusal, not a clip with no losses.
 */
export function scoreClip(frames: ({ x: number; y: number } | null)[]): Guarded<ReturnType<typeof trackStats>> {
  if (!frames.length) return refuse("no clip scored: zero frames");
  return { ok: true, value: trackStats(frames) };
}
