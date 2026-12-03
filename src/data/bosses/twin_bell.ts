import Phaser from 'phaser';
import type { Boss, BossDef, HitZone } from '../../game/Boss';
import { PALETTE, hex } from '../../theme/theme';
import { canvasTexture } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, GAME_W, LIMITS } from '../../config';
import { CONSTELLATIONS } from '../constellations';
import { audio } from '../../audio/AudioDirector';
import { reducedMotion } from '../../core/settings';

const P = PALETTE;
const D2R = Math.PI / 180;

/** Texture size (112×112 clock plus outline) with the clock face centred in it. */
const TW = 120;
const TH = 124;
const CX = 60;
const CY = 62;
/** Clock face radius; the hands fire from r 40 (DESIGN.md §8). */
const FACE_R = 40;
const TIP_R = 40;
/** The two bells sit on the rim, tilted ±36° outwards; their domes are the P2 ring emitters. */
const BELL = { deg: 36, base: 40, r: 12.5, zoneR: 11, zoneOut: 5 };
/** The snooze button on its little arch above the hammer: the P3 weak point (×2). */
const SNOOZE = { x: 0, y: -54.5, r: 9, mul: 2 };
/** Hammer pivot (just above the face) and its wobble. */
const HAMMER = { y: -40, deg: 24, hz: 2.5, calmSec: 1.8 };
const HOME = { x: 180, y: 116 };

/** P1 "Clockwork": hands at 8°/s and 30°/s; after 0.8 s glow each tip fires an orb every 0.3 s. */
const CLOCKWORK = { hourDps: 8, minuteDps: 30, glowMs: 800, every: 0.3, shots: 18, rest: 1.0, speed: 70 };
/** P2 "Rrring!": 1.0 s hammer wobble, then two rings of 16 (gap 4) from the bells, 0.6 s apart. */
const RRRING = { wobbleMs: 1000, count: 16, gap: 4, speed: 65, apart: 0.6, every: 2.8, sideDeg: 30, minuteEvery: 0.6, minuteShots: 10 };
/** P3 "Snooze": an aimed petal every 0.6 s, a ring of 12 (aimed gap 3) every 3 s. */
const SNOOZE_P3 = { petalEvery: 0.6, petals: 8, petalSpeed: 95, petalFrom: 22, ringEvery: 3, ringCount: 12, ringGap: 3, ringSpeed: 60 };
/**
 * P3: the dozing clock lies down on its side for a snooze (button sideways, out of the face's
 * shadow, so straight shots can reach it), gets back up, and lies down on the other side.
 * Seconds: stand, tip over, lie, get up.
 */
const LEAN = { deg: 90, stand: 1.6, down: 1.4, lie: 2.8, up: 1.2 };
const LEAN_CYCLE = LEAN.stand + LEAN.down + LEAN.lie + LEAN.up;

type Hand = 'hour' | 'minute';

type BellBoss = Boss & {
  hands?: Record<Hand, Phaser.GameObjects.Image>;
  cap?: Phaser.GameObjects.Image;
  hammer?: Phaser.GameObjects.Image;
  snoozeGlow?: Phaser.GameObjects.Image;
  /** Zones that turn with the clock, with their offsets at angle 0. */
  turning?: { zone: HitZone; x: number; y: number }[];
  snoozeZone?: HitZone;
};

// ------------------------------------------------------------------ geometry

/** Offset (dx, dy) of the clock rotated by the body's current angle. */
function rot(b: Boss, dx: number, dy: number): { x: number; y: number } {
  const r = b.body.rotation;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: (dx * c - dy * s) * b.body.scaleX, y: (dx * s + dy * c) * b.body.scaleY };
}

/** A point on the clock that follows it as it turns (telegraph glows stay on their emitter). */
function pin(b: Boss, dx: number, dy: number): { x: number; y: number } {
  return {
    get x() {
      return b.x + rot(b, dx, dy).x;
    },
    get y() {
      return b.y + rot(b, dx, dy).y;
    },
  };
}

/** Bell dome centre (side −1 left, 1 right) relative to the face centre, at angle 0. */
function bellCentre(side: number): { x: number; y: number } {
  const a = side * BELL.deg * D2R;
  const d = BELL.base + BELL.zoneOut;
  return { x: Math.sin(a) * d, y: -Math.cos(a) * d };
}

