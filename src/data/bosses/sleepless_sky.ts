import Phaser from 'phaser';
import type { Boss, BossDef } from '../../game/Boss';
import { PALETTE, hex } from '../../theme/theme';
import { artRng, canvasTexture, framedTexture, pixelCircle } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, LIMITS } from '../../config';
import { TUNING } from '../../tuning';
import { CONSTELLATIONS } from '../constellations';
import { audio } from '../../audio/AudioDirector';
import { reducedMotion, settings } from '../../core/settings';
import { cascade } from './earworm';

const P = PALETTE;
const D2R = Math.PI / 180;
const TAU = Math.PI * 2;

/** Face: a 144×120 ellipse of TV static, centred in a texture with a 4 px margin. */
const TW = 152;
const TH = 128;
const CX = TW / 2;
const CY = TH / 2;
const FACE = { rx: 72, ry: 60 };
const HOME = { x: 180, y: 112 };
/** Huge, half-closed eyes (own images, so they can close). 9 frames: half closed → closed. */
const EYE = { dx: 31, dy: -10, w: 42, h: 26, rx: 19, ry: 11, frames: 9 };
const MOUTH = { dx: 0, dy: 30 };
/** Four channel points circle at 20°/s on radius 90: emitters only, no HP of their own. */
const CHANNELS = { n: 4, r: 90, dps: 20 };

/** P1 "Vier Kanäle": each channel an aimed pair every 2 s (staggered 0.5 s); a 12-ring (aimed 3-gap) every 3 s. */
const FOUR = { every: 0.5, pairDeg: 6, pairSpeed: 85, ringLead: 1.0, ringEvery: 3, ringN: 12, ringGap: 3, ringSpeed: 60 };
/** P2 "Weißes Rauschen": 4 s spiral (3 arms, every 0.35 s, +11°, 60 px/s), then a 2 s breath ring of 20 (aimed 5-gap, 55 px/s). */
const WHITE = { spiralSec: 4, arms: 3, stepSec: 0.35, stepDeg: 11, speed: 60, breathN: 20, breathGap: 5, breathSpeed: 55, rest: 0.4 };
/** P3 "Die letzte Stunde": 0.75 s beats; beats 1/3 a 7-fan ±36° (orb, 75) from alternating eyes, beats 2/4 an aimed petal (95). */
const HOUR = { beat: 0.75, fanN: 7, fanDeg: 36, fanSpeed: 75, petalSpeed: 95 };
/** "Einnicken": from 10 % HP no more attacks; eyes close and the HP drains over 15 s. */
const NOD = { at: 0.1, sec: 15 };

type SkyBoss = Boss & {
  eyes?: Phaser.GameObjects.Image[];
  channels?: Phaser.GameObjects.Image[];
};

// ------------------------------------------------------------------ geometry

function channel(b: Boss, n: number): Phaser.GameObjects.Image {
  const ch = (b as SkyBoss).channels ?? [];
  return ch[n % CHANNELS.n] ?? b.body;
}

/** Eye 0 (left) or 1 (right). */
function eye(b: Boss, i: number): Phaser.GameObjects.Image {
  return (b as SkyBoss).eyes?.[i % 2] ?? b.body;
}

function far(b: Boss, from: { x: number; y: number }): boolean {
  return Phaser.Math.Distance.BetweenPoints(from, b.player) >= LIMITS.MIN_FIRE_DISTANCE;
}

// ------------------------------------------------------------------ art

/**
 * One frame of the static face: 2×1 px grains of dusk and velvet with sparse smoke and lilac
 * specks, faint scan lines, a darker rim and a slow rolling band that sits a little lower in each
 * frame. Low contrast on purpose: it boils (4 fps) but never flickers.
 */
