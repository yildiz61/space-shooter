import { describe, expect, it } from 'vitest';
import { SONGS, SONG_IDS, melodyKeyFor, resolveSongId, type MelodyKey } from '../src/audio/songs';
import { SCALES, pentatonicFifthDegree, pitchClass, scaleNote } from '../src/audio/theory';
import { STAGES } from '../src/data/stages';
import { audio } from '../src/audio/AudioDirector';

/** Review fixes in the audio area (tech-1, tech-3). */

const pcsOf = (root: string, scale: keyof typeof SCALES): Set<number> => new Set(SCALES[scale].map((i) => (pitchClass(root) + i) % 12));

/** Every star note a melody can play through `k`: degrees 0..15 and the big star's added fifth. */
const starPcs = (k: MelodyKey): number[] => {
  const out: number[] = [];
  for (let d = 0; d < 16; d++) {
    out.push(pitchClass(scaleNote(k.root, k.scale, 4, d)));
    out.push(pitchClass(scaleNote(k.root, k.scale, 4, pentatonicFifthDegree(d))));
  }
  return out;
};

describe('star notes follow the sounding key (tech-1, §5 "no wrong note")', () => {
  it('over the dawn every stage melody sounds in D major', () => {
    const dMajor = pcsOf(SONGS.dawn.key.root, SONGS.dawn.key.scale);
    expect(SONGS.dawn.key).toEqual({ root: 'D', scale: 'major' });
    for (const st of STAGES) {
      for (const goodnight of [false, true]) {
        const k = melodyKeyFor(SONGS.dawn, goodnight, st.melody);
        for (const pc of starPcs(k)) expect(dMajor.has(pc), `${st.id} pc ${pc}`).toBe(true);
      }
    }
  });

  it("B2's d-minor melody over the dawn has no F or C natural, and keeps its degrees", () => {
    const b2 = STAGES.find((s) => s.song === 'b2');
    expect(b2).toBeDefined();
    const k = melodyKeyFor(SONGS.dawn, false, b2!.melody);
    const notes = b2!.melody.degrees.map((d) => scaleNote(k.root, k.scale, 4, d));
    for (const n of notes) {
      expect(pitchClass(n)).not.toBe(pitchClass('F'));
      expect(pitchClass(n)).not.toBe(pitchClass('C'));
    }
    // the contour stays: a higher degree is never a lower note
    const midi = (n: string) => Number(n.slice(-1)) * 12 + pitchClass(n);
    for (let i = 1; i < notes.length; i++) {
      const a = b2!.melody.degrees[i - 1];
      const b = b2!.melody.degrees[i];
      expect(Math.sign(midi(notes[i]) - midi(notes[i - 1]))).toBe(Math.sign(b - a));
    }
  });

  it('during "Gute Nacht" each stage melody fits its boss song\'s goodnight chord key', () => {
    for (const st of STAGES) {
      const song = SONGS[resolveSongId(st.bossSong) ?? 'a1_boss'];
      const gn = song.goodnight;
      expect(gn, song.id).toBeDefined();
      // every goodnight chord is a major (maj9) tonic: its key is the major scale on the bass
      const key = pcsOf(gn!.bass.replace(/\d+$/, ''), 'major');
      for (const pc of starPcs(melodyKeyFor(song, true, st.melody))) expect(key.has(pc), `${song.id} pc ${pc}`).toBe(true);
    }
  });

  it('everywhere else the stage melody keeps its own key', () => {
    for (const id of SONG_IDS) {
      if (id === 'dawn') continue;
      for (const st of STAGES) expect(melodyKeyFor(SONGS[id], false, st.melody)).toBe(st.melody);
    }
  });
});

describe('boss phase resets when the boss leaves (tech-3)', () => {
  it('a rewind or the next stage boss starts in P1, not in the last boss P3', () => {
    audio.setIntensity(0);
    audio.setIntensity(3); // a boss arrives
    expect(audio.debugState.bossPhase).toBe(1);
    audio.setBossPhase(3);
    expect(audio.debugState.bossPhase).toBe(3);
    audio.setIntensity(1); // calmed, or rewound to the checkpoint
    expect(audio.debugState.bossPhase).toBe(1);
    audio.setIntensity(3); // the next boss (or the same one again)
    expect(audio.debugState.bossPhase).toBe(1);
    audio.setBossPhase(2);
    expect(audio.debugState.bossPhase).toBe(2);
    audio.setIntensity(0);
  });

  it('phase breaths at intensity 3 keep the phase', () => {
    audio.setIntensity(3);
    audio.setBossPhase(3);
    audio.setIntensity(3);
    expect(audio.debugState.bossPhase).toBe(3);
    audio.setIntensity(0);
  });
});
