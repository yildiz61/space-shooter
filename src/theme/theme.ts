import type Phaser from 'phaser';

/**
 * Palette "Midnight Cassette" (DESIGN.md §2, §14). Every color in the game comes from here.
 * Color laws: rose hurts (enemy bullets only) · gold is a star (star pickups + constellations only) ·
 * amber/cream belong to the player · peach is a gift (mixtapes, badges, tea, postcards).
 */
export const PALETTE = {
  ink: 0x0d0b1e,
  midnight: 0x161433,
  duskPlum: 0x2b2150,
  velvet: 0x43306b,
  smoke: 0x7c6e9e,
  staticLilac: 0xb7a3e0,
  roseStatic: 0xf27ba0,
  telegraphCoral: 0xff8f7a,
  lampAmber: 0xf6b26b,
  cream: 0xfbf0da,
  seaGlass: 0x86d1be,
  deepTeal: 0x2f6f7a,
  starGold: 0xffe29a,
  starWhite: 0xfffbf0,
  peach: 0xf7a886,
  sage: 0xa9c98a,
  // stage-only tokens (sky L0 / haze L3)
  bgA2Top: 0x1f3550,
  bgA2Bottom: 0x121c2e,
  bgB1Top: 0x3a2638,
  bgB1Bottom: 0x1a1222,
  bgB1Nebula: 0x5a3a4e,
  bgB2Top: 0x241a40,
  dawnTop: 0xf7a886,
  // accessibility alternative for enemy bullets
  bulletAltSky: 0x8fc8ff,
} as const;

export type PaletteToken = keyof typeof PALETTE;

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export const FONTS = {
  /** Logo, stage cards, boss names, postcard titles (700). */
  display: '"Pixelify Sans", monospace',
  /** Menus, perks, liner notes, HUD numbers, clock. */
  body: '"VT323", monospace',
  /** Letters on badges, "ENCORE!". */
  arcade: '"Press Start 2P", monospace',
  /** Labels ("LV", tabs). */
  label: '"Silkscreen", monospace',
} as const;

export const THEME = {
  css: {
    text: hex(PALETTE.cream),
    textDim: 'rgba(251,240,218,0.7)',
    textSelected: hex(PALETTE.seaGlass),
    textDisabled: hex(PALETTE.smoke),
    accent: hex(PALETTE.peach),
    gold: hex(PALETTE.starGold),
    shadow: hex(PALETTE.ink),
  },
  fontSize: {
    title: 32,
    heading: 24,
    menu: 24,
    body: 16,
    small: 16,
  },
  cursorTexture: 'ui_cursor',
} as const;

export type TextKind = 'title' | 'heading' | 'menu' | 'body' | 'small' | 'hud' | 'label' | 'arcade';

/** Shared text styles. Text renders at 3x so it stays crisp at non-integer canvas scales; 1px ink shadow. */
export function textStyle(kind: TextKind, extra: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}): Phaser.Types.GameObjects.Text.TextStyle {
  const shadow = { offsetX: 1, offsetY: 1, color: THEME.css.shadow, blur: 0, fill: true, stroke: false };
  const base: Record<TextKind, Phaser.Types.GameObjects.Text.TextStyle> = {
    title: { fontFamily: FONTS.display, fontStyle: '700', fontSize: '32px', color: THEME.css.text },
    heading: { fontFamily: FONTS.display, fontStyle: '700', fontSize: '24px', color: THEME.css.text },
    menu: { fontFamily: FONTS.body, fontSize: '24px', color: THEME.css.text },
    body: { fontFamily: FONTS.body, fontSize: '16px', color: THEME.css.text },
    small: { fontFamily: FONTS.body, fontSize: '16px', color: THEME.css.textDim },
    hud: { fontFamily: FONTS.body, fontSize: '16px', color: THEME.css.text },
    label: { fontFamily: FONTS.label, fontSize: '16px', color: THEME.css.text },
    arcade: { fontFamily: FONTS.arcade, fontSize: '8px', color: THEME.css.text },
  };
  const style: Phaser.Types.GameObjects.Text.TextStyle = { resolution: 3, shadow, ...base[kind], ...extra };
  if (typeof extra.fontSize === 'number') style.fontSize = `${extra.fontSize}px`;
  return style;
}
