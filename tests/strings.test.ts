import { describe, expect, it, vi } from 'vitest';

// RichText extends a Phaser container; the parser under test is pure, so a stub is enough here.
vi.mock('phaser', () => ({ default: { GameObjects: { Container: class {} } } }));

const { STRINGS } = await import('../src/data/strings');
const { parseRich, stripIcons } = await import('../src/ui/RichText');

/** Icons drawn by gfx/gameTextures.ts (`icon_<name>`), plus the mirrored play arrow. */
const ICONS = new Set([
  'note', 'play', 'back', 'star', 'cup', 'antenna', 'moon', 'postcard', 'cassette', 'check', 'signal', 'reel', 'dial',
  'tube', 'hands', 'tape', 'paper', 'encore', 'aura', 'littlemoon', 'pause',
]);

const vars = (s: string): string[] => [...s.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]).sort();

describe('strings (DESIGN.md §3, §0.6)', () => {
  const de = STRINGS.de as Record<string, string>;
  const en = STRINGS.en as Record<string, string>;

  it('German and English have the same keys (German is first-class)', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
  });

  it('use the same {placeholders} in both languages', () => {
    for (const k of Object.keys(en)) expect(vars(de[k]), k).toEqual(vars(en[k]));
  });

  it('never say kill / töten / zerstören: the Static is calmed', () => {
    for (const s of [...Object.values(de), ...Object.values(en)]) expect(s).not.toMatch(/kill|töt|zerstör|destroy/i);
  });

  it('only embed icons that exist', () => {
    for (const s of [...Object.values(de), ...Object.values(en)]) {
      for (const seg of parseRich(s)) if (seg.kind === 'icon') expect(ICONS.has(seg.name), `${seg.name} in "${s}"`).toBe(true);
    }
  });

  it('leave no raw braces besides icons and placeholders', () => {
    for (const s of [...Object.values(de), ...Object.values(en)]) {
      const rest = s.replace(/\{icon:[a-z_]+\}/g, '').replace(/\{[a-z]+\}/g, '');
      expect(rest, s).not.toMatch(/[{}]/);
    }
  });
});

describe('RichText parser', () => {
  it('splits text and icon tokens', () => {
    expect(parseRich('{icon:note} ×1,25')).toEqual([
      { kind: 'icon', name: 'note' },
      { kind: 'text', text: ' ×1,25' },
    ]);
    expect(parseRich('a {icon:back}{icon:play} b')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'icon', name: 'back' },
      { kind: 'icon', name: 'play' },
      { kind: 'text', text: ' b' },
    ]);
    expect(parseRich('plain')).toEqual([{ kind: 'text', text: 'plain' }]);
    expect(parseRich('')).toEqual([]);
  });

  it('strips icons for plain-text places', () => {
    expect(stripIcons('{icon:play} wählen · Feuer bestätigt')).toBe('wählen · Feuer bestätigt');
  });
});
