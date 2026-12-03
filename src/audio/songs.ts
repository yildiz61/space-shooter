import type { ScaleName } from './theory';

/**
 * Song data for the procedural lofi engine. Each progression entry is one bar.
 * Drum patterns are 16 steps: 'x' = hit, 'o' = ghost (50% chance), '.' = rest.
 * `layers` = minimum intensity at which drums / bass / melody fade in.
 */
export interface ChordBar {
  chord: string[];
  bass: string;
}

export interface SongDef {
  id: string;
  bpm: number;
  swing: number;
  key: { root: string; scale: ScaleName };
  progression: ChordBar[];
  /** Used at intensity 3 (boss fights) if present. */
  bossProgression?: ChordBar[];
  chordRhythm: 'whole' | 'stabs' | 'halves';
  drums: { kick: string; snare: string; hat: string };
  layers: { drums: number; bass: number; melody: number };
  melodyDensity: number;
  /** Warmth lowpass cutoff in Hz (lower = dustier). */
  brightness: number;
}

const BASIC_DRUMS = {
  kick: 'x.........x.x...',
  snare: '....x.......x...',
  hat: 'x.o.x.o.x.o.x.oo',
};

export const SONGS = {
  title: {
    id: 'title',
    bpm: 72,
    swing: 0.3,
    key: { root: 'F', scale: 'major' },
    progression: [
      { chord: ['F3', 'A3', 'C4', 'E4'], bass: 'F2' },
      { chord: ['E3', 'G3', 'B3', 'D4'], bass: 'E2' },
      { chord: ['D3', 'F3', 'A3', 'C4'], bass: 'D2' },
      { chord: ['C3', 'E3', 'G3', 'Bb3'], bass: 'C2' },
    ],
    chordRhythm: 'whole',
    drums: BASIC_DRUMS,
    layers: { drums: 1, bass: 1, melody: 2 },
    melodyDensity: 0.18,
    brightness: 3200,
  },
  stage1: {
    id: 'stage1',
    bpm: 78,
    swing: 0.32,
    key: { root: 'F', scale: 'major' },
    progression: [
      { chord: ['F3', 'A3', 'C4', 'E4'], bass: 'F2' },
      { chord: ['A3', 'C4', 'E4', 'G4'], bass: 'A2' },
      { chord: ['D3', 'F3', 'A3', 'C4'], bass: 'D2' },
      { chord: ['G3', 'Bb3', 'D4', 'F4'], bass: 'G2' },
    ],
    bossProgression: [
      { chord: ['D3', 'F3', 'A3', 'C4'], bass: 'D2' },
      { chord: ['Bb2', 'D3', 'F3', 'A3'], bass: 'Bb1' },
      { chord: ['G3', 'Bb3', 'D4', 'F4'], bass: 'G2' },
      { chord: ['A3', 'C#4', 'E4', 'G4'], bass: 'A2' },
    ],
    chordRhythm: 'stabs',
    drums: BASIC_DRUMS,
    layers: { drums: 1, bass: 1, melody: 2 },
    melodyDensity: 0.22,
    brightness: 4200,
  },
} satisfies Record<string, SongDef>;

export type SongId = keyof typeof SONGS;
