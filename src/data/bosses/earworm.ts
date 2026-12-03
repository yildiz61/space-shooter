import Phaser from 'phaser';
import type { Boss, BossDef, BossYield, HitZone } from '../../game/Boss';
import { BULLET_DRAWN_R, type Bullet } from '../../game/Bullets';
import { PALETTE, hex } from '../../theme/theme';
import { canvasTexture, pixelCircle } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, GAME_W, LIMITS } from '../../config';
import { audio } from '../../audio/AudioDirector';
import { reducedMotion } from '../../core/settings';

const P = PALETTE;
const TAU = Math.PI * 2;

/** Head (16 px) and six little records (14 px each) that follow it along its own path. */
const HEAD_R = 8;
/** Hit zones are a little generous: the head leads, so shots aimed at it must not slide onto the records. */
const HEAD_ZONE_R = 12;
const SEGMENTS = 6;
const SEG_GAP = 12;
/** "Die Segmente nehmen nur 30 % Schaden." */
const SEG_MUL = 0.3;
const SEG_R = 8;
/** Records turn slowly (rad/s); frozen with reduced motion. */
const SPIN = 1.6;
const HOME = { x: 180, y: 115 };
/**
 * P1: a fixed figure eight, 6 s per lap, inside the mid-boss band y 90–140 (upper third). It rests
 * at both outer ends (`dwell` halves its speed there) and always swings through them
 * *downward*, so the records trail above the head exactly where it is easiest to hit; shots need
 * about a second to reach it, and the loop never changes, so you learn where the head will be.
 */
const EIGHT = { period: 6, ax: 44, ay: 16, dwell: 0.5 };
/**
 * P2: the needle is stuck in one groove: the worm circles a flat ellipse (a record seen at an
 * angle; 28 × 10 px, 5 s per turn, ≈ 25 px/s), so its records trail beside it, not below.
 */
const GROOVE = { x: 180, y: 100, rx: 28, ry: 10, period: 5 };

/**
 * P1 "Endlosschleife": every 0.5 s the next record glows (0.8 s, the boss minimum; §8 asks for 0.6)
 * and then drops 2 petals ±10° at 80 px/s; every 4 s the head sends an aimed 3-fan ±12° (orb, 90).
 * Lap 6 s, segments 3 s, head 4 s: the whole loop repeats exactly every 12 s.
 */
const LOOP = { segEvery: 0.5, petals: 2, petalDeg: 10, petalSpeed: 80, headLead: 2.4, fanN: 3, fanDeg: 12, fanSpeed: 90, headRest: 0.8 };
/**
 * P2 "Hänger": every 2.8 s a row of orbs on a 30 px grid (70 px/s) with an 80 px gap that jumps
 * exactly 40 px left or right; the next gap is outlined in cream 1.0 s ahead. Every third row's
 * middle orb is a countdown bubble that pops after 1.2 s into 4 diagonal orbs (60 px/s).
 */
const SKIP = { every: 2.8, spacing: 30, gapW: 80, jump: 40, gapMin: 60, gapMax: GAME_W - 60, speed: 70, rowY: GROOVE.y + 38, bubbleEvery: 3, popAfter: 1.2, popN: 4, popSpeed: 60 };

interface Bubble {
  shell: Bullet;
  ring: Phaser.GameObjects.Image;
}

type WormBoss = Boss & {
  segs?: Phaser.GameObjects.Image[];
  segScribbles?: Phaser.GameObjects.Image[];
  segZones?: HitZone[];
  /** Head positions, oldest first; the records are placed along it at SEG_GAP spacing. */
  trail?: { x: number; y: number }[];
  /** Coral weak-point ring around the head (full damage there, 30 % on the records). */
  mark?: Phaser.GameObjects.Image;
  bubbles?: Bubble[];
};

// ------------------------------------------------------------------ shared rhythm helper

/**
 * A steady cascade on the boss clock: every `every` s the next emitter n = 0, 1, 2 … starts its
 * telegraph (`warn(n)`) and fires `leadSec` later (`fire(n)`), so telegraphs overlap like a round.
 * It never ends on its own (the Boss drops a phase's threads when the phase changes). Also used by
 * the finale's four channel points.
 */
export function* cascade(every: number, leadSec: number, warn: (n: number) => void, fire: (n: number) => void): Generator<BossYield, void, unknown> {
  let t = 0;
  let nw = 0;
  let nf = 0;
  for (;;) {
    const tw = nw * every;
    const tf = nf * every + leadSec;
    if (tw <= tf) {
      yield tw - t;
      t = tw;
      warn(nw++);
    } else {
      yield tf - t;
      t = tf;
      fire(nf++);
    }
  }
}

