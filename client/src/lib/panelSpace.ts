/**
 * Which pixel space a number is in, named and checked at the boundary.
 *
 * The page works in one canvas - the traced image, 1280x598 on the sample frame - and the panel's own pixels are the
 * photograph's, 1572x735. Both are "pixels", nothing in a number says which, and the difference reads as a 40 px bias
 * rather than as an error: the enamel tops came out 188, 191, 198, 190, 258, 174 in working space and looked 36 to 55 px
 * too high when compared with measurements taken in photo space. One factor, four wrong conclusions.
 *
 * So the conversion is one named function, it takes the two boxes rather than a constant, and it throws rather than
 * returns a plausible number when the boxes cannot be reconciled. A constant here would be right for this photograph and
 * silently wrong for the next one, which is the failure this file exists to prevent.
 */
export type PanelSpace = { name: string; width: number; height: number };

/** Thrown when a number is asked to cross between spaces that cannot be reconciled. Never caught to fall back. */
export class PanelSpaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PanelSpaceError";
  }
}

/** Axes that disagree by more than this are not one uniform scale, so a single factor cannot carry a number between them. */
const AXIS_TOLERANCE = 0.02;

const assertBox = (s: PanelSpace, role: string) => {
  if (!s || typeof s.name !== "string" || !s.name) throw new PanelSpaceError(`the ${role} space has no name`);
  if (!Number.isFinite(s.width) || !Number.isFinite(s.height) || s.width <= 0 || s.height <= 0) {
    throw new PanelSpaceError(`the ${role} space is not a box: ${s.name} ${s.width}x${s.height}`);
  }
};

export type ContourInSpace = { fdi: number; points: { x: number; y: number }[]; enamelTopY?: number | null };

/**
 * Move contours and their enamel tops from the space they were measured in into the photograph's own pixels.
 *
 * Every point is checked against the box it claims to be in first: a display-space number handed in as a photo-space one
 * lands outside that box, and that is the one case a scale factor would hide. The enamel top travels with its crown's
 * points because it was measured on the same columns.
 */
export function toPhotoSpace<T extends ContourInSpace>(
  teeth: T[],
  from: PanelSpace,
  to: PanelSpace,
): { teeth: T[]; kx: number; ky: number } {
  assertBox(from, "from");
  assertBox(to, "to");
  const kx = to.width / from.width;
  const ky = to.height / from.height;
  if (Math.abs(kx / ky - 1) > AXIS_TOLERANCE) {
    throw new PanelSpaceError(
      `the axes disagree: ${from.name} ${from.width}x${from.height} to ${to.name} ${to.width}x${to.height} gives kx ${kx.toFixed(4)} and ky ${ky.toFixed(4)}; one factor cannot carry a number between these boxes`,
    );
  }
  for (const t of teeth) {
    for (const p of t.points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new PanelSpaceError(`crown ${t.fdi} carries a non-finite point`);
      if (p.x < -1 || p.y < -1 || p.x > from.width + 1 || p.y > from.height + 1) {
        throw new PanelSpaceError(
          `crown ${t.fdi}: point ${p.x},${p.y} lies outside the ${from.name} box ${from.width}x${from.height}; these numbers are not in the space they claim`,
        );
      }
    }
    if (t.enamelTopY != null && (!Number.isFinite(t.enamelTopY) || t.enamelTopY < -1 || t.enamelTopY > from.height + 1)) {
      throw new PanelSpaceError(
        `crown ${t.fdi}: enamel top ${t.enamelTopY} lies outside the ${from.name} box ${from.width}x${from.height}; these numbers are not in the space they claim`,
      );
    }
  }
  return {
    kx,
    ky,
    teeth: teeth.map((t) => ({
      ...t,
      points: t.points.map((p) => ({ x: p.x * kx, y: p.y * ky })),
      enamelTopY: t.enamelTopY == null ? null : t.enamelTopY * ky,
    })),
  };
}
