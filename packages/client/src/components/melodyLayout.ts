/**
 * melodyLayout — pure positioning math for a "piano-roll" view of a melody
 * (x = time, y = pitch). Pure and dependency-free so the math is unit-tested
 * independently of the Skia view that draws it.
 *
 * Time is placed at a fixed beat width and scrolls, or fitted to the width
 * when no `beatWidth` is given — see melodyScale for which and why. Either
 * way the mapping ends up in `timeAxis.pxPerMs`, and everything (notes,
 * rules, gestures) goes through that one number.
 */
import {
  layoutGridLines,
  type GridLine,
  type MelodyGrid
} from './melodyGrid';
import {
  pitchBounds,
  yForMidi,
  type PitchAxis
} from './melodyPitch';
import {
  resolveScale,
  timeBounds,
  xForMs,
  type ScaleRequest,
  type TimeAxis
} from './melodyScale';

export type { GridLine, MelodyGrid };
export { pitchBounds, yForMidi, midiForY, type PitchAxis } from './melodyPitch';
export {
  anchorZoom,
  beatWidthShowingAll,
  clampBeatWidth,
  DEFAULT_BEAT_WIDTH,
  MIN_BEAT_WIDTH,
  xForMs,
  type TimeAxis
} from './melodyScale';

/** The minimal note shape this layout needs (a `NoteEvent`/`NoteEventDto` subset). */
export interface MelodyNote {
  midi: number;
  startMs: number;
  endMs: number;
  /**
   * True where a person wrote this note in rather than singing it.
   *
   * Optional because the detector produces the overwhelming majority and
   * sets nothing, so absent means sung (INV-NOTES-246).
   */
  isWritten?: boolean;
  /** The path the pitch took, through the note (INV-NOTES-273). */
  bend?: readonly { at: number; semitones: number }[];
}

export interface MelodyLayoutOptions extends ScaleRequest {
  height: number;
  /** Inset from every edge, in px (default 6). */
  padding?: number;
  /** Fraction of a pitch lane each note bar fills, 0..1 (default 0.7). */
  laneFill?: number;
  /**
   * Where the recording began, when that is earlier than the first note.
   *
   * The drawing otherwise starts at the first thing detected, which hides the
   * pickup — the breath and the count-in before the singing, which is part of
   * the take and part of where the beat sits (INV-NOTES-080).
   */
  fromMs?: number;
  /**
   * Where the recording ended, when that is later than the last note.
   *
   * The same claim as `fromMs` at the other end, and it has to be made
   * separately or the drawing stops at the last thing detected — so a take
   * that ran on after the singing looks cut off, and a quiet note the
   * detector missed looks like a recording that ended early (INV-NOTES-108).
   */
  toMs?: number;
  /** Minimum bar thickness in px (default 3). */
  minBarHeight?: number;
  /**
   * Other pitches drawn on this axis — the chord tones under the line — so
   * the vertical window takes them in rather than letting them fall off it.
   */
  alsoShow?: readonly number[];
  /**
   * A second performance drawn behind the sung line, laid out on the same
   * axes rather than on its own.
   *
   * Here rather than in the drawing, so the thing that paints a layer note
   * and the thing that hit-tests it work from one set of rectangles — the
   * failure the downbeats had to be fixed for twice (INV-NOTES-104).
   */
  underlay?: readonly MelodyNote[];
}

/** One positioned note bar plus its centre, which is what a touch aims at. */
export interface NoteRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Vertical centre of the bar, so a touch can be matched to the nearest. */
  cy: number;
  midi: number;
  /** True where a person wrote this note in rather than singing it. */
  isWritten?: boolean;
  /** The note's bend, carried so the drawing can trace it (INV-NOTES-273). */
  bend?: readonly { at: number; semitones: number }[];
}

