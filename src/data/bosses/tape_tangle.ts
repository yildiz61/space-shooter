import Phaser from 'phaser';
import type { Boss, BossDef } from '../../game/Boss';
import { BULLET_DRAWN_R, BULLET_TEX, SweepBand, type Bullet } from '../../game/Bullets';
import { PALETTE, hex } from '../../theme/theme';
import { canvasTexture } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, LIMITS } from '../../config';
import { audio } from '../../audio/AudioDirector';
import { reducedMotion } from '../../core/settings';

const P = PALETTE;

/** Body texture: a 120×76 cassette shell plus outline margin; (CX, CY) is the image centre. */
const TW = 124;
const TH = 84;
const CX = 62;
const CY = 42;
const HOME = { x: 180, y: 126 };
/** Reel hubs relative to the body centre → world (150, 120) and (210, 120) at home (DESIGN.md §8). */
const REEL = { x: 30, y: -6, r: 13 };
/** Where the tape spills out (bottom of the head opening). */
const MOUTH_Y = 35;
/** Reels turn with their spiral arms: 14° per 0.2 s = 70°/s. */
const REEL_SPIN = 70;
const WEAK_MUL = 1.5;
/** Twin spools: one orb every 0.2 s per reel, ±14° per step, 65 px/s, 3 s on / 1 s pause. */
const SPOOL = { speed: 65, every: 0.2, stepDeg: 14, burstSec: 3, pauseSec: 1, startDeg: -15, muzzle: 11 };
/** Loose tape: dotted line 1.0 s at y 280–460 (≥ 48 px from the ship), then the band sweeps. */
const TAPE = { yMin: 280, yMax: 460, minGap: 48, every: 3.5 };
/** Rewind: aimed 12-fan over 100°, petal 100 px/s, brakes to 0 in 1.2 s, hovers 0.4 s as a ring, returns ≤ 70 px/s. */
const REWIND = { n: 12, halfArcDeg: 50, speed: 100, brakeSec: 1.2, hoverSec: 0.4, returnMax: 70, returnAccel: 90, every: 2.4, reachMin: 110, reachMax: 130, shortOf: 240, windIn: 12 };
/** The three loose loops under the cassette: [x0, x1, length, phase] (body-local px). */
const LOOPS: [number, number, number, number][] = [
  [-34, -18, 16, 0],
  [-8, 9, 24, 2.1],
  [15, 33, 18, 4.2],
];

type TapeBoss = Boss & {
  reels: Phaser.GameObjects.Image[];
  lids: Phaser.GameObjects.Image[];
  weak: Phaser.GameObjects.Image[];
  loops: Phaser.GameObjects.Graphics;
  loopCurve: Phaser.Curves.CubicBezier;
};

// ================================================================== textures

/** Fills a rounded rectangle pixel by pixel (crisp corners, no antialiasing). */
function roundRect(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, r: number, color: number): void {
  ctx.fillStyle = hex(color);
  for (let y = y0; y <= y1; y++) {
    const dy = Math.max(0, y0 + r - y, y - (y1 - r));
    const inset = dy > 0 ? r - Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) + 0.35) : 0;
    ctx.fillRect(x0 + inset, y, x1 - x0 + 1 - inset * 2, 1);
  }
}

/** Pixel-crisp disc or ring (inner radius > 0) around (cx, cy). */
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: number, inner = -1): void {
  ctx.fillStyle = hex(color);
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r + 0.3 && d > inner + 0.3) ctx.fillRect(x, y, 1, 1);
    }
  }
}

