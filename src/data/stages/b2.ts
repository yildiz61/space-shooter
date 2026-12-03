import type { StageDef } from '../types';
import { CONSTELLATIONS } from '../constellations';
import { PALETTE } from '../../theme/theme';

/**
 * B2 "Drei-Uhr-Rauschen / 3 A.M. Static" — 03:00–05:30 (DESIGN.md §10). The last track on the
 * cassette: the deepest hour of the night, a veil of TV snow over the sky. Wherever a star is pinned
 * or a piece of the Static is calmed, a 10 px hole opens in the snow and stays open (the scene punches
 * them, src/gfx/sky/snow.ts draws them); by dawn the snow is gone entirely.
 *
 * What is new: the Wide Eye — a heavy eyelid that opens for 1.0 s and sends two slow 5-fans. Every
 * other member of the Static is back, in the densest mix of the night, but never faster (§10: the
 * difficulty only rises through density and combination).
 *
 * Pacing (Lofi, §10): waves I 45 s → mixtape + Earworm → waves II 40 s (shooting star at 20 s) →
 * double mixtape → The Sleepless Sky (80 s + 15 s nodding off) → 20 s dawn and sign-off.
 *  - Waves I: fuzz and buzzers, one crinkle, then the first Wide Eye alone; 17–25 s is fuzz only
 *    (the first wishling crosses at ≈ 21 s), then hisser → damper → buzzers → feedback → a second
 *    Wide Eye under a last fuzz group.
 *  - Waves II: opens fuzz-only for the wishling at ≈ 2 s, then Wide Eye + crinkle + hisser + damper;
 *    15–22 s is fuzz only while the shooting star crosses (20 s); the finale build-up pairs feedback
 *    with a Wide Eye, then a hisser under buzzer swoops and a last Wide Eye; ≈ 56 Static in all.
 * Never more than 2 hissers / 1 feedback overlap (§7); the director's 36-bullet budget and the
 * 3-firing-type cap smooth out any leftovers. Wishlings arrive by themselves at 25 / 55 / 85 % of the
 * 85 s of wave time (≈ 21 s of waves I, 2 s and 27 s of waves II); the fuzz-only stretches around
 * them and the shooting star are the ≥ 4 s quiet windows of §11.
 */
export const B2: StageDef = {
  id: 'b2_three_am',
  index: 3,
  side: 'B2',
  name: { de: 'Drei-Uhr-Rauschen', en: '3 A.M. Static' },
  // minutes after the previous midnight, so the station clock keeps running on from B1 (27:00 = 03:00)
  clockStart: 27 * 60,
  clockEnd: 29 * 60 + 30,
  song: 'b2',
  bossSong: 'b2_boss',
  bpm: 74,
  melody: { root: 'D', scale: 'minorPentatonic', degrees: [3, 2, 1, 0, 1, 3, 4, 3, 5, 4, 3, 1, 2, 1, 0, 0] },
  // §10: #241A40 → #0D0B1E (the finale's dawn gradient is the Background's own `dawnTop → velvet`)
  sky: { top: PALETTE.bgB2Top, bottom: PALETTE.ink, haze: PALETTE.velvet, hazeAlpha: 0.35 },
  constellation: CONSTELLATIONS.sleeper,
  enemies: ['fuzz', 'buzzer', 'crinkle', 'hisser', 'damper', 'feedback', 'wide_eye'],
  wavesADuration: 45,
  wavesA: [
    // 0–13 s: a soft start with fuzz, buzzers and one crinkle
    { at: 2, type: 'message', text: { de: 'Wo du beruhigst, reißt der Schnee auf', en: 'Where you calm the Static, the snow opens' } },
    { at: 2, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 120 },
    { at: 6, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 9, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 250 },
    // the first Wide Eye, on its own: its lids open for a whole second before each fan
    { at: 13, type: 'message', text: { de: 'Großauge: Die Lider verraten den Fächer', en: 'Wide Eye: its lids give the fan away' } },
    { at: 13, type: 'wave', enemy: 'wide_eye', count: 1, formation: 'group', x: 180 },
    // 17–25 s: fuzz only while the first wishling crosses (≈ 21 s)
    { at: 18, type: 'wave', enemy: 'fuzz', count: 5, formation: 'line', x: 180, gap: 40 },
    // the richer half: hisser → damper → buzzers → feedback (once the hisser has gone) → Wide Eye
    { at: 26, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 250 },
    { at: 29, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 110 },
    { at: 32, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    { at: 36, type: 'wave', enemy: 'feedback', count: 1, formation: 'group', x: 180 },
    { at: 40, type: 'wave', enemy: 'wide_eye', count: 1, formation: 'group', x: 270 },
    { at: 42, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 110 },
  ],
  wavesBDuration: 40,
  wavesB: [
    // 0–4 s: fuzz only for the second wishling (≈ 2 s)
    { at: 1, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 240 },
    { at: 5, type: 'wave', enemy: 'wide_eye', count: 1, formation: 'group', x: 120 },
    { at: 6, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 270 },
    { at: 9, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 11, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 240 },
    { at: 13, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 90 },
    // 15–22 s: fuzz only while the shooting star crosses (20 s)
    { at: 16, type: 'wave', enemy: 'fuzz', count: 5, formation: 'v', x: 180, gap: 28 },
    // the finale build-up: feedback with a Wide Eye, then a hisser under buzzer swoops
    { at: 22, type: 'wave', enemy: 'feedback', count: 1, formation: 'group', x: 120 },
    { at: 24, type: 'wave', enemy: 'wide_eye', count: 1, formation: 'group', x: 250 },
    { at: 27, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 180 },
    { at: 30, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 100 },
    { at: 32, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    { at: 35, type: 'wave', enemy: 'wide_eye', count: 1, formation: 'group', x: 200 },
  ],
  midBoss: 'earworm',
  boss: 'sleepless_sky',
};
