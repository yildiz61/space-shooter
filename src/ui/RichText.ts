import Phaser from 'phaser';
import { settings } from '../core/settings';
import { PALETTE } from '../theme/theme';

/**
 * Inline icons in UI text (DESIGN.md §3 "Sonderzeichen"): ♪ ▶ ◀ ★ → are missing from all four pixel
 * fonts, so strings embed them as `{icon:note}`, `{icon:play}` … and this module renders them as the
 * 12×12 `icon_*` textures from gfx/gameTextures.ts, inline with the surrounding text.
 *
 * `{icon:back}` is the mirrored play arrow (◀). Unknown icon names render as nothing, so a typo never
 * shows raw braces to the player.
 */
export type RichSegment = { kind: 'text'; text: string } | { kind: 'icon'; name: string };

const TOKEN = /\{icon:([a-z_]+)\}/g;

/** Splits a string into text runs and icon tokens (pure; unit-tested). */
export function parseRich(s: string): RichSegment[] {
  const out: RichSegment[] = [];
  let last = 0;
  for (const m of s.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ kind: 'text', text: s.slice(last, at) });
    out.push({ kind: 'icon', name: m[1] });
    last = at + m[0].length;
  }
  if (last < s.length) out.push({ kind: 'text', text: s.slice(last) });
  return out;
}

/** Removes icon tokens (and the space after them) for places that can only show plain text. */
export function stripIcons(s: string): string {
  return s.replace(/\{icon:[a-z_]+\} ?/g, '');
}

/** Icon name → texture key and mirroring. */
function iconTexture(name: string): { key: string; flip: boolean } {
  if (name === 'back') return { key: 'icon_play', flip: true };
  return { key: `icon_${name}`, flip: false };
}

/** One-colour glyph icons follow the text colour; picture icons (star, cup, cassette …) keep theirs. */
const GLYPHS = new Set(['note', 'play', 'back', 'pause', 'moon', 'hands', 'check', 'antenna']);

/**
 * Body text size honouring the "Großer Text" option (DESIGN.md §11: at least 24 px when on).
 * Sizes ≥ 24 stay as they are.
 */
export function uiPx(base: number): number {
  return settings.get('largeText') ? Math.max(24, base) : base;
}

/** CSS colour (#rrggbb or rgba()) → Phaser tint + alpha. */
function cssToTint(css: string | undefined): { tint: number; alpha: number } {
  if (!css) return { tint: PALETTE.cream, alpha: 1 };
  const hexM = /^#([0-9a-f]{6})$/i.exec(css);
  if (hexM) return { tint: parseInt(hexM[1], 16), alpha: 1 };
  const rgba = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i.exec(css);
  if (rgba) return { tint: (Number(rgba[1]) << 16) | (Number(rgba[2]) << 8) | Number(rgba[3]), alpha: rgba[4] !== undefined ? Number(rgba[4]) : 1 };
  return { tint: PALETTE.cream, alpha: 1 };
}

export interface RichTextOptions {
  /** Wrap lines at this width (words are kept whole; icons count as words). 0 = no wrapping. */
  wrapWidth?: number;
  /** Alignment of each line inside the block. */
  align?: 'left' | 'center' | 'right';
  /** Extra pixels between lines. */
  lineSpacing?: number;
}

type Item = { kind: 'text'; text: string; w: number } | { kind: 'icon'; name: string; w: number };

/**
 * A container of Text runs and icon Images laid out like one text object. Supports `\n`, optional
 * word wrapping and line alignment; positions are whole pixels (§3 "ganzzahlige Positionen").
 * Origin works like Text.setOrigin (applied by offsetting the children).
 */
export class RichText extends Phaser.GameObjects.Container {
  private style: Phaser.Types.GameObjects.Text.TextStyle;
  private opts: Required<RichTextOptions>;
  private source = '';
  private anchorX = 0;
  private anchorY = 0;
  private blockW = 0;
  private blockH = 0;
  private texts: Phaser.GameObjects.Text[] = [];
  private icons: { img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image; glyph: boolean }[] = [];

  constructor(scene: Phaser.Scene, x: number, y: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle, opts: RichTextOptions = {}) {
    super(scene, x, y);
    this.style = style;
    this.opts = { wrapWidth: 0, align: 'left', lineSpacing: 0, ...opts };
    scene.add.existing(this);
    this.setText(text);
  }

  /** Width / height of the laid-out block (like Text.width / height). */
  get textWidth(): number {
    return this.blockW;
  }

  get textHeight(): number {
    return this.blockH;
  }

  get text(): string {
    return this.source;
  }

  private get fontPx(): number {
    const fs = this.style.fontSize;
    return typeof fs === 'number' ? fs : parseInt(String(fs ?? '16'), 10) || 16;
  }

  /** Integer icon scale: 12 px icons next to 16–20 px text, doubled from 24 px on. */
  private get iconScale(): number {
    return this.fontPx >= 24 ? 2 : 1;
  }

  setText(text: string): this {
    if (text === this.source && this.texts.length + this.icons.length > 0) return this;
    this.source = text;
    this.layout();
    return this;
  }

  setOrigin(x: number, y: number = x): this {
    this.anchorX = x;
    this.anchorY = y;
    this.layout();
    return this;
  }

  /** Re-colours every text run and the glyph icons (CSS colour, like Text.setColor). */
  setColor(css: string): this {
    this.style = { ...this.style, color: css };
    for (const t of this.texts) t.setColor(css);
    const { tint, alpha } = cssToTint(css);
    for (const ic of this.icons) if (ic.glyph) ic.img.setTint(tint).setAlpha(alpha);
    return this;
  }