/** Screen angle (radians) a hand points to: its clock angle plus the clock's own tilt. */
function handAngle(b: Boss, hand: Hand): number {
  return (b.mem[hand] + b.body.angle - 90) * D2R;
}

function handTip(b: Boss, hand: Hand): { x: number; y: number } {
  return {
    get x() {
      return b.x + Math.cos(handAngle(b, hand)) * TIP_R * b.body.scaleX;
    },
    get y() {
      return b.y + Math.sin(handAngle(b, hand)) * TIP_R * b.body.scaleY;
    },
  };
}

/** One orb from a hand's tip, straight out along the hand. */
function fromTip(b: Boss, hand: Hand): void {
  const a = handAngle(b, hand);
  b.shoot({ x: b.x + Math.cos(a) * TIP_R, y: b.y + Math.sin(a) * TIP_R }, a, CLOCKWORK.speed, 'orb');
}

// ------------------------------------------------------------------ art

/** Colour of body pixel (dx, dy) relative to the face centre, or null when outside. */
function clockPixel(dx: number, dy: number): string | null {
  // measured with a half-pixel bias, so the circles have no single-pixel nubs at 12 / 3 / 6 / 9
  const d = Math.hypot(dx, dy) - 0.5;
  // the face: rim (lilac, shaded lower right), an ink line inside it, then the velvet dial
  if (d <= FACE_R) {
    if (d > 37) return dx + dy > 18 ? hex(P.smoke) : d > 39 && dx + dy < -34 ? hex(P.cream) : hex(P.staticLilac);
    if (d > 36) return hex(P.ink);
    // 12 tick marks: cream at 12 / 3 / 6 / 9, lilac between
    if (d >= 28 && d <= 34) {
      for (let k = 0; k < 12; k++) {
        const a = k * 30 * D2R;
        const ux = Math.sin(a);
        const uy = -Math.cos(a);
        const along = dx * ux + dy * uy;
        const perp = Math.abs(dx * uy - dy * ux);
        const major = k % 3 === 0;
        if (along > 0 && perp <= (major ? 1.0 : 0.5) && d >= (major ? 28 : 30)) return major ? hex(P.cream) : hex(P.staticLilac);
      }
    }
    return d > 33 && d <= 34 ? hex(P.duskPlum) : hex(P.velvet);
  }
  // the bells: domes tilted outwards, a little knob on top, shaded on their outer side
  for (const side of [-1, 1]) {
    const a = side * BELL.deg * D2R;
    const bx = Math.sin(a) * BELL.base;
    const by = -Math.cos(a) * BELL.base;
    const px = dx - bx;
    const py = dy - by;
    const v = px * Math.sin(a) - py * Math.cos(a); // along the bell's axis (outwards)
    const u = (px * Math.cos(a) + py * Math.sin(a)) * side; // across it, + = outer side
    if (v >= 0 && u * u + v * v <= BELL.r * BELL.r) {
      if (u < -3 && u > -6 && v > 5 && v < 8) return hex(P.cream); // glint
      return u > 5 ? hex(P.smoke) : hex(P.staticLilac);
    }
    if (v >= BELL.r && v < BELL.r + 2 && Math.abs(u) <= 1) return hex(P.smoke);
  }
  // the snooze button on its little arch (two posts), above the hammer
  if (dy >= -57 && dy <= -52 && Math.abs(dx) <= 8 && !(Math.abs(dx) === 8 && (dy === -57 || dy === -52))) {
    return dy === -57 ? hex(P.staticLilac) : dy === -52 ? hex(P.duskPlum) : hex(P.smoke);
  }
  if (dy > -52 && dy < -38 && Math.abs(dx) === 7) return hex(P.smoke);
  // stubby legs, splayed a little, with round feet
  for (const side of [-1, 1]) {
    const lx = side * (20 + ((dy - 34) * 7) / 12);
    if (dy >= 34 && dy <= 45 && Math.abs(dx - lx) <= 2) return hex(P.smoke);
    const fx = dx - side * 28;
    const fy = dy - 47;
    if ((fx * fx) / 30 + (fy * fy) / 6 <= 1) return hex(P.duskPlum);
  }
  return null;
}

