import type { ScaleName } from './theory';
import { GROOVE } from './mix';

/**
 * Song data for the procedural lofi engine (DESIGN.md §4 "Akkordfolgen", "Tempo", "Drums").
 * Pure data: the sequencer (sequencer.ts) turns it into notes, the AudioDirector plays them.
 *
 * - One chord per bar; boss variants hold each chord for two bars.
 * - Voicings are the keys (Rhodes) notes; `bass` is the bass note (and the chord root).
 * - Drum patterns are 16 steps: 'x' = hit, 'o' = ghost (50 % chance, soft), '.' = rest.
 */
export interface ChordBar {
  name: string;
  chord: string[];
  bass: string;
}

export interface DrumKit {
  kick: string;
  snare: string;
  hat: string;
}

/** How the Rhodes comps: `lofi` strike + soft re-strike, `sparse` strike + one top note, `rolled` slow harp roll (rubato). */
export type KeysStyle = 'lofi' | 'sparse' | 'rolled';
/** Bass figure: `walk` root/ghost/fifth, `soft` root and fifth, `pedal` one long root per two bars. */
export type BassStyle = 'walk' | 'soft' | 'pedal';

export type SongId =
  | 'menu'
  | 'menu_midnight'
  | 'a1'
  | 'a1_boss'
  | 'a2'
  | 'a2_boss'
  | 'b1'
  | 'b1_boss'
  | 'b2'
  | 'b2_boss'
  | 'dawn';

export interface SongDef {
  id: SongId;
  /** Shown nowhere yet; handy for a "now playing" line. */
  name: { de: string; en: string };
  bpm: number;
  /** Home key, used to tune key-based SFX (level-up, lullaby, mixtape). */
  key: { root: string; scale: ScaleName };
  progression: ChordBar[];
  barsPerChord: 1 | 2;
  /** Boss variant: pad layer at intensity 3, P2 16th hats, P3 bass octaves. */
  boss: boolean;
  /** Keys LPF base cutoff ("song brightness"). */
  brightness: number;
  keys: KeysStyle;
  bass: BassStyle;
  /** null = no drums at all (dawn). */
  drums: DrumKit | null;
  /** Songs outside gameplay ignore setIntensity and keep this layer level. */
  fixedIntensity: number | null;
  /** Tempo wander in BPM, re-aimed every bar (dawn's rubato). 0 = steady. */
  rubato: number;
  /** Music-box line in eighth-note slots across one pass of the progression (null = rest). */
  motif?: { notes: (string | null)[]; everyPasses: number };
  /** Boss songs: the tonic chord left ringing when the boss falls asleep ("Gute Nacht"). */
  goodnight?: ChordBar;
  /**
   * Star notes (M3) keep the stage melody's degrees (§5: the index never resets) but sound in this
   * pentatonic while the song plays, where its key differs from the stage's (dawn: D major after d minor).
   */
  melodyKey?: MelodyKey;
  /** The same during "Gute Nacht", where the goodnight chord changes the mode (b2_boss: Dmaj9). */
  goodnightMelodyKey?: MelodyKey;
  /** Station noise behaviour: follow the enemy count, idle hiss on the title, or none. */
  station: 'enemies' | 'idle' | 'off';
}

/** The pentatonic a star melody sounds in. */
export interface MelodyKey {
  root: string;
  scale: 'majorPentatonic' | 'minorPentatonic';
}

/** D major pentatonic: B2's d-minor star melody, opened into the dawn's key (D E F# A B). */
const D_MAJOR_PENTA: MelodyKey = { root: 'D', scale: 'majorPentatonic' };

// ------------------------------------------------------------------ chords (§4 table, verbatim voicings)

const c = (name: string, chord: string, bass: string): ChordBar => ({ name, chord: chord.split(' '), bass });

const CMAJ9 = c('Cmaj9', 'E3 G3 B3 D4', 'C2');
const AM11 = c('Am11', 'G3 C4 D4 E4', 'A2');
const FMAJ9 = c('Fmaj9', 'A3 C4 E4 G4', 'F2');
const EM7 = c('Em7', 'G3 B3 D4 E4', 'E2');
const DM9 = c('Dm9', 'F3 A3 C4 E4', 'D2');
const GM9 = c('Gm9', 'Bb3 D4 F4 A4', 'G2');

// ------------------------------------------------------------------ drum kits

/** The scaffold groove (§4 "Drums"). */
export const KIT_STANDARD: DrumKit = {
  kick: 'x.....x...x.....',
  snare: '....x.......x..o',
  hat: 'x.x.x.x.x.x.x.x.',
};

/** Mid-boss: drums in halftime (§4 "Mid-Boss"). */
export const KIT_HALFTIME: DrumKit = {
  kick: 'x.........x.....',
  snare: '........x.......',
  hat: 'x...x...x...x...',
};

