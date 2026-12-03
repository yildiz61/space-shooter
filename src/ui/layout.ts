/** Small pure layout rules shared by UI scenes (no Phaser: unit-tested in tests/ui-layout.test.ts). */

/**
 * Centre y of each block stacked top-down from `top`, each below the full height of the one before
 * (a wrapped two-line message takes two lines of room), `gap` px apart.
 */
export function stackCenters(heights: readonly number[], top: number, gap: number): number[] {
  const out: number[] = [];
  let y = top;
  for (const h of heights) {
    out.push(Math.round(y + h / 2));
    y += h + gap;
  }
  return out;
}

/**
 * Distance from the centre to the icons that flank a centred title: at least `min`, and always
 * `pad` px clear of the title's letters. The card around them is `margin` px wider on each side,
 * never narrower than `minW` nor wider than `maxW`.
 */
export function flankLayout(titleW: number, opts: { min: number; pad: number; margin: number; minW: number; maxW: number }): { off: number; width: number } {
  const off = Math.max(opts.min, Math.ceil(titleW / 2) + opts.pad);
  const width = Math.min(opts.maxW, Math.max(opts.minW, off * 2 + opts.margin * 2));
  return { off, width };
}

/** Left end of the HUD XP bar: after the measured "LV n" label (6 px gap), never left of `min`. */
export function xpBarStart(labelRight: number, min: number, gap = 6): number {
  return Math.max(min, Math.round(labelRight + gap));
}
