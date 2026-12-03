import { describe, expect, it } from 'vitest';
import { PixelBuf, bandColors, capLightness, fbm, hslLightness, paintBands, paintNebula } from '../src/gfx/sky/paint';
import { PALETTE } from '../src/theme/theme';
import { SKY } from '../src/gfx/sky/layers';

describe('sky paint helpers', () => {
  it('caps lightness at 30 % and keeps dark colours untouched', () => {
    for (const c of Object.values(PALETTE)) {
      const capped = capLightness(c, 0.3);
      expect(hslLightness(capped)).toBeLessThanOrEqual(0.3 + 1e-9);
      if (hslLightness(c) <= 0.3) expect(capped).toBe(c);
    }
  });
  it('stage sky tokens stay within the background lightness cap', () => {
    const stops = [PALETTE.duskPlum, PALETTE.midnight, PALETTE.bgA2Top, PALETTE.bgA2Bottom, PALETTE.bgB1Top, PALETTE.bgB1Bottom, PALETTE.bgB1Nebula, PALETTE.bgB2Top, PALETTE.ink];
    for (const c of stops) expect(hslLightness(c)).toBeLessThanOrEqual(SKY.MAX_LIGHTNESS);
    for (const c of bandColors([PALETTE.bgB1Top, PALETTE.bgB1Bottom], 8)) expect(hslLightness(c)).toBeLessThanOrEqual(SKY.MAX_LIGHTNESS);
  });
  it('band gradient uses exactly the band colours, top band first', () => {
    const cols = bandColors([0x2b2150, 0x161433], 8);
    expect(cols.length).toBe(8);
    expect(cols[0]).toBe(0x2b2150);
    expect(cols[7]).toBe(0x161433);
    const d = new Uint8ClampedArray(4 * 640 * 4);
    paintBands(d, 4, 640, cols);
    const set = new Set(cols);
    for (let i = 0; i < d.length; i += 4) expect(set.has((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])).toBe(true);
    expect((d[0] << 16) | (d[1] << 8) | d[2]).toBe(cols[0]);
    const last = d.length - 4;
    expect((d[last] << 16) | (d[last + 1] << 8) | d[last + 2]).toBe(cols[7]);
  });
  it('fbm tiles seamlessly over the nebula period', () => {
    for (let x = 0; x < 360; x += 17) {
      expect(Math.abs(fbm(x, 0, 160, 1280, 5) - fbm(x, 1280, 160, 1280, 5))).toBeLessThan(1e-9);
    }
  });
  it('nebula covers a calm 30-70 % of the tile', () => {
    const w = 360, h = 1280;
    const d = new Uint8ClampedArray(w * h * 4);
    paintNebula(d, w, h, PALETTE.velvet, 1234);
    let cov = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) cov++;
    const frac = cov / (w * h);
    expect(frac).toBeGreaterThan(0.3);
    expect(frac).toBeLessThan(0.7);
  });
  it('PixelBuf composites source-over', () => {
    const b = new PixelBuf(1, 1);
    b.set(0, 0, 0xff0000);
    b.set(0, 0, 0x0000ff, 0.5);
    expect([b.data[0], b.data[2], b.data[3]]).toEqual([128, 128, 255]);
    b.set(5, 5, 0xffffff); // out of range: ignored
  });
  it('FX and layer limits match the calm rules', () => {
    expect(SKY.FX.maxAlpha).toBeLessThanOrEqual(0.15);
    expect(SKY.FX.maxSpeed).toBeLessThanOrEqual(60);
    for (const l of [SKY.L2, SKY.L3, SKY.L4, SKY.L5]) expect(l.speed).toBeLessThanOrEqual(40);
    expect(SKY.DAWN_MIN_S).toBeGreaterThanOrEqual(3);
  });
});
