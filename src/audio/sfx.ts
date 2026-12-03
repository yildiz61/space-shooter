import type * as Tone from 'tone';
import type { AudioGraph } from './graph';
import { SFX_INSTRUMENT_DB as I } from './mix';
import type { SfxRule } from './sfxGate';
import { maj9, midiToNote, noteToFreq, noteToMidi, pcToNote, relativeMajorRoot, scaleNote, type ChordTones, type ScaleName } from './theory';
import type { VoicePool, MonoVoice } from './voices';

/**
 * Every SFX name the game uses. Several are older names kept as aliases of a design SFX.
 * DESIGN.md §4 "SFX": all short and soft, tuned to the chord that is sounding right now.
 */
export type SfxName =
  | 'shot' | 'hit' | 'pop' | 'star' | 'capsule' | 'weapon' | 'weaponMax' | 'hurt' | 'shield'
  | 'levelUp' | 'wish' | 'wishReady' | 'bossWarn' | 'bossPhase' | 'bossDown' | 'stageClear'
  | 'uiMove' | 'uiSelect' | 'uiBack' | 'pause' | 'constellation' | 'heart' | 'telegraph'
  | 'yawn' | 'phase' | 'bell' | 'mixtapeHit' | 'mixtapeOpen' | 'tune' | 'badge' | 'encore' | 'node'
  | 'lullaby' | 'tea' | 'wishling' | 'shootingStar' | 'calm' | 'postmark';

/** Older names → the design SFX they now play. */
export const SFX_ALIAS = {
  pop: 'calm',
  capsule: 'mixtapeOpen',
  weapon: 'badge',
  weaponMax: 'encore',
  wish: 'lullaby',
  heart: 'tea',
  bossPhase: 'phase',
} as const satisfies Partial<Record<SfxName, SfxName>>;

export type SfxKind = Exclude<SfxName, keyof typeof SFX_ALIAS | 'star'>;

export function resolveSfx(name: SfxName): SfxKind | 'star' {
  return (SFX_ALIAS as Partial<Record<SfxName, SfxKind>>)[name] ?? (name as SfxKind | 'star');
}

/** What a recipe may touch: the instruments, the harmony, and a few music-side reactions. */
export interface SfxHost {
  readonly g: AudioGraph;
  /** Tones of the chord sounding now. */
  readonly chord: ChordTones;
  /** Home key of the current song. */
  readonly key: { root: string; scale: ScaleName };
  /** Plays a note on a voice pool at a target level (dB) and remembers it for eviction. */
  voice<V extends MonoVoice>(pool: VoicePool<V>, note: string, dur: number, time: number, db: number, instrumentDb: number): V;
  noise(synth: Tone.NoiseSynth, dur: number, time: number, db: number, instrumentDb: number): void;
  pluck(note: string, time: number, db: number): void;
  /** Audio time of the next downbeat (or a beat from now when the music is stopped). */
  nextDownbeat(time: number): number;
  /** A counter that rotates through chord tones for repeated SFX (calm, bell). */
  rotate(kind: string): number;
  hitReaction(time: number): void;
  goodnight(): void;
  lullabyMusic(time: number): void;
  bossPhaseStep(): void;
}

export interface SfxRecipe {
  /** Seconds the sound occupies a voice slot (for the 8 / 3-per-kind limits). */
  dur: number;
  rule?: SfxRule;
  play(h: SfxHost, t: number): void;
}

// ------------------------------------------------------------------ pitch helpers

/** Lowest note of pitch class `pc` at or above `minNote`. */
function up(pc: number, minNote: string): string {
  const m = noteToMidi(minNote);
  const d = (((pc - (m % 12)) % 12) + 12) % 12;
  return midiToNote(m + d);
}

/** Highest note of pitch class `pc` at or below `maxNote`. */
function down(pc: number, maxNote: string): string {
  const m = noteToMidi(maxNote);
  const d = ((((m % 12) - pc) % 12) + 12) % 12;
  return midiToNote(m - d);
}

/** Major triad of the key (or its relative major) — always diatonic, always friendly. */
function homeTriad(h: SfxHost, octave: number): string[] {
  const r = relativeMajorRoot(h.key.root, h.key.scale);
  return maj9(r, octave).slice(0, 3);
}

/** Pentatonic of the key's major (relative major for minor keys). */
function homePenta(h: SfxHost, octave: number, degree: number): string {
  return scaleNote(relativeMajorRoot(h.key.root, h.key.scale), 'majorPentatonic', octave, degree);
}

function chordTone(c: ChordTones, i: number): number {
  return [c.root, c.third, c.fifth, c.ninth][((i % 4) + 4) % 4];
}

