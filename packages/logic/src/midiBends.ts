/**
 * midiBends — a note's bend as MIDI pitch-bend messages (INV-NOTES-275).
 *
 * The file is how a take leaves for a DAW, and without its bends it leaves
 * as a quantised sketch of itself. A bend range of twelve semitones is
 * declared once, so a slide up to an octave fits; each bend is written as
 * pitch-bend messages along its path and returned to centre when its note
 * ends, so the note after it starts straight.
 */
import type { NoteEvent } from './segmentation';

/** The bend range declared at the top of the file, in semitones. */
export const MIDI_BEND_RANGE = 12;

/** How often a straight stretch of a bend is written, in ms. */
const STEP_MS = 20;

const CENTRE = 8192;

/** One pitch-bend message: when, and the 14-bit value. */
export interface BendMessage {
  tick: number;
  value: number;
}

/** A bend in semitones as the 14-bit value MIDI carries. */
export function bendValue(semitones: number): number {
  const v = Math.round(CENTRE + (semitones / MIDI_BEND_RANGE) * CENTRE);
  return Math.min(16383, Math.max(0, v));
}

/**
 * The registered-parameter messages that set the bend range, as track bytes
 * with a zero delta before each, ready to follow any event.
 */
export function bendRangeBytes(): number[] {
  // CC101/100 select RPN 0 (pitch-bend sensitivity); CC6/38 set it.
  return [0, 0xb0, 101, 0, 0, 0xb0, 100, 0, 0, 0xb0, 6, MIDI_BEND_RANGE, 0, 0xb0, 38, 0];
}

/** The messages that sound one note's bend, ending back at centre. */
export function noteBendMessages(note: NoteEvent, ticksPerMs: number): BendMessage[] {
  const path = note.bend;
  if (path == null || path.length === 0) {
    return [];
  }
  const span = note.endMs - note.startMs;
  const out: BendMessage[] = [];
  const at = (ms: number, semitones: number) =>
    out.push({ tick: Math.max(0, Math.round(ms * ticksPerMs)), value: bendValue(semitones) });
  // Before the note sounds, so a scoop starts where it starts.
  at(note.startMs, path[0].semitones);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const fromMs = note.startMs + a.at * span;
    const toMs = note.startMs + b.at * span;
    const steps = Math.max(1, Math.ceil((toMs - fromMs) / STEP_MS));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      at(fromMs + t * (toMs - fromMs), a.semitones + t * (b.semitones - a.semitones));
    }
  }
  at(note.endMs, 0);
  return out;
}