/** Sleepy half-closed eyes and a small yawn below the pivot; closed and content when calmed. */
function paintFace(ctx: CanvasRenderingContext2D, calm: boolean): void {
  const px = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(CX + x, CY + y, w, h);
  };
  for (const ex of [-13, 13]) {
    if (calm) {
      px(ex - 3, 14, 1, 1, hex(P.ink));
      px(ex - 2, 15, 5, 1, hex(P.ink));
      px(ex + 3, 14, 1, 1, hex(P.ink));
      continue;
    }
    px(ex - 3, 13, 7, 3, hex(P.cream));
    px(ex - 4, 10, 9, 3, hex(P.duskPlum)); // the heavy lid
    px(ex - 4, 13, 9, 1, hex(P.ink)); // lash line
    px(ex - 1, 14, 3, 2, hex(P.ink)); // drowsy pupil
  }
  if (calm) {
    px(-2, 23, 1, 1, hex(P.ink));
    px(-1, 24, 3, 1, hex(P.ink));
    px(2, 23, 1, 1, hex(P.ink));
  } else {
    px(-1, 22, 3, 1, hex(P.ink));
    px(-2, 23, 1, 2, hex(P.ink));
    px(2, 23, 1, 2, hex(P.ink));
    px(-1, 25, 3, 1, hex(P.ink));
  }
}

function paintClock(ctx: CanvasRenderingContext2D, calm: boolean): void {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= TW || y >= TH ? null : clockPixel(x - CX, y - CY));
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const col = at(x, y);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
        ctx.fillStyle = hex(P.ink);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  paintFace(ctx, calm);
}

/** A clock hand pointing up from its pivot (texture bottom centre): ink outline, lilac fill. */
function paintHand(ctx: CanvasRenderingContext2D, w: number, h: number, shaft: number): void {
  const c = Math.floor(w / 2);
  ctx.fillStyle = hex(P.ink);
  ctx.fillRect(c - Math.floor(shaft / 2) - 1, 4, shaft + 2, h - 4);
  for (let y = 0; y < 6; y++) {
    const hw = Math.min(c, Math.floor(y / 1.5));
    ctx.fillRect(c - hw - 1 + (y === 0 ? 1 : 0), y, hw * 2 + 3 - (y === 0 ? 2 : 0), 1);
  }
  ctx.fillStyle = hex(P.staticLilac);
  ctx.fillRect(c - Math.floor(shaft / 2), 5, shaft, h - 6);
  for (let y = 1; y < 6; y++) {
    const hw = Math.min(c - 1, Math.floor((y - 1) / 1.5));
    ctx.fillRect(c - hw, y, hw * 2 + 1, 1);
  }
}

function makeBellTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, 'boss_bell', TW, TH, (ctx) => paintClock(ctx, false));
  canvasTexture(scene, 'boss_bell_calm', TW, TH, (ctx) => paintClock(ctx, true));
  scribbleOverlay(scene, 'boss_bell_scribble', TW, TH, 613, 1.25);
  canvasTexture(scene, 'boss_bell_hour', 7, 24, (ctx) => paintHand(ctx, 7, 24, 3));
  canvasTexture(scene, 'boss_bell_minute', 5, 34, (ctx) => paintHand(ctx, 5, 34, 1));
  // centre cap over the hands
  canvasTexture(scene, 'boss_bell_cap', 7, 7, (ctx) => {
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(1, 0, 5, 7);
    ctx.fillRect(0, 1, 7, 5);
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(2, 1, 3, 5);
    ctx.fillRect(1, 2, 5, 3);
    ctx.fillStyle = hex(P.staticLilac);
    ctx.fillRect(2, 2, 2, 1);
  });
  // the hammer between the bells (pivot at the texture's bottom centre)
  canvasTexture(scene, 'boss_bell_hammer', 7, 12, (ctx) => {
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(2, 4, 3, 8);
    ctx.fillRect(1, 0, 5, 6);
    ctx.fillRect(0, 1, 7, 4);
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(3, 5, 1, 7);
    ctx.fillStyle = hex(P.staticLilac);
    ctx.fillRect(2, 1, 3, 4);
    ctx.fillRect(1, 2, 5, 2);
  });
  // coral dashed outline around the snooze button (the P3 weak point)
  canvasTexture(scene, 'boss_bell_snooze', 23, 12, (ctx) => {
    ctx.fillStyle = hex(P.telegraphCoral);
    for (let x = 2; x < 21; x++) {
      if (Math.floor(x / 2) % 2 === 0) {
        ctx.fillRect(x, 0, 1, 1);
        ctx.fillRect(x, 11, 1, 1);
      }
    }
    for (let y = 2; y < 10; y++) {
      if (Math.floor(y / 2) % 2 === 0) {
        ctx.fillRect(0, y, 1, 1);
        ctx.fillRect(22, y, 1, 1);
      }
    }
    ctx.fillRect(1, 1, 1, 1);
    ctx.fillRect(21, 1, 1, 1);
    ctx.fillRect(1, 10, 1, 1);
    ctx.fillRect(21, 10, 1, 1);
  });
  // a constellation star for the calm sequence (gold belongs to stars and constellations)
  canvasTexture(scene, 'boss_bell_star', 5, 5, (ctx) => {
    ctx.fillStyle = hex(P.starGold);
    ctx.fillRect(2, 0, 1, 5);
    ctx.fillRect(0, 2, 5, 1);
    ctx.fillRect(1, 1, 3, 3);
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(2, 2, 1, 1);
  });
}

