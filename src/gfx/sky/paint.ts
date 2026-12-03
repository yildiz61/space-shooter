/**
 * Pure pixel helpers for the night sky (no Phaser imports, so they stay unit-testable):
 * colour math with the §2 lightness cap, the 4×4 Bayer matrix for ordered dithering, banded
 * gradients and seamless (vertically periodic) value-noise fBm for the nebula tile.
 */

export type RGB = [number, number, number];

/** 4×4 Bayer matrix (row-major). Ordered dithering gives the "printed lofi" look instead of airbrush. */
export const BAYER4: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Dither threshold in (0, 1) for pixel (x, y). */
export function bayer(x: number, y: number): number {
  return (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

export const toRgb = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

export const fromRgb = (rgb: RGB): number => {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (ch(rgb[0]) << 16) | (ch(rgb[1]) << 8) | ch(rgb[2]);
};

/** Linear RGB mix of two 0xRRGGBB colours. */
export function mix(a: number, b: number, t: number): number {
  const p = toRgb(a);
  const q = toRgb(b);
  return fromRgb([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
}

/**
 * A tiny RGBA software canvas for per-pixel art. Writing a typed array and uploading it once with
 * putImageData is far cheaper on phones than tens of thousands of 1×1 fillRect calls.
 */
export class PixelBuf {
  readonly data: Uint8ClampedArray<ArrayBuffer>;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  /** Paints colour `c` at alpha `a` over pixel (x, y) (source-over). Out-of-range pixels are ignored. */
  set(x: number, y: number, c: number, a = 1): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const d = this.data;
    const o = (y * this.w + x) * 4;
    const da = d[o + 3] / 255;
    const oa = a + da * (1 - a);
    const k = da * (1 - a);
    d[o] = (((c >> 16) & 255) * a + d[o] * k) / oa;
    d[o + 1] = (((c >> 8) & 255) * a + d[o + 1] * k) / oa;
    d[o + 2] = ((c & 255) * a + d[o + 2] * k) / oa;
    d[o + 3] = oa * 255;
  }
}

/** HSL lightness (0..1) of a 0xRRGGBB colour. */
export function hslLightness(c: number): number {
  const [r, g, b] = toRgb(c);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255;
}

/**
 * Darkens a colour (all channels scaled, so the hue stays) until its HSL lightness is ≤ `max`.
 * Backgrounds stay at ≤ 30 % lightness (DESIGN.md §2 colour law 3, §11); only the dawn is exempt.
 */
export function capLightness(c: number, max: number): number {
  const l = hslLightness(c);
  if (l <= max) return c;
  const k = max / l;
  const [r, g, b] = toRgb(c);
  // floor (not round) so the result can never land a rounding step above the cap
  return (Math.floor(r * k) << 16) | (Math.floor(g * k) << 8) | Math.floor(b * k);
}

/** `n` colours evenly interpolated through `stops` (top → bottom). */
export function bandColors(stops: readonly number[], n: number): number[] {
  if (stops.length === 1) return Array.from({ length: n }, () => stops[0]);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / Math.max(1, n - 1)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(t));
    out.push(mix(stops[k], stops[k + 1], t - k));
  }
  return out;
}

/**
 * Paints a vertical gradient of discrete bands into RGBA pixels (w × h). Each band keeps a solid
 * core; neighbouring bands meet in an ordered-dither seam (`seam` = fraction of the band spacing),
 * so the sky reads as a handful of printed colour bands.
 */
export function paintBands(data: Uint8ClampedArray, w: number, h: number, colors: readonly number[], seam = 0.5): void {
  const n = colors.length;
  const rgb = colors.map(toRgb);
  const lo = (1 - seam) / 2;
  for (let y = 0; y < h; y++) {
    const t = ((y + 0.5) / h) * n - 0.5;
    const i = Math.max(0, Math.min(n - 1, Math.floor(t)));
    const j = Math.min(n - 1, i + 1);
    const f = t < 0 ? 0 : t - i;
    const g = Math.max(0, Math.min(1, (f - lo) / seam));
    for (let x = 0; x < w; x++) {
      const c = g > bayer(x, y) ? rgb[j] : rgb[i];
      const o = (y * w + x) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
}

// ------------------------------------------------------------------ value noise

/** Hashed lattice value in [0, 1). */
function lattice(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise whose lattice wraps every `periodY` cells vertically (seamless vertical tiling). */
export function valueNoise(x: number, y: number, periodY: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const y0 = ((iy % periodY) + periodY) % periodY;
  const y1 = (y0 + 1) % periodY;
  const a = lattice(ix, y0, seed);
  const b = lattice(ix + 1, y0, seed);
  const c = lattice(ix, y1, seed);
  const d = lattice(ix + 1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Fractal value noise (fBm) in [0, 1]. `cell` is the base lattice size in px; `periodPx` must be a
 * multiple of `cell` (each octave halves the cell), which makes the result tile seamlessly in y.
 */
export function fbm(x: number, y: number, cell: number, periodPx: number, seed: number, octaves = 4): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let c = cell;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x / c, y / c, Math.max(1, Math.round(periodPx / c)), seed + o * 1013);
    norm += amp;
    amp *= 0.5;
    c /= 2;
  }
  return sum / norm;
}

/**
 * Paints the L3 nebula (DESIGN.md §2: value-noise fBm, 4 octaves, 4×4 Bayer dither) into RGBA
 * pixels. Density is quantised into 3 alpha steps with ordered dither between them; the tile is
 * seamless vertically. Noise is sampled on a 4 px grid and interpolated (cheap enough for phones).
 */
export function paintNebula(data: Uint8ClampedArray, w: number, h: number, color: number, seed: number): void {
  const G = 4;
  const gw = Math.ceil(w / G) + 2;
  const gh = Math.ceil(h / G) + 1;
  const grid = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const px = gx * G;
      const py = gy * G;
      // light domain warp → wispy, drifting shapes rather than round blobs
      const wx = (fbm(px, py, 160, h, seed + 77, 2) - 0.5) * 70;
      const wy = (fbm(px, py, 160, h, seed + 91, 2) - 0.5) * 50;
      grid[gy * gw + gx] = fbm(px + wx, py + wy, 160, h, seed, 4);
    }
  }
  const [r, g, b] = toRgb(color);
  const LO = 0.42;
  const HI = 0.68;
  const STEPS = 3;
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / G);
    const fy = (y - gy * G) / G;
    const gy1 = gy + 1 < gh ? gy + 1 : gy;
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x / G);
      const fx = (x - gx * G) / G;
      const i00 = grid[gy * gw + gx];
      const i10 = grid[gy * gw + gx + 1];
      const i01 = grid[gy1 * gw + gx];
      const i11 = grid[gy1 * gw + gx + 1];
      const d = (i00 + (i10 - i00) * fx) * (1 - fy) + (i01 + (i11 - i01) * fx) * fy;
      const q = Math.max(0, Math.min(1, (d - LO) / (HI - LO))) * STEPS;
      const level = Math.min(STEPS, Math.floor(q + bayer(x, y)));
      const o = (y * w + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = level === 0 ? 0 : Math.round((level / STEPS) * 255);
    }
  }
}
