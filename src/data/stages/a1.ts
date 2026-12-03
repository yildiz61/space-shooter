import type { StageDef } from '../types';
import { CONSTELLATIONS } from '../constellations';
import { PALETTE } from '../../theme/theme';

/** A1 "Einschalten / Tuning In" — 23:00–00:00, radio-mast archipelago (DESIGN.md §10). */
export const A1: StageDef = {
  id: 'a1_tuning_in',
  index: 0,
  side: 'A1',
  name: { de: 'Einschalten', en: 'Tuning In' },
  clockStart: 23 * 60,
  clockEnd: 24 * 60,
  song: 'a1',
  bossSong: 'a1_boss',
  bpm: 74,
  melody: { root: 'C', scale: 'majorPentatonic', degrees: [2, 3, 4, 3, 5, 4, 3, 2, 1, 2, 3, 1, 0, 1, 2, 0] },
  sky: { top: PALETTE.duskPlum, bottom: PALETTE.midnight, haze: PALETTE.velvet, hazeAlpha: 0.5 },
  constellation: CONSTELLATIONS.crescent,
  enemies: ['fuzz', 'buzzer', 'crinkle'],
  wavesADuration: 50,
  wavesA: [
    {
      at: 2,
      type: 'message',
      text: { de: 'Lauschen: Shift oder L halten', en: 'Listen: hold Shift or L' },
      touch: { de: 'Lauschen: Schalter unten links', en: 'Listen: switch, bottom left' },
      pad: { de: 'Lauschen: LB oder RB halten', en: 'Listen: hold LB or RB' },
    },
    { at: 5, type: 'message', text: { de: 'Lauschen zieht Sterne heran', en: 'Listening draws stars in' } },
    { at: 2, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 120 },
    { at: 9, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 240 },
    { at: 15, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 22, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 180 },
    { at: 30, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    { at: 34, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 90 },
    { at: 40, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 270 },
  ],
  wavesBDuration: 45,
  wavesB: [
    { at: 2, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 120 },
    { at: 9, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    { at: 15, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 240 },
    { at: 21, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 250 },
    { at: 28, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 33, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 150 },
    { at: 38, type: 'wave', enemy: 'fuzz', count: 5, formation: 'v', x: 180, gap: 30 },
  ],
  midBoss: 'squeaky_dish',
  boss: 'open_all_night',
};