function paintStatic(ctx: CanvasRenderingContext2D, frame: number, ox: number): void {
  const rnd = artRng(9001 + frame * 7919);
  const band = 30 + frame * 26; // rolling band centre (y)
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x += 2) {
      const nx = (x + 1 - CX) / FACE.rx;
      const ny = (y + 0.5 - CY) / FACE.ry;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d > 1) continue;
      let col: number;
      if (d > 1 - 1.4 / FACE.ry) col = P.ink;
      else if (d > 1 - 2.6 / FACE.ry && nx + ny < -0.3) col = P.smoke; // a soft rim light, upper left
      else {
        const n = rnd();
        const lift = Math.abs(y - band) < 7 ? 0.06 : 0;
        const dark = d > 0.82 || y % 3 === 0 ? 0.12 : 0;
        if (n < 0.5 + dark - lift) col = P.duskPlum;
        else if (n < 0.86 - lift * 0.5) col = P.velvet;
        else if (n < 0.975) col = P.smoke;
        else col = P.staticLilac;
      }
      ctx.fillStyle = hex(col);
      ctx.fillRect(ox + x, y, 2, 1);
    }
  }
  // a small, sleepy, slightly open mouth (on every frame, so it never boils away)
  const mx = ox + CX + MOUTH.dx;
  const my = CY + MOUTH.dy;
  ctx.fillStyle = hex(P.ink);
  ctx.fillRect(mx - 4, my - 2, 8, 1);
  ctx.fillRect(mx - 5, my - 1, 10, 3);
  ctx.fillRect(mx - 4, my + 2, 8, 1);
  ctx.fillStyle = hex(P.duskPlum);
  ctx.fillRect(mx - 3, my, 6, 1);
}

/**
 * One frame of an eye at closure `c` (0.5 = half closed … 1 = closed): cream white, a big dusk
 * pupil with a glint, and a heavy velvet lid with an ink lash line that droops in the middle.
 */
function paintEye(ctx: CanvasRenderingContext2D, c: number, ox: number): void {
  const ex = EYE.w / 2;
  const ey = EYE.h / 2;
  const top = ey - EYE.ry;
  const bottom = ey + EYE.ry;
  for (let y = 0; y < EYE.h; y++) {
    for (let x = 0; x < EYE.w; x++) {
      const dx = (x + 0.5 - ex) / EYE.rx;
      const dy = (y + 0.5 - ey) / EYE.ry;
      const d = dx * dx + dy * dy;
      if (d > 1) continue;
      const edgeX = (x + 0.5 - ex) / (EYE.rx - 1.2);
      const edgeY = (y + 0.5 - ey) / (EYE.ry - 1.2);
      const edge = edgeX * edgeX + edgeY * edgeY > 1;
      const lid = Math.min(bottom - 2, top + c * (bottom - top) + 2 * (1 - dx * dx));
      let col: number;
      if (edge) col = P.ink;
      else if (y + 0.5 < lid - 1) col = y + 0.5 < lid - 4 ? P.velvet : P.duskPlum;
      else if (y + 0.5 < lid + 1) col = P.ink; // lash line, 2 px
      else {
        const px = x + 0.5 - ex;
        const py = y + 0.5 - (ey + 2);
        const pd = Math.hypot(px, py);
        if (pd < 3.2) col = P.ink;
        else if (pd < 7) col = P.duskPlum;
        else col = P.cream;
        if (x === Math.round(ex - 3) && y === Math.round(ey - 1)) col = P.cream; // glint
      }
      ctx.fillStyle = hex(col);
      ctx.fillRect(ox + x, y, 1, 1);
    }
  }
  // three heavy lashes once the eye is nearly shut
  if (c > 0.9) {
    ctx.fillStyle = hex(P.ink);
    for (const lx of [-9, 0, 9]) ctx.fillRect(ox + ex + lx, bottom - 1, 1, 2);
  }
}

/**
 * The calm face: the static has cleared into a face of stars — a dark disc ringed by tiny gold
 * and white points, two closed eyes and a smile drawn in star dots. Gold belongs to stars and
 * constellations, and this is about to become one.
 */