  /** Changes the font size (e.g. when "large text" is toggled) and lays the text out again. */
  setFontPx(px: number): this {
    if (this.fontPx === px) return this;
    this.style = { ...this.style, fontSize: `${px}px` };
    this.layout();
    return this;
  }

  setWrapWidth(w: number): this {
    this.opts.wrapWidth = w;
    this.layout();
    return this;
  }

  private clearChildren(): void {
    for (const t of this.texts) t.destroy();
    for (const ic of this.icons) {
      ic.img.destroy();
      ic.shadow.destroy();
    }
    this.texts = [];
    this.icons = [];
  }

  private layout(): void {
    this.clearChildren();
    const scene = this.scene;
    const measure = new Phaser.GameObjects.Text(scene, 0, 0, '', this.style);
    const textW = (s: string): number => (s ? measure.setText(s).width : 0);
    const lineH = Math.max(textW('Hg') > 0 ? measure.height : this.fontPx, 12 * this.iconScale);
    const iconW = 12 * this.iconScale;

    // tokenise into words / spaces / icons / line breaks
    const lines: Item[][] = [[]];
    const wrap = this.opts.wrapWidth;
    let x = 0;
    const push = (it: Item) => {
      const line = lines[lines.length - 1];
      const isSpace = it.kind === 'text' && /^\s+$/.test(it.text);
      if (wrap > 0 && x + it.w > wrap && line.length > 0 && !isSpace) {
        // trailing spaces never start or end a wrapped line
        while (line.length && line[line.length - 1].kind === 'text' && /^\s+$/.test((line[line.length - 1] as { text: string }).text)) line.pop();
        lines.push([]);
        x = 0;
      }
      const cur = lines[lines.length - 1];
      if (isSpace && cur.length === 0 && lines.length > 1) return;
      cur.push(it);
      x += it.w;
    };
    for (const seg of parseRich(this.source)) {
      if (seg.kind === 'icon') {
        push({ kind: 'icon', name: seg.name, w: iconW });
        continue;
      }
      const parts = seg.text.split('\n');
      parts.forEach((part, pi) => {
        if (pi > 0) {
          lines.push([]);
          x = 0;
        }
        for (const word of part.split(/(\s+)/)) if (word) push({ kind: 'text', text: word, w: textW(word) });
      });
    }
    measure.destroy();

    // merge consecutive text items, build objects
    const { tint, alpha } = cssToTint(typeof this.style.color === 'string' ? this.style.color : undefined);
    type Placed = { o: Phaser.GameObjects.Text | Phaser.GameObjects.Image; dx: number; dy: number };
    // icons sit a pixel (or two, when doubled) low so their 10 px of ink centre on the x-height
    const nudge = this.iconScale;
    const built: { objs: Placed[]; w: number }[] = [];
    for (const line of lines) {
      const objs: Placed[] = [];
      let lx = 0;
      let run = '';
      const flush = () => {
        if (!run) return;
        const t = new Phaser.GameObjects.Text(scene, 0, 0, run, this.style).setOrigin(0, 0.5);
        this.texts.push(t);
        objs.push({ o: t, dx: lx, dy: 0 });
        lx += t.width;
        run = '';
      };
      for (const it of line) {
        if (it.kind === 'text') {
          run += it.text;
          continue;
        }
        flush();
        const { key, flip } = iconTexture(it.name);
        if (scene.textures.exists(key)) {
          const glyph = GLYPHS.has(it.name);
          const s = this.iconScale;
          const shadow = new Phaser.GameObjects.Image(scene, 0, 0, key).setOrigin(0, 0.5).setScale(s).setFlipX(flip).setTint(PALETTE.ink).setTintMode(Phaser.TintModes.FILL);
          const img = new Phaser.GameObjects.Image(scene, 0, 0, key).setOrigin(0, 0.5).setScale(s).setFlipX(flip);
          if (glyph) img.setTint(tint).setAlpha(alpha);
          shadow.setAlpha(glyph ? alpha : 1);
          this.icons.push({ img, shadow, glyph });
          objs.push({ o: shadow, dx: lx + 1, dy: nudge + 1 }, { o: img, dx: lx, dy: nudge });
        }
        lx += iconW;
      }
      flush();
      built.push({ objs, w: lx });
    }
    this.blockW = Math.max(0, ...built.map((b) => b.w));
    this.blockH = built.length * lineH + (built.length - 1) * this.opts.lineSpacing;
    const ox = Math.round(-this.anchorX * this.blockW);
    const oy = Math.round(-this.anchorY * this.blockH);
    built.forEach((b, li) => {
      const ax = this.opts.align === 'center' ? (this.blockW - b.w) / 2 : this.opts.align === 'right' ? this.blockW - b.w : 0;
      const cy = oy + li * (lineH + this.opts.lineSpacing) + lineH / 2;
      for (const { o, dx, dy } of b.objs) {
        o.x = Math.round(ox + ax + dx);
        o.y = Math.round(cy) + dy;
        this.add(o);
      }
    });
    this.setSize(this.blockW, this.blockH);
  }
}

/** Convenience factory mirroring `scene.add.text`. */
export function addRichText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  style: Phaser.Types.GameObjects.Text.TextStyle,
  opts?: RichTextOptions,
): RichText {
  return new RichText(scene, x, y, text, style, opts);
}