// ------------------------------------------------------------------ geometry

/** Figure-eight position after `t` seconds of the loop (Lissajous 1:2). */
function eightAt(t: number): { x: number; y: number } {
  const u = (TAU * t) / EIGHT.period;
  // slower at the outer ends (u = π/2, 3π/2), quicker through the crossing; same lap time
  const w = u + (EIGHT.dwell / 2) * Math.sin(2 * u);
  return { x: HOME.x + Math.sin(w) * EIGHT.ax, y: HOME.y - Math.sin(2 * w) * EIGHT.ay };
}

/** The point `dist` px back along the head's trail (starting at the head itself). */
function alongTrail(b: Boss, trail: { x: number; y: number }[], dist: number): { x: number; y: number } {
  let ax = b.x;
  let ay = b.y;
  let acc = 0;
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    const d = Math.hypot(p.x - ax, p.y - ay);
    if (d > 0 && acc + d >= dist) {
      const k = (dist - acc) / d;
      return { x: ax + (p.x - ax) * k, y: ay + (p.y - ay) * k };
    }
    acc += d;
    ax = p.x;
    ay = p.y;
  }
  return { x: ax, y: ay };
}

function far(b: Boss, from: { x: number; y: number }): boolean {
  return Phaser.Math.Distance.BetweenPoints(from, b.player) >= LIMITS.MIN_FIRE_DISTANCE;
}

/** Drops a destroyed helper image from the boss's parts so it is not destroyed twice. */
function dropPart(b: Boss, obj: Phaser.GameObjects.GameObject): void {
  b.scene.tweens.killTweensOf(obj);
  const i = b.parts.indexOf(obj);
  if (i >= 0) b.parts.splice(i, 1);
  obj.destroy();
}

// ------------------------------------------------------------------ art

/** The head: a round, soft lilac face with heavy lids, a humming "o" and a little note-curl antenna. */
function paintHead(ctx: CanvasRenderingContext2D, calm: boolean): void {
  const c = 10;
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 20; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (d > HEAD_R + 0.5) continue;
      let col = hex(P.staticLilac);
      if (d > HEAD_R - 0.5) col = hex(P.ink);
      else if (x + y > 23 && d > 4) col = hex(P.smoke); // shade, lower right
      else if (x + y < 11 && d > HEAD_R - 2) col = hex(P.cream); // a thin rim light, upper left
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const px = (x: number, y: number, w: number, h: number, col: number) => {
    ctx.fillStyle = hex(col);
    ctx.fillRect(x, y, w, h);
  };
  // the note-curl antenna on top
  px(12, 0, 2, 1, P.smoke);
  px(14, 1, 1, 1, P.smoke);
  px(11, 1, 1, 2, P.smoke);
  for (const ex of [6, 12]) {
    if (calm) {
      // closed, content: a soft U
      px(ex, 10, 1, 1, P.ink);
      px(ex + 1, 11, 1, 1, P.ink);
      px(ex + 2, 10, 1, 1, P.ink);
    } else {
      px(ex, 9, 3, 1, P.smoke); // heavy lid
      px(ex, 10, 3, 1, P.ink); // lash line
      px(ex + 1, 11, 1, 1, P.ink); // a sleepy pupil peeking out
    }
  }
  if (calm) px(9, 14, 2, 1, P.ink);
  else {
    // humming "o"
    px(9, 13, 2, 1, P.ink);
    px(8, 14, 1, 1, P.ink);
    px(11, 14, 1, 1, P.ink);
    px(9, 15, 2, 1, P.ink);
  }
}