/** Boss phase 2: hats in sixteenths. */
export const HAT_SIXTEENTHS = 'xxxxxxxxxxxxxxxx';

/** Brushes only, for the midnight take of the station ident. */
export const KIT_BRUSHES: DrumKit = {
  kick: 'x.........o.....',
  snare: 'o...x...o...x..o',
  hat: '................',
};

// ------------------------------------------------------------------ songs

const BOSS = GROOVE.bossBpmBoost;
const BPM = { menu: 64, a1: 74, a2: 70, b1: 80, b2: 74 } as const;

export const SONGS: Record<SongId, SongDef> = {
  menu: {
    id: 'menu',
    name: { de: 'Erkennungsmelodie', en: 'Station Ident' },
    bpm: BPM.menu,
    key: { root: 'C', scale: 'major' },
    progression: [CMAJ9, AM11],
    barsPerChord: 1,
    boss: false,
    brightness: 2300,
    keys: 'sparse',
    bass: 'soft',
    drums: KIT_STANDARD,
    fixedIntensity: 2,
    rubato: 0,
    station: 'idle',
  },
  menu_midnight: {
    id: 'menu_midnight',
    name: { de: 'Erkennungsmelodie (Mitternachtsfassung)', en: 'Station Ident (Midnight Take)' },
    bpm: 60,
    key: { root: 'C', scale: 'major' },
    // the ident's two chords, then the warm IV and its minor shadow (iv6) — the classic late-night sigh
    progression: [CMAJ9, AM11, FMAJ9, c('Fm6', 'Ab3 C4 D4 F4', 'F2')],
    barsPerChord: 1,
    boss: false,
    brightness: 1800,
    keys: 'sparse',
    bass: 'soft',
    drums: KIT_BRUSHES,
    fixedIntensity: 2,
    rubato: 0,
    motif: {
      // one music-box phrase across the four chords, every second pass
      notes: [
        'E5', null, 'G5', null, 'A5', null, 'G5', 'E5',
        'D5', null, null, null, 'C5', null, 'D5', null,
        'A5', null, 'G5', null, 'E5', null, 'C5', null,
        'C5', null, null, null, null, null, null, null,
      ],
      everyPasses: 2,
    },
    station: 'idle',
  },
  a1: {
    id: 'a1',
    name: { de: 'Einschalten', en: 'Tuning In' },
    bpm: BPM.a1,
    key: { root: 'C', scale: 'major' },
    progression: [FMAJ9, EM7, DM9, CMAJ9],
    barsPerChord: 1,
    boss: false,
    brightness: 2600,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    station: 'enemies',
  },
  a1_boss: {
    id: 'a1_boss',
    name: { de: 'Durchgehend geöffnet', en: 'Open All Night' },
    bpm: BPM.a1 + BOSS,
    key: { root: 'A', scale: 'minor' },
    progression: [c('Am9', 'C4 E4 G4 B4', 'A2'), c('Fmaj7', 'E3 A3 C4 F4', 'F2'), DM9, c('E7sus4', 'D3 A3 B3 E4', 'E2')],
    barsPerChord: 2,
    boss: true,
    brightness: 2900,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    goodnight: CMAJ9,
    station: 'enemies',
  },
  a2: {
    id: 'a2',
    name: { de: 'Bandnebel', en: 'Tape Nebula' },
    bpm: BPM.a2,
    key: { root: 'G', scale: 'major' },
    progression: [c('Am9', 'G3 B3 C4 E4', 'A2'), c('D9', 'F#3 A3 C4 E4', 'D2'), c('Gmaj9', 'F#3 A3 B3 D4', 'G2'), c('Cmaj7#11', 'E3 G3 B3 F#4', 'C2')],
    barsPerChord: 1,
    boss: false,
    brightness: 2400,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    station: 'enemies',
  },
  a2_boss: {
    id: 'a2_boss',
    name: { de: 'Bandsalat', en: 'Tape Tangle' },
    bpm: BPM.a2 + BOSS,
    key: { root: 'E', scale: 'minor' },
    progression: [c('Em9', 'G3 B3 D4 F#4', 'E2'), CMAJ9, c('Am9', 'G3 B3 C4 E4', 'A2'), c('B7sus4', 'E3 A3 B3 F#4', 'B2')],
    barsPerChord: 2,
    boss: true,
    brightness: 2700,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    goodnight: c('Gmaj9', 'F#3 A3 B3 D4', 'G2'),
    station: 'enemies',
  },
  b1: {
    id: 'b1',
    name: { de: 'Milchstraße', en: 'Milky Way' },
    bpm: BPM.b1,
    key: { root: 'Eb', scale: 'major' },
    progression: [c('Ebmaj9', 'G3 Bb3 D4 F4', 'Eb2'), c('Cm9', 'Eb3 G3 Bb3 D4', 'C2'), c('Abmaj9', 'C4 Eb4 G4 Bb4', 'Ab2'), c('Bb13sus4', 'Ab3 C4 Eb4 G4', 'Bb2')],
    barsPerChord: 1,
    boss: false,
    brightness: 2800,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    station: 'enemies',
  },
  b1_boss: {
    id: 'b1_boss',
    name: { de: 'Doppelglocke', en: 'Twin-Bell' },
    bpm: BPM.b1 + BOSS,
    key: { root: 'C', scale: 'minor' },
    progression: [c('Cm9', 'Eb3 G3 Bb3 D4', 'C2'), c('Abmaj7', 'G3 C4 Eb4 G4', 'Ab2'), c('Fm9', 'Ab3 C4 Eb4 G4', 'F2'), c('G7sus4', 'F3 C4 D4 G4', 'G2')],
    barsPerChord: 2,
    boss: true,
    brightness: 3000,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    goodnight: c('Ebmaj9', 'G3 Bb3 D4 F4', 'Eb2'),
    station: 'enemies',
  },
  b2: {
    id: 'b2',
    name: { de: 'Drei-Uhr-Rauschen', en: '3 A.M. Static' },
    bpm: BPM.b2,
    key: { root: 'D', scale: 'minor' },
    progression: [DM9, c('Bbmaj9', 'D3 F3 A3 C4', 'Bb2'), GM9, c('A7b13', 'G3 C#4 F4', 'A2')],
    barsPerChord: 1,
    boss: false,
    brightness: 2200,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    station: 'enemies',
  },
  b2_boss: {
    id: 'b2_boss',
    name: { de: 'Der schlaflose Himmel', en: 'The Sleepless Sky' },
    // 80 BPM = 0.75 s per beat: the finale's phase 3 fans ride this exact pulse (§4, §8)
    bpm: BPM.b2 + BOSS,
    key: { root: 'D', scale: 'minor' },
    progression: [DM9, GM9, c('Ebmaj7', 'D3 G3 Bb3 D4', 'Eb2'), c('A7sus4', 'D4 E4 G4', 'A2')],
    barsPerChord: 2,
    boss: true,
    brightness: 2600,
    keys: 'lofi',
    bass: 'walk',
    drums: KIT_STANDARD,
    fixedIntensity: null,
    rubato: 0,
    // the sleepless sky finally sleeps: d minor opens into D major, the dawn's key
    goodnight: c('Dmaj9', 'F#3 A3 C#4 E4', 'D2'),
    goodnightMelodyKey: D_MAJOR_PENTA,
    station: 'enemies',
  },
  dawn: {
    id: 'dawn',
    name: { de: 'Sendeschluss', en: 'Sign-off' },
    bpm: 56,
    key: { root: 'D', scale: 'major' },
    progression: [c('Dmaj9', 'F#3 A3 C#4 E4', 'D2'), c('Gmaj7/D', 'F#3 G3 B3 D4', 'D2')],
    barsPerChord: 1,
    boss: false,
    brightness: 3400,
    keys: 'rolled',
    bass: 'pedal',
    drums: null,
    fixedIntensity: 1,
    rubato: 3,
    // the star melody follows the morning into D major (no F or C natural against F# and C#)
    melodyKey: D_MAJOR_PENTA,
    motif: {
      notes: ['F#5', null, null, 'A5', null, null, 'E5', null, 'D5', null, null, null, 'B4', null, null, null],
      everyPasses: 1,
    },
    station: 'off',
  },
};

/** Older ids still accepted by playSong (the scaffold's title/stage grooves). */
const LEGACY: Record<string, SongId> = { title: 'menu', stage1: 'a1' };

export const SONG_IDS = Object.keys(SONGS) as SongId[];

/** Resolves a song id (or a legacy alias); null for unknown ids. */
export function resolveSongId(id: string): SongId | null {
  if (id in SONGS) return id as SongId;
  return LEGACY[id] ?? null;
}

/** The chord sounding in `bar` (bars counted from the song's start). */
export function chordAt(song: SongDef, bar: number): ChordBar {
  const n = song.progression.length;
  const idx = Math.floor(Math.max(0, bar) / song.barsPerChord) % n;
  return song.progression[idx];
}

/** The pentatonic star notes sound in now: the song's override (the goodnight one first), else the stage melody's. */
export function melodyKeyFor(song: SongDef, goodnight: boolean, stage: MelodyKey): MelodyKey {
  return (goodnight ? song.goodnightMelodyKey : undefined) ?? song.melodyKey ?? stage;
}

/** Bars in one full pass of the progression. */
export function passBars(song: SongDef): number {
  return song.progression.length * song.barsPerChord;
}
