import type { StageDef } from '../types';
import { CONSTELLATIONS } from '../constellations';
import { PALETTE } from '../../theme/theme';

/**
 * B1 "Milchstraße / Milky Way" — 01:00–03:00 (DESIGN.md §10). Side B begins: the galaxy is a swirl
 * of milk foam, the rim of a giant cup rests on the horizon and steam rises from it.
 *
 * What is new: some fuzz open their eyes and fire one aimed petal (20 %, from B1 on, handled by the
 * enemy table), and the first Feedback rings in its slow spiral. Everything else is the A2 cast in
 * richer combinations, so the night only gets denser, never faster.
 *
 * Pacing (Lofi): waves I 55 s → mixtape + Moka → waves II 50 s (shooting star at 25 s) → double
 * mixtape → Twin-Bell.
 *  - Waves I warms up with fuzz and buzzers, adds one crinkle, damper and hisser at a time, and
 *    introduces the Feedback only once the hisser has left (a hisser's 16 and a feedback's 20 would
 *    fill the whole 36-bullet budget together); a crinkle joins it after it has settled.
 *  - Waves II brings a staggered hisser pair, then feedback + crinkle + damper, and ends on a last
 *    hisser under a buzzer swoop. 21–28 s is fuzz only, so the shooting star (25 s) crosses a
 *    quiet sky.
 * About 60 of the Static in all (§7): 34 in waves I, 28 in waves II (a crinkle counts once).
 * Never more than 2 hissers / 1 feedback overlap (§7); the director's budget and the 3-firing-type
 * cap smooth out any leftovers. Wishlings arrive by themselves at 25 / 55 / 85 % of the 105 s of
 * wave time (≈ 26 s of waves I, 3 s and 34 s of waves II); the fuzz-only stretches around them and
 * the shooting star are the natural ≥ 4 s quiet windows of §11.
 */
export const B1: StageDef = {
  id: 'b1_milky_way',
  index: 2,
  side: 'B1',
  name: { de: 'Milchstraße', en: 'Milky Way' },
  // minutes after the previous midnight, so the station clock keeps running on from A2 (25:00 = 01:00)
  clockStart: 25 * 60,
  clockEnd: 27 * 60,
  song: 'b1',
  bossSong: 'b1_boss',
  bpm: 80,
  melody: { root: 'Eb', scale: 'majorPentatonic', degrees: [0, 2, 3, 4, 3, 2, 3, 5, 4, 3, 2, 1, 2, 3, 1, 0] },
  sky: { top: PALETTE.bgB1Top, bottom: PALETTE.bgB1Bottom, haze: PALETTE.bgB1Nebula, hazeAlpha: 0.4 },
  constellation: CONSTELLATIONS.clock,
  enemies: ['fuzz', 'buzzer', 'crinkle', 'hisser', 'damper', 'feedback'],
  wavesADuration: 55,
  wavesA: [
    // 0–20 s: fuzz, buzzers and one crinkle; a fuzz now opens its eyes for 0.6 s before its one petal
    { at: 2, type: 'message', text: { de: 'Manche Fussel öffnen jetzt die Augen', en: 'Some fuzz open their eyes now' } },
    { at: 2, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 120 },
    { at: 6, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 240 },
    { at: 10, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 14, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 200 },
    { at: 21, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 110 },
    // the first wishling crosses at ≈ 26 s; only fuzz arrive with it
    { at: 24, type: 'wave', enemy: 'fuzz', count: 5, formation: 'v', x: 250, gap: 26 },
    { at: 28, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 240 },
    { at: 32, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    // the first Feedback, once the hisser has gone: its spiral arms leave wide gaps
    { at: 39, type: 'message', text: { de: 'Rückkopplung: zwischen den Armen ist Platz', en: 'Feedback: there is room between the arms' } },
    { at: 39, type: 'wave', enemy: 'feedback', count: 1, formation: 'group', x: 190 },
    { at: 43, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 260 },
    { at: 47, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 51, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 230 },
  ],
  wavesBDuration: 50,
  wavesB: [
    { at: 2, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 120 },
    { at: 5, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 250 },
    { at: 9, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    // a hisser pair, staggered so their rings never land together
    { at: 13, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 110 },
    { at: 18, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 250 },
    // 21–28 s: fuzz only while the shooting star crosses (25 s)
    { at: 21, type: 'wave', enemy: 'fuzz', count: 5, formation: 'line', x: 180, gap: 40 },
    // feedback, crinkle and damper: the richest mix of the stage
    { at: 28, type: 'wave', enemy: 'feedback', count: 1, formation: 'group', x: 140 },
    { at: 31, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 260 },
    { at: 35, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 90 },
    { at: 38, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 220 },
    // a last hisser under a buzzer swoop, then the sky empties for the double mixtape
    { at: 42, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 180 },
    { at: 45, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
  ],
  midBoss: 'moka',
  boss: 'twin_bell',
};
