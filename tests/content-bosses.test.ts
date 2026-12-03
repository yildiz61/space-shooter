import { describe, expect, it, vi } from 'vitest';

/**
 * Boss scripts against the calm rules (DESIGN.md §8, §11), run headless on a fake boss: no Phaser,
 * no audio. Only the pieces of the Phaser API the scripts touch are stubbed.
 */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
vi.mock('phaser', () => ({
  default: {
    Math: {
      Clamp: clamp,
      DegToRad: (d: number) => (d * Math.PI) / 180,
      Linear: (a: number, b: number, t: number) => a + (b - a) * t,
      Between: (a: number, b: number) => Math.floor(a + Math.random() * (b - a + 1)),
      Distance: {
        Between: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1),
        BetweenPoints: (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y),
      },
    },
    Utils: { Array: { Shuffle: <T>(a: T[]) => a } },
    BlendModes: { ADD: 1 },
  },
}));
vi.mock('../src/audio/AudioDirector', () => ({ audio: { sfx: () => {} } }));

const { LIMITS } = await import('../src/config');
const { SQUEAKY_DISH } = await import('../src/data/bosses/squeaky_dish');
const { OPEN_ALL_NIGHT } = await import('../src/data/bosses/open_all_night');
const { TAPE_TANGLE } = await import('../src/data/bosses/tape_tangle');
const { SLEEPLESS_SKY } = await import('../src/data/bosses/sleepless_sky');
const { MOKA } = await import('../src/data/bosses/moka');
const { EARWORM } = await import('../src/data/bosses/earworm');

type Pt = { x: number; y: number };
interface Shot {
  x: number;
  y: number;
  angle: number;
  /** Speed after the BulletSystem clamp (speedMul 1, 55–130). */
  speed: number;
  maxSpeed?: number;
}

/** Anything-goes stand-in for scene objects: every property is a function returning itself. */
const chain: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'x' || k === 'y' ? 0 : chain),
  apply: () => chain,
});

/** A minimal boss: the script helpers of src/game/Boss.ts over a recording bullet system. */
function fakeBoss(home: Pt, player: Pt) {
  const shots: Shot[] = [];
  const moves: { x: number; y: number; sec: number; from: Pt }[] = [];
  const body = { x: home.x, y: home.y, scaleX: 1, scaleY: 1 };
  const shoot = (x: number, y: number, angle: number, speed: number, _shape?: string, opts: { maxSpeed?: number; raw?: boolean } = {}) => {
    shots.push({ x, y, angle, speed: opts.raw ? speed : clamp(speed, LIMITS.ENEMY_BULLET_SPEED_MIN, LIMITS.ENEMY_BULLET_SPEED_MAX), maxSpeed: opts.maxSpeed });
    return null;
  };
  const bullets = {
    mods: { speedMul: 1, maxSpeed: LIMITS.ENEMY_BULLET_SPEED_MAX, countMul: 1 },
    n: (c: number) => c,
    clampSpeed: (sp: number) => clamp(sp, LIMITS.ENEMY_BULLET_SPEED_MIN, LIMITS.ENEMY_BULLET_SPEED_MAX),
    shoot,
    fan(x: number, y: number, angle: number, n: number, half: number, speed: number) {
      for (let i = 0; i < n; i++) shoot(x, y, angle - half + (2 * half * i) / Math.max(1, n - 1), speed);
    },
    ringGap(x: number, y: number, n: number, speed: number) {
      for (let i = 0; i < n; i++) shoot(x, y, (Math.PI * 2 * i) / n, speed);
    },
    spiral(x: number, y: number, arms: number, angle: number, speed: number) {
      for (let i = 0; i < arms; i++) shoot(x, y, angle + (Math.PI * 2 * i) / arms, speed);
    },
    glow: () => {},
    lineMs: (ms = LIMITS.LINE_TELEGRAPH_MS) => Math.max(LIMITS.LINE_TELEGRAPH_MS, ms),
  };
  const aim = (from: Pt = body) => Math.atan2(player.y - from.y, player.x - from.x);
  const b = {
    body,
    bullets,
    mem: {} as Record<string, number>,
    scene: chain,
    parts: [],
    zones: [],
    rate: 1,
    baseRate: 1,
    telegraphMul: 1,
    alive: true,
    patternRunning: true,
    get x() {
      return body.x;
    },
    get y() {
      return body.y;
    },
    get player() {
      return player;
    },
    at: (ox: number, oy: number) => ({ x: body.x + ox, y: body.y + oy }),
    aim,
    fan(from: Pt, n: number, half: number, speed: number, _shape?: string, angle = aim(from)) {
      bullets.fan(from.x, from.y, angle, n, half, speed);
    },
    ring(from: Pt, n: number, speed: number) {
      bullets.ringGap(from.x, from.y, n, speed);
    },
    shoot(from: Pt, angle: number, speed: number) {
      shoot(from.x, from.y, angle, speed);
    },
    /** Like Boss.leadSec at baseRate 1, telegraphMul 1. */
    leadSec(ms = LIMITS.BOSS_TELEGRAPH_MS) {
      return Math.max(LIMITS.BOSS_TELEGRAPH_MS, ms) / 1000 + 1 / 30;
    },
    glow(_t?: unknown, ms = LIMITS.BOSS_TELEGRAPH_MS, _s?: number, lead?: number) {
      return lead ?? this.leadSec(ms);
    },
    *telegraph(_t?: unknown, ms = LIMITS.BOSS_TELEGRAPH_MS) {
      yield this.leadSec(ms);
    },
    *moveTo(x: number, y: number, sec: number) {
      moves.push({ x, y, sec, from: { x: body.x, y: body.y } });
      body.x = x;
      body.y = y;
      yield sec;
    },
    lane: () => {},
  };
  return { b, shots, moves, player };
}

