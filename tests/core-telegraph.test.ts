import { describe, expect, it, vi } from 'vitest';

/**
 * Boss telegraph lead (DESIGN.md §9, §11): ≥ 0.8 s of real time (lines ≥ 1.0 s), × 1.5 in Cozy,
 * whatever the boss's script rate. Script time runs at `rate` ≤ baseRate, so the real time between a
 * telegraph and its shot is at least leadSec / baseRate.
 */
vi.mock('phaser', () => ({ default: { Math: { Clamp: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)) }, BlendModes: { ADD: 1 } } }));
vi.mock('../src/audio/AudioDirector', () => ({ audio: { sfx: () => {} } }));

const { Boss } = await import('../src/game/Boss');
const { LIMITS, DEPTH } = await import('../src/config');
const { TUNING } = await import('../src/tuning');

type LeadHost = { telegraphMul: number; baseRate: number };
const leadSec = (host: LeadHost, ms?: number) => Boss.prototype.leadSec.call(host as never, ms);

describe('boss telegraph lead', () => {
  it('lasts the boss minimum in real time on every difficulty (and ×1.5 in Cozy)', () => {
    for (const [id, diff] of Object.entries(TUNING.difficulty)) {
      for (const softer of [1, 0.75]) {
        const baseRate = diff.fireRateMul * softer;
        const host = { telegraphMul: diff.telegraphMul, baseRate };
        const need = (ms: number) => (Math.max(LIMITS.BOSS_TELEGRAPH_MS, ms) * diff.telegraphMul) / 1000;
        for (const ms of [LIMITS.BOSS_TELEGRAPH_MS, LIMITS.LINE_TELEGRAPH_MS, 600]) {
          const realAtTopRate = leadSec(host, ms) / baseRate;
          // one 30 fps frame of margin for the scheduler's carry-over, no more
          expect(realAtTopRate, `${id} ×${softer} ${ms} ms`).toBeGreaterThanOrEqual(need(ms) + 0.033);
          expect(realAtTopRate).toBeLessThan(need(ms) + 0.034);
        }
      }
    }
    expect(leadSec({ telegraphMul: 1.5, baseRate: 0.8 }) / 0.8).toBeGreaterThanOrEqual(1.2);
  });

  it('the glow sits above the boss and lasts until the shot at the current rate', () => {
    const calls: { ms: number; depth: number }[] = [];
    const host = {
      telegraphMul: 1.5,
      baseRate: 0.8,
      rate: 0.8 * 0.7, // lullaby slow-down
      leadSec: Boss.prototype.leadSec,
      bullets: { glow: (_t: unknown, ms: number, _s: number, _c: number, depth: number) => calls.push({ ms, depth }) },
    };
    const lead = Boss.prototype.glow.call(host as never, { x: 0, y: 0 });
    expect(calls[0].depth).toBeGreaterThan(DEPTH.BOSS);
    expect(calls[0].ms).toBeCloseTo((lead * 1000) / host.rate, 6);
  });
});
