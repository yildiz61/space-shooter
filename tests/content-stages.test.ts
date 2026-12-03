import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/data/stages';
import type { Bilingual } from '../src/data/types';

/** In-game hints follow the device in use (DESIGN.md §12, ux-shift-hint-on-touch). */
describe('stage messages', () => {
  const messages = STAGES.flatMap((st) => [...st.wavesA, ...st.wavesB].map((e) => ({ st: st.id, e })));
  const keyboardOnly = /\b(shift|space|leertaste|esc|taste|key)\b/i;

  it('are bilingual for every device variant', () => {
    for (const { e } of messages) {
      if (e.type !== 'message') continue;
      for (const v of [e.text, e.touch, e.pad].filter((x): x is Bilingual => !!x)) {
        expect(v.de.trim()).not.toBe('');
        expect(v.en.trim()).not.toBe('');
      }
    }
  });

  it('never name a keyboard key without a touch and a gamepad wording', () => {
    for (const { st, e } of messages) {
      if (e.type !== 'message' || !keyboardOnly.test(e.text.de + ' ' + e.text.en)) continue;
      expect(e.touch, `${st}: "${e.text.en}" needs a touch wording`).toBeDefined();
      expect(e.pad, `${st}: "${e.text.en}" needs a gamepad wording`).toBeDefined();
      expect(e.touch!.de + e.touch!.en).not.toMatch(keyboardOnly);
      expect(e.pad!.de + e.pad!.en).not.toMatch(keyboardOnly);
    }
  });

  it('fit on one HUD line (≤ 33 characters at the 24 px message font)', () => {
    for (const { st, e } of messages) {
      if (e.type !== 'message' || st !== 'a1_tuning_in') continue;
      for (const v of [e.text, e.touch, e.pad].filter((x): x is Bilingual => !!x)) {
        expect(v.de.length, v.de).toBeLessThanOrEqual(33);
        expect(v.en.length, v.en).toBeLessThanOrEqual(33);
      }
    }
  });

  it('A1 teaches listening on every device', () => {
    const hint = STAGES[0].wavesA.find((e) => e.type === 'message' && /Shift/.test(e.text.en));
    expect(hint?.type).toBe('message');
    if (hint?.type !== 'message') return;
    expect(hint.touch?.en).toMatch(/switch, bottom left/i);
    expect(hint.pad?.en).toMatch(/LB or RB/);
  });
});
