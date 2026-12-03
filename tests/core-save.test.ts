import { describe, expect, it } from 'vitest';
import { freshSave, normalizeSave } from '../src/core/save';
import { settings, DEFAULT_SETTINGS } from '../src/core/settings';

/** DESIGN.md §9 "versioniert und in try/catch": damaged saves never crash Title, Night Sky or Resume. */
describe('save normalisation', () => {
  const resume = {
    stage: 'b1_milky_way', checkpoint: 'boss', level: 9, xp: 3, perks: { warm_tubes: 1 }, weapon: 'wave', weaponLevel: 2,
    signal: 3, maxSignal: 4, lullabies: 2, lullabyMeter: 10, seed: 2, rerollsLeft: 1, failsAtCheckpoint: 0, difficulty: 'lofi',
  };

  it('anything that is not a version-1 object becomes a fresh save', () => {
    expect(normalizeSave(null)).toEqual(freshSave());
    expect(normalizeSave('x')).toEqual(freshSave());
    expect(normalizeSave({ version: 2 })).toEqual(freshSave());
  });

  it('nested records are deep-merged with the fresh save', () => {
    const s = normalizeSave({ version: 1, sky: null, meta: { reach: 3, unlocks: 'nope' } });
    expect(s.sky.constellations.crescent).toEqual({ earned: false, gold: false, nodes: 0 });
    expect(s.sky.midStars.moka).toBe(false);
    expect(s.meta.reach).toBe(3);
    expect(s.meta.unlocks).toEqual([]);
    const t = normalizeSave({ version: 1, sky: { constellations: { reel: { earned: true } }, midStars: { drizzle: true }, stagesReached: 2 } });
    expect(t.sky.constellations.reel).toEqual({ earned: true, gold: false, nodes: 0 });
    expect(t.sky.constellations.sleeper.earned).toBe(false);
    expect(t.sky.midStars.drizzle).toBe(true);
    expect(t.sky.stagesReached).toBe(2);
  });

  it('constellation nodes: a mask stays a mask, an older save\'s node count becomes that many lit nodes', () => {
    const fresh = normalizeSave({ version: 1, sky: { nodeMask: true, constellations: { crescent: { earned: true, nodes: 0b101000 } } } });
    expect(fresh.sky.constellations.crescent.nodes).toBe(0b101000);
    expect(fresh.sky.nodeMask).toBe(true);
    const old = normalizeSave({ version: 1, sky: { constellations: { crescent: { earned: true, nodes: 4 }, reel: { earned: true, nodes: 6 }, clock: { nodes: 0 } } } });
    expect(old.sky.constellations.crescent.nodes).toBe(0b001111);
    expect(old.sky.constellations.reel.nodes).toBe(63);
    expect(old.sky.constellations.clock.nodes).toBe(0);
    expect(old.sky.nodeMask).toBe(true);
    expect(freshSave().sky.nodeMask).toBe(true);
  });

  it('a usable resume slot is kept (with its earned list), a damaged one is dropped', () => {
    const ok = normalizeSave({ version: 1, resume: { ...resume, earned: [{ id: 'crescent', gold: true }, 5], pendingLevelUps: 2 } });
    expect(ok.resume?.stage).toBe('b1_milky_way');
    expect(ok.resume?.earned).toEqual([{ id: 'crescent', gold: true }]);
    expect(ok.resume?.pendingLevelUps).toBe(2);
    const old = normalizeSave({ version: 1, resume });
    expect(old.resume?.earned).toBeUndefined();
    expect(old.resume?.pendingLevelUps).toBe(0);
    for (const broken of [{ ...resume, perks: undefined }, { ...resume, checkpoint: 'later' }, { ...resume, level: 'nine' }, { ...resume, weaponLevel: 4 }]) {
      expect(normalizeSave({ version: 1, resume: broken }).resume).toBeNull();
    }
  });
});

describe('guardian wish default (§5: on by default only in Cozy)', () => {
  it('picking a difficulty sets its default; the player may still switch it', () => {
    expect(DEFAULT_SETTINGS.guardianWish).toBe(false);
    settings.set('difficulty', 'cozy');
    expect(settings.get('guardianWish')).toBe(true);
    settings.set('guardianWish', false);
    expect(settings.get('guardianWish')).toBe(false);
    settings.set('difficulty', 'lofi');
    expect(settings.get('guardianWish')).toBe(false);
    settings.set('guardianWish', true);
    settings.reset();
    expect(settings.get('difficulty')).toBe('lofi');
    expect(settings.get('guardianWish')).toBe(false);
  });
});
