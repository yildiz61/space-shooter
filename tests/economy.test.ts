import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/data/stages';
import { ENEMIES } from '../src/data/enemies';
import { TUNING, stageDrop } from '../src/tuning';
import type { SpawnEvent } from '../src/data/types';

/**
 * The star economy (DESIGN.md §5 "Ökonomie"): a data target, checked with ±10 % tolerance.
 * The base star value of a stage is everything its data releases when every enemy is calmed and
 * nothing is missed: wave drops (scaled with the stage, §7), the three wishlings, the shooting star,
 * the mid-boss, the stage boss and the double mixtape's partner. Bullet conversions (lullabies, calmed bosses, the finale) come on
 * top and depend on play; bot playtests see about 100–160 per stage.
 */
/** Basis-Sternwert per stage index: A1, A2, B1, B2. */
const BASE = [330, 460, 506, 557];
const TOLERANCE = 0.1;

const V = TUNING.stars.values;
/** Wishlings appear at 25 / 55 / 85 % of the wave time (StageDirector). */
const WISHLINGS = 3;
/** The double mixtape before the boss: the partner of the badge you take dissolves into 5 stardust (Gifts.grab). */
const DOUBLE_PARTNER_DUST = 5;

/** Enemies one wave event spawns (StageDirector.wave: a pair spawns two per count, side entries one). */
function spawned(ev: Extract<SpawnEvent, { type: 'wave' }>): number {
  return !ev.side && ev.formation === 'pair' ? ev.count * 2 : ev.count;
}

/** Starlight one calmed enemy releases on stage `index` (GameScene.onEnemyCalmed). */
function enemyValue(id: string, index: number): number {
  const def = ENEMIES[id];
  const segs = def.segments ?? 1;
  const drop = stageDrop(def.dust, index);
  const each = drop.dust * V.stardust + drop.stars * V.star;
  // a segmented group pays its star once every segment is calmed; single enemies pay it directly
  return segs * each + (def.starDrop ?? 0) * V.star;
}

function baseValue(index: number): number {
  const st = STAGES[index];
  let waves = 0;
  for (const ev of [...st.wavesA, ...st.wavesB]) if (ev.type === 'wave') waves += spawned(ev) * enemyValue(ev.enemy, index);
  const wish = stageDrop(ENEMIES.wishling.dust, index);
  const wishlings = WISHLINGS * (wish.dust * V.stardust + wish.stars * V.star + V.wish);
  const shooting = V.wish;
  const mid = TUNING.boss.midBossStars * V.star + V.wish;
  const boss = TUNING.boss.stageBossStarlight + V.wish;
  return waves + wishlings + shooting + mid + boss + DOUBLE_PARTNER_DUST * V.stardust;
}

describe('star economy (DESIGN.md §5)', () => {
  it('stage drops scale with the stage index, the extra as whole stars (§7)', () => {
    expect(stageDrop(2, 0)).toEqual({ dust: 2, stars: 0 });
    // B2 (index 3): 6 -> 10.5 -> 11 = 6 dust + 1 star; 1 -> 1.75 -> 2 stays stardust
    expect(stageDrop(6, 3)).toEqual({ dust: 6, stars: 1 });
    expect(stageDrop(1, 3)).toEqual({ dust: 2, stars: 0 });
    for (const d of [1, 2, 3, 4, 5, 6, 8]) {
      for (let i = 0; i < 4; i++) {
        const r = stageDrop(d, i);
        expect(r.dust * V.stardust + r.stars * V.star).toBe(Math.round(d * (1 + TUNING.enemyHpPerStage * i)));
        // never more pickups on screen than the unscaled drop plus its stars
        expect(r.dust).toBeLessThanOrEqual(Math.max(d, Math.round(d * (1 + TUNING.enemyHpPerStage * i))));
      }
    }
  });

  for (const st of STAGES) {
    it(`${st.side} ${st.id}: base star value within ±10 % of ${BASE[st.index]}`, () => {
      const v = baseValue(st.index);
      expect(Math.abs(v / BASE[st.index] - 1)).toBeLessThanOrEqual(TOLERANCE);
    });
  }

  it('every stage is richer than the one before', () => {
    const vals = STAGES.map((s) => baseValue(s.index));
    for (let i = 1; i < vals.length; i++) expect(vals[i]).toBeGreaterThan(vals[i - 1]);
  });
});