function paintStarFace(ctx: CanvasRenderingContext2D): void {
  const rnd = artRng(4242);
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const nx = (x + 0.5 - CX) / FACE.rx;
      const ny = (y + 0.5 - CY) / FACE.ry;
      const d = nx * nx + ny * ny;
      if (d > 1) continue;
      ctx.fillStyle = hex(d > 0.94 ? P.duskPlum : P.ink);
      ctx.fillRect(x, y, 1, 1);
      if (d < 0.85 && rnd() < 0.012) {
        ctx.fillStyle = hex(P.starWhite);
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x, y, 1, 1);
        ctx.globalAlpha = 1;
      }
    }
  }
  const dot = (x: number, y: number, big: boolean) => {
    ctx.fillStyle = hex(big ? P.starWhite : P.starGold);
    ctx.fillRect(Math.round(x), Math.round(y), big ? 2 : 1, big ? 2 : 1);
  };
  for (let a = 0; a < 360; a += 9) dot(CX + Math.cos(a * D2R) * (FACE.rx - 4), CY + Math.sin(a * D2R) * (FACE.ry - 4), a % 45 === 0);
  // closed eyes: dotted U arcs; a small smile
  for (const side of [-1, 1]) {
    for (let a = 20; a <= 160; a += 20) dot(CX + side * EYE.dx + Math.cos(a * D2R) * 12, CY + EYE.dy + Math.sin(a * D2R) * 6, a === 80 || a === 100);
  }
  for (let a = 40; a <= 140; a += 25) dot(CX + Math.cos(a * D2R) * 9, CY + MOUTH.dy - 4 + Math.sin(a * D2R) * 5, false);
}

function makeSkyTextures(scene: Phaser.Scene): void {
  framedTexture(scene, 'boss_sky', TW, TH, 3, paintStatic);
  scribbleOverlay(scene, 'boss_sky_scribble', TW, TH, 977, 1.1);
  framedTexture(scene, 'boss_sky_eye', EYE.w, EYE.h, EYE.frames, (ctx, f, ox) => paintEye(ctx, 0.5 + (0.5 * f) / (EYE.frames - 1), ox));
  canvasTexture(scene, 'boss_sky_calm', TW, TH, paintStarFace);
  // a channel point: a little TV dial (ink ring, smoke face, lilac hub, an ink pointer)
  canvasTexture(scene, 'boss_sky_channel', 12, 12, (ctx) => {
    pixelCircle(ctx, 6, 6, 5, hex(P.ink));
    pixelCircle(ctx, 6, 6, 4, hex(P.smoke));
    pixelCircle(ctx, 6, 6, 2, hex(P.staticLilac));
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(6, 1, 1, 4);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(4, 4, 1, 1);
  });
  // a constellation star for the calm sequence (gold belongs to stars and constellations)
  canvasTexture(scene, 'boss_sky_star', 7, 7, (ctx) => {
    ctx.fillStyle = hex(P.starGold);
    ctx.fillRect(3, 0, 1, 7);
    ctx.fillRect(0, 3, 7, 1);
    ctx.fillRect(2, 2, 3, 3);
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(3, 3, 1, 1);
  });
}

// ------------------------------------------------------------------ patterns

/** P1: the channels take turns every 0.5 s: glow ≥ 0.8 s (cozy ×1.5), then an aimed pair of petals ±6°. */
function fourChannels(b: Boss) {
  return cascade(
    FOUR.every,
    b.leadSec(),
    (n) => {
      b.glow(channel(b, n), LIMITS.BOSS_TELEGRAPH_MS, 0.8);
      if (n % CHANNELS.n === 0) audio.sfx('telegraph');
    },
    (n) => {
      const ch = channel(b, n);
      if (far(b, ch)) b.fan(ch, 2, FOUR.pairDeg, FOUR.pairSpeed, 'petal');
    },
  );
}

/** P1: every 3 s the face glows and breathes out a slow ring of 12 with an aimed gap of 3. */
function* staticRing(b: Boss) {
  yield FOUR.ringLead;
  yield* b.telegraph(b.body, LIMITS.BOSS_TELEGRAPH_MS, 2.2);
  b.ring(b.body, FOUR.ringN, FOUR.ringSpeed, 'orb', FOUR.ringGap);
  yield FOUR.ringEvery - FOUR.ringLead - b.leadSec();
}

/**
 * P2 "Weißes Rauschen": 4 s of a three-armed spiral from the face (the ship starts halfway between
 * two arms; the turn alternates each cycle), then 2 s of "breath": a slow ring of 20 with an aimed
 * gap of 5. Every cycle lasts exactly 6 s.
 */
