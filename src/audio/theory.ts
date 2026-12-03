/**
 * Tiny music-theory helpers (pure, no Tone.js, unit-testable). DESIGN.md §0.5: theory lives here,
 * there are no extra npm dependencies. Every tonal SFX and the star melody get their pitches here.
 */

const NOTE_INDEX: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Relative majors of the game's minor keys read best with flats (c minor → Eb, not D#). */
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** "A#3" -> 58 (MIDI). */
export function noteToMidi(note: string): number {
  const m = /^([A-G](?:#|b)?)(-?\d)$/.exec(note.trim());
  if (!m) throw new Error(`bad note ${note}`);
  return (Number(m[2]) + 1) * 12 + NOTE_INDEX[m[1]];
}

export function midiToNote(midi: number): string {
  const n = Math.round(midi);
  return `${SHARP_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function noteToFreq(note: string): number {
  return midiToFreq(noteToMidi(note));
}

export function transpose(note: string, semitones: number): string {
  return midiToNote(noteToMidi(note) + semitones);
}

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
} as const;
export type ScaleName = keyof typeof SCALES;

/**
 * Returns the n-th degree of a scale as a note name, e.g. scaleNote('F', 'majorPentatonic', 4, 7) -> 'C5'.
 * Degrees beyond the scale length wrap into higher octaves; negative degrees go down.
 */
export function scaleNote(root: string, scale: ScaleName, octave: number, degree: number): string {
  const steps = SCALES[scale];
  const len = steps.length;
  const oct = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  const midi = noteToMidi(`${root}${octave}`) + steps[idx] + oct * 12;
  return midiToNote(midi);
}

/** Chord tones for a voiced chord written as note list; helper to raise/lower a voicing by octaves. */
export function shiftOctave(notes: readonly string[], octaves: number): string[] {
  return notes.map((n) => transpose(n, octaves * 12));
}

// ------------------------------------------------------------------ chords

/** Pitch class 0..11 of a note name with or without octave ("Eb", "Eb3"). */
export function pitchClass(note: string): number {
  const m = /^([A-G](?:#|b)?)/.exec(note.trim());
  if (!m || !(m[1] in NOTE_INDEX)) throw new Error(`bad note ${note}`);
  return NOTE_INDEX[m[1]];
}

/** The note of pitch class `pc` inside `octave` (C-based octaves, like scientific pitch). */
export function pcToNote(pc: number, octave: number): string {
  return midiToNote((octave + 1) * 12 + (((pc % 12) + 12) % 12));
}

/**
 * The functional tones of a voiced chord, as pitch classes. The bass note is the root.
 * Sus chords have no third: the fourth stands in. Missing fifths fall back to the perfect fifth,
 * missing ninths to the major ninth (both always consonant with lofi extended chords).
 */
export interface ChordTones {
  root: number;
  third: number;
  fifth: number;
  seventh: number | null;
  ninth: number;
  /** True for minor-third chords. */
  minor: boolean;
}

export function chordTones(voicing: readonly string[], bass: string): ChordTones {
  const root = pitchClass(bass);
  const rel = new Set(voicing.map((n) => (pitchClass(n) - root + 12) % 12));
  const has = (i: number) => rel.has(i);
  const minor = has(3) && !has(4);
  const third = has(4) ? 4 : has(3) ? 3 : 5; // sus4 → fourth
  const fifth = has(7) ? 7 : has(8) && !has(9) ? 8 : has(6) && !has(5) ? 6 : 7;
  const seventh = has(11) ? 11 : has(10) ? 10 : null;
  const ninth = has(2) ? 2 : has(1) ? 1 : 2;
  const at = (i: number) => (root + i) % 12;
  return { root, third: at(third), fifth: at(fifth), seventh: seventh === null ? null : at(seventh), ninth: at(ninth), minor };
}

/**
 * The "fifth" a big star adds on top of the melody note: three pentatonic steps up. In both
 * pentatonic scales that is a perfect fifth for four of five degrees and a sweet minor sixth for
 * the fifth one, and it always stays inside the scale (no wrong notes, ever).
 */
export function pentatonicFifthDegree(degree: number): number {
  return degree + 3;
}

/** Root of the major key that shares the scale's notes (the key itself, or the relative major). */
export function relativeMajorRoot(root: string, scale: ScaleName): string {
  const minorish = scale === 'minor' || scale === 'minorPentatonic' || scale === 'dorian';
  return minorish ? FLAT_NAMES[(pitchClass(root) + 3) % 12] : root;
}

/** Notes of a major ninth chord (1 3 5 7 9) on `root`, starting in `octave`. */
export function maj9(root: string, octave: number): string[] {
  const base = noteToMidi(`${SHARP_NAMES[pitchClass(root)]}${octave}`);
  return [0, 4, 7, 11, 14].map((i) => midiToNote(base + i));
}

// ------------------------------------------------------------------ levels

export function dbToGain(db: number): number {
  return db === -Infinity ? 0 : Math.pow(10, db / 20);
}

export function gainToDb(g: number): number {
  return g <= 0.00001 ? -Infinity : 20 * Math.log10(g);
}

/**
 * Volume slider (0..1) to decibels. Squared ("audio taper") so the slider feels even: 0.5 is
 * about −12 dB, not the barely-quieter −6 dB of a linear fader.
 */
export function sliderToDb(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.001 ? -Infinity : 40 * Math.log10(c);
}

/**
 * Velocity that makes an instrument set to `instrumentDb` sound at `targetDb` (clamped to 0..1).
 * Shared SFX instruments sit at the loudest level they are used at; quieter uses scale down.
 */
export function velocityFor(targetDb: number, instrumentDb: number): number {
  return Math.max(0, Math.min(1, dbToGain(targetDb - instrumentDb)));
}

// ------------------------------------------------------------------ time

/**
 * Swing delay (seconds) of a sixteenth inside its beat, matching Tone.Transport's swing with
 * swingSubdivision "8n": offbeat eighths move by swing · beat/3, the 16ths around them by sin(π/4)
 * of that, and the beat itself stays put.
 */
export function swingOffset(sixteenthInBeat: number, swing: number, secPerBeat: number): number {
  const i = ((sixteenthInBeat % 4) + 4) % 4;
  if (i === 0 || swing <= 0) return 0;
  return Math.sin((i / 4) * Math.PI) * swing * (secPerBeat / 3);
}

export function secondsPerBeat(bpm: number): number {
  return 60 / bpm;
}
