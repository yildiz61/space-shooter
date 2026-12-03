import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/data/stages';
import { SONGS, resolveSongId } from '../src/audio/songs';

/**
 * Cross-package seams (stage data ↔ audio ↔ sky ↔ finale). The ids below are the ones other modules
 * key on: Background picks its signature layer by stage id, Finale.ts names the snow stage and the
 * finale boss, and the AudioDirector plays StageDef.song / bossSong.
 */
describe('seams', () => {
  it('the cassette runs A1, A2, B1, B2 with the ids the sky and the finale expect', () => {
    expect(STAGES.map((s) => s.side)).toEqual(['A1', 'A2', 'B1', 'B2']);
    expect(STAGES.map((s) => s.id)).toEqual(['a1_tuning_in', 'a2_tape_nebula', 'b1_milky_way', 'b2_three_am']);
    expect(STAGES[3].boss).toBe('sleepless_sky');
  });

  it('every stage song and boss song is implemented by the audio engine', () => {
    for (const st of STAGES) {
      expect(resolveSongId(st.song), `${st.id} song`).toBe(st.song);
      expect(resolveSongId(st.bossSong), `${st.id} bossSong`).toBe(st.bossSong);
      expect(SONGS[st.song as keyof typeof SONGS].boss ?? false).toBe(false);
      expect(SONGS[st.bossSong as keyof typeof SONGS].boss).toBe(true);
    }
  });

  it('the station clock keeps running from one stage into the next', () => {
    for (let i = 1; i < STAGES.length; i++) expect(STAGES[i].clockStart).toBe(STAGES[i - 1].clockEnd);
  });

  it('every boss and mid-boss id is unique across the cassette', () => {
    const ids = STAGES.flatMap((s) => [s.midBoss, s.boss]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