// ------------------------------------------------------------------ patterns

/**
 * P1 "Clockwork": both hand tips glow 0.8 s, then each fires an orb straight out every 0.3 s while
 * the hands keep turning (8°/s and 30°/s): two slow spiral arms whose safe sectors turn with the
 * clock. A 1 s rest after 18 shots lets you change sides.
 */
function* clockwork(b: Boss) {
  b.glow(handTip(b, 'minute'), CLOCKWORK.glowMs, 1.0);
  yield* b.telegraph(handTip(b, 'hour'), CLOCKWORK.glowMs, 1.0);
  for (let i = 0; i < CLOCKWORK.shots; i++) {
    fromTip(b, 'hour');
    fromTip(b, 'minute');
    yield CLOCKWORK.every;
  }
  yield CLOCKWORK.rest;
}

/**
 * P2 "Rrring!": the hammer wobbles 1.0 s between the bells (the screen never shakes), then a ring
 * of 16 orbs leaves the left bell with a 4-orb gap pointing at you, and 0.6 s later one from the
 * right bell with its gap 30° beside you, towards the middle of the screen.
 */
function* rrring(b: Boss) {
  // the wobble lasts the whole (real-time) lead; animate() counts real seconds
  b.mem.wobbleT = b.leadSec(RRRING.wobbleMs) / b.rate;
  yield* b.telegraph(pin(b, 0, HAMMER.y - 9), RRRING.wobbleMs, 1.2);
  const left = bellCentre(-1);
  const lb = b.at(left.x, left.y);
  b.ring(lb, RRRING.count, RRRING.speed, 'orb', RRRING.gap, b.aim(lb));
  audio.sfx('bell');
  yield RRRING.apart;
  const right = bellCentre(1);
  const rb = b.at(right.x, right.y);
  const toMiddle = b.player.x < GAME_W / 2 ? -1 : 1;
  b.ring(rb, RRRING.count, RRRING.speed, 'orb', RRRING.gap, b.aim(rb) + toMiddle * RRRING.sideDeg * D2R);
  audio.sfx('bell');
  yield RRRING.every - b.leadSec(RRRING.wobbleMs) - RRRING.apart;
}

/** P2: the minute hand keeps ticking out orbs at half rate (every 0.6 s). */
function* minuteHand(b: Boss) {
  yield* b.telegraph(handTip(b, 'minute'), CLOCKWORK.glowMs, 1.0);
  for (let i = 0; i < RRRING.minuteShots; i++) {
    fromTip(b, 'minute');
    yield RRRING.minuteEvery;
  }
}

/** P3: the face glows, then an aimed petal every 0.6 s (never closer than 110 px to you). */
function* snoozeTick(b: Boss) {
  yield* b.telegraph(b.body, LIMITS.BOSS_TELEGRAPH_MS, 1.3);
  for (let i = 0; i < SNOOZE_P3.petals; i++) {
    const a = b.aim();
    const from = { x: b.x + Math.cos(a) * SNOOZE_P3.petalFrom, y: b.y + Math.sin(a) * SNOOZE_P3.petalFrom };
    if (Phaser.Math.Distance.BetweenPoints(from, b.player) >= LIMITS.MIN_FIRE_DISTANCE) b.shoot(from, a, SNOOZE_P3.petalSpeed, 'petal');
    yield SNOOZE_P3.petalEvery;
  }
}

