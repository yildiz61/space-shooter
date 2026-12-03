import type Phaser from 'phaser';
import { canvasTexture } from './pixelart';
import { PALETTE, hex } from '../theme/theme';

/** The hut's window pane in the 'hut' texture (x, y, w, h). */
const WINDOW = { x: 64, y: 58, w: 12, h: 9 } as const;

/**
 * The radio hut of STARHUSH FM on its pebble moon (title screen, sign-off): a lit window, an
 * antenna mast and the "ON AIR" lamp (separate texture so it can go dark at sign-off).
 * 'hut' has the window lit; 'hut_unlit' has a dark pane, and 'hut_window' is the lit pane on its
 * own, so the window light can go out at sign-off (§1). 1 art pixel = 1 game pixel.
 */
export function generateHutTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('hut')) return;
  canvasTexture(scene, 'hut', 160, 112, (ctx) => drawHut(ctx, true));
  canvasTexture(scene, 'hut_unlit', 160, 112, (ctx) => drawHut(ctx, false));
  canvasTexture(scene, 'hut_window', WINDOW.w, WINDOW.h, (ctx) => drawWindow(ctx, 0, 0, true));
  drawLamps(scene);
}

const P = PALETTE;

/** Window with its cross: warm amber when lit, a dark pane with a faint glint when the light is out. */
function drawWindow(ctx: CanvasRenderingContext2D, x: number, y: number, lit: boolean): void {
  const px = (dx: number, dy: number, w: number, h: number, c: number, a = 1) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = hex(c);
    ctx.fillRect(x + dx, y + dy, w, h);
    ctx.globalAlpha = 1;
  };
  if (lit) {
    px(0, 0, WINDOW.w, WINDOW.h, P.lampAmber);
    px(1, 1, WINDOW.w - 2, WINDOW.h - 2, P.cream, 0.35);
  } else {
    px(0, 0, WINDOW.w, WINDOW.h, P.midnight);
    px(1, 1, 2, 1, P.velvet);
  }
  px(5, 0, 1, WINDOW.h, P.duskPlum);
  px(0, 4, WINDOW.w, 1, P.duskPlum);
}

function drawHut(ctx: CanvasRenderingContext2D, lit: boolean): void {
  const px = (x: number, y: number, w: number, h: number, c: number, a = 1) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = hex(c);
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  };
  // pebble moon: flattened ellipse with 2-tone dither shading
  const cx = 80;
  const cy = 112;
  for (let y = 70; y < 112; y++) {
    const dy = (y - cy) / 42;
    const half = Math.floor(78 * Math.sqrt(Math.max(0, 1 - dy * dy)));
    for (let x = cx - half; x < cx + half; x++) {
      const edge = x - (cx - half) < 2 || cx + half - x <= 2 || y < 72;
      const shade = (x - cx) / 78 + (y - 70) / 60;
      let c: number = P.velvet;
      if (edge) c = P.smoke;
      else if (shade > 0.55 && (x + y) % 2 === 0) c = P.duskPlum;
      else if (shade > 0.85) c = P.duskPlum;
      px(x, y, 1, 1, c);
    }
  }
  // a few craters
  for (const [x, y, r] of [
    [46, 92, 4],
    [108, 98, 3],
    [70, 104, 2],
  ] as const) {
    px(x - r, y, r * 2, 1, P.duskPlum);
    px(x - r + 1, y + 1, r * 2 - 2, 1, P.smoke, 0.5);
  }
  // hut body
  px(58, 52, 40, 20, P.duskPlum);
  px(58, 52, 40, 1, P.smoke);
  px(58, 52, 1, 20, P.smoke);
  // planks
  for (let y = 56; y < 72; y += 4) px(59, y, 39, 1, P.midnight, 0.6);
  // roof
  for (let i = 0; i < 9; i++) px(54 + i, 52 - i, 48 - i * 2, 1, i === 0 ? P.smoke : P.velvet);
  px(54, 52, 48, 1, P.smoke);
  // window with cross (warm when lit)
  drawWindow(ctx, WINDOW.x, WINDOW.y, lit);
  // door
  px(84, 60, 8, 12, P.midnight);
  px(90, 66, 1, 1, P.lampAmber);
  // mast (lattice)
  const mx = 112;
  for (let y = 8; y < 74; y++) {
    px(mx, y, 1, 1, P.smoke);
    px(mx + 4, y, 1, 1, P.smoke);
    if (y % 6 === 0) for (let k = 0; k < 5; k++) px(mx + k, y - (k % 2), 1, 1, P.smoke, 0.8);
  }
  px(mx - 2, 74, 9, 1, P.smoke);
  // antenna dish + wire to the hut
  px(mx + 2, 2, 1, 6, P.staticLilac);
  px(mx - 1, 8, 7, 1, P.staticLilac);
  for (let x = 98; x < mx; x++) px(x, 54 + Math.round(((x - 98) * (x - 98)) / 40) - 6, 1, 1, P.smoke, 0.7);
  // chimney
  px(66, 38, 5, 8, P.duskPlum);
  px(66, 38, 5, 1, P.smoke);
}

function drawLamps(scene: Phaser.Scene): void {
  // ON AIR lamp: a little amber box with a bulb (16×8)
  canvasTexture(scene, 'onair', 16, 8, (ctx) => {
    ctx.fillStyle = hex(P.midnight);
    ctx.fillRect(0, 0, 16, 8);
    ctx.fillStyle = hex(P.lampAmber);
    ctx.fillRect(1, 1, 14, 6);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(3, 3, 2, 2);
    ctx.fillRect(7, 3, 2, 2);
    ctx.fillRect(11, 3, 2, 2);
  });
  canvasTexture(scene, 'onair_off', 16, 8, (ctx) => {
    ctx.fillStyle = hex(P.midnight);
    ctx.fillRect(0, 0, 16, 8);
    ctx.fillStyle = hex(P.duskPlum);
    ctx.fillRect(1, 1, 14, 6);
  });
  // window light cone (soft, added on top with ADD blend)
  canvasTexture(scene, 'window_glow', 48, 32, (ctx) => {
    const g = ctx.createRadialGradient(24, 16, 0, 24, 16, 24);
    g.addColorStop(0, 'rgba(246,178,107,0.55)');
    g.addColorStop(1, 'rgba(246,178,107,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 48, 32);
  });
}

/**
 * Places the hut (with lamp + window light) centred at x, with the moon's bottom edge at `bottom`.
 * `glow` is the whole window light: the lit pane plus its soft ADD cone over an unlit hut, so fading
 * `glow` out leaves the window dark (sign-off, §1).
 */
export function placeHut(scene: Phaser.Scene, x: number, bottom: number, depth = 5): { lamp: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Container; hut: Phaser.GameObjects.Image } {
  generateHutTextures(scene);
  const hut = scene.add.image(x, bottom, 'hut_unlit').setOrigin(0.5, 1).setDepth(depth);
  const left = x - 80;
  const top = bottom - 112;
  const pane = scene.add.image(left + WINDOW.x, top + WINDOW.y, 'hut_window').setOrigin(0);
  const cone = scene.add.image(left + 70, top + 62, 'window_glow').setBlendMode('ADD');
  const glow = scene.add.container(0, 0, [pane, cone]).setDepth(depth + 1);
  const lamp = scene.add.image(left + 78, top + 40, 'onair').setDepth(depth + 1);
  return { lamp, glow, hut };
}