/** A dashed 1 px coral ring: the weak-point outline (reads as an outline, never as a bullet). */
function dashedRing(scene: Phaser.Scene, key: string, r: number): void {
  const s = r * 2 + 3;
  canvasTexture(scene, key, s, s, (ctx) => {
    ctx.fillStyle = hex(P.telegraphCoral);
    const c = r + 1;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        if (Math.abs(Math.hypot(x - c, y - c) - r) > 0.5) continue;
        if (Math.floor((Math.atan2(y - c, x - c) + Math.PI) * 3) % 2 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function makeTapeTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, 'boss_tape', TW, TH, (ctx) => {
    // shell: ink outline, velvet body, smoke bevel on top, dusk shade at the bottom
    roundRect(ctx, 1, 3, 122, 80, 7, P.ink);
    roundRect(ctx, 2, 4, 121, 79, 6, P.velvet);
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(8, 5, 108, 1);
    ctx.fillStyle = hex(P.duskPlum);
    ctx.fillRect(8, 77, 108, 1);
    // label (smoke paper) with a lilac band, the side letter "A" and a handwritten title squiggle
    roundRect(ctx, 9, 8, 114, 53, 3, P.smoke);
    ctx.fillStyle = hex(P.staticLilac);
    ctx.fillRect(10, 10, 104, 3);
    ctx.fillStyle = hex(P.ink);
    for (const [x, y] of [[13, 19], [12, 20], [14, 20], [12, 21], [13, 21], [14, 21], [12, 22], [14, 22], [12, 23], [14, 23]]) ctx.fillRect(x, y, 1, 1);
    for (let x = 19; x <= 94; x++) ctx.fillRect(x, 18 + Math.round(Math.sin(x * 0.62) * 1.2 + Math.sin(x * 0.17)), 1, 1);
    for (let x = 52; x <= 74; x++) ctx.fillRect(x, 23 + Math.round(Math.sin(x * 0.8)), 1, 1);
    // reel sockets (the rotating reels and their drooping lids are separate images)
    for (const sx of [CX - REEL.x, CX + REEL.x]) {
      disc(ctx, sx, CY + REEL.y, REEL.r + 1, P.ink);
      disc(ctx, sx, CY + REEL.y, REEL.r, P.duskPlum);
    }
    // tape window between the reels, the tape running along its bottom
    roundRect(ctx, 47, 29, 77, 43, 2, P.ink);
    roundRect(ctx, 48, 30, 76, 42, 2, P.midnight);
    ctx.fillStyle = hex(P.staticLilac);
    ctx.fillRect(46, 40, 33, 1);
    // head opening: a dusky trapezoid with guide holes, the tape running across it
    for (let y = 58; y <= 78; y++) {
      const k = Math.round((y - 58) * 0.3);
      ctx.fillStyle = hex(y === 58 ? P.ink : P.duskPlum);
      ctx.fillRect(30 - k, y, 64 + k * 2, 1);
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(29 - k, y, 1, 1);
      ctx.fillRect(94 + k, y, 1, 1);
    }
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(38, 64, 3, 3);
    ctx.fillRect(83, 64, 3, 3);
    ctx.fillRect(60, 63, 4, 3);
    ctx.fillStyle = hex(P.staticLilac);
    ctx.fillRect(26, 77, 72, 1);
    // screws
    for (const [x, y] of [[6, 8], [115, 8], [6, 73], [115, 73], [61, 54]]) {
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(x, y, 3, 3);
      ctx.fillStyle = hex(P.smoke);
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  });
  scribbleOverlay(scene, 'boss_tape_scribble', TW, TH, 523, 1.25);

  // a reel: wound tape pack with winding rings, lilac hub, three spokes so the turning reads
  canvasTexture(scene, 'boss_tape_reel', 25, 25, (ctx) => {
    disc(ctx, 12, 12, 11, P.duskPlum);
    disc(ctx, 12, 12, 10, P.velvet, 9);
    disc(ctx, 12, 12, 8, P.velvet, 7);
    disc(ctx, 12, 12, 5, P.staticLilac);
    ctx.fillStyle = hex(P.smoke);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 - Math.PI / 2;
      for (let r = 6; r <= 9; r++) ctx.fillRect(Math.round(12 + Math.cos(a) * r), Math.round(12 + Math.sin(a) * r), 1, 1);
    }
    ctx.fillStyle = hex(P.ink);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      ctx.fillRect(Math.round(12 + Math.cos(a) * 3.6), Math.round(12 + Math.sin(a) * 3.6), 1, 1);
    }
    disc(ctx, 12, 12, 1.5, P.ink);
  });

  // a heavy drooping lid over the top third of a socket (origin at its bottom centre = socket centre)
  canvasTexture(scene, 'boss_tape_lid', 29, 15, (ctx) => {
    const c = 14;
    for (let y = 0; y < 15; y++) {
      for (let x = 0; x < 29; x++) {
        const d = Math.hypot(x - c, y - 15);
        const edge = 10 + (Math.abs(x - c) <= 5 ? 1 : 0);
        if (d > REEL.r + 1.3 || y > edge) continue;
        const rim = d > REEL.r + 0.3 || y === edge;
        // label-coloured, so it reads as the paper drooping over the reel like a heavy eyelid
        ctx.fillStyle = hex(rim ? P.ink : y < 4 ? P.staticLilac : P.smoke);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  dashedRing(scene, 'boss_tape_weak', 7);

  // the pencil that winds the tape back (tip on the left; sage body, cream wood, ink lead)
  canvasTexture(scene, 'boss_tape_pencil', 34, 6, (ctx) => {
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(0, 2, 2, 2);
    ctx.fillStyle = hex(P.cream);
    for (let x = 2; x < 8; x++) {
      const h = Math.min(6, 2 + Math.round(((x - 2) / 5) * 4));
      ctx.fillRect(x, 3 - Math.floor(h / 2), 1, h);
    }
    ctx.fillStyle = hex(P.sage);
    ctx.fillRect(8, 0, 20, 6);
    ctx.fillStyle = hex(P.deepTeal);
    ctx.fillRect(8, 4, 20, 2);
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(28, 0, 3, 6);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(31, 0, 3, 6);
  });
}

// ================================================================== pattern helpers

/** Follows the tape mouth (bottom centre) — telegraphs and the rewind track the bobbing cassette. */
function mouthOf(b: Boss): { x: number; y: number } {
  return {
    get x() {
      return b.x;
    },
    get y() {
      return b.y + MOUTH_Y * b.body.scaleY;
    },
  };
}

/**
 * Boss telegraph drawn *over* the cassette (the shared glow sits below the boss layer, where the
 * shell would hide it): coral glints grow at each target for ≥ 0.8 s with the soft pad swell.
 */
function* overGlow(b: Boss, targets: { x: number; y: number }[], ms: number, scale = 1) {
  const dur = Math.max(LIMITS.BOSS_TELEGRAPH_MS, ms);
  const s = b.scene;
  for (const t of targets) {
    const g = s.add.image(t.x, t.y, 'fx_glint').setDepth(DEPTH.BOSS + 3).setBlendMode(Phaser.BlendModes.ADD).setTint(P.telegraphCoral).setScale(0.3 * scale).setAlpha(0.15);
    s.tweens.add({ targets: g, scale, alpha: 0.8, duration: dur, ease: 'Sine.easeIn', onUpdate: () => g.setPosition(t.x, t.y), onComplete: () => g.destroy() });
  }
  audio.sfx('telegraph');
  yield dur / 1000;
}

/** One orb leaves a reel's rim along angle `a`. */
function fromReel(b: Boss, reel: Phaser.GameObjects.Image, a: number): void {
  b.shoot({ x: reel.x + Math.cos(a) * SPOOL.muzzle, y: reel.y + Math.sin(a) * SPOOL.muzzle }, a, SPOOL.speed, 'orb');
}

/**
 * "Twin spools": both hubs glow during the 1 s pause, then each reel unwinds a spiral arm for 3 s,
 * the two mirrored (counter-rotating) so the arms interlace into diamond gaps (~40 px).
 * `slow` = 1 (P1), 2 (half rate in P2), 4 (quarter rate in P3); the sweep speed stays 70°/s.
 */
function* spools(b: Boss, slow: number) {
  const reels = (b as TapeBoss).reels;
  yield* overGlow(b, reels, LIMITS.BOSS_TELEGRAPH_MS, 0.9);
  yield SPOOL.pauseSec - LIMITS.BOSS_TELEGRAPH_MS / 1000;
  const every = SPOOL.every * slow;
  const step = SPOOL.stepDeg * slow;
  // each cycle starts a quarter step later (4-cycle loop): the mirrored arms would otherwise always
  // cross the centre line high up and leave a permanent safe slot at the bottom centre
  const cycle = (b.mem.spoolCycle = ((b.mem.spoolCycle ?? -1) + 1) % 4);
  const a0 = SPOOL.startDeg + (cycle * step) / 4;
  const shots = Math.max(1, Math.round(SPOOL.burstSec / every));
  for (let k = 0; k < shots; k++) {
    const a = Phaser.Math.DegToRad(a0 + step * k);
    fromReel(b, reels[0], a);
    fromReel(b, reels[1], Math.PI - a);
    yield every;
  }
}

/**
 * "Loose tape": a dotted line warns 1.0 s at a random y in 280–460 (never within 48 px of the
 * ship), then a 6 px band sweeps across in 0.6 s, stays 0.8 s and retracts in 0.4 s.
 */
function* looseTape(b: Boss) {
  const py = b.player.y;
  let y = Phaser.Math.Between(TAPE.yMin, TAPE.yMax);
  for (let i = 0; i < 24 && Math.abs(y - py) < TAPE.minGap; i++) y = Phaser.Math.Between(TAPE.yMin, TAPE.yMax);
  if (Math.abs(y - py) < TAPE.minGap) y = py - TAPE.yMin > TAPE.yMax - py ? TAPE.yMin : TAPE.yMax;
  const fromLeft = (b.mem.tapeSide = b.mem.tapeSide ? 0 : 1) === 1;
  b.hazards.push(new SweepBand(b.scene, b.bullets, y, fromLeft, LIMITS.LINE_TELEGRAPH_MS));
  audio.sfx('telegraph');
  yield TAPE.every;
}

/** Per-bullet script of the rewind: cruise → brake (≤ 90 px/s²) → hover as a hollow ring → wind back. */
function rewindTick(b: Boss, cruise: number, brake: number): (u: Bullet, dt: number) => boolean {
  const hoverAt = cruise + REWIND.brakeSec;
  const returnAt = hoverAt + REWIND.hoverSec;
  const mouth = mouthOf(b);
  return (u, dt) => {
    if (u.age < cruise) return false;
    if (u.age < hoverAt) {
      u.accel = -brake;
      return false;
    }
    if (u.age < returnAt) {
      if (u.shape !== 'ring') {
        // stops and turns hollow while it hovers: this is the moment to slip aside
        u.vx = 0;
        u.vy = 0;
        u.accel = 0;
        u.shape = 'ring';
        u.r = BULLET_DRAWN_R.ring * LIMITS.BULLET_HITBOX_SCALE;
        u.img.setTexture(BULLET_TEX.ring).setRotation(0);
      }
      return false;
    }
    // wound back into the tape mouth: speeds up at ≤ 90 px/s² to at most 70 px/s
    const dx = mouth.x - u.img.x;
    const dy = mouth.y - u.img.y;
    const d = Math.hypot(dx, dy);
    if (d < REWIND.windIn || !b.alive) return true;
    const sp = Math.min(REWIND.returnMax, Math.hypot(u.vx, u.vy) + REWIND.returnAccel * dt);
    u.vx = (dx / d) * sp;
    u.vy = (dy / d) * sp;
    return false;
  };
}

/**
 * "Rewind": the mouth glows 0.8 s, then an aimed 12-fan over 100° (petal, 100 px/s) flies out,
 * brakes to a stop in 1.2 s, hovers 0.4 s as hollow rings and is wound back into the cassette.
 * The hover arc sits 110–130 px out (well short of the ship), so the rings fence the upper middle of
 * the screen rather than land on you; whoever flies up for stars or close range has to weave. A fan
 * lives ≈ 4.5 s, so never more than two are out at once (peak ≤ 40 with the quarter-rate spools).
 */
function* rewind(b: Boss) {
  const mouth = mouthOf(b);
  yield* overGlow(b, [mouth], LIMITS.BOSS_TELEGRAPH_MS, 1.3);
  const from = { x: mouth.x, y: mouth.y };
  const p = b.player;
  const reach = Phaser.Math.Clamp(Phaser.Math.Distance.Between(from.x, from.y, p.x, p.y) - REWIND.shortOf, REWIND.reachMin, REWIND.reachMax);
  const sp = b.bullets.clampSpeed(REWIND.speed);
  const brake = Math.min(LIMITS.ENEMY_BULLET_ACCEL_MAX, sp / REWIND.brakeSec);
  const cruise = Math.max(0, (reach - (sp * sp) / (2 * brake)) / sp);
  const n = b.bullets.n(REWIND.n);
  const aim = b.aim(from);
  const half = Phaser.Math.DegToRad(REWIND.halfArcDeg);
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? aim : aim - half + (2 * half * i) / (n - 1);
    b.bullets.shoot(from.x, from.y, a, REWIND.speed, 'petal', { minSpeed: 0, tick: rewindTick(b, cruise, brake) });
  }
  yield REWIND.every - LIMITS.BOSS_TELEGRAPH_MS / 1000;
}

// ================================================================== visuals

/** Redraws the three loose tape loops (Bezier curves) — on twos, 8 fps. */
function drawLoops(t: TapeBoss): void {
  const g = t.loops;
  g.clear();
  const k = t.mem.loopLen;
  if (k < 0.05) return;
  const ph = reducedMotion() ? 0 : t.mem.loopT;
  const c = t.loopCurve;
  for (const [x0, x1, len, phase] of LOOPS) {
    const L = len * k * (1 + 0.1 * Math.sin(ph * 1.3 + phase));
    const sway = Math.sin(ph * 0.9 + phase) * 3;
    c.p0.set(x0, MOUTH_Y);
    c.p1.set(x0 - 6 + sway, MOUTH_Y + L);
    c.p2.set(x1 + 6 + sway, MOUTH_Y + L);
    c.p3.set(x1, MOUTH_Y);
    const pts = c.getPoints(14);
    g.lineStyle(3, P.ink, 1).strokePoints(pts);
    g.lineStyle(1, P.staticLilac, 1).strokePoints(pts);
  }
}

/**
 * A2 boss "Bandsalat / Tape Tangle" (DESIGN.md §8): a giant cassette with two reels and three loops
 * of tape spilling out. 9500 HP (126 effective DPS × 70 s target, plus a little for the two weak
 * hubs), 120×80. The reels are its drowsy eyes under heavy lids.
 *  P1 "Twin spools": each reel (150 / 210, y 120) unwinds a spiral arm, counter-rotating:
 *      1 orb every 0.2 s, ±14°, 65 px/s; 1 s pause every 4 s. Diamond gaps ~40 px. Peak ≈ 42.
 *  P2 "Loose tape" (< 66 %): every 3.5 s a dotted line (1.0 s) at y 280–460, ≥ 48 px from you,
 *      then a 6 px band sweeps across (0.6 s), stays 0.8 s, retracts 0.4 s. Spools at half rate. Peak ≈ 24.
 *  P3 "Rewind" (< 33 %): every 2.4 s an aimed 12-fan over 100° (petal, 100 px/s) brakes to 0,
 *      hovers 0.4 s as hollow rings and flies back (≤ 70 px/s). Spools at quarter rate. Peak ≤ 40.
 * Hit zones: shell + reels; the two hubs (coral dashed outline) are weak points (×1.5).
 * Calmed: a pencil winds the tape back, the cassette rises as the constellation "The Reel".
 */
export const TAPE_TANGLE: BossDef = {
  id: 'tape_tangle',
  name: { de: 'Bandsalat', en: 'Tape Tangle' },
  mid: false,
  hp: 9500,
  texture: 'boss_tape',
  scribble: 'boss_tape_scribble',
  radius: 36,
  home: HOME,
  constellation: 'reel',
  makeTextures: makeTapeTextures,
  setup(b) {
    const t = b as TapeBoss;
    const s = b.scene;
    t.loops = b.part(s.add.graphics().setDepth(DEPTH.BOSS - 1));
    t.loopCurve = new Phaser.Curves.CubicBezier(new Phaser.Math.Vector2(), new Phaser.Math.Vector2(), new Phaser.Math.Vector2(), new Phaser.Math.Vector2());
    t.reels = [-1, 1].map((k) => b.part(s.add.image(b.x + k * REEL.x, b.y + REEL.y, 'boss_tape_reel').setDepth(DEPTH.BOSS + 1).setAngle(k * 40)));
    t.lids = [-1, 1].map((k) => b.part(s.add.image(b.x + k * REEL.x, b.y + REEL.y, 'boss_tape_lid').setOrigin(0.5, 1).setDepth(DEPTH.BOSS + 1)));
    t.weak = [-1, 1].map((k) => b.part(s.add.image(b.x + k * REEL.x, b.y + REEL.y, 'boss_tape_weak').setDepth(DEPTH.BOSS + 3).setAlpha(0)));
    // hit zones: the two hubs are weak points (checked first), then the reels and the shell's ends
    for (const k of [-1, 1]) {
      b.zone(b.body, 7, WEAK_MUL, k * REEL.x, REEL.y);
      b.zone(b.body, REEL.r + 2, 1, k * REEL.x, REEL.y);
      b.zone(b.body, 14, 1, k * 47, 8);
    }
    b.zones.sort((p, q) => q.mul - p.mul);
    Object.assign(b.mem, { bob: 0, loopT: 0, loopLen: 1, loopTarget: 1, loopDraw: 0, weakA: 0, rewindSpin: 0 });
    drawLoops(t);
  },
  onPhase(b, phase) {
    b.mem.ready = 1;
    // P2 spills more tape, P3 already pulls some of it back in
    b.mem.loopTarget = [1, 1.45, 0.8][phase] ?? 1;
    if (phase === 0) b.scene.tweens.add({ targets: b.mem, weakA: 1, duration: 600 });
  },
  animate(b, dt) {
    const t = b as TapeBoss;
    const rm = reducedMotion();
    const m = b.mem;
    if (m.ready === 1 && !b.calmed) {
      // floats ±2 px at 0.25 Hz
      m.bob += dt;
      b.body.y = HOME.y + (rm ? 0 : Math.sin(m.bob * Math.PI * 0.5) * 2);
    }
    const sx = b.body.scaleX;
    const sy = b.body.scaleY;
    const alpha = b.body.alpha;
    // reels turn with their arms (left clockwise, right counter-clockwise); the pencil rewinds both
    const spin = b.calmed ? m.rewindSpin * dt : REEL_SPIN * b.rate * dt * (rm ? 0.5 : 1);
    for (let i = 0; i < 2; i++) {
      const k = i === 0 ? -1 : 1;
      const x = b.x + k * REEL.x * sx;
      const y = b.y + REEL.y * sy;
      t.reels[i].setPosition(x, y).setScale(sx, sy).setAlpha(alpha);
      t.reels[i].angle += b.calmed ? spin : -k * spin;
      t.lids[i].setPosition(x, y).setScale(sx, sy).setAlpha(alpha);
      // the weak hubs' outline breathes gently (0.7–0.9, 0.5 Hz), never blinks
      const breathe = rm ? 0.8 : 0.8 + 0.1 * Math.sin(m.bob * Math.PI);
      t.weak[i].setPosition(x, y).setAlpha(breathe * m.weakA * alpha);
    }
    // loose loops: length eases toward the phase's target, redrawn on twos
    m.loopLen += (m.loopTarget - m.loopLen) * Math.min(1, dt * 1.5);
    m.loopT += dt;
    m.loopDraw += dt;
    if (m.loopDraw >= 0.125) {
      m.loopDraw = 0;
      drawLoops(t);
    }
    t.loops.setPosition(b.x, b.y).setScale(sx, sy).setAlpha(alpha);
  },
  phases: [
    { threads: [(b) => spools(b, 1)] },
    { threads: [looseTape, (b) => spools(b, 2)] },
    { threads: [rewind, (b) => spools(b, 4)] },
  ],
  onCalm(b) {
    const t = b as TapeBoss;
    const s = b.scene;
    const rm = reducedMotion();
    audio.sfx('yawn');
    b.mem.loopTarget = 0; // the tape is wound back in
    s.tweens.killTweensOf(b.mem);
    s.tweens.add({ targets: b.mem, weakA: 0, duration: 300 });
    if (b.overlay) s.tweens.add({ targets: b.overlay, alpha: 0, duration: rm ? 200 : 1500 });
    if (rm) {
      b.mem.loopLen = 0;
      s.tweens.add({ targets: b.body, alpha: 0, duration: 300, delay: 5000 });
      return 6;
    }
    // a yawn …
    s.tweens.add({ targets: b.body, scaleY: 0.94, scaleX: 1.03, duration: 500, yoyo: true, ease: 'Sine.easeInOut' });
    // … then a pencil slides into the right hub and winds the tape back (two slow turns)
    const hub = t.reels[1];
    const pencil = b.part(s.add.image(hub.x + 28, hub.y - 34, 'boss_tape_pencil').setOrigin(0, 0.5).setDepth(DEPTH.BOSS + 4).setAngle(-50).setAlpha(0));
    s.tweens.add({ targets: pencil, alpha: 1, duration: 300, delay: 400 });
    s.tweens.add({
      targets: pencil,
      x: hub.x,
      y: hub.y,
      duration: 600,
      delay: 400,
      ease: 'Sine.easeOut',
      onComplete: () => {
        s.tweens.add({ targets: pencil, angle: -50 - 720, duration: 2200, ease: 'Sine.easeInOut', onUpdate: () => pencil.setPosition(hub.x, hub.y) });
        s.tweens.add({ targets: b.mem, rewindSpin: -330, duration: 1100, yoyo: true, ease: 'Sine.easeInOut' });
        s.tweens.add({ targets: pencil, alpha: 0, duration: 300, delay: 2200 });
      },
    });
    // the tidy cassette shrinks and rises to become "The Reel"
    s.tweens.add({ targets: b.body, scale: 0.35, y: '-=70', alpha: 0, duration: 2400, delay: 3400, ease: 'Sine.easeIn' });
    return 6;
  },
};