/** P3: every 3 s the alarm goes off again: hammer wobble 0.8 s, then a ring of 12 with an aimed gap of 3. */
function* snoozeAlarm(b: Boss) {
  if (!b.mem.alarmStarted) {
    // first alarm half a cycle after the ticking starts, so the two telegraphs never coincide
    b.mem.alarmStarted = 1;
    yield 1.5;
  }
  b.mem.wobbleT = b.leadSec() / b.rate;
  yield* b.telegraph(pin(b, 0, HAMMER.y - 9), LIMITS.BOSS_TELEGRAPH_MS, 1.2);
  b.ring(b.at(0, 0), SNOOZE_P3.ringCount, SNOOZE_P3.ringSpeed, 'orb', SNOOZE_P3.ringGap, b.aim());
  audio.sfx('bell');
  yield SNOOZE_P3.ringEvery - b.leadSec();
}

/** Lean progress 0 (upright) … 1 (lying on its side) at lean time t. */
function leanAmount(t: number): number {
  const k = t % LEAN_CYCLE;
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Phaser.Math.Clamp(x, 0, 1));
  if (k < LEAN.stand) return 0;
  if (k < LEAN.stand + LEAN.down) return ease((k - LEAN.stand) / LEAN.down);
  if (k < LEAN.stand + LEAN.down + LEAN.lie) return 1;
  return 1 - ease((k - LEAN.stand - LEAN.down - LEAN.lie) / LEAN.up);
}

// ------------------------------------------------------------------ boss

/**
 * B1 boss "Doppelglocke / Twin-Bell" (DESIGN.md §8): a round alarm clock with 12 tick marks, two
 * bells, a hammer and stubby legs; the only clock boss. 11000 HP (≈ 150 effective DPS × 75 s, a
 * little under for the snooze weak point), 112×112.
 *  P1 "Clockwork": the hour hand turns 8°/s, the minute hand 30°/s; after a 0.8 s glow each tip
 *      (r 40) fires an orb every 0.3 s at 70 px/s, 18 times, then rests 1 s. Peak ≈ 38.
 *  P2 "Rrring!" (< 66 %): every 2.8 s the hammer wobbles 1.0 s, then two rings of 16 orbs at
 *      65 px/s from the bells, 0.6 s apart, each with a 4-orb gap (the first on you, the second 30°
 *      beside). The minute hand fires on at half rate. Peak ≈ 44.
 *  P3 "Snooze" (< 33 %): the snooze button lights up with a coral outline: a weak point taking
 *      double damage. An aimed petal every 0.6 s (95 px/s), a ring of 12 at 60 px/s with an aimed
 *      3-gap every 3 s. Peak ≈ 25. The drowsy clock lies down on its side for a snooze every 7 s
 *      (alternating sides), which turns the button out of the face's shadow so straight shots
 *      can reach it.
 * Calmed, it nods off mid-ring: the hammer slows to a stop, its eyes close, it shrinks into its
 * constellation "The Clock" and rises.
 */
