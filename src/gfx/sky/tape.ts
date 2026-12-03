import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../../config';
import { PALETTE, hex } from '../../theme/theme';
import { artRng, canvasTexture, framedTexture } from '../pixelart';
import { SKY, type SkyCtx, type SkyFeature } from './layers';

/**
 * A2 "Bandnebel / Tape Nebula" (DESIGN.md §10): two giant open reels turn on the horizon at 2°/s,
 * loose tape ribbons drift past like kelp (a twisting wave travelling along them, animated on twos),
 * and a soft drizzle falls in slow showers (FX layer: 55 px/s, ≤ 12 % alpha).
 */

const REEL_R = 118;
const REEL_DEG_PER_S = 2;
const RIBBON_FRAMES = 16;
const RIBBON_W = 40;
const RIBBONS = [
  { key: 'sky_ribbon_0', len: 168, seed: 21 },
  { key: 'sky_ribbon_1', len: 224, seed: 34 },
] as const;
const DRIZZLE = { w: 180, h: 320, streaks: 34, vy: 55, vx: -8, alphaHi: 0.12, alphaLo: 0.04, showerS: 24 };

export function ensureTapeTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('sky_drizzle')) return;
  bakeReel(scene);
  for (const r of RIBBONS) bakeRibbon(scene, r.key, r.len, r.seed);
  bakeDrizzle(scene);
}

