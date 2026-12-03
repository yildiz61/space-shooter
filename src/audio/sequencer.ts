import { GROOVE } from './mix';
import { HAT_SIXTEENTHS, KIT_HALFTIME, chordAt, passBars, type ChordBar, type SongDef } from './songs';
import { pitchClass, transpose } from './theory';

/**
 * The step sequencer, as a pure function: (song, bar, step, layers, phase) → note events.
 * No Tone.js here, so every musical decision is unit-testable; the AudioDirector only plays
 * the events on the instruments at the Transport's (swung) step time.
 *
 * Layers (§4 "Adaptive Musik"):
 *   M0 keys (+ tape hiss)           always
 *   M1 kick + hats                  enemies on screen
 *   M2 snare + bass                 waves running or a boss present
 *   M3 lead                         only caught stars (not sequenced here)
 * Boss songs add the pad at intensity 3; phase 2 brings 16th hats, phase 3 bass octaves.
 * A mid-boss (intensity 3 on a stage song) switches the drums to halftime.
 */

export type MusicVoice = 'keys' | 'bass' | 'kick' | 'snare' | 'hat' | 'pad' | 'box';

export interface NoteEvent {
  voice: MusicVoice;
  /** Notes to play (drums: empty). */
  notes: string[];
  /** Length in sixteenth steps (may be fractional). */
  steps: number;
  /** Velocity 0..1. */
  vel: number;
  /** Seconds after the step time (humanize). */
  offset: number;
  /** Seconds between consecutive notes of a chord (strum / roll), lowest note first. */
  strum: number;
}

/** Which layers sound in this step (committed, or still fading out). */
export interface Layers {
  m1: boolean;
  m2: boolean;
  pad: boolean;
  halftime: boolean;
}

export interface StepInput {
  song: SongDef;
  /** Bar index since the song (or its loop) started. */
  bar: number;
  /** Sixteenth inside the bar, 0..15. */
  step: number;
  layers: Layers;
  /** Boss phase, 1-based (only boss songs care). */
  bossPhase: number;
  /** −1 in normal play; ≥ 0 = bars since the stage boss fell asleep ("Gute Nacht"). */
  goodnightBar: number;
  /** Random source in [0, 1) for humanize, ghost notes and hat dropouts. */
  rand: () => number;
}

const ev = (voice: MusicVoice, notes: string[], steps: number, vel: number, strum = 0): NoteEvent => ({
  voice,
  notes,
  steps,
  vel,
  offset: 0,
  strum,
});

/** The bass "fifth": a perfect fifth up, unless the chord carries a ♭13 (then the octave, never a ♭9 rub). */
export function bassFifth(chord: ChordBar): string {
  const root = pitchClass(chord.bass);
  const hasFlat13 = chord.chord.some((n) => (pitchClass(n) - root + 12) % 12 === 8);
  return transpose(chord.bass, hasFlat13 ? 12 : 7);
}

/** All events of one sixteenth step, humanized. */
export function planStep(input: StepInput): NoteEvent[] {
  const out = input.goodnightBar >= 0 ? planGoodnight(input) : planPlay(input);
  for (const e of out) humanize(e, input.rand);
  return out;
}

/** Humanize (§4): onsets ±8 ms, velocity ±12 %. Mutates and returns the event. */
export function humanize(e: NoteEvent, rand: () => number): NoteEvent {
  e.offset += (rand() * 2 - 1) * GROOVE.humanizeSec;
  e.vel = Math.max(0.02, Math.min(1, e.vel * (1 + (rand() * 2 - 1) * GROOVE.humanizeVel)));
  return e;
}

