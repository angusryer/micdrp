/**
 * voicedFrames — reading a stretch of the pitch trace as pitches in time.
 *
 * The bend reading asks the same few questions of the frames over and over:
 * what did the voice sing between two moments, did it ever stop, and how
 * long did it hold still. Answered once, here (INV-PITCH-030/031).
 */
import type { NoteEvent, PitchFrame } from './segmentation';

/** One voiced moment: when, and the pitch in fractional MIDI. */
export interface Sample {
  t: number;
  p: number;
}

/** A note's pitch including its deviation. */
export const pitchOf = (note: NoteEvent): number => note.midi + note.cents / 100;

/** First frame at or after `ms`, by binary search: frames are in time order. */
function firstAtOrAfter(frames: readonly PitchFrame[], ms: number): number {
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].timestampMs < ms) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/** The voiced pitches between two moments, in order. */
export function voicedBetween(frames: readonly PitchFrame[], from: number, to: number): Sample[] {
  const out: Sample[] = [];
  for (let i = firstAtOrAfter(frames, from); i < frames.length; i++) {
    const f = frames[i];
    if (f.timestampMs > to) {
      break;
    }
    if (f.midi != null) {
      out.push({ t: f.timestampMs, p: f.midi + (f.cents ?? 0) / 100 });
    }
  }
  return out;
}

/** Whether the voice sounded throughout, with no break longer than `maxBreak`. */
export function continuous(samples: readonly Sample[], from: number, to: number, maxBreak: number): boolean {
  let last = from;
  for (const s of samples) {
    if (s.t - last > maxBreak) {
      return false;
    }
    last = s.t;
  }
  return to - last <= maxBreak;
}

/** The longest stretch the pitch stayed within a third of a semitone. */
export function longestHoldMs(samples: readonly Sample[]): number {
  let longest = 0;
  let from = 0;
  for (let i = 1; i < samples.length; i++) {
    while (Math.abs(samples[i].p - samples[from].p) > 0.3) {
      from++;
    }
    longest = Math.max(longest, samples[i].t - samples[from].t);
  }
  return longest;
}

/** Median of three, so one stray frame cannot put a corner in the path. */
export function steady(samples: readonly Sample[]): Sample[] {
  return samples.map((s, i) => {
    if (i === 0 || i === samples.length - 1) {
      return s;
    }
    const ps = [samples[i - 1].p, s.p, samples[i + 1].p].sort((a, b) => a - b);
    return { t: s.t, p: ps[1] };
  });
}

/** How far the voice strayed from `pitch` around a moment, in semitones. */
export function strayNear(frames: readonly PitchFrame[], atMs: number, pitch: number): number {
  const near = voicedBetween(frames, atMs - 150, atMs + 150);
  return near.reduce((most, s) => Math.max(most, Math.abs(s.p - pitch)), 0);
}