/** A little record: ink disc, two soft grooves, lilac label with a notch so the spin reads. */
function paintRecord(ctx: CanvasRenderingContext2D): void {
  const c = 8;
  pixelCircle(ctx, c, c, 7, hex(P.ink));
  pixelCircle(ctx, c, c, 6, hex(P.duskPlum));
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (Math.abs(d - 4.6) < 0.45 || (Math.abs(d - 3.3) < 0.4 && x < c)) {
        ctx.fillStyle = hex(P.velvet);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // a groove sheen on one side
  ctx.fillStyle = hex(P.smoke);
  ctx.fillRect(3, 6, 1, 3);
  ctx.fillRect(4, 4, 1, 2);
  pixelCircle(ctx, c, c, 2, hex(P.staticLilac));
  ctx.fillStyle = hex(P.smoke);
  ctx.fillRect(c, c - 2, 2, 1); // label notch
  ctx.fillStyle = hex(P.ink);
  ctx.fillRect(c, c, 1, 1); // spindle hole
}

function makeWormTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, 'boss_earworm', 20, 20, (ctx) => paintHead(ctx, false));
  canvasTexture(scene, 'boss_earworm_calm', 20, 20, (ctx) => paintHead(ctx, true));
  scribbleOverlay(scene, 'boss_earworm_scribble', 20, 20, 523, 1.6);
  canvasTexture(scene, 'boss_earworm_rec', 16, 16, paintRecord);
  scribbleOverlay(scene, 'boss_earworm_rec_scribble', 16, 16, 541, 1.6);
  // coral dashed ring around the head: the weak point (full damage), the records only take 30 %
  canvasTexture(scene, 'boss_earworm_mark', 26, 26, (ctx) => {
    ctx.fillStyle = hex(P.telegraphCoral);
    for (let i = 0; i < 28; i++) {
      if (i % 4 >= 2) continue;
      const a = (i / 28) * TAU;
      ctx.fillRect(Math.round(13 + Math.cos(a) * 11.5 - 0.5), Math.round(13 + Math.sin(a) * 11.5 - 0.5), 1, 1);
    }
  });
}

// ------------------------------------------------------------------ patterns

function segment(b: Boss, n: number): Phaser.GameObjects.Image {
  const segs = (b as WormBoss).segs ?? [];
  return segs[n % segs.length] ?? b.body;
}

/** P1: the records take turns, head to tail: glow 0.8 s, then 2 petals ±10° straight down. */
function recordRound(b: Boss) {
  return cascade(
    LOOP.segEvery,
    LIMITS.BOSS_TELEGRAPH_MS / 1000,
    (n) => {
      b.bullets.glow(segment(b, n), LIMITS.BOSS_TELEGRAPH_MS, 0.8);
      // one soft swell per round of six, not one per record
      if (n % SEGMENTS === 0) audio.sfx('telegraph');
    },
    (n) => b.fan(segment(b, n), LOOP.petals, LOOP.petalDeg, LOOP.petalSpeed, 'petal', Math.PI / 2),
  );
}

/** P1: every 4 s the head glows 0.8 s and hums an aimed 3-fan ±12°. */
function* headHum(b: Boss) {
  yield LOOP.headLead;
  yield* b.telegraph(b.body, LIMITS.BOSS_TELEGRAPH_MS, 1.1);
  if (far(b, b.body)) b.fan(b.body, LOOP.fanN, LOOP.fanDeg, LOOP.fanSpeed, 'orb');
  yield LOOP.headRest;
}

/** A hollow countdown bubble falling with its row; pops into 4 diagonal orbs after 1.2 s. */
function bubble(b: Boss, x: number, y: number): void {
  const w = b as WormBoss;
  const ring = b.part(b.scene.add.image(x, y, 'fx_ring').setDepth(DEPTH.ENEMY_BULLET - 1).setScale(0.5).setAlpha(0.45).setTint(P.cream));
  const shell = b.bullets.shoot(x, y, Math.PI / 2, SKIP.speed, 'ring', {
    tick: (u) => {
      const k = Math.min(1, u.age / SKIP.popAfter);
      if (ring.active) ring.setPosition(u.img.x, u.img.y).setScale(0.5 - 0.3 * k);
      if (u.age < SKIP.popAfter) return false;
      for (let i = 0; i < SKIP.popN; i++) b.bullets.shoot(u.img.x, u.img.y, Math.PI / 4 + (TAU * i) / SKIP.popN, SKIP.popSpeed, 'orb');
      return true;
    },
  });
  if (!shell) {
    dropPart(b, ring);
    return;
  }
  (w.bubbles ??= []).push({ shell, ring });
}

/**
 * P2 "Hänger": the stuck record. The next gap (80 px, exactly 40 px left or right of the last one)
 * is outlined in cream for 1.0 s while the head glows; then the row drops: orbs every 30 px outward
 * from the gap's edges. Every third row carries a countdown bubble in its middle.
 */