/** "Tasten-Ka-chunk": a small key press, down and up. */
function kaChunk(h: SfxHost, t: number, db: number): void {
  const g = h.g;
  h.voice(g.tok, pcToNote(h.chord.root, 5), 0.02, t, db - 6, I.tok);
  h.voice(g.tok, pcToNote(h.chord.root, 3), 0.04, t + 0.07, db - 2, I.tok);
  h.noise(g.felt, 0.02, t + 0.07, db - 8, I.felt);
}

// ------------------------------------------------------------------ the SFX table (§4)

export const SFX_RECIPES: Record<SfxKind, SfxRecipe> = {
  // player shot: muffled felt "tk" (noise 20 ms, LPF 1.2 kHz), −32 dB, ≤ 6/s
  shot: { dur: 0.04, rule: { perSec: 6 }, play: (h, t) => h.noise(h.g.felt, 0.02, t, -32, I.felt) },

  // hit on an enemy: membrane "tok" on the chord's fifth, −28 dB, ≤ 12/s
  hit: { dur: 0.12, rule: { perSec: 12 }, play: (h, t) => void h.voice(h.g.tok, pcToNote(h.chord.fifth, 3), 0.05, t, -28, I.tok) },

  // enemy calmed: a pluck on a chord tone (1, 3, 5 or 9), −20 dB, ≤ 8/s
  calm: {
    dur: 0.6,
    rule: { perSec: 8 },
    play: (h, t) => h.pluck(pcToNote(chordTone(h.chord, h.rotate('calm')), 4), t, -20),
  },

  // big enemies (and sleepy bosses) yawn: FM glide from the third down to the root, 250 ms
  yawn: {
    dur: 0.45,
    play: (h, t) => {
      const from = pcToNote(h.chord.third, 3);
      const to = down(h.chord.root, from);
      const v = h.voice(h.g.glide, from, 0.32, t, -21, I.glide);
      v.frequency.exponentialRampTo(noteToFreq(to), 0.25, t + 0.04);
    },
  },

  // node lit: arpeggio root, fifth, ninth, −16 dB
  node: {
    dur: 0.9,
    play: (h, t) => {
      const r = pcToNote(h.chord.root, 5);
      const f = up(h.chord.fifth, r);
      const n = up(h.chord.ninth, midiToNote(noteToMidi(f) + 1));
      [r, f, n].forEach((note, i) => h.voice(h.g.bell, note, 0.25, t + i * 0.11, -16 - i, I.bell));
    },
  },

  // constellation complete: the full arpeggio, and a pad swelling until the next downbeat, −14 dB
  constellation: {
    dur: 2.4,
    play: (h, t) => {
      const c = h.chord;
      const pcs = [c.root, c.third, c.fifth, ...(c.seventh !== null ? [c.seventh] : []), c.ninth];
      // stack the chord tones upward from the root, then crown it with the octave
      const notes: string[] = [pcToNote(c.root, 4)];
      for (const pc of pcs.slice(1)) notes.push(up(pc, midiToNote(noteToMidi(notes[notes.length - 1]) + 1)));
      notes.push(midiToNote(noteToMidi(notes[0]) + 12));
      notes.forEach((n, i) => h.voice(h.g.bell, midiToNote(noteToMidi(n) + 12), 0.3, t + i * 0.085, -14 - i * 0.6, I.bell));
      const swell = Math.min(3, Math.max(0.7, h.nextDownbeat(t) - t));
      [pcToNote(c.root, 3), pcToNote(c.fifth, 3), pcToNote(c.ninth, 4)].forEach((n) => h.voice(h.g.sfxPad, n, swell, t, -20, I.sfxPad));
    },
  },

  // mixtape hit: a wooden "tok", −22 dB
  mixtapeHit: { dur: 0.1, play: (h, t) => void h.voice(h.g.tok, pcToNote(h.chord.root, 5), 0.03, t, -22, I.tok) },

  // mixtape opens: a "plopp" with a major triad, −16 dB
  mixtapeOpen: {
    dur: 0.8,
    play: (h, t) => {
      const v = h.voice(h.g.sine, pcToNote(h.chord.fifth, 4), 0.08, t, -20, I.sine);
      v.frequency.exponentialRampTo(noteToFreq(pcToNote(h.chord.fifth, 3)), 0.07, t + 0.01);
      homeTriad(h, 5).forEach((n, i) => h.voice(h.g.celesta, n, 0.3, t + 0.06 + i * 0.045, -16, I.celesta));
    },
  },

  // badge grabbed: key "ka-chunk" and a fifth, −14 dB
  badge: {
    dur: 0.7,
    play: (h, t) => {
      kaChunk(h, t, -16);
      const r = pcToNote(h.chord.root, 5);
      h.voice(h.g.celesta, r, 0.35, t + 0.12, -15, I.celesta);
      h.voice(h.g.celesta, up(h.chord.fifth, r), 0.35, t + 0.12, -16, I.celesta);
    },
  },

  // ENCORE: the ka-chunk and a rising run of five notes, −14 dB
  encore: {
    dur: 1.1,
    play: (h, t) => {
      kaChunk(h, t, -18);
      for (let i = 0; i < 5; i++) h.voice(h.g.celesta, homePenta(h, 5, i), 0.3, t + 0.12 + i * 0.075, -14 - (4 - i) * 0.4, I.celesta);
    },
  },

  // player hit: a sine gliding an octave down in 0.4 s, no noise burst, −14 dB (+ music dips)
  hurt: {
    dur: 0.55,
    play: (h, t) => {
      const from = pcToNote(h.chord.root, 4);
      const v = h.voice(h.g.sine, from, 0.42, t, -14, I.sine);
      v.frequency.exponentialRampTo(noteToFreq(from) / 2, 0.4, t + 0.01);
      h.hitReaction(t);
    },
  },

  // lullaby: a reversed swell that opens into a maj9 chord, −12 dB (+ music −4 dB, music box)
  lullaby: {
    dur: 2.4,
    play: (h, t) => {
      const g = h.g;
      g.air.envelope.attack = 0.85;
      g.air.envelope.decay = 0.08;
      g.air.envelope.release = 0.3;
      g.airFilter.frequency.cancelScheduledValues(t);
      g.airFilter.frequency.setValueAtTime(300, t);
      g.airFilter.frequency.exponentialRampToValueAtTime(3200, t + 0.9);
      h.noise(g.air, 0.9, t, -20, I.air);
      const root = relativeMajorRoot(h.key.root, h.key.scale);
      const chord = maj9(root, 4);
      chord.slice(0, 4).forEach((n) => h.voice(g.sfxPad, n, 1.5, t, -14, I.sfxPad));
      chord.forEach((n, i) => h.voice(g.celesta, midiToNote(noteToMidi(n) + 12), 0.6, t + 0.9 + i * 0.035, -14, I.celesta));
      h.lullabyMusic(t);
    },
  },

  // level-up: celesta 1-3-5 (the tape stop follows via tapeStop), −14 dB
  levelUp: {
    dur: 0.6,
    play: (h, t) => homeTriad(h, 5).forEach((n, i) => h.voice(h.g.celesta, n, 0.3, t + i * 0.09, -14, I.celesta)),
  },

  // boss telegraph: the pad swells for 0.6 s, never a siren, −24 dB
  telegraph: {
    dur: 1.2,
    rule: { minGapMs: 450 },
    play: (h, t) => {
      h.voice(h.g.sfxPad, pcToNote(h.chord.root, 3), 0.6, t, -24, I.sfxPad);
      h.voice(h.g.sfxPad, pcToNote(h.chord.fifth, 3), 0.6, t, -26, I.sfxPad);
    },
  },

  // phase change: a deep FM bell, −16 dB
  phase: {
    dur: 2.2,
    play: (h, t) => {
      h.bossPhaseStep();
      h.voice(h.g.deepBell, up(h.chord.root, 'A2'), 1.2, t, -16, I.deepBell);
    },
  },

  // a wishling is coming: the star bell's "ding", octave 6, −18 dB
  wishling: { dur: 0.9, play: (h, t) => void h.voice(h.g.bell, pcToNote(h.chord.root, 6), 0.3, t, -18, I.bell) },

  // shooting star: a soft glissando 1.2 s ahead of it
  shootingStar: {
    dur: 1.2,
    play: (h, t) => {
      for (let i = 0; i < 8; i++) h.voice(h.g.bell, homePenta(h, 5, i + 1), 0.15, t + i * 0.06, -22 - i * 0.5, I.bell);
    },
  },

  // +1 lullaby from the meter: a tiny music-box chime
  wishReady: {
    dur: 0.8,
    play: (h, t) => {
      const f = pcToNote(h.chord.fifth, 5);
      h.voice(h.g.celesta, f, 0.3, t, -20, I.celesta);
      h.voice(h.g.celesta, up(h.chord.root, midiToNote(noteToMidi(f) + 1)), 0.4, t + 0.12, -18, I.celesta);
    },
  },

  // interference ahead: a low pad and a whisper of static (no rising pitch, no siren)
  bossWarn: {
    dur: 2.2,
    play: (h, t) => {
      const g = h.g;
      h.voice(g.sfxPad, pcToNote(h.chord.root, 3), 1.4, t, -22, I.sfxPad);
      h.voice(g.sfxPad, pcToNote(h.chord.fifth, 3), 1.4, t + 0.05, -24, I.sfxPad);
      g.air.envelope.attack = 0.5;
      g.air.envelope.decay = 0.5;
      g.air.envelope.release = 0.5;
      g.airFilter.frequency.cancelScheduledValues(t);
      g.airFilter.frequency.setValueAtTime(900, t);
      h.noise(g.air, 0.6, t, -32, I.air);
    },
  },

  // the stage boss falls asleep: the music shrinks to one Rhodes chord (§13 "Gute Nacht")
  bossDown: {
    dur: 1.5,
    play: (h, t) => {
      h.goodnight();
      h.voice(h.g.celesta, pcToNote(h.chord.root, 5), 0.6, t + 0.2, -20, I.celesta);
    },
  },

  stageClear: {
    dur: 1.2,
    play: (h, t) => [0, 1, 2, 5].forEach((d, i) => h.voice(h.g.celesta, homePenta(h, 5, d), 0.4, t + i * 0.16, -16, I.celesta)),
  },

  // ---------------------------------------------------------------- UI (radio knobs)
  uiMove: { dur: 0.05, rule: { minGapMs: 40 }, play: (h, t) => void h.voice(h.g.tok, homePenta(h, 5, 0), 0.02, t, -30, I.tok) },
  uiSelect: {
    dur: 0.4,
    play: (h, t) => {
      h.voice(h.g.celesta, homePenta(h, 5, 2), 0.2, t, -20, I.celesta);
      h.voice(h.g.celesta, homePenta(h, 5, 3), 0.25, t + 0.07, -20, I.celesta);
    },
  },
  uiBack: {
    dur: 0.4,
    play: (h, t) => {
      h.voice(h.g.celesta, homePenta(h, 5, 3), 0.2, t, -22, I.celesta);
      h.voice(h.g.celesta, homePenta(h, 5, 1), 0.25, t + 0.07, -22, I.celesta);
    },
  },
  pause: { dur: 0.5, play: (h, t) => void h.voice(h.g.sine, pcToNote(h.chord.root, 4), 0.22, t, -24, I.sine) },
  // turning the dial: a soft filtered "fwip" between stations
  tune: {
    dur: 0.2,
    rule: { minGapMs: 60 },
    play: (h, t) => {
      const g = h.g;
      g.air.envelope.attack = 0.015;
      g.air.envelope.decay = 0.12;
      g.air.envelope.release = 0.05;
      g.airFilter.frequency.cancelScheduledValues(t);
      g.airFilter.frequency.setValueAtTime(500, t);
      g.airFilter.frequency.exponentialRampToValueAtTime(2200, t + 0.12);
      h.noise(g.air, 0.12, t, -30, I.air);
    },
  },
  // listener mail posted: a stamp "thunk" and a small bell
  postmark: {
    dur: 0.6,
    play: (h, t) => {
      h.voice(h.g.tok, pcToNote(h.chord.root, 2), 0.05, t, -18, I.tok);
      h.voice(h.g.celesta, pcToNote(h.chord.root, 6), 0.2, t + 0.08, -22, I.celesta);
    },
  },
  // a cup of tea: a clink and a warm note
  tea: {
    dur: 0.6,
    play: (h, t) => {
      h.voice(h.g.celesta, pcToNote(h.chord.fifth, 6), 0.08, t, -21, I.celesta);
      h.voice(h.g.celesta, pcToNote(h.chord.root, 6), 0.08, t + 0.05, -25, I.celesta);
      h.voice(h.g.sine, pcToNote(h.chord.third, 4), 0.3, t + 0.04, -24, I.sine);
    },
  },
  shield: {
    dur: 0.8,
    play: (h, t) => {
      h.voice(h.g.sfxPad, pcToNote(h.chord.root, 4), 0.3, t, -22, I.sfxPad);
      h.voice(h.g.sfxPad, pcToNote(h.chord.fifth, 4), 0.3, t, -24, I.sfxPad);
    },
  },
  // a bell tone (sleepy boss hits, the ON AIR lamp going out)
  bell: {
    dur: 0.6,
    rule: { minGapMs: 90 },
    play: (h, t) => void h.voice(h.g.bell, pcToNote(chordTone(h.chord, h.rotate('bell')), 5), 0.25, t, -20, I.bell),
  },
};

/** Every SFX name (aliases included), for tests and the headless check. */
export const ALL_SFX: SfxName[] = [
  'shot', 'hit', 'pop', 'star', 'capsule', 'weapon', 'weaponMax', 'hurt', 'shield',
  'levelUp', 'wish', 'wishReady', 'bossWarn', 'bossPhase', 'bossDown', 'stageClear',
  'uiMove', 'uiSelect', 'uiBack', 'pause', 'constellation', 'heart', 'telegraph',
  'yawn', 'phase', 'bell', 'mixtapeHit', 'mixtapeOpen', 'tune', 'badge', 'encore', 'node',
  'lullaby', 'tea', 'wishling', 'shootingStar', 'calm', 'postmark',
];