function* whiteNoise(b: Boss) {
  const m = b.mem;
  m.spin = m.spin === 1 ? -1 : 1;
  yield* b.telegraph(b.body, LIMITS.BOSS_TELEGRAPH_MS, 2.2);
  let a = b.aim() + Math.PI / WHITE.arms;
  const steps = Math.round(WHITE.spiralSec / WHITE.stepSec);
  for (let i = 0; i < steps; i++) {
    b.bullets.spiral(b.x, b.y + 4, WHITE.arms, a, WHITE.speed, 'orb');
    a += m.spin * WHITE.stepDeg * D2R;
    yield WHITE.stepSec;
  }
  yield WHITE.spiralSec - steps * WHITE.stepSec;
  yield* b.telegraph(b.body, LIMITS.BOSS_TELEGRAPH_MS, 2.6);
  b.ring(b.body, WHITE.breathN, WHITE.breathSpeed, 'orb', WHITE.breathGap);
  yield WHITE.rest;
}

/** P3: an eye glows until its fan, `lead` script seconds later. */
function warnEye(b: Boss, i: number, lead: number): void {
  b.glow(eye(b, i), LIMITS.BOSS_TELEGRAPH_MS, 1.3, lead);
  audio.sfx('telegraph');
}

/** P3: the mouth glows until its petal, `lead` script seconds later. */
function warnMouth(b: Boss, lead: number): void {
  b.glow(b.at(MOUTH.dx, MOUTH.dy), LIMITS.BOSS_TELEGRAPH_MS, 0.8, lead);
}

/** P3: a 7-fan from eye i, aimed half a step beside you, so the ship sits in a gap of the fan. */
function fanFromEye(b: Boss, i: number): void {
  const e = eye(b, i);
  if (!far(b, e)) return;
  const step = (2 * HOUR.fanDeg) / (HOUR.fanN - 1);
  b.fan(e, HOUR.fanN, HOUR.fanDeg, HOUR.fanSpeed, 'orb', b.aim(e) + (i === 0 ? 1 : -1) * (step / 2) * D2R);
}

function petal(b: Boss): void {
  const from = b.at(MOUTH.dx, MOUTH.dy);
  if (far(b, from)) b.shoot(from, b.aim(from), HOUR.petalSpeed, 'petal');
}

/**
 * P3 "Die letzte Stunde": the pattern rides a fixed 0.75 s game beat (80 BPM; the game never reads
 * the audio clock). Beat 1: a fan from the left eye, beat 2: a petal, beat 3: a fan from the right
 * eye, beat 4: a petal. Every telegraph starts 0.8 s before its beat, so they overlap the bar.
 */
function* lastHour(b: Boss) {
  const B = HOUR.beat;
  // the warning lead (≥ 0.8 s real time, cozy ×1.5) stays below two beats, so telegraphs overlap the bar
  const lead = Math.max(B + 0.05, b.leadSec());
  const gapToWarn = 2 * B - lead; // from a beat to the next telegraph
  const warnToBeat = lead - B; // from that telegraph to the next beat
  warnEye(b, 0, lead);
  yield B;
  warnMouth(b, lead);
  yield warnToBeat;
  for (;;) {
    fanFromEye(b, 0); // beat 1
    yield gapToWarn;
    warnEye(b, 1, lead);
    yield warnToBeat;
    petal(b); // beat 2
    yield gapToWarn;
    warnMouth(b, lead);
    yield warnToBeat;
    fanFromEye(b, 1); // beat 3
    yield gapToWarn;
    warnEye(b, 0, lead);
    yield warnToBeat;
    petal(b); // beat 4
    yield gapToWarn;
    warnMouth(b, lead);
    yield warnToBeat;
  }
}

// ------------------------------------------------------------------ boss

