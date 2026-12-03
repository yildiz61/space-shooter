import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../../config';
import { PALETTE, hex } from '../../theme/theme';
import { artRng, canvasTexture } from '../pixelart';
import { PixelBuf, bayer } from './paint';
import { SKY, type SkyCtx, type SkyFeature } from './layers';

/**
 * B1 "Milchstraße / Milky Way" (DESIGN.md §10): the galaxy is a swirl of milk foam (`cream` at 12 %)
 * turning 1°/s, slightly tilted like a disc seen at an angle. Far below, the rim of a giant cup
 * crosses the horizon, a latte ring on its dark surface, and steam rises from it at 20 px/s.
 */

const FOAM = { size: 340, alpha: 0.12, degPerS: 1, tilt: 0.7, x: GAME_W / 2, y: 236 };
const CUP = { h: 112 };
const STEAM = { count: 4, rise: 20, life: 9, alpha: 0.12, w: 18, h: 60 };

export function ensureMilkTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('sky_steam_1')) return;
  bakeFoam(scene);
  bakeCup(scene);
  for (let i = 0; i < 2; i++) bakeSteam(scene, i);
}

/** Two-armed swirl of foam bubbles over a soft milky band, with a creamy core (latte art as a galaxy). */
function bakeFoam(scene: Phaser.Scene): void {
  const S = FOAM.size;
  const c = S / 2;
  const rnd = artRng(0xf0a3);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  canvasTexture(scene, 'sky_foam', S, S, (ctx) => {
    const cream = hex(PALETTE.cream);
    ctx.fillStyle = cream;
    ctx.strokeStyle = cream;
    // milky band under each arm
    for (let arm = 0; arm < 2; arm++) {
      for (let i = 0; i < 260; i++) {
        const s = i / 260;
        const th = arm * Math.PI + s * Math.PI * 2.5;
        const r = 12 + s * 150;
        ctx.globalAlpha = 0.07 * (1 - s * s);
        ctx.beginPath();
        ctx.arc(c + Math.cos(th) * r, c + Math.sin(th) * r, 5 + s * 13, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // foam bubbles clustered along the arms: rings of mixed sizes, a few filled specks
    ctx.lineWidth = 1;
    for (let arm = 0; arm < 2; arm++) {
      for (let i = 0; i < 520; i++) {
        const s = Math.pow(rnd(), 0.85);
        const th = arm * Math.PI + s * Math.PI * 2.5 + gauss() * 0.08;
        const r = 12 + s * 150 + gauss() * (4 + 14 * s);
        const x = c + Math.cos(th) * r;
        const y = c + Math.sin(th) * r;
        const fade = 1 - Math.pow(s, 3);
        const br = 0.8 + rnd() * (2.6 - s);
        ctx.globalAlpha = (0.45 + rnd() * 0.5) * fade;
        ctx.beginPath();
        ctx.arc(x, y, br, 0, Math.PI * 2);
        if (br < 1.3) ctx.fill();
        else ctx.stroke();
      }
    }
    // stray microfoam between the arms
    for (let i = 0; i < 240; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 158;
      ctx.globalAlpha = 0.2 + rnd() * 0.35;
      ctx.fillRect(Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r), 1, 1);
    }
    // creamy core
    const g = ctx.createRadialGradient(c, c, 0, c, c, 34);
    g.addColorStop(0, 'rgba(251,240,218,0.85)');
    g.addColorStop(0.5, 'rgba(251,240,218,0.35)');
    g.addColorStop(1, 'rgba(251,240,218,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.fillRect(c - 34, c - 34, 68, 68);
  });
  scene.textures.get('sky_foam').setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * The far rim of a giant cup across the bottom of the screen: a `smoke` rim, the lit inner wall
 * dithering into shadow, then the dark surface with a ring of latte foam along the wall.
 */
function bakeCup(scene: Phaser.Scene): void {
  const P = PALETTE;
  const W = GAME_W;
  const H = CUP.h;
  const cx = W / 2;
  // three nested ellipses (texture coords, centres below the texture): rim, inner lip, liquid surface
  const RIM = { rx: 262, ry: 128, cy: 172 };
  const LIP = { rx: 255, ry: 122, cy: 172 };
  const BREW = { rx: 249, ry: 114, cy: 186 };
  const ell = (x: number, y: number, e: { rx: number; ry: number; cy: number }) => ((x + 0.5 - cx) / e.rx) ** 2 + ((y + 0.5 - e.cy) / e.ry) ** 2;
  const buf = new PixelBuf(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (ell(x, y, RIM) > 1) continue;
      const inner = ell(x, y, LIP);
      if (inner > 1) {
        buf.set(x, y, P.smoke);
        // the lip catches a little light along its top edge
        if (ell(x, y - 1, RIM) > 1) buf.set(x, y, P.cream, 0.4);
        continue;
      }
      const brew = ell(x, y, BREW);
      if (brew > 1) {
        // inner wall: lit at the lip, falling into shadow toward the surface
        const d = Math.min(1, (1 - inner) / 0.3);
        buf.set(x, y, d < 0.45 || (d < 0.8 && bayer(x, y) > (d - 0.45) / 0.35) ? P.velvet : P.duskPlum);
        continue;
      }
      // surface: dark brew with a dithered latte ring right along the wall
      const depth = 1 - brew;
      buf.set(x, y, P.midnight);
      if (depth < 0.09 && bayer(x, y) > depth / 0.09 - 0.15) buf.set(x, y, P.cream, 0.5);
    }
  }
  canvasTexture(scene, 'sky_cup', W, H, (ctx) => {
    ctx.putImageData(new ImageData(buf.data, W, H), 0, 0);
    // a few bubbles floating in the latte ring
    const rnd = artRng(0xc0f);
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = hex(P.cream);
    for (let i = 0; i < 14; i++) {
      const x = 20 + rnd() * (W - 40);
      const yTop = BREW.cy - BREW.ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / BREW.rx) ** 2));
      ctx.beginPath();
      ctx.arc(Math.round(x) + 0.5, Math.round(yTop + 4 + rnd() * 6) + 0.5, 1 + Math.floor(rnd() * 2), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

/** A thin wavy wisp of steam, dithered so it fades at both ends. */
function bakeSteam(scene: Phaser.Scene, i: number): void {
  const { w, h } = STEAM;
  const ph = i * 2.1;
  canvasTexture(scene, `sky_steam_${i}`, w, h, (ctx) => {
    ctx.fillStyle = hex(PALETTE.cream);
    for (let y = 0; y < h; y++) {
      const s = y / (h - 1);
      const x = Math.round(w / 2 + 4 * Math.sin(s * Math.PI * 1.8 + ph) * (0.4 + 0.6 * (1 - s)));
      const a = Math.pow(Math.sin(Math.PI * s), 1.2);
      for (let k = -1; k <= 2; k++) {
        const core = k === 0 || k === 1;
        if ((core ? a : a * 0.45) > bayer(x + k, y)) ctx.fillRect(x + k, y, 1, 1);
      }
    }
  });
}

interface Wisp {
  img: Phaser.GameObjects.Image;
  t: number;
  x: number;
  phase: number;
}

export class MilkyWay implements SkyFeature {
  private galaxy: Phaser.GameObjects.Container;
  private foam: Phaser.GameObjects.Image;
  private cup: Phaser.GameObjects.Image;
  private wisps: Wisp[] = [];
  private rnd: () => number;
  private visible = true;

  constructor(scene: Phaser.Scene, seed: number) {
    ensureMilkTextures(scene);
    this.rnd = artRng(seed);
    // the foam turns inside a squashed container, so it spins in its own (tilted) plane
    this.foam = scene.add.image(0, 0, 'sky_foam').setAlpha(FOAM.alpha).setAngle(this.rnd() * 360);
    this.galaxy = scene.add.container(FOAM.x, FOAM.y, [this.foam]).setScale(1, FOAM.tilt).setAngle(-14).setDepth(SKY.L3.depth + 0.5).setScrollFactor(0);
    this.cup = scene.add.image(0, GAME_H, 'sky_cup').setOrigin(0, 1).setDepth(SKY.L5.depth).setAlpha(SKY.L5.alpha).setScrollFactor(0);
    for (let i = 0; i < STEAM.count; i++) {
      const img = scene.add.image(0, 0, `sky_steam_${i % 2}`).setDepth(SKY.FX.depth).setScrollFactor(0).setAlpha(0);
      // staggered so one wisp rises every life/count seconds
      this.wisps.push({ img, t: (i / STEAM.count) * STEAM.life, x: this.wispX(), phase: this.rnd() * Math.PI * 2 });
    }
  }

  private wispX(): number {
    return 40 + this.rnd() * (GAME_W - 80);
  }

  update(dt: number, ctx: SkyCtx): void {
    const rmK = ctx.rm ? SKY.RM_PARALLAX : 1;
    // spiral arms trail the turn (counter-clockwise on screen)
    this.foam.angle -= FOAM.degPerS * rmK * dt;

    const showFx = !ctx.rm && this.visible;
    for (const w of this.wisps) {
      w.img.setVisible(showFx);
      if (!showFx) continue;
      w.t += dt;
      if (w.t >= STEAM.life) {
        w.t -= STEAM.life;
        w.x = this.wispX();
        w.img.setFlipX(this.rnd() < 0.5);
      }
      const k = w.t / STEAM.life;
      const y = GAME_H - 34 - STEAM.rise * w.t;
      w.img.setPosition(Math.round(w.x + 3 * Math.sin(ctx.time * 0.5 + w.phase)), Math.round(y));
      w.img.alpha = Math.min(SKY.FX.maxAlpha, STEAM.alpha * Math.sin(Math.PI * k));
    }
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.galaxy.setVisible(v);
    this.cup.setVisible(v);
    for (const w of this.wisps) w.img.setVisible(v);
  }
}