type Fake = ReturnType<typeof fakeBoss>;
type Script = (b: never) => Generator<number | void | undefined, void, unknown>;

/** Runs a looping boss thread for `sec` seconds of script time. */
function run(f: Fake, script: Script, sec: number): void {
  let t = 0;
  let gen = script(f.b as never);
  for (let guard = 0; guard < 10000 && t < sec; guard++) {
    const r = gen.next();
    if (r.done) {
      gen = script(f.b as never);
      continue;
    }
    t += typeof r.value === 'number' ? Math.max(r.value, 0) : 0;
  }
}

const parked = (home: Pt) => ({ x: home.x, y: home.y + 80 });
const below = { x: 180, y: 540 };

describe('aimed boss volleys keep LIMITS.MIN_FIRE_DISTANCE (calm-2)', () => {
  const withEyes = (home: Pt) => (p: Pt) => {
    const f = fakeBoss(home, p);
    // Sleepless Sky's eyes sit 31 px beside and 10 px above the face centre
    Object.assign(f.b, { eyes: [-31, 31].map((dx) => ({ x: home.x + dx, y: home.y - 10 })) });
    return f;
  };
  const cases: [string, Fake, Script, boolean][] = [];
  const add = (name: string, home: Pt, script: Script, mk: (p: Pt) => Fake = (p) => fakeBoss(home, p)) => {
    // parked 80 px under the boss, every emitter of these volleys is 45–95 px from the ship
    cases.push([`${name}: silent with the ship parked 80 px below`, mk(parked(home)), script, false]);
    cases.push([`${name}: fires at a ship far below`, mk({ ...below }), script, true]);
  };
  add('Squeaky Dish P1 fan', SQUEAKY_DISH.home, SQUEAKY_DISH.phases[0].threads[1] as Script);
  add('Open All Night P3 petal fan', OPEN_ALL_NIGHT.home, OPEN_ALL_NIGHT.phases[2].threads[1] as Script);
  add('Tape Tangle P3 rewind', TAPE_TANGLE.home, TAPE_TANGLE.phases[2].threads[0] as Script);
  add('Sleepless Sky P3 last hour', SLEEPLESS_SKY.home, SLEEPLESS_SKY.phases[2].threads[0] as Script, withEyes(SLEEPLESS_SKY.home));

  for (const [name, f, script, fires] of cases) {
    it(name, () => {
      run(f, script, 12);
      const p = f.player;
      for (const s of f.shots) expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeGreaterThanOrEqual(LIMITS.MIN_FIRE_DISTANCE);
      if (fires) expect(f.shots.length).toBeGreaterThan(0);
      else expect(f.shots.length).toBe(0);
    });
  }
});

describe('Squeaky Dish swing (balance-3)', () => {
  it('hits wide enough to cover its wings', () => {
    expect(SQUEAKY_DISH.radius).toBeGreaterThanOrEqual(28);
  });
  for (const ph of [0, 1]) {
    it(`P${ph + 1} swings between x 90 and 270 at ≤ 20 px/s`, () => {
      const f = fakeBoss(SQUEAKY_DISH.home, below);
      run(f, SQUEAKY_DISH.phases[ph].threads[0] as Script, 40);
      expect(f.moves.length).toBeGreaterThan(3);
      for (const m of f.moves) {
        expect([90, 270]).toContain(m.x);
        expect(m.y).toBe(110);
        if (m.sec > 0) expect(Math.abs(m.x - m.from.x) / m.sec).toBeLessThanOrEqual(20 + 1e-9);
      }
    });
  }
});

describe('Moka (calm-8, balance-8)', () => {
  it('launches every bean at or below its terminal speed, so gravity never snaps it', () => {
    const f = fakeBoss(MOKA.home, below);
    run(f, MOKA.phases[0].threads[1] as Script, 20);
    expect(f.shots.length).toBeGreaterThanOrEqual(6);
    for (const s of f.shots) {
      expect(s.maxSpeed).toBeDefined();
      expect(s.speed).toBeLessThanOrEqual(s.maxSpeed! + 1e-9);
      expect(Math.sin(s.angle)).toBeLessThan(0); // still thrown upward
    }
  });
  it('wanders the band at ≤ 18 px/s', () => {
    const f = fakeBoss(MOKA.home, below);
    run(f, MOKA.phases[0].threads[0] as Script, 60);
    expect(f.moves.length).toBeGreaterThan(1);
    for (const m of f.moves) expect(Math.hypot(m.x - m.from.x, m.y - m.from.y) / m.sec).toBeLessThanOrEqual(18 + 1e-9);
  });
});

describe('Earworm hit zones (balance-4)', () => {
  it('has a 16 px head zone and records taking 60 % damage', () => {
    expect(EARWORM.radius).toBe(16);
    const zones: { r: number; mul: number }[] = [];
    const f = fakeBoss(EARWORM.home, below);
    const b = Object.assign(f.b, {
      part: <T>(o: T) => o,
      zone: (_t: unknown, r: number, mul = 1) => {
        const z = { r, mul };
        zones.push(z);
        return z;
      },
    });
    EARWORM.setup?.(b as never);
    expect(zones.length).toBe(6);
    for (const z of zones) expect(z.mul).toBeCloseTo(0.6);
  });
});
