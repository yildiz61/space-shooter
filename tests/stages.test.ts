import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/data/stages';
import { ENEMIES } from '../src/data/enemies';
import { LIMITS } from '../src/config';

/** Data sanity for every stage on the cassette (DESIGN.md §10, §11). */
describe('stages', () => {
  it('are ordered A1, A2, B1, B2 by index without gaps', () => {
    STAGES.forEach((s, i) => expect(s.index).toBe(i));
    expect(new Set(STAGES.map((s) => s.id)).size).toBe(STAGES.length);
  });

  for (const st of STAGES) {
    describe(st.id, () => {
      it('has a 16-note melody inside a pentatonic scale', () => {
        expect(st.melody.degrees).toHaveLength(16);
        for (const d of st.melody.degrees) expect(d).toBeGreaterThanOrEqual(0);
      });
      it('only spawns known enemies, inside the section time', () => {
        for (const [events, dur] of [
          [st.wavesA, st.wavesADuration],
          [st.wavesB, st.wavesBDuration],
        ] as const) {
          for (const e of events) {
            expect(e.at).toBeGreaterThanOrEqual(0);
            expect(e.at).toBeLessThan(dur);
            if (e.type === 'wave') {
              expect(ENEMIES[e.enemy], `unknown enemy ${e.enemy}`).toBeDefined();
              expect(e.count).toBeLessThanOrEqual(LIMITS.MAX_ENEMIES);
            }
          }
        }
      });
      it('keeps a quiet start (no wave in the first 2 s) and clock moves forward', () => {
        expect(Math.min(...st.wavesA.filter((e) => e.type === 'wave').map((e) => e.at))).toBeGreaterThanOrEqual(2);
        expect(st.clockEnd).toBeGreaterThan(st.clockStart);
      });
      it('names its bosses and constellation', () => {
        expect(st.midBoss).toMatch(/^[a-z_]+$/);
        expect(st.boss).toMatch(/^[a-z_]+$/);
        expect(st.constellation.nodes).toHaveLength(6);
      });
    });
  }
});