function* skippingRow(b: Boss) {
  const m = b.mem;
  let dir = Math.random() < 0.5 ? -1 : 1;
  const next = (d: number) => m.gap + d * SKIP.jump;
  if (next(dir) < SKIP.gapMin || next(dir) > SKIP.gapMax) dir = -dir;
  const gap = (m.gap = next(dir));
  b.bullets.gapOutline(gap - SKIP.gapW / 2, SKIP.rowY, SKIP.gapW, LIMITS.LINE_TELEGRAPH_MS);
  yield* b.telegraph(b.body, LIMITS.LINE_TELEGRAPH_MS, 1.2);
  m.rows += 1;
  m.hic = 1; // the needle skips: a tiny hiccup of the head
  // the drawn gap is exactly 80 px: the first orb on each side touches the outline's edge
  const edge = SKIP.gapW / 2 + BULLET_DRAWN_R.orb;
  const xs: number[] = [];
  for (let x = gap - edge; x >= 4; x -= SKIP.spacing) xs.push(x);
  for (let x = gap + edge; x <= GAME_W - 4; x += SKIP.spacing) xs.push(x);
  const rowY = SKIP.rowY;
  // the bubble replaces the orb nearest the middle of the screen
  let mid = -1;
  if (m.rows % SKIP.bubbleEvery === 0) {
    let best = 1e9;
    xs.forEach((x, i) => {
      const d = Math.abs(x - GAME_W / 2);
      if (d < best) {
        best = d;
        mid = i;
      }
    });
  }
  xs.forEach((x, i) => {
    if (i === mid) bubble(b, x, rowY);
    else b.shoot({ x, y: rowY }, Math.PI / 2, SKIP.speed, 'orb');
  });
  yield SKIP.every - LIMITS.LINE_TELEGRAPH_MS / 1000;
}

// ------------------------------------------------------------------ boss

/**
 * B2 mid-boss "Ohrwurm / Earworm" (DESIGN.md §8): a sleepy head (16 px) trailing six little records
 * (14 px each) that only take 30 % damage; the head, ringed in coral, takes full damage. 5000 HP
 * (B2 mid ≈ 156 effective DPS × 32 s). Like a song that will not leave your head at night, its
 * pattern repeats exactly.
 *  P1 "Endlosschleife": a fixed figure eight (6 s) in the upper third; the records take turns every
 *      0.5 s (2 petals ±10°, 80 px/s), the head hums an aimed 3-fan every 4 s (orb, 90 px/s). The
 *      whole loop lasts exactly 12 s and repeats identically. Peak ≈ 34.
 *  P2 "Hänger" (< 50 %): the needle is stuck in one groove, the worm circles slowly. Rows of orbs on
 *      a 30 px grid (70 px/s) every 2.8 s with an 80 px gap that jumps exactly 40 px; the next gap
 *      is outlined in cream 1.0 s ahead; every third row carries a countdown bubble that pops into
 *      4 diagonal orbs (60 px/s). Peak ≈ 29.
 * Calmed, the record stops skipping: the records curl up around the head, and its four-note motif
 * resolves into the B2 melody (the next four notes of the stage's star melody).
 */
