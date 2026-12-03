import type { WeaponDef } from './types';

/** DESIGN.md §6 — all weapons come from the world of sound and radio. */
const WAVE_SPEED = 380;
export const WEAPONS: Record<string, WeaponDef> = {
  hum: {
    id: 'hum',
    letter: '',
    name: { de: 'Summen', en: 'Hum' },
    blurb: { de: 'Zwei warme Striche.', en: 'Two warm strokes.' },
    pattern: 'twin',
    texture: 'shot_hum',
    levels: [
      { damage: 4, cooldown: 125, speed: 420, count: 2, spread: 10, pierce: 0 },
      { damage: 4, cooldown: 125, speed: 420, count: 2, spread: 10, pierce: 0 },
      { damage: 4, cooldown: 125, speed: 420, count: 2, spread: 10, pierce: 0 },
    ],
  },
  wave: {
    id: 'wave',
    letter: 'W',
    name: { de: 'Welle', en: 'Wave' },
    blurb: { de: 'Noten auf Sinusbahnen. Allrounder.', en: 'Notes on sine paths. All-rounder.' },
    pattern: 'wave',
    texture: 'shot_wave',
    levels: [
      { damage: 6, cooldown: 125, speed: WAVE_SPEED, count: 2, spread: 16, pierce: 0 },
      { damage: 6, cooldown: 125, speed: WAVE_SPEED, count: 3, spread: 16, pierce: 0 },
      { damage: 5, cooldown: 125, speed: WAVE_SPEED, count: 5, spread: 16, amp2: 30, pierce: 0 },
    ],
  },
  chorus: {
    id: 'chorus',
    letter: 'C',
    name: { de: 'Chor', en: 'Chorus' },
    blurb: { de: 'Ein Fächer gegen Gruppen. Lauschen bündelt den Chor.', en: 'A fan against groups. Listening focuses the choir.' },
    pattern: 'spread',
    texture: 'shot_chorus',
    levels: [
      { damage: 6, cooldown: 167, speed: 400, count: 3, spread: 24, pierce: 0 },
      { damage: 5, cooldown: 167, speed: 400, count: 5, spread: 44, pierce: 0 },
      { damage: 4, cooldown: 167, speed: 400, count: 7, spread: 60, pierce: 0 },
    ],
  },
  echo: {
    id: 'echo',
    letter: 'E',
    name: { de: 'Echo', en: 'Echo' },
    blurb: { de: 'Sonar-Pings finden ihr Ziel.', en: 'Sonar pings find their target.' },
    pattern: 'homing',
    texture: 'shot_echo',
    levels: [
      { damage: 11, cooldown: 250, speed: 260, count: 2, spread: 18, pierce: 0, turnDeg: 220 },
      { damage: 10, cooldown: 250, speed: 260, count: 3, spread: 18, pierce: 0, turnDeg: 220 },
      { damage: 9, cooldown: 250, speed: 260, count: 4, spread: 18, pierce: 1, turnDeg: 220 },
    ],
  },
  bass: {
    id: 'bass',
    letter: 'B',
    name: { de: 'Bass', en: 'Bass' },
    blurb: { de: 'Breite Pulse. Kurz, aber kräftig.', en: 'Wide pulses. Short but strong.' },
    pattern: 'pulse',
    texture: 'shot_bass',
    levels: [
      { damage: 28, cooldown: 250, speed: 300, count: 1, spread: 0, pierce: 2, width: 28, range: 190 },
      { damage: 34, cooldown: 250, speed: 300, count: 1, spread: 0, pierce: 2, width: 36, range: 220 },
      { damage: 40, cooldown: 222, speed: 300, count: 1, spread: 0, pierce: 2, width: 44, range: 250, convert: 2 },
    ],
  },
  organ: {
    id: 'organ',
    letter: 'O',
    name: { de: 'Orgel', en: 'Organ' },
    blurb: { de: 'Ein Strahl, der alles in der Linie trifft.', en: 'A beam that hits everything in line.' },
    pattern: 'beam',
    texture: 'shot_organ',
    levels: [
      { damage: 5, cooldown: 50, speed: 0, count: 1, spread: 0, pierce: 99, width: 6 },
      { damage: 6, cooldown: 50, speed: 0, count: 1, spread: 0, pierce: 99, width: 10 },
      { damage: 8, cooldown: 50, speed: 0, count: 1, spread: 0, pierce: 99, width: 14 },
    ],
  },
};

export const BADGE_LETTERS = ['W', 'C', 'E', 'B', 'O'] as const;
export type BadgeLetter = (typeof BADGE_LETTERS)[number];

export function weaponByLetter(letter: string): WeaponDef {
  return Object.values(WEAPONS).find((w) => w.letter === letter) ?? WEAPONS.hum;
}

/** Approximate DPS (for balance tests): damage × count × volleys/s. */
export function weaponDps(id: string, level: 1 | 2 | 3): number {
  const L = WEAPONS[id].levels[level - 1];
  return (L.damage * L.count * 1000) / L.cooldown;
}