/**
 * B2 finale "Der schlaflose Himmel / The Sleepless Sky" (DESIGN.md §8): a round face of TV static
 * (3 noise frames at 4 fps) with huge, half-closed eyes; four channel points circle it at 20°/s on
 * radius 90 (emitters only). 14500 HP: ≈ 162 effective DPS × 80 s for the first 90 %, the last 10 %
 * drain away while it nods off. Drowsy only after 150 s.
 *  P1 "Vier Kanäle": each channel point an aimed petal pair ±6° (85 px/s) every 2 s, the four 0.5 s
 *      apart; a ring of 12 orbs (60 px/s) with an aimed 3-gap every 3 s. Peak ≈ 42.
 *  P2 "Weißes Rauschen" (< 66 %): a 4 s three-armed spiral (every 0.35 s, +11°, 60 px/s), then a 2 s
 *      breath: a ring of 20 (55 px/s) with an aimed 5-gap. Peak ≈ 50.
 *  P3 "Die letzte Stunde" (< 33 %): on a 0.75 s beat, 7-fans ±36° (orb, 75) from alternating eyes
 *      and aimed petals (95). The constellations earned this run help (src/game/Finale.ts) and the
 *      sky starts to turn toward dawn. Peak ≈ 36.
 *  "Einnicken" (from 10 %): every bullet turns to stardust, no more attacks; the eyes close over 15 s
 *      while its HP drains (hits ring bells and speed it up to ×2), the dawn progression plays.
 * Calmed, the static clears into a face of stars, which becomes the constellation "The Sleeper".
 */
