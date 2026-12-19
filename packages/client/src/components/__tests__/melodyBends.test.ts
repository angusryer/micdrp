/**
 * INV-NOTES-273 — a bent note is drawn with the path its pitch took.
 */
import { layoutMelody } from '../melodyLayout';
import { bendPoints, writeBends } from '../melodyBends';
import { yForMidi } from '../melodyPitch';

const notes = [
  { midi: 60, startMs: 0, endMs: 1000, bend: [{ at: 0, semitones: -2 }, { at: 0.25, semitones: 0 }] },
  { midi: 64, startMs: 1000, endMs: 2000 }
];

describe('tracing a bend', () => {
  const layout = layoutMelody(notes, { width: 400, height: 200 });

  it('lays the path out at the lanes its offsets name, across its own bar', () => {
    const [bent] = layout.rects;
    const points = bendPoints(bent, layout.pitchAxis);
    expect(points).toEqual([
      { x: bent.x, y: yForMidi(layout.pitchAxis, 58) },
      { x: bent.x + 0.25 * bent.width, y: yForMidi(layout.pitchAxis, 60) }
    ]);
  });

  it('draws nothing for a note that held its pitch', () => {
    expect(bendPoints(layout.rects[1], layout.pitchAxis)).toEqual([]);
  });

  it('writes one stroke per bent note and leaves the bars alone', () => {
    const calls: string[] = [];
    const any = writeBends(
      { moveTo: () => calls.push('move'), lineTo: () => calls.push('line') },
      layout.rects,
      layout.pitchAxis
    );
    expect(any).toBe(true);
    expect(calls).toEqual(['move', 'line']);
    const plain = layoutMelody(notes.map(({ bend: _b, ...n }) => n), { width: 400, height: 200 });
    expect(plain.rects.map(({ bend: _b, ...r }) => r)).toEqual(layout.rects.map(({ bend: _b, ...r }) => r));
  });
});
