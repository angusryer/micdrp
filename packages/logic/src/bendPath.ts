/**
 * bendPath — the path a note's pitch took, and what kind of bend it was.
 *
 * A bend is stored as a handful of points, never as frames: a position
 * through the note (0 at its start, 1 at its end) and an offset in semitones
 * from the note's own pitch (INV-PITCH-030). Relative on both axes, so moving
 * a note, transposing it or writing it to the grid carries the bend with it
 * for free.
 *
 * What kind of bend it was is bendKinds.ts.
 */

/** One point on a bend: where through the note, and how far off its pitch. */
export interface BendPoint {
  /** 0 at the note's start, 1 at its end. */
  at: number;
  /** Semitones from the note's pitch (midi + cents / 100). */
  semitones: number;
}

/**
 * The most points a bend may carry. Shared with the native synth, which
 * holds a voice's path in a fixed array so the audio thread never allocates
 * (kMaxBendPoints in cpp/dsp/bend.h).
 */
export const MAX_BEND_POINTS = 6;

/** The least a pitch must move off its note to be bent at all. */
export const MIN_BEND_SEMITONES = 0.5;

/** How far a point may stray from a simplified line, in semitones. */
const SIMPLIFY_TOLERANCE = 0.3;

function distanceToChord(p: BendPoint, a: BendPoint, b: BendPoint): number {
  const span = b.at - a.at;
  if (span <= 0) {
    return Math.abs(p.semitones - a.semitones);
  }
  const t = (p.at - a.at) / span;
  return Math.abs(p.semitones - (a.semitones + t * (b.semitones - a.semitones)));
}

/** Ramer–Douglas–Peucker: keep only the points the shape depends on. */
function simplifyWithin(points: readonly BendPoint[], tolerance: number): BendPoint[] {
  if (points.length <= 2) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  let worst = 0;
  let at = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToChord(points[i], first, last);
    if (d > worst) {
      worst = d;
      at = i;
    }
  }
  if (worst <= tolerance) {
    return [first, last];
  }
  const left = simplifyWithin(points.slice(0, at + 1), tolerance);
  const right = simplifyWithin(points.slice(at), tolerance);
  return [...left.slice(0, -1), ...right];
}

/**
 * The fewest points that keep the path's shape, at most MAX_BEND_POINTS.
 *
 * Movement narrower than the tolerance is vibrato or wobble rather than a
 * bend, so it simplifies away; the tolerance widens until the path fits.
 */
export function simplifyBend(points: readonly BendPoint[]): BendPoint[] {
  let tolerance = SIMPLIFY_TOLERANCE;
  let out = simplifyWithin(points, tolerance);
  while (out.length > MAX_BEND_POINTS) {
    tolerance *= 1.5;
    out = simplifyWithin(points, tolerance);
  }
  return out.map((p) => ({
    at: Math.round(p.at * 1000) / 1000,
    semitones: Math.round(p.semitones * 100) / 100
  }));
}

/** Whether a path moves far enough off its note to be a bend. */
export function isBent(points: readonly BendPoint[] | undefined): boolean {
  return (points ?? []).some((p) => Math.abs(p.semitones) >= MIN_BEND_SEMITONES);
}

/** The offset a path names at a position through its note, interpolated. */
export function bendAt(points: readonly BendPoint[], at: number): number {
  if (points.length === 0) {
    return 0;
  }
  if (at <= points[0].at) {
    return points[0].semitones;
  }
  for (let i = 1; i < points.length; i++) {
    if (at <= points[i].at) {
      const a = points[i - 1];
      const b = points[i];
      const span = b.at - a.at;
      const t = span > 0 ? (at - a.at) / span : 1;
      return a.semitones + t * (b.semitones - a.semitones);
    }
  }
  return points[points.length - 1].semitones;
}
