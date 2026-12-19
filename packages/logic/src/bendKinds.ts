/**
 * bendKinds — what kind of bend a path is (INV-PITCH-032).
 *
 * A scoop, a fall or lift, a slide or a bend and return is read off the path
 * every time it is asked and never stored beside it, so the two cannot
 * disagree: an edit that moves the next note changes whether a note slides
 * into it without anything having to remember to say so.
 */
import { MIN_BEND_SEMITONES, isBent, type BendPoint } from './bendPath';

export type BendKind = 'scoop' | 'fall' | 'lift' | 'slide' | 'bend';

/** How near the end of a path must land to the next note to be a slide. */
const SLIDE_REACH = 0.5;

/**
 * What kinds of bend a path is (INV-PITCH-032). A note can be several: a
 * scoop into it and a fall out of it. `toNext` is the next note's pitch
 * relative to this one, when it follows without a break.
 */
export function bendKinds(
  points: readonly BendPoint[] | undefined,
  toNext?: number | null
): BendKind[] {
  if (points == null || !isBent(points)) {
    return [];
  }
  const kinds: BendKind[] = [];
  const first = points[0].semitones;
  const last = points[points.length - 1].semitones;
  if (Math.abs(first) >= MIN_BEND_SEMITONES) {
    kinds.push('scoop');
  }
  const slides =
    toNext != null &&
    Math.abs(toNext) >= 1 &&
    Math.sign(last) === Math.sign(toNext) &&
    Math.abs(last - toNext) <= Math.max(SLIDE_REACH, Math.abs(toNext) / 2);
  if (slides) {
    kinds.push('slide');
  } else if (Math.abs(last) >= MIN_BEND_SEMITONES) {
    kinds.push(last < 0 ? 'fall' : 'lift');
  }
  const inner = points.slice(1, -1);
  if (inner.some((p) => Math.abs(p.semitones) >= MIN_BEND_SEMITONES)) {
    const ends = Math.max(Math.abs(first), Math.abs(last));
    const peak = Math.max(...inner.map((p) => Math.abs(p.semitones)));
    if (peak - ends >= MIN_BEND_SEMITONES) {
      kinds.push('bend');
    }
  }
  return kinds;
}
