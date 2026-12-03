import type { StageDef } from '../types';
import { CONSTELLATIONS } from '../constellations';
import { PALETTE } from '../../theme/theme';

/**
 * A2 "Bandnebel / Tape Nebula" — 00:00–01:00 (DESIGN.md §10). Loose tape drifts like kelp, two
 * giant reels turn on the horizon, a soft drizzle falls. Hissers and dampers join the Static here.
 *
 * Pacing (Lofi): waves I 55 s → mixtape + Drizzle → waves II 50 s (shooting star at 25 s) →
 * double mixtape → Tape Tangle. Density only rises: waves I introduces one damper and one hisser
 * at a time between quiet fuzz drifts (fuzz never fires before B1); waves II brings hisser pairs,
 * two dampers and a second crinkle. At most 2 hissers overlap (§7), the firing types rarely exceed
 * three, and the fuzz-only stretches give the ≥ 4 s quiet windows of §11 a natural home.
 * Wishlings arrive by themselves at 25 / 55 / 85 % of the 105 s of wave time (≈ 26 s, 58 s, 89 s).
 */
export const A2: StageDef = {
  id: 'a2_tape_nebula',
  index: 1,
  side: 'A2',
  name: { de: 'Bandnebel', en: 'Tape Nebula' },
  // minutes after the previous midnight, so the station clock keeps running on from A1 (24:00 = 00:00)
  clockStart: 24 * 60,
  clockEnd: 25 * 60,
  song: 'a2',
  bossSong: 'a2_boss',
  bpm: 70,
  melody: { root: 'G', scale: 'majorPentatonic', degrees: [4, 3, 2, 3, 1, 2, 0, 1, 4, 5, 4, 3, 2, 1, 2, 0] },
  sky: { top: PALETTE.bgA2Top, bottom: PALETTE.bgA2Bottom, haze: PALETTE.deepTeal, hazeAlpha: 0.35 },
  constellation: CONSTELLATIONS.reel,
  enemies: ['fuzz', 'buzzer', 'crinkle', 'hisser', 'damper'],
  wavesADuration: 55,
  wavesA: [
    // 0–12 s: only fuzz (no fire in A2), a calm start under the drizzle
    { at: 2, type: 'message', text: { de: 'Ein Schlaflied macht Kugeln zu Sternstaub', en: 'A lullaby turns bullets into stardust' } },
    { at: 2, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 120 },
    { at: 7, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 240 },
    { at: 12, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    // the first damper drifts down the middle (foam swallows treble)
    { at: 17, type: 'message', text: { de: 'Dämpfer schlucken Summen und Orgel', en: 'Dampers muffle Hum and Organ' } },
    { at: 17, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 180 },
    { at: 22, type: 'wave', enemy: 'fuzz', count: 5, formation: 'line', x: 180, gap: 36 },
    { at: 28, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    // the first hisser: two rings of 8, its speaker brightens before each
    { at: 32, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 120 },
    { at: 37, type: 'wave', enemy: 'fuzz', count: 5, formation: 'v', x: 250, gap: 26 },
    { at: 41, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 210 },
    { at: 45, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 110 },
    { at: 49, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 250 },
  ],
  wavesBDuration: 50,
  wavesB: [
    { at: 2, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 120 },
    { at: 5, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 250 },
    // a hisser pair, staggered so their rings never land together
    { at: 9, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 250 },
    { at: 13, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'left' },
    { at: 15, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 110 },
    { at: 20, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 240 },
    // 23–28 s: fuzz only while the shooting star crosses (25 s)
    { at: 23, type: 'wave', enemy: 'fuzz', count: 5, formation: 'line', x: 180, gap: 40 },
    { at: 28, type: 'wave', enemy: 'crinkle', count: 1, formation: 'group', x: 250 },
    { at: 31, type: 'wave', enemy: 'buzzer', count: 3, formation: 'group', side: 'right' },
    { at: 35, type: 'wave', enemy: 'hisser', count: 1, formation: 'group', x: 180 },
    { at: 38, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 90 },
    { at: 40, type: 'wave', enemy: 'fuzz', count: 5, formation: 'v', x: 250, gap: 26 },
    { at: 43, type: 'wave', enemy: 'damper', count: 1, formation: 'group', x: 270 },
    { at: 46, type: 'wave', enemy: 'fuzz', count: 5, formation: 'group', x: 140 },
  ],
  midBoss: 'drizzle',
  boss: 'tape_tangle',
};
