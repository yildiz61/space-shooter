import type Phaser from 'phaser';

/**
 * Design tokens. PLACEHOLDER values — replaced by the final palette/typography from DESIGN.md.
 * Every color in the game must come from here (no ad-hoc hex values in gameplay code).
 */
export const PALETTE = {
  night: 0x1a1530,
  ink: 0x0b0614,
  cream: 0xfff3d6,
  peach: 0xffb38a,
  rose: 0xf28fad,
  lilac: 0xb4a0e5,
  teal: 0x7fd8c8,
  gold: 0xffd56b,
  dusk: 0x3b2d5c,
  plum: 0x5a3d7a,
} as const;

export type PaletteToken = keyof typeof PALETTE;

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export const FONTS = {
  display: '"Press Start 2P", monospace',
  body: '"VT323", monospace',
  ui: '"Silkscreen", monospace',
} as const;

export const THEME = {
  css: {
    text: hex(PALETTE.cream),
    textSelected: hex(PALETTE.gold),
    textDisabled: hex(PALETTE.dusk),
    textDim: hex(PALETTE.lilac),
    accent: hex(PALETTE.peach),
  },
  fontSize: {
    title: 24,
    heading: 16,
    menu: 16,
    body: 16,
    small: 8,
  },
  cursorTexture: 'ui_cursor',
} as const;

type TextKind = 'title' | 'heading' | 'menu' | 'body' | 'small' | 'hud';

/** Shared text styles. Text renders at 2x resolution so it stays crisp when the canvas is scaled. */
export function textStyle(kind: TextKind, extra: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}): Phaser.Types.GameObjects.Text.TextStyle {
  const base: Record<TextKind, Phaser.Types.GameObjects.Text.TextStyle> = {
    title: { fontFamily: FONTS.display, fontSize: `${THEME.fontSize.title}px`, color: THEME.css.text },
    heading: { fontFamily: FONTS.display, fontSize: `${THEME.fontSize.heading}px`, color: THEME.css.text },
    menu: { fontFamily: FONTS.ui, fontSize: `${THEME.fontSize.menu}px`, color: THEME.css.text },
    body: { fontFamily: FONTS.body, fontSize: `${THEME.fontSize.body}px`, color: THEME.css.text },
    small: { fontFamily: FONTS.display, fontSize: `${THEME.fontSize.small}px`, color: THEME.css.textDim },
    hud: { fontFamily: FONTS.ui, fontSize: '8px', color: THEME.css.text },
  };
  const style = { resolution: 3, ...base[kind], ...extra };
  if (typeof extra.fontSize === 'number') style.fontSize = `${extra.fontSize}px`;
  return style;
}