export const EARWORM: BossDef = {
  id: 'earworm',
  name: { de: 'Ohrwurm', en: 'Earworm' },
  mid: true,
  hp: 5000,
  texture: 'boss_earworm',
  scribble: 'boss_earworm_scribble',
  radius: HEAD_ZONE_R,
  home: HOME,
  makeTextures: makeWormTextures,
  setup(b) {
    const w = b as WormBoss;
    const s = b.scene;
    // the records trail behind the head; seed the path straight up so they enter after it
    w.trail = [];
    for (let y = b.y - SEG_GAP * (SEGMENTS + 2); y <= b.y; y += 2) w.trail.push({ x: b.x, y });
    w.segs = [];
    w.segScribbles = [];
    w.segZones = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const p = alongTrail(b, w.trail, (i + 1) * SEG_GAP);
      // later records sit under earlier ones, the head on top of all
      const seg = b.part(s.add.image(p.x, p.y, 'boss_earworm_rec').setDepth(DEPTH.BOSS - 1 - i * 0.01).setRotation(i * 0.9));
      w.segs.push(seg);
      w.segScribbles.push(b.part(s.add.image(p.x, p.y, 'boss_earworm_rec_scribble').setDepth(DEPTH.BOSS + 1)));
      w.segZones.push(b.zone(seg, SEG_R, SEG_MUL));
    }
    w.mark = b.part(s.add.image(b.x, b.y, 'boss_earworm_mark').setDepth(DEPTH.BOSS + 3).setAlpha(0));
    w.bubbles = [];
    Object.assign(b.mem, { loopT: 0, swayT: 0, hx: HOME.x, hy: HOME.y, hic: 0, gap: GAME_W / 2, rows: 0, clock: 0 });
  },
  animate(b, dt) {
    const w = b as WormBoss;
    const m = b.mem;
    const rm = reducedMotion();
    m.clock += dt;
    // ---- movement (the entry and the calm / leave sequences are tweens)
    if (b.phase >= 0 && !b.calmed && !b.leaving) {
      const toGroove = b.phase >= 1 || b.inBreath; // the P1 → P2 breath glides into the groove
      if (!toGroove) {
        if (b.patternRunning) m.loopT += dt * b.rate;
        const p = eightAt(m.loopT);
        m.hx = p.x;
        m.hy = p.y;
      } else {
        if (b.patternRunning) m.swayT += dt * b.rate;
        const a = (TAU * m.swayT) / GROOVE.period - Math.PI / 2;
        const k = 1 - Math.exp(-dt * 2.5);
        m.hx += (GROOVE.x + Math.cos(a) * GROOVE.rx - m.hx) * k;
        m.hy += (GROOVE.y + Math.sin(a) * GROOVE.ry - m.hy) * k;
      }
      m.hic = Math.max(0, m.hic - dt * 4);
      b.body.setPosition(m.hx, m.hy - (rm ? 0 : m.hic * 3));
    }
    // ---- the records follow the head's path (also while it slithers away)
    const trail = w.trail;
    if (trail && w.segs && !b.calmed) {
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(b.x - last.x, b.y - last.y) >= 1) {
        trail.push({ x: b.x, y: b.y });
        if (trail.length > 240) trail.shift();
      }
      w.segs.forEach((seg, i) => {
        const p = alongTrail(b, trail, (i + 1) * SEG_GAP);
        seg.setPosition(p.x, p.y);
        if (!rm) seg.rotation += SPIN * dt * b.rate;
      });
    }
    // ---- scribbles (alpha = remaining HP) and the coral weak-point ring
    const live = !b.calmed && !b.leaving;
    w.segScribbles?.forEach((sc, i) => {
      const seg = w.segs?.[i];
      if (seg) sc.setPosition(seg.x, seg.y);
      if (live) sc.setAlpha(b.hpFrac);
    });
    if (w.mark) {
      w.mark.setPosition(b.x, b.y);
      // breathes 0.30–0.45 at 0.5 Hz, never blinks
      if (live) w.mark.setAlpha(b.phase < 0 ? 0 : rm ? 0.4 : 0.375 + 0.075 * Math.sin(m.clock * Math.PI));
    }
    // ---- countdown bubbles: drop the ring once its shell is gone (popped, calmed, lullaby, hit clear)
    if (w.bubbles) {
      for (let i = w.bubbles.length - 1; i >= 0; i--) {
        const u = w.bubbles[i];
        if (u.shell.alive) continue;
        dropPart(b, u.ring);
        w.bubbles.splice(i, 1);
      }
    }
  },
  phases: [{ threads: [recordRound, headHum] }, { threads: [skippingRow] }],
  onCalm(b) {
    const w = b as WormBoss;
    const s = b.scene;
    const rm = reducedMotion();
    audio.sfx('yawn');
    b.body.setTexture('boss_earworm_calm');
    // the record stops skipping: its motif resolves into the B2 melody (the stage's next four notes)
    for (let i = 0; i < 4; i++) s.time.delayedCall(450 + i * 380, () => audio.starNote(i === 3));
    const fade = [...(w.segScribbles ?? []), ...(w.mark ? [w.mark] : []), ...(b.overlay ? [b.overlay] : [])];
    s.tweens.add({ targets: fade, alpha: 0, duration: rm ? 200 : 900 });
    const segs = w.segs ?? [];
    if (rm) {
      s.tweens.add({ targets: [b.body, ...segs], alpha: 0, duration: 300, delay: 2200 });
      return 2.8;
    }
    // the records curl up around the sleepy head like a cat's tail …
    segs.forEach((seg, i) => {
      const a = -Math.PI / 2 + ((i + 1) * TAU) / (SEGMENTS + 1);
      s.tweens.add({ targets: seg, x: b.x + Math.cos(a) * 13, y: b.y + Math.sin(a) * 13, duration: 900, delay: i * 60, ease: 'Sine.easeInOut' });
    });
    s.tweens.add({ targets: b.body, scaleY: 0.85, duration: 450, yoyo: true, ease: 'Sine.easeInOut' });
    // … and the little bundle floats up and fades
    s.tweens.add({ targets: [b.body, ...segs], alpha: 0, y: '-=36', duration: 1000, delay: 1600, ease: 'Sine.easeIn' });
    return 2.8;
  },
};