export interface MelodyLayout {
  rects: NoteRect[];
  /** The second performance's notes, on the same axes (INV-NOTES-118). */
  underRects: NoteRect[];
  /**
   * Where the first detected note starts. The pickup is everything before
   * it, and this is the line that marks the boundary (INV-NOTES-080).
   */
  firstNoteMs: number;
  /**
   * Where the last detected note ends. The take runs on past it whenever the
   * recording did, and that stretch is the same kind of ground as the pickup:
   * recorded, but nothing sung in it (INV-NOTES-108).
   */
  lastNoteMs: number;
  /** Lowest pitch lane shown (one semitone below the lowest sung note). */
  midiLow: number;
  /** Highest pitch lane shown (one semitone above the highest sung note). */
  midiHigh: number;
  /** Bar and beat rules, empty unless a grid was supplied. */
  gridLines: GridLine[];
  timeAxis: TimeAxis;
  pitchAxis: PitchAxis;
  /**
   * How wide the drawing is, padding included. Equals `width` when fitted;
   * larger than it when the take runs past the viewport and must scroll.
   */
  contentWidth: number;
}

/**
 * Lay a melody out as note bars. Time runs left→right from the first note's
 * start; pitch runs bottom→top over the padded sung range.
 */
export function layoutMelody(
  notes: readonly MelodyNote[],
  options: MelodyLayoutOptions
): MelodyLayout {
  const pad = options.padding ?? 6;
  const laneFill = options.laneFill ?? 0.7;
  const minBarH = options.minBarHeight ?? 3;

  const innerW = Math.max(1, options.width - 2 * pad);
  const innerH = Math.max(1, options.height - 2 * pad);

  const { low: midiLow, high: midiHigh } = pitchBounds(notes, options.alsoShow);
  const range = Math.max(1, midiHigh - midiLow);

  // One lane per semitone; bars fill a fraction of a lane.
  const lane = innerH / (range + 1);
  const barH = Math.max(minBarH, lane * laneFill);

  const bounds = timeBounds(notes);
  // Widened rather than moved: the notes stay where they are and the window
  // opens earlier to let the pickup in.
  const t0 =
    options.fromMs != null && options.fromMs < bounds.t0
      ? options.fromMs
      : bounds.t0;
  const end = bounds.t0 + bounds.span;
  const t1 = options.toMs != null && options.toMs > end ? options.toMs : end;
  const span = t1 - t0;
  const { pxPerMs, contentWidth } = resolveScale(options, span, innerW, pad);

  const pitchAxis: PitchAxis = { midiLow, midiHigh, pad, innerH, lane };
  const timeAxis: TimeAxis = { t0, span, pad, innerW, pxPerMs };

  const rects: NoteRect[] = notes.map((n) => {
    const x = xForMs(timeAxis, n.startMs);
    const width = Math.max(2, (n.endMs - n.startMs) * pxPerMs - 1);
    const cy = yForMidi(pitchAxis, n.midi);
    return {
      x,
      y: cy - barH / 2,
      width,
      height: barH,
      cy,
      midi: n.midi,
      // Carried through so the drawing can say which notes came out of a
      // mouth and which were put there afterwards (INV-NOTES-246).
      ...(n.isWritten === true ? { isWritten: true } : {}),
      ...(n.bend != null && n.bend.length > 0 ? { bend: n.bend } : {})
    };
  });

  const underRects: NoteRect[] = (options.underlay ?? []).map((n) => {
    const cy = yForMidi(pitchAxis, n.midi);
    return {
      x: xForMs(timeAxis, n.startMs),
      y: cy - barH / 2,
      width: Math.max(2, (n.endMs - n.startMs) * pxPerMs - 1),
      height: barH,
      cy,
      midi: n.midi
    };
  });

  const gridLines =
    options.grid && notes.length > 0
      ? layoutGridLines(options.grid, t0, span, pad, pxPerMs)
      : [];

  return {
    rects,
    underRects,
    /** Where the first detected note starts, which the pickup runs up to. */
    firstNoteMs: bounds.t0,
    /** Where the last detected note ends, after which the take runs on. */
    lastNoteMs: end,
    midiLow,
    midiHigh,
    gridLines,
    timeAxis,
    pitchAxis,
    contentWidth
  };
}
