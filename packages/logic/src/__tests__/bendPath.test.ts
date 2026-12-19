/**
 * INV-PITCH-032 — what kind of bend it was is read from the path.
 * INV-NOTES-276 — a take read before bends were kept is stale.
 */
import { isStale } from '../analysisVersion';
import { bendKinds } from '../bendKinds';
import { bendAt, simplifyBend, MAX_BEND_POINTS } from '../bendPath';

const p = (at: number, semitones: number) => ({ at, semitones });

describe('naming a bend from its path', () => {
  it('a scoop arrives from away', () => {
    expect(bendKinds([p(0, -1.5), p(0.2, 0), p(1, 0)])).toEqual(['scoop']);
  });
  it('a fall leaves downwards and a lift upwards', () => {
    expect(bendKinds([p(0, 0), p(0.8, 0), p(1, -2)])).toEqual(['fall']);
    expect(bendKinds([p(0, 0), p(0.8, 0), p(1, 1)])).toEqual(['lift']);
  });
  it('a slide ends at the next note', () => {
    expect(bendKinds([p(0, 0), p(0.6, 0), p(1, 4.6)], 5)).toEqual(['slide']);
    // The same path with no note after it to reach is a lift.
    expect(bendKinds([p(0, 0), p(0.6, 0), p(1, 4.6)])).toEqual(['lift']);
  });
  it('a bend and return goes away and back', () => {
    expect(bendKinds([p(0, 0), p(0.5, 1), p(1, 0)])).toEqual(['bend']);
  });
  it('a note can be a scoop and a fall', () => {
    expect(bendKinds([p(0, -1), p(0.2, 0), p(0.8, 0), p(1, -2)])).toEqual(['scoop', 'fall']);
  });
  it('a held note is none of them', () => {
    expect(bendKinds(undefined)).toEqual([]);
    expect(bendKinds([p(0, 0.2), p(1, -0.2)])).toEqual([]);
  });
});

describe('the path itself', () => {
  it('never keeps more points than the synth holds', () => {
    const wobbly = Array.from({ length: 200 }, (_, i) => p(i / 199, 2 * Math.sin(i / 7)));
    expect(simplifyBend(wobbly).length).toBeLessThanOrEqual(MAX_BEND_POINTS);
  });
  it('interpolates between its points and holds past its ends', () => {
    const path = [p(0.2, -2), p(0.6, 0)];
    expect(bendAt(path, 0)).toBe(-2);
    expect(bendAt(path, 0.4)).toBeCloseTo(-1);
    expect(bendAt(path, 1)).toBe(0);
  });
});

describe('a take read before bends', () => {
  it('is offered a re-read', () => {
    expect(isStale(3)).toBe(true);
  });
});
