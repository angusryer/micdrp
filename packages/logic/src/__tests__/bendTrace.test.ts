/**
 * INV-PITCH-030/031 — a bent note keeps its bend, and a glide is a slide.
 *
 * Driven through readTake, the way the app reads a take, so the bends are
 * checked against everything that runs before them: segmentation, merging
 * and the brevity filter all had a chance to lose them first.
 */
import { bendKinds } from '../bendKinds';
import { MAX_BEND_POINTS } from '../bendPath';
import { readTake } from '../readTake';
import type { PitchFrame } from '../segmentation';

const HOP = 10;

/** Frames tracing a continuous pitch, in fractional MIDI, from 0 to `ms`. */
function sing(ms: number, pitch: (t: number) => number | null): PitchFrame[] {
  const frames: PitchFrame[] = [];
  for (let t = 0; t < ms; t += HOP) {
    const p = pitch(t);
    const midi = p == null ? null : Math.round(p);
    frames.push({
      timestampMs: t,
      midi,
      cents: p == null || midi == null ? null : (p - midi) * 100,
      clarity: p == null ? 0 : 0.95,
      levelDb: p == null ? -75 : -14
    });
  }
  return frames;
}

/** A ramp from `a` to `b` between two moments, flat either side. */
const ramp = (t: number, t0: number, t1: number, a: number, b: number): number =>
  t <= t0 ? a : t >= t1 ? b : a + ((t - t0) / (t1 - t0)) * (b - a);

const read = (frames: PitchFrame[]) => readTake(frames, 'melody').notes;

describe('a scoop into a note (INV-PITCH-030)', () => {
  const notes = read(sing(800, (t) => ramp(t, 0, 120, 58.5, 60)));

  it('is still one note at the pitch it settled on', () => {
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBe(60);
  });

  it('keeps a path starting below the note and arriving at it', () => {
    const bend = notes[0].bend!;
    expect(bend[0].semitones).toBeLessThan(-1);
    expect(Math.abs(bend[bend.length - 1].semitones)).toBeLessThan(0.3);
    expect(bendKinds(bend)).toEqual(['scoop']);
  });
});

describe('a steady note', () => {
  it('with vibrato carries no bend', () => {
    const notes = read(sing(1200, (t) => 62 + 0.25 * Math.sin((2 * Math.PI * t) / 180)));
    expect(notes).toHaveLength(1);
    expect(notes[0].bend).toBeUndefined();
  });
});

describe('a fall off the end', () => {
  it('is named a fall', () => {
    const notes = read(sing(900, (t) => (t > 870 ? null : ramp(t, 650, 860, 64, 62.4))));
    expect(notes).toHaveLength(1);
    expect(bendKinds(notes[0].bend)).toContain('fall');
  });
});

describe('a bend and return', () => {
  it('goes up inside the note and comes back', () => {
    const notes = read(
      sing(1000, (t) => (t < 400 ? 60 : t < 550 ? ramp(t, 400, 480, 60, 60.9) : ramp(t, 550, 640, 60.9, 60)))
    );
    expect(notes).toHaveLength(1);
    expect(bendKinds(notes[0].bend)).toEqual(['bend']);
  });
});

describe('a glide across five semitones (INV-PITCH-031)', () => {
  // Held, then a steady sweep a semitone every 60ms, then held: the
  // staircase a whistle leaves behind.
  const notes = read(sing(1400, (t) => ramp(t, 500, 800, 60, 65)));

  it('reads as the two notes at either end', () => {
    expect(notes.map((n) => n.midi)).toEqual([60, 65]);
  });

  it('the first slides into the second', () => {
    const [first, second] = notes;
    expect(first.endMs).toBe(second.startMs);
    expect(bendKinds(first.bend, second.midi - first.midi)).toContain('slide');
  });
});

describe('a quick sung scale', () => {
  it('keeps every note, because each one is held', () => {
    const steps = [60, 62, 64, 65, 67];
    const notes = read(sing(steps.length * 170, (t) => steps[Math.min(steps.length - 1, Math.floor(t / 170))]));
    expect(notes.map((n) => n.midi)).toEqual(steps);
    expect(notes.every((n) => n.bend == null)).toBe(true);
  });
});

describe('every path', () => {
  it('has no more than the native synth can hold', () => {
    const notes = read(sing(2000, (t) => 60 + 1.2 * Math.sin((2 * Math.PI * t) / 700)));
    for (const note of notes) {
      expect((note.bend ?? []).length).toBeLessThanOrEqual(MAX_BEND_POINTS);
    }
  });
});
