/**
 * INV-NOTES-275 — an exported melody carries its bends as pitch bend.
 *
 * Checked by parsing the file back, so the bytes are proven to be a track a
 * DAW would read and not merely to contain the right numbers somewhere.
 */
import { notesToMidi } from '../midi';
import { bendValue } from '../midiBends';
import type { NoteEvent } from '../segmentation';

const note = (midi: number, startMs: number, endMs: number, bend?: NoteEvent['bend']): NoteEvent => ({
  midi,
  startMs,
  endMs,
  durationMs: endMs - startMs,
  cents: 0,
  clarity: 0.9,
  loudnessDb: null,
  ...(bend != null ? { bend } : {})
});

interface Parsed {
  tick: number;
  status: number;
  data: number[];
}

/** Walk the single track's events: delta, then a channel or meta message. */
function parse(bytes: Uint8Array): Parsed[] {
  const out: Parsed[] = [];
  let i = 22; // header (14) + MTrk + length (8)
  let tick = 0;
  while (i < bytes.length) {
    let delta = 0;
    let b: number;
    do {
      b = bytes[i++];
      delta = delta * 128 + (b & 0x7f);
    } while (b & 0x80);
    tick += delta;
    const status = bytes[i++];
    if (status === 0xff) {
      const len = bytes[i + 1];
      out.push({ tick, status, data: Array.from(bytes.slice(i, i + 2 + len)) });
      i += 2 + len;
    } else {
      out.push({ tick, status, data: [bytes[i], bytes[i + 1]] });
      i += 2;
    }
  }
  return out;
}

const bendsOf = (events: Parsed[]) =>
  events.filter((e) => (e.status & 0xf0) === 0xe0).map((e) => ({ tick: e.tick, value: e.data[0] + e.data[1] * 128 }));

describe('a melody with no bends', () => {
  it('writes no pitch bend and no bend range', () => {
    const events = parse(notesToMidi([note(60, 0, 500), note(62, 500, 1000)]));
    expect(bendsOf(events)).toEqual([]);
    expect(events.some((e) => e.status === 0xb0)).toBe(false);
  });
});

describe('a scooped note', () => {
  // 120bpm at 480 ticks a quarter is 0.96 ticks a millisecond.
  const events = parse(
    notesToMidi([note(60, 0, 1000, [{ at: 0, semitones: -2 }, { at: 0.2, semitones: 0 }]), note(62, 1000, 1500)])
  );

  it('declares a twelve-semitone bend range', () => {
    const cc = events.filter((e) => e.status === 0xb0).map((e) => e.data);
    expect(cc).toEqual([[101, 0], [100, 0], [6, 12], [38, 0]]);
  });

  it('starts below the note before it sounds and follows the path', () => {
    const bends = bendsOf(events);
    const on = events.find((e) => e.status === 0x90)!;
    expect(bends[0]).toEqual({ tick: 0, value: bendValue(-2) });
    expect(events.indexOf(events.find((e) => (e.status & 0xf0) === 0xe0)!)).toBeLessThan(events.indexOf(on));
    const arrived = bends.find((b) => b.value === bendValue(0))!;
    expect(Math.abs(arrived.tick - 192)).toBeLessThanOrEqual(1);
  });

  it('is back at centre before the next note begins', () => {
    const nextOn = events.filter((e) => e.status === 0x90)[1];
    const before = bendsOf(events).filter((b) => b.tick <= nextOn.tick);
    expect(before[before.length - 1].value).toBe(8192);
  });
});
