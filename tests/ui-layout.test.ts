import { describe, expect, it } from 'vitest';
import { flankLayout, stackCenters, xpBarStart } from '../src/ui/layout';
import { STRINGS } from '../src/data/strings';
import { REACH_UNLOCKS } from '../src/core/save';
import title from '../src/scenes/TitleScene.ts?raw';

describe('HUD message stack (ux-hud-msg-overlap)', () => {
  it('stacks each message below the full height of the one before', () => {
    // two wrapped two-line messages (48 px each) never share a line
    const ys = stackCenters([48, 48], 248, 6);
    expect(ys).toEqual([272, 326]);
    expect(ys[1] - 24).toBeGreaterThanOrEqual(ys[0] + 24);
  });

  it('closes up after the first message leaves', () => {
    expect(stackCenters([24], 248, 6)).toEqual([260]);
    expect(stackCenters([24, 48, 24], 248, 6)).toEqual([260, 302, 344]);
  });
});

describe('tea-break card around its title (ux-softer-title-icons)', () => {
  const opts = { min: 100, pad: 16, margin: 20, minW: 260, maxW: 344 };

  it('keeps the usual 260 px card and ±100 icons for short titles', () => {
    expect(flankLayout(110, opts)).toEqual({ off: 100, width: 260 });
  });

  it('pushes the icons clear of a long title and widens the card around them', () => {
    // "Eine sanftere Nacht?" is about 261 px wide in the 24 px heading face
    const { off, width } = flankLayout(261, opts);
    expect(off - 261 / 2).toBeGreaterThanOrEqual(16);
    expect(width).toBeGreaterThanOrEqual(off * 2 + 2 * 12);
    expect(width).toBeLessThanOrEqual(344);
  });
});

describe('HUD XP bar (ux-lv-xp-overlap)', () => {
  it('starts after the measured LV label', () => {
    expect(xpBarStart(60 + 43, 96)).toBe(109); // "LV 1"
    expect(xpBarStart(60 + 55, 96)).toBe(121); // "LV 12"
    expect(xpBarStart(80, 96)).toBe(96);
  });
});

describe('UI strings added by the review fixes', () => {
  it('exist in German and English', () => {
    for (const k of ['tap_continue', 'mail_reroll_pad', 'mixtape_pick'] as const) {
      expect(STRINGS.de[k].length, k).toBeGreaterThan(0);
      expect(STRINGS.en[k].length, k).toBeGreaterThan(0);
    }
    expect(STRINGS.de.mail_reroll_pad).toContain('[Y]');
    expect(STRINGS.en.mail_reroll_pad).toContain('[Y]');
  });

  it('call the access tab by its DESIGN §11 name', () => {
    expect(STRINGS.de.tab_access).toBe('Barrierefreiheit');
  });
});

describe('reach unlocks with a title-screen consumer (fidelity-9, fidelity-10, tech-2)', () => {
  it('reads the Reach 3 mixtape start and the Reach 4 midnight mix', () => {
    expect(REACH_UNLOCKS[3]).toContain('mixtape_start');
    expect(REACH_UNLOCKS[4]).toContain('midnight_mix');
    expect(title).toMatch(/save\.has\('mixtape_start'\)/);
    expect(title).toMatch(/save\.has\('midnight_mix'\)/);
    expect(title).toContain("'menu_midnight'");
  });
});
