import { describe, expect, it } from 'vitest';
import { GROOVE } from '../src/audio/mix';
import { SONGS, SONG_IDS, chordAt, passBars, resolveSongId, type SongId } from '../src/audio/songs';
import { midiToFreq, noteToMidi, pitchClass, scaleNote, SCALES } from '../src/audio/theory';

/** Song data against DESIGN.md §4 (tempos, chord table, melodies, drums). */

const GAME_SONG_IDS: SongId[] = ['menu', 'menu_midnight', 'a1', 'a1_boss', 'a2', 'a2_boss', 'b1', 'b1_boss', 'b2', 'b2_boss', 'dawn'];

describe('song catalogue', () => {
  it('has every song the game asks for', () => {
    for (const id of GAME_SONG_IDS) {
      expect(SONGS[id], id).toBeDefined();
      expect(SONGS[id].id).toBe(id);
      expect(resolveSongId(id)).toBe(id);
    }
    expect(SONG_IDS.sort()).toEqual([...GAME_SONG_IDS].sort());
  });

  it('still accepts the scaffold ids and rejects unknown ones', () => {
    expect(resolveSongId('title')).toBe('menu');
    expect(resolveSongId('stage1')).toBe('a1');
    expect(resolveSongId('nope')).toBeNull();
  });

  it('uses the §4 tempos; bosses are 6 BPM faster', () => {
    expect(SONGS.menu.bpm).toBe(64);
    expect(SONGS.a1.bpm).toBe(74);
    expect(SONGS.a2.bpm).toBe(70);
    expect(SONGS.b1.bpm).toBe(80);
    expect(SONGS.b2.bpm).toBe(74);
    for (const s of ['a1', 'a2', 'b1', 'b2'] as const) {
      expect(SONGS[`${s}_boss`].bpm).toBe(SONGS[s].bpm + GROOVE.bossBpmBoost);
    }
    // the finale's phase 3 runs on a fixed 0.75 s game beat (80 BPM)
    expect(60 / SONGS.b2_boss.bpm).toBeCloseTo(0.75);
  });

  it('boss variants hold each chord for two bars and know their goodnight chord', () => {
    for (const s of Object.values(SONGS)) {
      const boss = s.id.endsWith('_boss');
      expect(s.boss).toBe(boss);
      expect(s.barsPerChord).toBe(boss ? 2 : 1);
      if (boss) expect(s.goodnight, s.id).toBeDefined();
    }
  });

  it('the dawn is rubato and has no drums; the title idles the station', () => {
    expect(SONGS.dawn.drums).toBeNull();
    expect(SONGS.dawn.rubato).toBeGreaterThan(0);
    expect(SONGS.dawn.station).toBe('off');
    expect(SONGS.menu.station).toBe('idle');
    expect(SONGS.a1.station).toBe('enemies');
  });
});

