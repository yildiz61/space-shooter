import { describe, expect, it } from 'vitest';
import { StageDirector, type DirectorHooks } from '../src/game/StageDirector';
import { STAGES } from '../src/data/stages';
import { Rng } from '../src/core/rng';

/** DESIGN.md §10: the station clock spans 23:00–00:00 … 03:00–05:30, one stage running into the next. */
const TARGETS = [
  { mid: 30, boss: 65, calm: 8 },
  { mid: 30, boss: 70, calm: 8 },
  { mid: 30, boss: 75, calm: 8 },
  { mid: 32, boss: 95, calm: 20 },
];

const hhmm = (mins: number) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

function playStage(index: number): { labels: string[]; director: StageDirector } {
  const st = STAGES[index];
  const tg = TARGETS[index];
  let bossT = -1;
  const hooks: DirectorHooks = {
    spawn: () => true,
    message: () => {},
    tea: () => {},
    mixtape: () => {},
    doubleMixtape: () => {},
    mixtapeOnScreen: () => false,
    wishling: () => {},
    shootingStar: () => {},
    startBoss: () => {
      bossT = 0;
    },
    section: () => {},
    hostilesLeft: () => false,
  };
  const d = new StageDirector(st, hooks, new Rng(1));
  const labels: string[] = [];
  const dt = 1 / 20;
  let calmT = 0;
  for (let i = 0; i < 20 * 600 && calmT < tg.calm; i++) {
    d.update(dt);
    if (bossT >= 0) {
      bossT += dt;
      const need = d.section === 'mid' ? tg.mid : tg.boss;
      if (bossT >= need - 1e-9) {
        bossT = -1;
        d.bossDone();
      }
    }
    if (d.section === 'calm') calmT += dt;
    labels.push(d.clockLabel);
  }
  return { labels, director: d };
}

describe('station clock (§10)', () => {
  it('each stage paced at its targets ends at its end time, where the next one starts', () => {
    for (let i = 0; i < STAGES.length; i++) {
      const st = STAGES[i];
      const { labels } = playStage(i);
      expect(labels[0]).toBe(`${st.side} · ${hhmm(st.clockStart)}`);
      expect(labels[labels.length - 1]).toBe(`${st.side} · ${hhmm(st.clockEnd)}`);
      // never runs backwards
      const mins = labels.map((l) => l.slice(-5));
      for (let k = 1; k < mins.length; k++) {
        const a = Number(mins[k - 1].slice(0, 2)) * 60 + Number(mins[k - 1].slice(3));
        const b = Number(mins[k].slice(0, 2)) * 60 + Number(mins[k].slice(3));
        expect((b - a + 24 * 60) % (24 * 60)).toBeLessThan(10);
      }
    }
  });

  it('the boss checkpoint picks the clock up where the mid-boss target left it', () => {
    const st = STAGES[1];
    const d = new StageDirector(st, { spawn: () => true, message: () => {}, tea: () => {}, mixtape: () => {}, doubleMixtape: () => {}, mixtapeOnScreen: () => false, wishling: () => {}, shootingStar: () => {}, startBoss: () => {}, section: () => {}, hostilesLeft: () => false }, new Rng(1), 'boss');
    expect(d.elapsed).toBe(3 + st.wavesADuration + st.wavesBDuration + 6 + TARGETS[1].mid);
    expect(d.nominalSec).toBe(3 + st.wavesADuration + 6 + TARGETS[1].mid + st.wavesBDuration + 4 + TARGETS[1].boss + TARGETS[1].calm);
  });
});
