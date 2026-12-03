import { describe, expect, it } from 'vitest';
import { RunState, type ResumeData } from '../src/game/RunState';
import { xpToNext } from '../src/tuning';

/** Rewind / resume / starlight rules of DESIGN.md §5 and §9 that the review found broken. */
describe('RunState (review fixes)', () => {
  it('rewind keeps queued level-ups: level, XP and perks stay (§9)', () => {
    const r = new RunState('lofi');
    r.saveCheckpoint('boss');
    r.addStarlight(xpToNext(1) + xpToNext(2) + 1);
    expect(r.level).toBe(3);
    expect(r.pendingLevelUps).toBe(2);
    r.rewind();
    expect(r.level).toBe(3);
    expect(r.pendingLevelUps).toBe(2);
  });

  it('"A softer night?" is offered at the 2nd tape end at the same checkpoint', () => {
    const r = new RunState('lofi');
    r.saveCheckpoint('midboss');
    expect(r.offerSofter).toBe(false); // 1st tape end
    r.rewind();
    expect(r.offerSofter).toBe(true); // 2nd tape end
    r.softerNight = true;
    expect(r.offerSofter).toBe(false);
    // re-reaching the same checkpoint keeps the count
    r.softerNight = false;
    r.saveCheckpoint('midboss');
    expect(r.offerSofter).toBe(true);
    // a new checkpoint starts over
    r.saveCheckpoint('boss');
    expect(r.offerSofter).toBe(false);
  });

  it('the harmony multiplier is never rounded away per pickup', () => {
    const a = new RunState('lofi');
    for (let i = 0; i < 40; i++) a.addStarlight(1 * 1.25);
    expect(a.starlightTotal).toBe(50);
    const b = new RunState('lofi');
    for (let i = 0; i < 40; i++) b.addStarlight(1 * 1.5);
    expect(b.starlightTotal).toBe(60);
    const c = new RunState('lofi');
    for (let i = 0; i < 10; i++) c.addStarlight(10 * 1.25);
    expect(c.starlightTotal).toBe(125);
  });

  const slot = (over: Partial<ResumeData> = {}): ResumeData => ({
    checkpoint: 'boss', level: 9, xp: 12, perks: { warm_tubes: 2 }, weapon: 'wave', weaponLevel: 2, maxSignal: 4,
    lullabies: 2, lullabyMeter: 30, rerollsLeft: 1, failsAtCheckpoint: 0, difficulty: 'lofi', constellationMask: 7, ...over,
  });

  it('resume restores the earned constellations and queued level-ups', () => {
    const r = new RunState('lofi');
    r.restore(slot({ earned: [{ id: 'crescent', gold: true }, { id: 'reel', gold: false }], pendingLevelUps: 2 }), 2);
    expect(r.earned).toEqual([{ id: 'crescent', gold: true }, { id: 'reel', gold: false }]);
    expect(r.earnedUnknown).toBe(false);
    expect(r.pendingLevelUps).toBe(2);
    expect(r.level).toBe(9);
    expect(r.rank('warm_tubes')).toBe(2);
  });

  it('an older slot without `earned` is flagged so the scene can rebuild it', () => {
    const r = new RunState('lofi');
    r.restore(slot(), 2);
    expect(r.earned).toEqual([]);
    expect(r.earnedUnknown).toBe(true);
    r.restore(slot(), 0);
    expect(r.earnedUnknown).toBe(false);
  });

  it('a slot without perks does not throw', () => {
    const r = new RunState('lofi');
    expect(() => r.restore(slot({ perks: undefined as unknown as Record<string, number> }), 1)).not.toThrow();
    expect(r.perks).toEqual({});
  });
});
