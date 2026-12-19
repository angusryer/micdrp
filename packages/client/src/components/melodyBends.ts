/**
 * melodyBends — where a bent note's path is drawn (INV-NOTES-273).
 *
 * A note's bend is through the note on one axis and in semitones off it on
 * the other, so on the graph it is the bar's own span across and the pitch
 * axis's own lanes up and down. Nothing here knows about time or the take:
 * whatever length the bar was drawn at, sung or written, the path fits it.
 */
import { yForMidi, type PitchAxis } from './melodyPitch';

/** The fewest a bar needs to know to have its bend drawn over it. */
export interface BentBar {
  x: number;
  width: number;
  midi: number;
  bend?: readonly { at: number; semitones: number }[];
}

/** The points a bar's bend passes through, in px. Empty where it held. */
export function bendPoints(bar: BentBar, axis: PitchAxis): { x: number; y: number }[] {
  const path = bar.bend;
  if (path == null || path.length < 2) {
    return [];
  }
  return path.map((p) => ({
    x: bar.x + p.at * bar.width,
    y: yForMidi(axis, bar.midi + p.semitones)
  }));
}

/** Anything a path can be written into: a Skia path, or a test's stand-in. */
export interface PathWriter {
  moveTo: (x: number, y: number) => unknown;
  lineTo: (x: number, y: number) => unknown;
}

/** Write every bar's bend into one path. Returns whether there were any. */
export function writeBends(
  path: PathWriter,
  bars: readonly BentBar[],
  axis: PitchAxis
): boolean {
  let any = false;
  for (const bar of bars) {
    const points = bendPoints(bar, axis);
    if (points.length === 0) {
      continue;
    }
    path.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) {
      path.lineTo(p.x, p.y);
    }
    any = true;
  }
  return any;
}