describe('chord table (§4 "Akkordfolgen")', () => {
  const voicings = (id: SongId) => SONGS[id].progression.map((c) => `${c.chord.join(' ')}|${c.bass}`);

  it('matches the voicings verbatim', () => {
    expect(voicings('menu')).toEqual(['E3 G3 B3 D4|C2', 'G3 C4 D4 E4|A2']);
    expect(voicings('a1')).toEqual(['A3 C4 E4 G4|F2', 'G3 B3 D4 E4|E2', 'F3 A3 C4 E4|D2', 'E3 G3 B3 D4|C2']);
    expect(voicings('a1_boss')).toEqual(['C4 E4 G4 B4|A2', 'E3 A3 C4 F4|F2', 'F3 A3 C4 E4|D2', 'D3 A3 B3 E4|E2']);
    expect(voicings('a2')).toEqual(['G3 B3 C4 E4|A2', 'F#3 A3 C4 E4|D2', 'F#3 A3 B3 D4|G2', 'E3 G3 B3 F#4|C2']);
    expect(voicings('a2_boss')).toEqual(['G3 B3 D4 F#4|E2', 'E3 G3 B3 D4|C2', 'G3 B3 C4 E4|A2', 'E3 A3 B3 F#4|B2']);
    expect(voicings('b1')).toEqual(['G3 Bb3 D4 F4|Eb2', 'Eb3 G3 Bb3 D4|C2', 'C4 Eb4 G4 Bb4|Ab2', 'Ab3 C4 Eb4 G4|Bb2']);
    expect(voicings('b1_boss')).toEqual(['Eb3 G3 Bb3 D4|C2', 'G3 C4 Eb4 G4|Ab2', 'Ab3 C4 Eb4 G4|F2', 'F3 C4 D4 G4|G2']);
    expect(voicings('b2')).toEqual(['F3 A3 C4 E4|D2', 'D3 F3 A3 C4|Bb2', 'Bb3 D4 F4 A4|G2', 'G3 C#4 F4|A2']);
    expect(voicings('b2_boss')).toEqual(['F3 A3 C4 E4|D2', 'Bb3 D4 F4 A4|G2', 'D3 G3 Bb3 D4|Eb2', 'D4 E4 G4|A2']);
    expect(voicings('dawn')).toEqual(['F#3 A3 C#4 E4|D2', 'F#3 G3 B3 D4|D2']);
  });

  it('every chord parses, sits above its bass, and keys never exceed 4 notes', () => {
    for (const s of Object.values(SONGS)) {
      for (const c of [...s.progression, ...(s.goodnight ? [s.goodnight] : [])]) {
        const bass = noteToMidi(c.bass);
        expect(c.chord.length).toBeGreaterThanOrEqual(3);
        expect(c.chord.length).toBeLessThanOrEqual(4);
        for (const n of c.chord) {
          expect(noteToMidi(n)).toBeGreaterThan(bass);
          expect(noteToMidi(n)).toBeGreaterThanOrEqual(noteToMidi('D3'));
          expect(noteToMidi(n)).toBeLessThanOrEqual(noteToMidi('B4'));
        }
      }
    }
  });

  it('keeps the low end clean: no bass note below 60 Hz (§4 "Tiefen")', () => {
    for (const s of Object.values(SONGS)) {
      for (const c of s.progression) expect(midiToFreq(noteToMidi(c.bass)), `${s.id} ${c.name}`).toBeGreaterThanOrEqual(60);
    }
  });

  it('chordAt walks one chord per bar (two for bosses) and loops', () => {
    expect(chordAt(SONGS.a1, 0).name).toBe('Fmaj9');
    expect(chordAt(SONGS.a1, 3).name).toBe('Cmaj9');
    expect(chordAt(SONGS.a1, 4).name).toBe('Fmaj9');
    expect(chordAt(SONGS.a1_boss, 1).name).toBe('Am9');
    expect(chordAt(SONGS.a1_boss, 2).name).toBe('Fmaj7');
    expect(passBars(SONGS.a1_boss)).toBe(8);
  });
});

describe('drums', () => {
  it('patterns are 16 steps of x / o / .', () => {
    for (const s of Object.values(SONGS)) {
      if (!s.drums) continue;
      for (const p of [s.drums.kick, s.drums.snare, s.drums.hat]) expect(p).toMatch(/^[xo.]{16}$/);
    }
    expect(SONGS.a1.drums).toEqual({ kick: 'x.....x...x.....', snare: '....x.......x..o', hat: 'x.x.x.x.x.x.x.x.' });
  });
});

describe('stage melodies (§4 table) fit stage and boss harmony', () => {
  const MELODIES = {
    a1: { root: 'C', scale: 'majorPentatonic', degrees: [2, 3, 4, 3, 5, 4, 3, 2, 1, 2, 3, 1, 0, 1, 2, 0] },
    a2: { root: 'G', scale: 'majorPentatonic', degrees: [4, 3, 2, 3, 1, 2, 0, 1, 4, 5, 4, 3, 2, 1, 2, 0] },
    b1: { root: 'Eb', scale: 'majorPentatonic', degrees: [0, 2, 3, 4, 3, 2, 3, 5, 4, 3, 2, 1, 2, 3, 1, 0] },
    b2: { root: 'D', scale: 'minorPentatonic', degrees: [3, 2, 1, 0, 1, 3, 4, 3, 5, 4, 3, 1, 2, 1, 0, 0] },
  } as const;

  for (const [stage, m] of Object.entries(MELODIES)) {
    it(`${stage}: every note is diatonic to both the stage key and the boss key`, () => {
      for (const songId of [stage, `${stage}_boss`] as SongId[]) {
        const key = SONGS[songId].key;
        const allowed = new Set(SCALES[key.scale].map((i) => (pitchClass(key.root) + i) % 12));
        for (const d of m.degrees) expect(allowed.has(pitchClass(scaleNote(m.root, m.scale, 4, d))), `${songId} degree ${d}`).toBe(true);
      }
    });
  }
});
