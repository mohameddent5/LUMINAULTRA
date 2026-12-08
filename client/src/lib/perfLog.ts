/**
 * The perf/diagnostic log line sink, in a module with no imports on purpose.
 *
 * It used to live in samTeeth.ts. Importing it from autoDesign.ts pulled samTeeth, and with it dentalNet.ts and
 * modelStore.ts, into the design tab's module graph; those read import.meta.env.BASE_URL, which is undefined under tsx,
 * so test:incisalclip and test:rationull failed at module load. A print is not allowed to drag a model runtime into a
 * Node gate script, so the sink lives here with nothing behind it.
 */
const g = () => globalThis as { __samPerf?: string[] };

/** Cap on retained lines: the array is posted to the main thread and, until now, printed into a clinical note. */
export const PERF_CAP = 400;

export function perfLog(s: string): void {
  const a = (g().__samPerf ||= []);
  a.push(s);
  if (a.length > PERF_CAP) a.splice(0, a.length - PERF_CAP);
}

export function getPerf(): string[] {
  return g().__samPerf ?? [];
}
