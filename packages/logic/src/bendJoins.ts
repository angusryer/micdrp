/**
 * bendJoins — which notes the reading split are really one gesture.
 *
 * Two mistakes the stages before the bend reading make, and undo here. A
 * glide between two notes leaves fragments that are moving rather than held
 * (INV-PITCH-031). A note that bent away and came back is cut where it bent,
 * and its two halves sit at one pitch (INV-PITCH-030).
 */
import { MIN_BEND_SEMITONES } from './bendPath';
import { READ_DEFAULTS } from './readDefaults';
import {
  continuous,
  longestHoldMs,
  pitchOf,
  strayNear,
  voicedBetween
} from './voicedFrames';

import type { NoteEvent, PitchFrame } from './segmentation';

export interface TraceOptions {
  /** The widest gap a slide may cross between two notes, in ms. */
  slideGapMs?: number;
  /** The longest a fragment may be and still be the way between two notes. */
  maxTransitMs?: number;
  /** The longest unvoiced break a continuous glide may contain, in ms. */
  maxBreakMs?: number;
}

export function traceSettings(o: TraceOptions) {
  const d = READ_DEFAULTS.trace;
  return {
    slideGapMs: o.slideGapMs ?? d.slideGapMs,
    maxTransitMs: o.maxTransitMs ?? d.maxTransitMs,
    maxBreakMs: o.maxBreakMs ?? d.maxBreakMs,
    minHoldMs: READ_DEFAULTS.minArticulationMs
  };
}

/** The trace's settings, with every default filled in. */
export type TraceSettings = ReturnType<typeof traceSettings>;

/** Whether a note is the voice on its way from `prev` to `next`, not a note. */
function isTransit(
  note: NoteEvent,
  prev: NoteEvent,
  next: NoteEvent,
  frames: readonly PitchFrame[],
  o: TraceSettings
): boolean {
  if (note.isWritten === true || note.durationMs > o.maxTransitMs) {
    return false;
  }
  const from = pitchOf(prev);
  const to = pitchOf(next);
  const dir = Math.sign(to - from);
  const at = pitchOf(note);
  if (Math.abs(to - from) < 1 || (at - from) * dir <= 0 || (to - at) * dir <= 0) {
    return false;
  }
  const span = voicedBetween(frames, prev.endMs, next.startMs);
  if (next.startMs - prev.endMs > o.slideGapMs + note.durationMs ||
      !continuous(span, prev.endMs, next.startMs, o.maxBreakMs)) {
    return false;
  }
  // Moving, not held: a run arrives at each of its notes and a slide at
  // none. Arriving means staying put for about as long as a voice takes to
  // articulate anything at all.
  return longestHoldMs(voicedBetween(frames, note.startMs, note.endMs)) < o.minHoldMs;
}

/** Take out every fragment that is a glide between its neighbours. */
export function collapseTransits(
  notes: readonly NoteEvent[],
  frames: readonly PitchFrame[],
  o: TraceSettings
): NoteEvent[] {
  const out = [...notes];
  for (let i = 1; i + 1 < out.length; ) {
    if (isTransit(out[i], out[i - 1], out[i + 1], frames, o)) {
      out.splice(i, 1);
      i = Math.max(1, i - 1);
    } else {
      i++;
    }
  }
  return out;
}

/**
 * Put back together a note the segmenter cut where it bent and came back.
 *
 * Segmentation splits when the pitch moves further than vibrato, and the
 * merger leaves two pieces at one pitch apart because that split is
 * normally articulation (INV-PITCH-024). Where the voice never stopped and
 * the cut sits on an excursion, it was not articulation: it was one note
 * bending away and returning.
 */
export function rejoinReturns(
  notes: readonly NoteEvent[],
  frames: readonly PitchFrame[],
  o: TraceSettings
): NoteEvent[] {
  const out: NoteEvent[] = [];
  for (const note of notes) {
    const prev = out[out.length - 1];
    const joins =
      prev != null &&
      prev.isWritten !== true &&
      note.isWritten !== true &&
      Math.abs(pitchOf(note) - pitchOf(prev)) < MIN_BEND_SEMITONES &&
      note.startMs - prev.endMs <= o.maxBreakMs &&
      continuous(voicedBetween(frames, prev.endMs, note.startMs), prev.endMs, note.startMs, o.maxBreakMs) &&
      strayNear(frames, note.startMs, pitchOf(prev)) >= MIN_BEND_SEMITONES;
    if (!joins) {
      out.push(note);
      continue;
    }
    const held = prev.durationMs >= note.durationMs ? prev : note;
    out[out.length - 1] = {
      ...held,
      startMs: prev.startMs,
      endMs: note.endMs,
      durationMs: note.endMs - prev.startMs
    };
  }
  return out;
}
