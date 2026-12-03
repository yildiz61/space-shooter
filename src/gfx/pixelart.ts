import Phaser from 'phaser';

/**
 * Procedural art toolkit. All game art is generated at boot into CanvasTextures, so the game ships
 * without a single image file. Two styles are supported:
 *  - pixel sprites authored as string grids (one char = one pixel, mapped through a palette), and
 *  - soft canvas shapes (radial glows, blobs, rings) for light and atmosphere.
 */

export type PixelPalette = Record<string, string | number>;

const toCss = (c: string | number): string => (typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : c);

/**
 * Creates (or replaces) a texture from a string grid. '.' and ' ' are transparent.
 * `scale` draws each grid cell as scale×scale texels (keep 1 for true pixel art; the camera scales).
 * Rows may be ragged; the widest row defines the width. Optionally adds a 1px outline in `outline` color.
 */
export function pixelSprite(
  scene: Phaser.Scene,
  key: string,
  rows: readonly string[],
  palette: PixelPalette,
  opts: { scale?: number; outline?: string | number; mirror?: boolean } = {},
): void {
  const scale = opts.scale ?? 1;
  const grid = opts.mirror ? rows.map((r) => r + [...r].reverse().join('')) : rows.slice();
  const pad = opts.outline !== undefined ? 1 : 0;
  const w = Math.max(...grid.map((r) => r.length)) + pad * 2;
  const h = grid.length + pad * 2;
  const tex = replaceCanvas(scene, key, w * scale, h * scale);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;

  const filled = (x: number, y: number) => {
    const row = grid[y - pad];
    if (!row) return false;
    const ch = row[x - pad];
    return ch !== undefined && ch !== '.' && ch !== ' ';
  };

  if (opts.outline !== undefined) {
    ctx.fillStyle = toCss(opts.outline);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (filled(x, y)) continue;
        if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) {
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
  }
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const col = palette[ch];
      if (col === undefined) continue;
      ctx.fillStyle = toCss(col);
      ctx.fillRect((x + pad) * scale, (y + pad) * scale, scale, scale);
    }
  }
  tex.refresh();
}

/** Creates a canvas texture of the given size and lets `draw` paint on it with the full Canvas2D API. */
export function canvasTexture(
  scene: Pick<Phaser.Scene, 'textures'>,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  const tex = replaceCanvas(scene, key, w, h);
  const ctx = tex.getContext();
  draw(ctx, w, h);
  tex.refresh();
}

/**
 * Repaints an existing canvas texture in place, so sprites that use it (e.g. live bullets) keep a
 * valid Texture and show the new pixels at once. Falls back to `canvasTexture` when the texture is
 * missing or has another size. Never remove a texture that live game objects may still reference.
 */
export function redrawCanvas(
  scene: Pick<Phaser.Scene, 'textures'>,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  const tex = scene.textures.exists(key) ? scene.textures.get(key) : null;
  const cw = Math.max(1, Math.ceil(w));
  const ch = Math.max(1, Math.ceil(h));
  if (tex instanceof Phaser.Textures.CanvasTexture && tex.width === cw && tex.height === ch) {
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, cw, ch);
    draw(ctx, w, h);
    tex.refresh();
    return;
  }
  canvasTexture(scene, key, w, h, draw);
}

function replaceCanvas(scene: Pick<Phaser.Scene, 'textures'>, key: string, w: number, h: number): Phaser.Textures.CanvasTexture {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
  if (!tex) throw new Error(`could not create texture ${key}`);
  return tex;
}

/** Soft radial glow (white core fading to transparent `color`). Great with ADD blend. */
export function glowTexture(scene: Phaser.Scene, key: string, radius: number, color: string | number, core = 0.25): void {
  const size = radius * 2;
  canvasTexture(scene, key, size, size, (ctx) => {
    const g = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    const c = Phaser.Display.Color.ValueToColor(typeof color === 'number' ? color : Phaser.Display.Color.HexStringToColor(color).color);
    g.addColorStop(0, `rgba(${Math.min(255, c.red + 80)},${Math.min(255, c.green + 80)},${Math.min(255, c.blue + 80)},1)`);
    g.addColorStop(core, `rgba(${c.red},${c.green},${c.blue},0.65)`);
    g.addColorStop(1, `rgba(${c.red},${c.green},${c.blue},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
}

/** Classic n-pointed star polygon path. */
export function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, points: number, outer: number, inner: number, rot = -Math.PI / 2): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Pixel-crisp filled circle (no antialiasing) — for tiny round bullets that must read clearly. */
export function pixelCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y) + 0.35);
    ctx.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
  }
}

/**
 * Creates a horizontal strip texture with `frames` frames of frameW×frameH and registers numbered
 * frames 0..n-1 (usable by Sprites / animations). `draw` paints frame i with its origin at (ox, 0).
 */
export function framedTexture(
  scene: Phaser.Scene,
  key: string,
  frameW: number,
  frameH: number,
  frames: number,
  draw: (ctx: CanvasRenderingContext2D, frame: number, ox: number) => void,
): void {
  const tex = replaceCanvas(scene, key, frameW * frames, frameH);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < frames; i++) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(i * frameW, 0, frameW, frameH);
    ctx.clip();
    draw(ctx, i, i * frameW);
    ctx.restore();
    tex.add(i, 0, i * frameW, 0, frameW, frameH);
  }
  tex.refresh();
}

/** Deterministic tiny PRNG for art generation (independent of gameplay RNG). */
export function artRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}

/** Pixel line (Bresenham) — crisp 1px strokes for scribbles and constellation threads. */
export function pixelLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string): void {
  ctx.fillStyle = color;
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 2048; guard++) {
    ctx.fillRect(x, y, 1, 1);
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
