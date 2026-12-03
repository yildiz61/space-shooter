/** Tiny music-theory helpers (pure, unit-testable). */

const NOTE_INDEX: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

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
