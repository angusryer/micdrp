/**
 * bendTrace — reading back the path each note's pitch took.
 *
 * Segmentation and bend merging decide what notes were sung, and in doing so
 * throw away how: a scoop is folded into its note and kept only as an
 * average (INV-PITCH-017). This runs after them, over the same smoothed
 * frames, and gives each note back the path its pitch actually took
 * (INV-PITCH-030).
 *
 * It also reads slides. A voice gliding between two notes leaves a staircase
 * of brief fragments that the earlier stages either drop or keep as notes
 * nobody sang. A fragment that is moving rather than held, in the direction
 * of the glide, is the glide — so it goes, and the note before it slides
 * into the note after it (INV-PITCH-031).
 */
import { isBent, simplifyBend, type BendPoint } from './bendPath';
import {
  collapseTransits,
  rejoinReturns,
  traceSettings,
  type TraceOptions,
  type TraceSettings
} from './bendJoins';
import { continuous, pitchOf, steady, voicedBetween, type Sample } from './voicedFrames';

import type { NoteEvent, PitchFrame } from './segmentation';

export type { TraceOptions } from './bendJoins';

/** Where a note's sound ends: at the next note, when it slides there. */
function soundingEnd(
  note: NoteEvent,
  next: NoteEvent | undefined,
  frames: readonly PitchFrame[],
  o: TraceSettings
): number {
  if (next == null || next.isWritten === true) {
    return note.endMs;
  }
  const gap = next.startMs - note.endMs;
  const toNext = pitchOf(next) - pitchOf(note);
  if (gap <= 0 || gap > o.slideGapMs || Math.abs(toNext) < 1) {
    return note.endMs;
  }
  const between = voicedBetween(frames, note.endMs, next.startMs);
  if (between.length === 0 || !continuous(between, note.endMs, next.startMs, o.maxBreakMs)) {
    return note.endMs;
  }
  const reached = (between[between.length - 1].p - pitchOf(note)) / toNext;
  return reached >= 0.5 ? next.startMs : note.endMs;
}

/**
 * Drop the frames at either end that already sit at a neighbour's pitch.
 *
 * The segmenter holds a note a little past the moment the voice moved on, so
 * its last frames are often the next note's. Traced, they would draw a lift
 * at the end of every note in a scale.
 */
function trimNeighbours(
  samples: Sample[],
  prev: NoteEvent | undefined,
  next: NoteEvent | undefined,
  pitch: number
): Sample[] {
  const atPitch = (s: Sample, other: NoteEvent | undefined) =>
    other != null &&
    Math.abs(pitchOf(other) - pitch) >= 1 &&
    Math.abs(s.p - pitchOf(other)) <= 0.3;
  let from = 0;
  let to = samples.length;
  while (from < to && atPitch(samples[from], prev)) {
    from++;
  }
  while (to > from && atPitch(samples[to - 1], next)) {
    to--;
  }
  return samples.slice(from, to);
}

function traceNote(
  note: NoteEvent,
  prev: NoteEvent | undefined,
  next: NoteEvent | undefined,
  frames: readonly PitchFrame[],
  o: TraceSettings
): NoteEvent {
  if (note.isWritten === true) {
    return note;
  }
  const { bend: _old, ...plain } = note;
  const endMs = soundingEnd(note, next, frames, o);
  const span = endMs - note.startMs;
  const pitch = pitchOf(note);
  const reach = next != null ? Math.abs(pitchOf(next) - pitch) + 1 : 1;
  const samples = trimNeighbours(
    steady(voicedBetween(frames, note.startMs, endMs)).filter(
      // An octave slip is not a bend, unless the voice really went that far.
      (s) => Math.abs(s.p - pitch) <= Math.max(7, reach)
    ),
    prev,
    next,
    pitch
  );
  if (span <= 0 || samples.length < 3) {
    return plain;
  }
  const points: BendPoint[] = samples.map((s) => ({
    at: Math.min(1, Math.max(0, (s.t - note.startMs) / span)),
    semitones: s.p - pitch
  }));
  const bend = simplifyBend(points);
  if (!isBent(bend)) {
    return plain;
  }
  return { ...plain, endMs, durationMs: span, bend };
}

/**
 * Give every note the path its pitch took, and read glides as slides.
 *
 * Run after merging and the brevity check, over the same smoothed frames
 * the notes were read from.
 */
export function traceBends(
  notes: readonly NoteEvent[],
  frames: readonly PitchFrame[],
  traceOptions: TraceOptions = {}
): NoteEvent[] {
  const o = traceSettings(traceOptions);
  const kept = rejoinReturns(collapseTransits(notes, frames, o), frames, o);
  return kept.map((note, i) => traceNote(note, kept[i - 1], kept[i + 1], frames, o));
}