export const SLEEPLESS_SKY: BossDef = {
  id: 'sleepless_sky',
  name: { de: 'Der schlaflose Himmel', en: 'The Sleepless Sky' },
  mid: false,
  hp: 14500,
  texture: 'boss_sky',
  scribble: 'boss_sky_scribble',
  radius: 56,
  home: HOME,
  constellation: 'sleeper',
  drowsyAfter: TUNING.boss.drowsyAfterFinaleSec,
  makeTextures: makeSkyTextures,
  setup(b) {
    const k = b as SkyBoss;
    const s = b.scene;
    b.body.setFrame(0);
    k.eyes = [-1, 1].map((side) => b.part(s.add.image(b.x + side * EYE.dx, b.y + EYE.dy, 'boss_sky_eye', 0).setDepth(DEPTH.BOSS + 1).setFlipX(side > 0)));
    k.channels = Array.from({ length: CHANNELS.n }, () => b.part(s.add.image(b.x, b.y, 'boss_sky_channel').setDepth(DEPTH.BOSS + 1)));
    Object.assign(b.mem, { bob: 0, boil: 0, frame: 0, orbit: -Math.PI / 4, chanA: 1, drainHp0: 0, eyeF: 0, spin: 1 });
  },
  animate(b, dt) {
    const k = b as SkyBoss;
    const m = b.mem;
    const rm = reducedMotion();
    // ---- the finale's nodding off: from 10 % on it never attacks again (Boss drain mode)
    if (b.phase === 2 && !b.draining && !b.calmed && b.hpFrac <= NOD.at) {
      m.drainHp0 = Math.max(1, b.hp);
      b.startDrain(NOD.sec);
    }
    const nod = b.calmed ? 1 : b.draining ? Phaser.Math.Clamp(1 - b.hp / m.drainHp0, 0, 1) : 0;
    // ---- a slow float (±3 px at 0.2 Hz) once it has arrived
    if (b.phase >= 0 && !b.calmed) {
      m.bob += dt * (1 - 0.6 * nod);
      b.body.y = HOME.y + (rm ? 0 : Math.sin(m.bob * TAU * 0.2) * 3);
    }
    // ---- the static boils at 4 fps and slows as it falls asleep (frozen with reduced motion / boil off)
    if (!rm && settings.get('boil') && !b.calmed) {
      m.boil += dt * 4 * (1 - 0.75 * nod);
      const f = Math.floor(m.boil) % 3;
      if (f !== m.frame) {
        m.frame = f;
        b.body.setFrame(f);
      }
    }
    // ---- eyes: half closed while it fights, closing over the 15 s of nodding off
    const ef = Math.round(nod * (EYE.frames - 1));
    k.eyes?.forEach((e, i) => {
      e.setPosition(b.x + (i === 0 ? -1 : 1) * EYE.dx, b.y + EYE.dy);
      if (ef !== m.eyeF) e.setFrame(ef);
    });
    m.eyeF = ef;
    // ---- channel points: circle at 20°/s; they switch off when it nods off
    if (b.phase >= 0 && !b.calmed) m.orbit += CHANNELS.dps * D2R * dt * b.rate;
    if (b.draining) m.chanA = Math.max(0, m.chanA - dt / 3);
    k.channels?.forEach((c, i) => {
      const a = m.orbit + (i * TAU) / CHANNELS.n;
      c.setPosition(b.x + Math.cos(a) * CHANNELS.r, b.y + Math.sin(a) * CHANNELS.r).setRotation(a + Math.PI / 2);
      if (!b.calmed) c.setAlpha(m.chanA * b.body.alpha);
    });
  },
  phases: [{ threads: [fourChannels, staticRing] }, { threads: [whiteNoise] }, { threads: [lastHour] }],
  onCalm(b) {
    const k = b as SkyBoss;
    const s = b.scene;
    const rm = reducedMotion();
    audio.sfx('yawn');
    // the static clears into a face of stars …
    const face = b.part(s.add.image(b.x, b.y, 'boss_sky_calm').setDepth(DEPTH.BOSS + 1).setAlpha(0));
    const noisy = [b.body, ...(k.eyes ?? [])];
    const fadeNow = [...(k.channels ?? []), ...(b.overlay ? [b.overlay] : [])];
    // … which becomes the constellation "The Sleeper" and rises
    const cons = CONSTELLATIONS.sleeper;
    const sc = 1.3;
    const pts = cons.nodes.map(([nx, ny]) => ({ x: b.x + (nx - 50) * sc, y: b.y + (ny - 52) * sc }));
    const threads = b.part(s.add.graphics().setDepth(DEPTH.BOSS + 3).setAlpha(0));
    threads.lineStyle(1, P.starGold, 0.5);
    for (const [i, j] of cons.edges) threads.lineBetween(pts[i].x, pts[i].y, pts[j].x, pts[j].y);
    const stars = pts.map((p) => b.part(s.add.image(p.x, p.y, 'boss_sky_star').setDepth(DEPTH.BOSS + 4).setAlpha(0)));
    const sky = [threads, ...stars];
    if (rm) {
      s.tweens.add({ targets: fadeNow, alpha: 0, duration: 300 });
      s.tweens.add({ targets: noisy, alpha: 0, duration: 600, delay: 600 });
      s.tweens.add({ targets: face, alpha: 1, duration: 600, delay: 600 });
      s.tweens.add({ targets: [...sky], alpha: 1, duration: 600, delay: 2600 });
      s.tweens.add({ targets: face, alpha: 0, duration: 600, delay: 3200 });
      s.tweens.add({ targets: sky, alpha: 0, duration: 600, delay: 6000 });
      return 7;
    }
    s.tweens.add({ targets: fadeNow, alpha: 0, duration: 1200, ease: 'Sine.easeOut' });
    // a long yawn
    s.tweens.add({ targets: [b.body, face, ...(k.eyes ?? [])], scaleY: 0.94, duration: 700, yoyo: true, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: noisy, alpha: 0, duration: 1800, delay: 400, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: face, alpha: 1, duration: 1800, delay: 400, ease: 'Sine.easeInOut' });
    // the face draws in toward its stars, the stars light one by one
    s.tweens.add({ targets: face, scale: 0.55, alpha: 0, duration: 1600, delay: 3000, ease: 'Sine.easeIn' });
    stars.forEach((st, i) => s.tweens.add({ targets: st, alpha: 1, duration: 500, delay: 2600 + i * 130 }));
    s.tweens.add({ targets: threads, alpha: 1, duration: 800, delay: 3300 });
    s.tweens.add({ targets: sky, y: '-=80', duration: 2400, delay: 4500, ease: 'Sine.easeIn' });
    s.tweens.add({ targets: sky, alpha: 0, duration: 1400, delay: 5500, ease: 'Sine.easeIn' });
    return 7;
  },
};