function planPlay(input: StepInput): NoteEvent[] {
  const { song, bar, step: s, layers, rand } = input;
  const out: NoteEvent[] = [];
  const chord = chordAt(song, bar);
  const chordBar = bar % song.barsPerChord; // 0 = the chord's first bar
  const hold = song.barsPerChord * 16 - 1;

  // ---------------------------------------------------------------- keys (M0, always)
  const top = (n: number) => chord.chord.slice(-n);
  switch (song.keys) {
    case 'lofi':
      if (chordBar === 0 && s === 0) out.push(ev('keys', chord.chord, hold, 0.5, GROOVE.strumSec));
      // held boss chords get a soft top re-strike; short enough that 4 + 2 + 2 never exceeds 6 voices
      else if (chordBar > 0 && s === 0) out.push(ev('keys', top(2), 8, 0.3, GROOVE.strumSec));
      if (s === 10) out.push(ev('keys', top(2), 5, chordBar === 0 ? 0.26 : 0.22, GROOVE.strumSec * 0.7));
      break;
    case 'sparse':
      if (chordBar === 0 && s === 0) out.push(ev('keys', chord.chord, hold, 0.46, GROOVE.strumSec * 1.4));
      if (s === 12) out.push(ev('keys', top(1), 4, 0.2));
      break;
    case 'rolled':
      if (chordBar === 0 && s === 0) out.push(ev('keys', chord.chord, hold, 0.42, 0.09));
      if (s === 8) out.push(ev('keys', top(2), 6, 0.18, 0.05));
      break;
  }

  // ---------------------------------------------------------------- bass (M2)
  if (layers.m2) out.push(...planBass(input, chord, chordBar));

  // ---------------------------------------------------------------- drums (M1 kick + hats, M2 snare)
  const kit = song.drums ? (layers.halftime ? KIT_HALFTIME : song.drums) : null;
  if (kit) {
    const hit = (pattern: string, voice: MusicVoice, vel: number, ghostVel: number) => {
      const c = pattern[s];
      if (c === 'x') out.push(ev(voice, [], 1, vel));
      else if (c === 'o' && rand() < 0.5) out.push(ev(voice, [], 1, ghostVel));
    };
    if (layers.m1) hit(kit.kick, 'kick', 0.8, 0.4);
    if (layers.m2) hit(kit.snare, 'snare', 0.6, 0.22);
    if (layers.m1) {
      const sixteenths = song.boss && input.bossPhase >= 2 && !layers.halftime;
      const pattern = sixteenths ? HAT_SIXTEENTHS : kit.hat;
      if (pattern[s] === 'x' && rand() >= GROOVE.hatDropout) {
        // offbeat eighths lean forward a little, sixteenth fills stay ghostly
        const vel = s % 2 === 1 ? 0.2 : s % 4 === 2 ? 0.5 : 0.38;
        out.push(ev('hat', [], 0.5, vel));
      }
    }
  }

  // ---------------------------------------------------------------- pad (boss, intensity 3)
  if (layers.pad && chordBar === 0 && s === 0) out.push(ev('pad', chord.chord, song.barsPerChord * 16, 0.55));

  // ---------------------------------------------------------------- music-box motif
  if (song.motif && s % 2 === 0) {
    const pass = Math.floor(bar / passBars(song));
    const every = Math.max(1, song.motif.everyPasses);
    if (pass % every === every - 1) {
      const slot = (bar % passBars(song)) * 8 + s / 2;
      const note = song.motif.notes[slot % song.motif.notes.length];
      if (note) out.push(ev('box', [note], 3, 0.36));
    }
  }
  return out;
}

function planBass(input: StepInput, chord: ChordBar, chordBar: number): NoteEvent[] {
  const { song, step: s } = input;
  const R = chord.bass;
  const out: NoteEvent[] = [];
  // boss phase 3: bass octaves on the eighths (portamento makes them bounce, not bark)
  if (song.boss && input.bossPhase >= 3 && song.bass === 'walk') {
    if (s % 2 === 0) out.push(ev('bass', [s % 4 === 0 ? R : transpose(R, 12)], 1.6, s % 4 === 0 ? 0.62 : 0.48));
    return out;
  }
  switch (song.bass) {
    case 'walk': {
      const first = chordBar === 0;
      const last = chordBar === song.barsPerChord - 1;
      if (s === 0) out.push(ev('bass', [R], first && song.barsPerChord > 1 ? 8 : 6, first ? 0.72 : 0.6));
      if (s === 7 && !(first && song.barsPerChord > 1)) out.push(ev('bass', [R], 1, 0.3));
      if (s === 10) out.push(ev('bass', [bassFifth(chord)], 3, 0.5));
      if (s === 14 && last) out.push(ev('bass', [transpose(R, 12)], 1, 0.28));
      break;
    }
    case 'soft':
      if (s === 0) out.push(ev('bass', [R], 10, 0.6));
      if (s === 12) out.push(ev('bass', [bassFifth(chord)], 3, 0.38));
      break;
    case 'pedal':
      if (s === 0 && input.bar % 2 === 0) out.push(ev('bass', [R], 31, 0.45));
      break;
  }
  return out;
}

/** Music-box arpeggio over the goodnight chord: up and gently down across two bars of eighths. */
const GOODNIGHT_ARP: (number | null)[] = [0, 1, 2, 3, 2, 1, 2, 3, 3, 2, 1, 0, 1, 0, null, null];

/**
 * "Boss beruhigt" (§4): only one tonic chord on the Rhodes remains (2 bars), then a music-box
 * arpeggio over the star rain; afterwards the chord returns softly every two bars until the next
 * song starts (the postcard should never sit in silence).
 */
function planGoodnight(input: StepInput): NoteEvent[] {
  const { song, goodnightBar: g, step: s } = input;
  const chord = song.goodnight ?? chordAt(song, 0);
  const out: NoteEvent[] = [];
  if (g === 0 && s === 0) out.push(ev('keys', chord.chord, 31, 0.5, GROOVE.strumSec * 2));
  if ((g === 2 || g === 3) && s % 2 === 0) {
    const idx = GOODNIGHT_ARP[(g - 2) * 8 + s / 2];
    if (idx !== null) {
      const note = transpose(chord.chord[Math.min(idx, chord.chord.length - 1)], 24);
      out.push(ev('box', [note], 4, 0.4 - (g - 2) * 0.08));
    }
  }
  if (g >= 4 && g % 2 === 0 && s === 0) out.push(ev('keys', chord.chord, 31, 0.26, GROOVE.strumSec * 2));
  return out;
}

/** Dawn rubato: a new tempo target per bar within ±amount BPM of the base. */
export function rubatoBpm(base: number, amount: number, rand: () => number): number {
  return amount <= 0 ? base : base + (rand() * 2 - 1) * amount;
}
