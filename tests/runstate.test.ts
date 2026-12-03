import { describe, expect, it } from 'vitest';
import { RunState } from '../src/game/RunState';
import { Rng } from '../src/core/rng';

describe('RunState', () => {
  it('levels up at the design XP marks and queues level-ups', () => {
    const r = new RunState('lofi');
    r.addStarlight(329);
    expect(r.level).toBe(5);
    expect(r.pendingLevelUps).toBe(4);
  });
  it('fills a lullaby every 240 starlight up to the cap', () => {
    const r = new RunState('lofi');
    expect(r.lullabies).toBe(1);
    r.addStarlight(480);
    expect(r.lullabies).toBe(3);
    r.addStarlight(480);
    expect(r.lullabies).toBe(3);
  });
  it('badge rules: same letter levels up, then encore; other letter switches at level-1', () => {
    const r = new RunState('lofi');
    expect(r.grabBadge('W')).toBe('switch');
    expect(r.weapon).toBe('wave');
    expect(r.weaponLevel).toBe(1);
    expect(r.grabBadge('W')).toBe('up');
    expect(r.grabBadge('W')).toBe('up');
    expect(r.weaponLevel).toBe(3);
    expect(r.grabBadge('W')).toBe('encore');
    expect(r.grabBadge('C')).toBe('switch');
    expect(r.weapon).toBe('chorus');
    expect(r.weaponLevel).toBe(2);
  });
  it('a hit costs signal and one weapon level, never the letter', () => {
    const r = new RunState('lofi');
    r.grabBadge('E');
    r.grabBadge('E');
    const res = r.takeHit();
    expect(res.dropBadge).toBe(true);
    expect(r.weapon).toBe('echo');
    expect(r.weaponLevel).toBe(1);
    expect(r.signal).toBe(2);
    expect(r.takeHit().dropBadge).toBe(false);
  });
  it('difficulty sets the signal', () => {
    expect(new RunState('cozy').signal).toBe(5);
    expect(new RunState('nightshift').signal).toBe(2);
  });
  it('listener mail draws 3 distinct cards and offers tea only when signal is not full', () => {
    const r = new RunState('lofi');
    const rng = new Rng(7);
    for (let i = 0; i < 20; i++) {
      const cards = r.drawMail(rng);
      expect(cards).toHaveLength(3);
      expect(cards.some((c) => c.kind === 'tea')).toBe(false);
      const ids = cards.filter((c) => c.kind === 'perk').map((c) => (c as { id: string }).id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    r.signal = 1;
    let sawTea = false;
    for (let i = 0; i < 20; i++) if (r.drawMail(rng).some((c) => c.kind === 'tea')) sawTea = true;
    expect(sawTea).toBe(true);
  });
  it('rewind restores weapon and lullabies but keeps level and perks', () => {
    const r = new RunState('lofi');
    r.saveCheckpoint('start');
    r.addStarlight(200);
    r.applyMail({ kind: 'perk', id: 'warm_tubes' });
    r.grabBadge('B');
    r.lullabies = 0;
    r.signal = 0;
    r.rewind();
    expect(r.weapon).toBe('hum');
    expect(r.lullabies).toBe(1);
    expect(r.signal).toBe(3);
    expect(r.rank('warm_tubes')).toBe(1);
    expect(r.level).toBeGreaterThan(1);
  });
  it('spare tape raises max signal up to 6', () => {
    const r = new RunState('cozy');
    r.applyMail({ kind: 'perk', id: 'spare_tape' });
    r.applyMail({ kind: 'perk', id: 'spare_tape' });
    expect(r.maxSignal).toBe(6);
    expect(r.signal).toBe(6);
  });
});
