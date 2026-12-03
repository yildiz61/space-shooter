import { describe, expect, it } from 'vitest';
import { StageDirector } from '../src/game/StageDirector';
import { Rng } from '../src/core/rng';
import type { StageDef } from '../src/data/types';

const stage: StageDef = {
  id: 't', index: 0, name: { de: 'T', en: 'T' }, subtitle: { de: '', en: '' }, song: 'stage1', duration: 10,
  events: [
    { at: 1, type: 'wave', enemy: 'a', count: 3, formation: 'line' },
    { at: 2, type: 'midboss', boss: 'm' },
    { at: 3, type: 'wave', enemy: 'b', count: 2, formation: 'column', stagger: 0.5 },
    { at: 4, type: 'boss', boss: 'B' },
  ],
};

describe('StageDirector', () => {
  it('spawns waves, pauses for bosses and ends', () => {
    const log: string[] = [];
    let ended = false;
    const d = new StageDirector(stage, {
      spawnEnemy: (id) => log.push(id),
      spawnCapsule: () => log.push('cap'),
      startBoss: (id) => log.push(`boss:${id}`),
      message: () => {},
      heart: () => {},
      onTimelineEnd: () => (ended = true),
    }, new Rng(1));
    for (let i = 0; i < 30; i++) d.update(0.1); // t = 3.0 → midboss at 2 stops the clock
    expect(log).toEqual(['a', 'a', 'a', 'boss:m']);
    expect(d.t).toBeCloseTo(2, 1);
    d.bossFinished();
    for (let i = 0; i < 30; i++) d.update(0.1);
    expect(log.filter((x) => x === 'b').length).toBe(2);
    expect(log).toContain('boss:B');
    d.bossFinished();
    d.update(0.1);
    expect(ended).toBe(true);
  });
});