export const TWIN_BELL: BossDef = {
  id: 'twin_bell',
  name: { de: 'Doppelglocke', en: 'Twin-Bell' },
  mid: false,
  hp: 11000,
  texture: 'boss_bell',
  scribble: 'boss_bell_scribble',
  radius: FACE_R,
  home: HOME,
  constellation: 'clock',
  makeTextures: makeBellTextures,
  setup(b) {
    const t = b as BellBoss;
    const s = b.scene;
    t.hammer = b.part(s.add.image(b.x, b.y, 'boss_bell_hammer').setOrigin(0.5, 1).setDepth(DEPTH.BOSS - 1));
    t.hands = {
      hour: b.part(s.add.image(b.x, b.y, 'boss_bell_hour').setOrigin(0.5, 1).setDepth(DEPTH.BOSS + 1)),
      minute: b.part(s.add.image(b.x, b.y, 'boss_bell_minute').setOrigin(0.5, 1).setDepth(DEPTH.BOSS + 1)),
    };
    t.cap = b.part(s.add.image(b.x, b.y, 'boss_bell_cap').setDepth(DEPTH.BOSS + 1));
    t.snoozeGlow = b.part(s.add.image(b.x, b.y, 'boss_bell_snooze').setDepth(DEPTH.BOSS + 3).setAlpha(0));
    // hit zones: the face is the body zone; the snooze button (weak, P3 only) and the two bells
    // turn with the clock. Weak zones are checked first.
    t.snoozeZone = b.zone(b.body, SNOOZE.r, SNOOZE.mul, SNOOZE.x, SNOOZE.y);
    t.snoozeZone.enabled = false;
    t.turning = [{ zone: t.snoozeZone, x: SNOOZE.x, y: SNOOZE.y }];
    for (const side of [-1, 1]) {
      const c = bellCentre(side);
      t.turning.push({ zone: b.zone(b.body, BELL.zoneR, 1, c.x, c.y), x: c.x, y: c.y });
    }
    b.zones.sort((p, q) => q.mul - p.mul);
    // the hands show the station clock: a quarter to three
    Object.assign(b.mem, { hour: 82.5, minute: 270, wobbleT: 0, wobbleP: 0, wobbleCalm: 0, hammerA: 0, leanT: 0, leanSide: 1, bob: 0, ready: 0, snoozeA: 0, alarmStarted: 0 });
  },
  onPhase(b, phase) {
    const t = b as BellBoss;
    b.mem.ready = 1;
    if (phase === 2) {
      // the snooze button lights up; the clock first lies down towards you
      if (t.snoozeZone) t.snoozeZone.enabled = true;
      b.mem.leanSide = b.player.x >= b.x ? 1 : -1;
      b.mem.leanT = 0;
      b.scene.tweens.add({ targets: b.mem, snoozeA: 1, duration: 600 });
    }
  },
  animate(b, dt) {
    const t = b as BellBoss;
    const m = b.mem;
    const rm = reducedMotion();
    if (!b.calmed) {
      // the hands keep turning (drowsy and lullaby slow them like every pattern)
      m.hour = (m.hour + CLOCKWORK.hourDps * b.rate * dt) % 360;
      m.minute = (m.minute + CLOCKWORK.minuteDps * b.rate * dt) % 360;
      if (m.ready === 1) {
        // floats ±2 px at 0.25 Hz
        m.bob += dt;
        b.body.y = HOME.y + (rm ? 0 : Math.sin(m.bob * Math.PI * 0.5) * 2);
      }
      if (b.phase === 2) {
        // P3: lie down for a snooze, get up, lie down on the other side. With reduced motion it
        // lies down once, slowly, and stays there (no rocking).
        if (b.patternRunning) m.leanT += dt * b.rate;
        if (rm) m.leanT = Math.min(m.leanT, LEAN.stand + LEAN.down);
        const cycle = Math.floor(m.leanT / LEAN_CYCLE);
        const side = cycle % 2 === 0 ? m.leanSide : -m.leanSide;
        b.body.angle = side * LEAN.deg * leanAmount(m.leanT);
      }
    }
    // the hammer wobbles between the bells while a ring is coming (and slows to a stop when calmed)
    if (m.wobbleT > 0) {
      m.wobbleT -= dt;
      m.wobbleP += dt;
      const fade = m.wobbleCalm ? Math.max(0, m.wobbleT) / HAMMER.calmSec : 1;
      m.hammerA = rm ? 0 : Math.sin(m.wobbleP * Math.PI * 2 * HAMMER.hz) * HAMMER.deg * fade;
    } else {
      m.wobbleP = 0;
      m.hammerA *= Math.max(0, 1 - dt * 10);
    }
    // parts follow the clock's position, tilt and scale
    const ang = b.body.angle;
    const sx = b.body.scaleX;
    const sy = b.body.scaleY;
    if (t.hands) {
      for (const hand of ['hour', 'minute'] as Hand[]) t.hands[hand].setPosition(b.x, b.y).setAngle(m[hand] + ang).setScale(sx, sy);
    }
    t.cap?.setPosition(b.x, b.y).setScale(sx, sy);
    if (t.hammer) {
      const h = rot(b, 0, HAMMER.y);
      t.hammer.setPosition(b.x + h.x, b.y + h.y).setAngle(ang + m.hammerA).setScale(sx, sy);
    }
    if (t.snoozeGlow) {
      const g = rot(b, SNOOZE.x, SNOOZE.y);
      // breathes gently (0.7–0.9 at 0.5 Hz), never blinks
      const breathe = rm ? 0.8 : 0.8 + 0.1 * Math.sin(m.bob * Math.PI);
      t.snoozeGlow.setPosition(b.x + g.x, b.y + g.y).setAngle(ang).setScale(sx, sy).setAlpha(breathe * m.snoozeA * b.body.alpha);
    }
    b.overlay?.setAngle(ang).setScale(sx, sy);
    // zones turn with the clock
    if (t.turning) {
      const r = b.body.rotation;
      const c = Math.cos(r);
      const s = Math.sin(r);
      for (const z of t.turning) {
        z.zone.ox = z.x * c - z.y * s;
        z.zone.oy = z.x * s + z.y * c;
      }
    }
  },
  phases: [{ threads: [clockwork] }, { threads: [rrring, minuteHand] }, { threads: [snoozeTick, snoozeAlarm] }],
  onCalm(b) {
    const t = b as BellBoss;
    const s = b.scene;
    const rm = reducedMotion();
    const m = b.mem;
    audio.sfx('yawn');
    s.tweens.killTweensOf(m);
    if (t.snoozeZone) t.snoozeZone.enabled = false;
    s.tweens.add({ targets: m, snoozeA: 0, duration: 300 });
    if (b.overlay) s.tweens.add({ targets: b.overlay, alpha: 0, duration: rm ? 200 : 1500 });
    // it nods off mid-ring: the hammer keeps ringing a moment and slows to a stop …
    m.wobbleT = HAMMER.calmSec;
    m.wobbleCalm = 1;
    // … its eyes close …
    s.time.delayedCall(rm ? 0 : 400, () => {
      if (b.body.active) b.body.setTexture('boss_bell_calm');
    });
    // … and it shrinks into its constellation, "The Clock", which rises into the sky
    const clockParts = [t.hands?.hour, t.hands?.minute, t.cap, t.hammer].filter((p): p is Phaser.GameObjects.Image => !!p);
    const k = 0.9;
    const cons = CONSTELLATIONS.clock;
    const pts = cons.nodes.map(([nx, ny]) => ({ x: b.x + (nx - 50) * k, y: b.y + (ny - 49) * k }));
    const threads = b.part(s.add.graphics().setDepth(DEPTH.BOSS + 3).setAlpha(0));
    threads.lineStyle(1, P.starGold, 0.45);
    for (const [i, j] of cons.edges) threads.lineBetween(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
    const stars = pts.map((p) => b.part(s.add.image(p.x, p.y, 'boss_bell_star').setDepth(DEPTH.BOSS + 4).setAlpha(0)));
    const sky = [threads, ...stars];
    if (rm) {
      s.tweens.add({ targets: [b.body, ...clockParts], alpha: 0, duration: 600, delay: 1500 });
      s.tweens.add({ targets: stars, alpha: 1, duration: 600, delay: 1500 });
      s.tweens.add({ targets: threads, alpha: 1, duration: 600, delay: 1500 });
      s.tweens.add({ targets: sky, alpha: 0, duration: 600, delay: 5000 });
      return 6;
    }
    // the nod: if it was lying down, it settles into a gentle doze tilt instead
    const lean = b.body.angle;
    const nod = Math.abs(lean) > 20 ? Math.sign(lean) * 18 : (Math.sign(lean) || 1) * 10;
    s.tweens.add({ targets: b.body, angle: nod, y: b.y + 4, duration: 1200, delay: 300, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: b.body, scaleX: 0.4, scaleY: 0.4, y: b.y - 6, duration: 1700, delay: 1800, ease: 'Sine.easeIn' });
    s.tweens.add({ targets: [b.body, ...clockParts], alpha: 0, duration: 1500, delay: 2000, ease: 'Sine.easeIn' });
    stars.forEach((st, i) => s.tweens.add({ targets: st, alpha: 1, duration: 500, delay: 1900 + i * 110 }));
    s.tweens.add({ targets: threads, alpha: 1, duration: 700, delay: 2500 });
    s.tweens.add({ targets: sky, y: '-=70', duration: 2300, delay: 3500, ease: 'Sine.easeIn' });
    s.tweens.add({ targets: sky, alpha: 0, duration: 1300, delay: 4500, ease: 'Sine.easeIn' });
    return 6;
  },
};
