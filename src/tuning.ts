/**
 * Gameplay numbers from DESIGN.md (§4–§10). Calm-design hard limits live in config.ts (LIMITS).
 * Keep numbers here, not scattered through systems, so balancing is one file.
 */
export const TUNING = {
  player: {
    speed: 170,
    listenSpeed: 85,
    listenFireMul: 0.5,
    /** Organ beam slows the ship while firing. */
    organSlow: 0.85,
    startY: 560,
  },
  stars: {
    /** Burst speed range (px/s) and deceleration window (s). */
    burstMin: 40,
    burstMax: 80,
    burstTime: 0.5,
    /** Rising speeds after the burst: stardust / star / wish star. */
    rise: { stardust: 16, star: 14, wish: 10 },
    swayPx: 6,
    swayHz: 0.5,
    magnetRadius: 36,
    magnetPull: 260,
    coneHalfAngle: 16,
    coneLength: 240,
    coneRadius: 64,
    conePull: 220,
    quietHandsSec: 0.8,
    /** Seconds before an uncaught star is pinned to the sky map. */
    pinAfter: 8,
    pinAboveY: 32,
    values: { stardust: 1, star: 5, wish: 10 },
    pickupRadius: 10,
    /** Shooting star must be touched (radius). */
    shootingStarRadius: 14,
  },
  harmony: {
    windowSec: 1.5,
    decayPerHalfSec: 5,
    thresholds: [10, 25] as const,
    multipliers: [1.25, 1.5] as const,
  },
  lullaby: {
    start: 1,
    max: 3,
    maxWithPerk: 4,
    meterPerLullaby: 240,
    ringRadius: 420,
    ringSec: 1.0,
    enemyDamage: 40,
    drowsySec: 4,
    drowsyMul: 0.5,
    bossHpFrac: 0.025,
    bossSlowSec: 3,
    bossSlowMul: 0.7,
    invulnSec: 1.5,
    cooldownSec: 2,
  },
  mixtape: {
    speed: 42,
    bobPx: 14,
    bobPeriod: 2.4,
    yMin: 80,
    yMax: 200,
    hitsToOpen: 3,
    firstAt: 20,
    interval: 38,
    intervalJitter: 6,
    intervalPerk: 30,
    teaChance: 0.15,
    hp: 3,
  },
  badge: {
    hop: 24,
    fallMax: 35,
    swayPx: 10,
    lifeSec: 10,
    pulseLastSec: 3,
    grabRadius: 14,
    tuneSwapSec: 1.6,
    currentLetterChance: 0.5,
    lostBadgeSpeed: 25,
    lostBadgeLife: 5,
  },
  signal: {
    /** Max signal per difficulty. */
    start: { cozy: 5, lofi: 3, nightshift: 2 } as Record<string, number>,
    cap: 6,
    hitClearRadius: 80,
    stageClearBonus: 1,
  },
  constellation: {
    nodes: 6,
    wishlingFleeSec: 9,
    midbossWindowSec: 45,
    midbossWindowCozySec: 60,
    completeLullabyOrStarlight: 60,
    completeSignalOrStarlight: 40,
  },
  encore: { stars: 12, starlight: 60 },
  xp: {
    /** xpToNext(L) = round(20 · L^1.35 + 10) */
    a: 20,
    exp: 1.35,
    b: 10,
  },
  /** Regular enemy HP scales with stage index: × (1 + 0.25 · index). */
  enemyHpPerStage: 0.25,
  difficulty: {
    cozy: { bulletSpeedMul: 0.85, fireRateMul: 0.8, telegraphMul: 1.5 },
    lofi: { bulletSpeedMul: 1, fireRateMul: 1, telegraphMul: 1 },
    nightshift: { bulletSpeedMul: 1.1, fireRateMul: 1.15, telegraphMul: 1 },
  } as Record<string, { bulletSpeedMul: number; fireRateMul: number; telegraphMul: number }>,
  boss: {
    entrySec: 2,
    drowsyAfterSec: 120,
    drowsyAfterFinaleSec: 150,
    drowsyRateMul: 0.85,
    drowsyDamageMul: 1.25,
    midbossLeaveSec: 45,
    stageBossStars: 16,
    stageBossStarlight: 80,
    midBossStars: 8,
  },
} as const;

export function xpToNext(level: number): number {
  return Math.round(TUNING.xp.a * Math.pow(level, TUNING.xp.exp) + TUNING.xp.b);
}

export function xpTotal(level: number): number {
  let t = 0;
  for (let k = 1; k < level; k++) t += xpToNext(k);
  return t;
}

/**
 * Stardust drops scale with the stage like enemy HP: × (1 + 0.25 · index) (DESIGN.md §7). The extra
 * value comes as whole stars where it can, so later stages are richer without more pickups on screen.
 */
export function stageDrop(dust: number, stageIndex: number): { dust: number; stars: number } {
  const total = Math.round(dust * (1 + TUNING.enemyHpPerStage * stageIndex));
  const star = TUNING.stars.values.star;
  const stars = Math.floor(Math.max(0, total - dust) / star);
  return { dust: total - stars * star, stars };
}
