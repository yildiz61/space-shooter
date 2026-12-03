import type Phaser from 'phaser';
import { canvasTexture } from './pixelart';
import { PALETTE, hex } from '../theme/theme';

/**
 * The radio hut of STARHUSH FM on its pebble moon (title screen, sign-off): a lit window, an
 * antenna mast and the "ON AIR" lamp (separate texture so it can go dark at sign-off).
 * 1 art pixel = 1 game pixel.
 */
export function generateHutTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('hut')) return;
  const P = PALETTE;
  canvasTexture(scene, 'hut', 160, 112, (ctx) => {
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
    // warm window with cross
    px(64, 58, 12, 9, P.lampAmber);
    px(65, 59, 10, 7, P.cream, 0.35);
    px(69, 58, 1, 9, P.duskPlum);
    px(64, 62, 12, 1, P.duskPlum);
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
  });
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

/** Places the hut (with lamp + window glow) centred at x, with the moon's bottom edge at `bottom`. */
export function placeHut(scene: Phaser.Scene, x: number, bottom: number, depth = 5): { lamp: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; hut: Phaser.GameObjects.Image } {
  generateHutTextures(scene);
  const hut = scene.add.image(x, bottom, 'hut').setOrigin(0.5, 1).setDepth(depth);
  const left = x - 80;
  const top = bottom - 112;
  const glow = scene.add.image(left + 70, top + 62, 'window_glow').setDepth(depth + 1).setBlendMode('ADD');
  const lamp = scene.add.image(left + 78, top + 40, 'onair').setDepth(depth + 1);
  return { lamp, glow, hut };
}