/** Front view of an open-reel spool: flange with three windows, the wound tape pack behind, a keyed hub. */
function bakeReel(scene: Phaser.Scene): void {
  const P = PALETTE;
  const S = REEL_R * 2 + 4;
  const c = S / 2;
  const disc = (ctx: CanvasRenderingContext2D, r: number) => {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
  };
  // the front flange is cut on its own canvas first, so the windows only remove flange
  const flange = document.createElement('canvas');
  flange.width = S;
  flange.height = S;
  const f = flange.getContext('2d');
  if (!f) return;
  f.fillStyle = hex(P.smoke);
  disc(f, REEL_R);
  f.fill();
  f.strokeStyle = hex(P.velvet);
  f.lineWidth = 2;
  disc(f, REEL_R - 5);
  f.stroke();
  f.globalCompositeOperation = 'destination-out';
  f.lineJoin = 'round';
  f.lineWidth = 10;
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    const half = 0.62;
    f.beginPath();
    f.arc(c, c, REEL_R - 18, a - half, a + half);
    f.arc(c, c, 40, a + half - 0.12, a - half + 0.12, true);
    f.closePath();
    f.fill();
    f.stroke();
  }
  f.globalCompositeOperation = 'source-over';

  canvasTexture(scene, 'sky_reel', S, S, (ctx) => {
    // wound tape pack (seen through the windows), with faint winding rings
    ctx.fillStyle = hex(P.velvet);
    disc(ctx, 86);
    ctx.fill();
    ctx.lineWidth = 1;
    for (let r = 46; r < 86; r += 7) {
      ctx.strokeStyle = hex(P.duskPlum);
      ctx.globalAlpha = 0.7;
      disc(ctx, r);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = hex(P.smoke);
    disc(ctx, 86);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.drawImage(flange, 0, 0);
    // hub: ring, bore with three drive keys, three rivets
    ctx.fillStyle = hex(P.smoke);
    disc(ctx, 30);
    ctx.fill();
    ctx.strokeStyle = hex(P.velvet);
    ctx.lineWidth = 2;
    disc(ctx, 24);
    ctx.stroke();
    ctx.globalCompositeOperation = 'destination-out';
    disc(ctx, 12);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = hex(P.smoke);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + Math.PI / 3;
      ctx.save();
      ctx.translate(c + Math.cos(a) * 10, c + Math.sin(a) * 10);
      ctx.rotate(a);
      ctx.fillRect(-3, -2, 5, 4);
      ctx.restore();
      ctx.fillStyle = hex(P.velvet);
      ctx.beginPath();
      ctx.arc(c + Math.cos(a + Math.PI / 3) * 19, c + Math.sin(a + Math.PI / 3) * 19, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hex(P.smoke);
    }
  });
  // turning sprites look best with smooth sampling (nearest-neighbour would crawl along the edges)
  scene.textures.get('sky_reel').setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * A loose ribbon of tape: a wave travels along it while it slowly twists, showing its shiny side
 * (`smoke`), its dull back (`velvet`) or its edge. 16 frames make one seamless loop.
 */
function bakeRibbon(scene: Phaser.Scene, key: string, len: number, seed: number): void {
  const P = PALETTE;
  const rnd = artRng(seed);
  const waves = 1.1 + rnd() * 0.4;
  const twists = 0.8 + rnd() * 0.5;
  const t0 = rnd() * Math.PI * 2;
  framedTexture(scene, key, RIBBON_W, len, RIBBON_FRAMES, (ctx, frame, ox) => {
    const ph = (frame / RIBBON_FRAMES) * Math.PI * 2;
    let prev = -1;
    for (let y = 2; y < len - 2; y++) {
      const s = y / len;
      // free upper end sways more, like kelp swaying from its holdfast
      const amp = 3 + 9 * (1 - s);
      const cx = RIBBON_W / 2 + amp * Math.sin(Math.PI * 2 * waves * s - ph);
      const tw = Math.cos(Math.PI * 2 * twists * s - ph + t0);
      const hw = 2.2 * Math.abs(tw);
      let l = Math.round(cx - hw);
      let r = Math.round(cx + hw);
      if (prev >= 0) {
        // keep the strip continuous where the wave leans hard
        l = Math.min(l, prev);
        r = Math.max(r, prev);
      }
      prev = Math.round(cx);
      const edgeOn = hw < 0.7;
      ctx.globalAlpha = edgeOn ? 0.75 : 1;
      ctx.fillStyle = hex(edgeOn ? P.smoke : tw > 0 ? P.smoke : P.velvet);
      ctx.fillRect(ox + l, y, Math.max(1, r - l + (edgeOn ? 0 : 1)), 1);
    }
    ctx.globalAlpha = 1;
  });
}

/** Drizzle tile: thin slanted streaks (slant matches their drift), brightest at the falling tip. */
function bakeDrizzle(scene: Phaser.Scene): void {
  const { w, h, streaks, vx, vy } = DRIZZLE;
  const rnd = artRng(0xd21);
  const slant = vx / vy;
  canvasTexture(scene, 'sky_drizzle', w, h, (ctx) => {
    ctx.fillStyle = hex(PALETTE.cream);
    for (let i = 0; i < streaks; i++) {
      const x0 = rnd() * w;
      const y0 = Math.floor(rnd() * h);
      const len = 5 + Math.floor(rnd() * 6);
      for (let k = 0; k < len; k++) {
        ctx.globalAlpha = 0.35 + 0.65 * (k / (len - 1));
        const x = Math.round(x0 + slant * k + w) % w;
        ctx.fillRect(x, (y0 + k) % h, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  });
}

interface Ribbon {
  img: Phaser.GameObjects.Image;
  active: boolean;
  x: number;
  y: number;
  phase: number;
}

export class TapeNebula implements SkyFeature {
  private reels: Phaser.GameObjects.Image[] = [];
  private ribbons: Ribbon[] = [];
  private drizzle: Phaser.GameObjects.TileSprite;
  private rnd: () => number;
  private spawnIn = 5;
  private side = 0;
  private drift = { x: 0, y: 0 };
  private visible = true;

  constructor(scene: Phaser.Scene, seed: number) {
    ensureTapeTextures(scene);
    this.rnd = artRng(seed);
    // two reels rising over the horizon like slow, giant suns; both turn the same way, like a playing tape
    const spots: [number, number, number][] = [
      [62, GAME_H + 2, 1],
      [GAME_W - 58, GAME_H + 16, 0.88],
    ];
    for (const [x, y, s] of spots) {
      this.reels.push(
        scene.add.image(x, y, 'sky_reel').setScale(s).setAngle(this.rnd() * 120).setDepth(SKY.L5.depth - 0.1).setAlpha(SKY.L5.alpha).setScrollFactor(0),
      );
    }
    for (let i = 0; i < SKY.L5.maxObjects; i++) {
      const img = scene.add.image(0, 0, RIBBONS[0].key, 0).setDepth(SKY.L5.depth).setAlpha(SKY.L5.alpha).setScrollFactor(0).setVisible(false);
      this.ribbons.push({ img, active: false, x: 0, y: 0, phase: 0 });
    }
    this.spawn(this.ribbons[0], 250);
    this.drizzle = scene.add
      .tileSprite(0, 0, GAME_W, GAME_H, 'sky_drizzle')
      .setOrigin(0)
      .setDepth(SKY.FX.depth)
      .setScrollFactor(0)
      .setAlpha(DRIZZLE.alphaLo);
  }

  private spawn(r: Ribbon, y?: number): void {
    const def = RIBBONS[Math.floor(this.rnd() * RIBBONS.length)];
    r.img.setTexture(def.key, 0).setFlipX(this.rnd() < 0.5);
    this.side = 1 - this.side;
    r.x = this.side === 0 ? 40 + this.rnd() * 110 : GAME_W - 40 - this.rnd() * 110;
    r.y = y ?? -def.len / 2;
    r.phase = this.rnd() * Math.PI * 2;
    r.active = true;
    r.img.setVisible(this.visible);
  }

  update(dt: number, ctx: SkyCtx): void {
    const rmK = ctx.rm ? SKY.RM_PARALLAX : 1;
    for (const reel of this.reels) reel.angle += REEL_DEG_PER_S * rmK * dt;

    const frame = ctx.rm ? 0 : Math.floor(ctx.time * SKY.DECO_FPS) % RIBBON_FRAMES;
    let active = 0;
    for (const r of this.ribbons) {
      if (!r.active) continue;
      r.y += SKY.L5.speed * rmK * dt;
      if (r.y - r.img.height / 2 > GAME_H) {
        r.active = false;
        r.img.setVisible(false);
        continue;
      }
      active++;
      const sway = ctx.rm ? 0 : 6 * Math.sin(ctx.time * 0.35 + r.phase);
      r.img.setPosition(Math.round(r.x + sway), Math.round(r.y));
      r.img.setFrame(frame);
    }
    this.spawnIn -= dt * rmK;
    if (this.spawnIn <= 0 && active < SKY.L5.maxObjects) {
      const free = this.ribbons.find((r) => !r.active);
      if (free) this.spawn(free);
      this.spawnIn = 8 + this.rnd() * 6;
    }

    // FX drizzle: gone under reduced motion; otherwise slow showers that come and go
    const showFx = !ctx.rm && this.visible;
    this.drizzle.setVisible(showFx);
    if (showFx) {
      this.drift.y += DRIZZLE.vy * dt;
      this.drift.x += DRIZZLE.vx * dt;
      this.drizzle.tilePositionY = -Math.round(this.drift.y);
      this.drizzle.tilePositionX = -Math.round(this.drift.x);
      const shower = 0.5 - 0.5 * Math.cos((ctx.time * Math.PI * 2) / DRIZZLE.showerS);
      this.drizzle.alpha = Math.min(SKY.FX.maxAlpha, DRIZZLE.alphaLo + (DRIZZLE.alphaHi - DRIZZLE.alphaLo) * shower);
    }
  }

  setVisible(v: boolean): void {
    this.visible = v;
    for (const reel of this.reels) reel.setVisible(v);
    for (const r of this.ribbons) r.img.setVisible(v && r.active);
    this.drizzle.setVisible(v);
  }
}
