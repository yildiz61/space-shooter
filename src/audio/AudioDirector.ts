import * as Tone from 'tone';
import { settings } from '../core/settings';
import { TypedEmitter } from '../core/emitter';
import { SONGS, type SongDef, type SongId } from './songs';
import { scaleNote, transpose } from './theory';

/**
 * Procedural lofi soundtrack + musical SFX, all synthesized with Tone.js (no audio files).
 *
 * Signal flow:
 *   keys/bass/melody/drums -> musicBus -> wobble (tape) -> warmth lowpass -> muffle lowpass -> musicVol ─┐
 *   crackle --------------------------------------------------------------------------------> musicVol ─┤
 *   sfx synths -> sfxBus -> sfxVol ────────────────────────────────────────────────────────────────────┤
 *                                                                              master comp -> limiter -> out
 *
 * One 16th-note step loop drives every musical layer, so switching songs is just swapping data
 * at the next bar line. Layers fade in/out with gameplay "intensity" (0 menu … 3 boss).
 */

export type SfxName =
  | 'shot' | 'hit' | 'pop' | 'star' | 'capsule' | 'weapon' | 'weaponMax' | 'hurt' | 'shield'
  | 'levelUp' | 'wish' | 'wishReady' | 'bossWarn' | 'bossPhase' | 'bossDown' | 'stageClear'
  | 'uiMove' | 'uiSelect' | 'uiBack' | 'pause' | 'constellation' | 'heart' | 'telegraph'
  | 'yawn' | 'phase' | 'bell' | 'mixtapeHit' | 'mixtapeOpen' | 'tune' | 'badge' | 'encore' | 'node'
  | 'lullaby' | 'tea' | 'wishling' | 'shootingStar' | 'calm' | 'postmark';

/** Interim mapping of design SFX onto the existing voices (replaced by the full §4 audio pass). */
const ALIAS: Partial<Record<SfxName, SfxName>> = {
  yawn: 'shield', phase: 'bossPhase', mixtapeHit: 'hit', mixtapeOpen: 'capsule', tune: 'uiMove', badge: 'weapon',
  encore: 'weaponMax', node: 'constellation', lullaby: 'wish', tea: 'heart', wishling: 'wishReady', shootingStar: 'wishReady',
  calm: 'pop', postmark: 'pause', bell: 'uiSelect',
};

type AudioEvents = {
  /** Fired (on the audio clock, via Tone.Draw) once per quarter note: payload = beat index within the bar (0..3). */
  beat: number;
  /** Fired once per bar. */
  bar: number;
};

const dbFromGain = (g: number) => (g <= 0.0001 ? -Infinity : 20 * Math.log10(g));

class AudioDirectorImpl extends TypedEmitter<AudioEvents> {
  private started = false;
  private starting: Promise<void> | null = null;
  private song: SongDef = SONGS.title;
  private nextSong: SongDef | null = null;
  private step = 0;
  private bar = 0;
  private intensity = 0;
  private layerGain = { drums: 0, bass: 0, melody: 0, keys: 1 };
  private lastSfx: Partial<Record<SfxName, number>> = {};
  private starCombo = 0;
  private starComboTime = 0;
  private melodyPos = 0;
  private musicPlaying = false;

  // nodes (created lazily after the user gesture)
  private musicVol!: Tone.Volume;
  private sfxVol!: Tone.Volume;
  private muffle!: Tone.Filter;
  private warmth!: Tone.Filter;
  private keys!: Tone.PolySynth<Tone.FMSynth>;
  private keysVol!: Tone.Volume;
  private bass!: Tone.MonoSynth;
  private bassVol!: Tone.Volume;
  private melody!: Tone.PluckSynth;
  private melodyVol!: Tone.Volume;
  private kick!: Tone.MembraneSynth;
  private snare!: Tone.NoiseSynth;
  private hat!: Tone.NoiseSynth;
  private drumVol!: Tone.Volume;
  private crackle!: Tone.Player;
  private bell!: Tone.PolySynth<Tone.FMSynth>;
  private soft!: Tone.PolySynth<Tone.Synth>;
  private thud!: Tone.MembraneSynth;
  private tick!: Tone.MembraneSynth;
  private air!: Tone.NoiseSynth;
  private airFilter!: Tone.AutoFilter;
  private pad!: Tone.PolySynth<Tone.AMSynth>;

  get isReady(): boolean {
    return this.started;
  }

  /** Must be called from a user gesture (click / key / touch). Safe to call repeatedly. */
  unlock(): Promise<void> {
    if (this.started) return Promise.resolve();
    if (this.starting) return this.starting;
    this.starting = (async () => {
      try {
        await Tone.start();
        this.build();
        this.started = true;
        settings.on('change', () => this.applyVolumes());
        this.applyVolumes();
      } catch (e) {
        console.warn('audio unavailable', e);
      }
    })();
    return this.starting;
  }

  private build(): void {
    const master = new Tone.Compressor({ threshold: -18, ratio: 3, attack: 0.01, release: 0.25 });
    const limiter = new Tone.Limiter(-3);
    master.connect(limiter);
    limiter.toDestination();

    this.musicVol = new Tone.Volume(-6).connect(master);
    this.sfxVol = new Tone.Volume(-6).connect(master);

    // Music chain: tape wobble -> warm lowpass -> muffle (pause menus)
    this.muffle = new Tone.Filter({ type: 'lowpass', frequency: 20000, Q: 0.5 }).connect(this.musicVol);
    this.warmth = new Tone.Filter({ type: 'lowpass', frequency: 4200, Q: 0.3, rolloff: -12 }).connect(this.muffle);
    const wobble = new Tone.Vibrato({ frequency: 0.35, depth: 0.06, wet: 1 }).connect(this.warmth);
    const reverb = new Tone.Reverb({ decay: 3.2, preDelay: 0.02, wet: 0.28 }).connect(wobble);
    const chorus = new Tone.Chorus({ frequency: 0.6, delayTime: 4, depth: 0.35, wet: 0.45 }).start().connect(reverb);

    // Rhodes-ish electric piano: FM with harmonicity 1 and a fast-decaying modulation "bark".
    this.keysVol = new Tone.Volume(-13).connect(chorus);
    this.keys = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 1,
      modulationIndex: 2.2,
      oscillator: { type: 'sine' },
      modulation: { type: 'sine' },
      envelope: { attack: 0.012, decay: 1.6, sustain: 0.35, release: 1.8 },
      modulationEnvelope: { attack: 0.005, decay: 0.35, sustain: 0.15, release: 0.8 },
    }).connect(this.keysVol);
    this.keys.maxPolyphony = 24;

    this.bassVol = new Tone.Volume(-12).connect(wobble);
    this.bass = new Tone.MonoSynth({
      oscillator: { type: 'triangle' },
      filter: { type: 'lowpass', Q: 1, rolloff: -24 },
      envelope: { attack: 0.01, decay: 0.5, sustain: 0.5, release: 0.4 },
      filterEnvelope: { attack: 0.01, decay: 0.3, sustain: 0.2, release: 0.4, baseFrequency: 120, octaves: 2.2 },
    }).connect(this.bassVol);

    this.melodyVol = new Tone.Volume(-15).connect(reverb);
    this.melody = new Tone.PluckSynth({ attackNoise: 0.6, dampening: 2600, resonance: 0.92 }).connect(this.melodyVol);

    // Dusty drum kit: everything through a gentle lowpass so nothing is sharp.
    const drumTone = new Tone.Filter({ type: 'lowpass', frequency: 5200, Q: 0.2 }).connect(wobble);
    this.drumVol = new Tone.Volume(-10).connect(drumTone);
    this.kick = new Tone.MembraneSynth({
      pitchDecay: 0.045, octaves: 5,
      envelope: { attack: 0.001, decay: 0.38, sustain: 0, release: 0.1 },
    }).connect(this.drumVol);
    this.kick.volume.value = -2;
    const snareBand = new Tone.Filter({ type: 'bandpass', frequency: 1700, Q: 0.7 }).connect(this.drumVol);
    this.snare = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.05 } }).connect(snareBand);
    this.snare.volume.value = -6;
    const hatHp = new Tone.Filter({ type: 'highpass', frequency: 6500 }).connect(this.drumVol);
    this.hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.02 } }).connect(hatHp);
    this.hat.volume.value = -17;

    // Vinyl crackle: a generated, looping buffer of sparse clicks over a whisper of hiss.
    this.crackle = new Tone.Player(Tone.ToneAudioBuffer.fromArray(makeCrackle(Tone.getContext().sampleRate))).connect(this.musicVol);
    this.crackle.loop = true;
    this.crackle.volume.value = -30;

    // ---------------------------------------------------------------- SFX
    const sfxVerb = new Tone.Reverb({ decay: 1.8, wet: 0.22 }).connect(this.sfxVol);
    this.bell = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 3.01,
      modulationIndex: 6,
      oscillator: { type: 'sine' },
      modulation: { type: 'sine' },
      envelope: { attack: 0.002, decay: 0.6, sustain: 0, release: 0.6 },
      modulationEnvelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.2 },
    }).connect(sfxVerb);
    this.bell.maxPolyphony = 20;
    this.bell.volume.value = -14;
    this.soft = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.005, decay: 0.25, sustain: 0.1, release: 0.4 },
    }).connect(sfxVerb);
    this.soft.maxPolyphony = 12;
    this.soft.volume.value = -14;
    this.thud = new Tone.MembraneSynth({ pitchDecay: 0.08, octaves: 3, envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.1 } }).connect(this.sfxVol);
    this.thud.volume.value = -10;
    this.tick = new Tone.MembraneSynth({ pitchDecay: 0.01, octaves: 2, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 } }).connect(this.sfxVol);
    this.tick.volume.value = -26;
    this.airFilter = new Tone.AutoFilter({ frequency: 0.5, baseFrequency: 400, octaves: 4, depth: 1 }).start().connect(sfxVerb);
    this.air = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.35, decay: 0.6, sustain: 0.2, release: 0.9 } }).connect(this.airFilter);
    this.air.volume.value = -20;
    this.pad = new Tone.PolySynth(Tone.AMSynth, {
      harmonicity: 1.5,
      envelope: { attack: 0.6, decay: 0.8, sustain: 0.6, release: 2.2 },
    }).connect(sfxVerb);
    this.pad.maxPolyphony = 14;
    this.pad.volume.value = -20;

    const transport = Tone.getTransport();
    transport.scheduleRepeat((time) => this.onStep(time), '16n', 0);
  }

  private applyVolumes(): void {
    if (!this.started) return;
    this.musicVol.volume.rampTo(dbFromGain(settings.get('musicVolume')) - 6, 0.1);
    this.sfxVol.volume.rampTo(dbFromGain(settings.get('sfxVolume')) - 6, 0.1);
  }

  // ------------------------------------------------------------------ music API

  playSong(id: SongId): void {
    const def = SONGS[id];
    if (!this.started) {
      this.song = def;
      return;
    }
    const transport = Tone.getTransport();
    if (!this.musicPlaying) {
      this.song = def;
      this.step = 0;
      this.bar = 0;
      this.applySongParams(true);
      transport.start('+0.05');
      this.crackle.start();
      this.musicPlaying = true;
      return;
    }
    if (def.id !== this.song.id) this.nextSong = def; // swapped at the next bar line
  }

  /** Plays a song by (design) id; unknown ids fall back to the stage groove until §4 songs land. */
  playSongById(id: string): void {
    this.playSong((id in SONGS ? id : id === 'menu' ? 'title' : 'stage1') as SongId);
  }

  stopMusic(): void {
    if (!this.started || !this.musicPlaying) return;
    Tone.getTransport().stop();
    this.crackle.stop();
    this.keys.releaseAll();
    this.musicPlaying = false;
  }

  private applySongParams(immediate: boolean): void {
    const transport = Tone.getTransport();
    if (immediate) transport.bpm.value = this.song.bpm;
    else transport.bpm.rampTo(this.song.bpm, 2);
    transport.swing = this.song.swing;
    transport.swingSubdivision = '16n';
    this.warmth.frequency.rampTo(this.song.brightness, immediate ? 0.01 : 2);
    this.melodyPos = 0;
  }

  /** 0 = menu (keys + crackle), 1 = calm play (+bass, light drums), 2 = full groove (+melody), 3 = boss variation. */
  setIntensity(level: number): void {
    this.intensity = Math.max(0, Math.min(3, level));
  }

  /** Pause/menus: muffles the music as if heard through a wall. */
  setMuffled(on: boolean): void {
    if (!this.started) return;
    this.muffle.frequency.rampTo(on ? 650 : 20000, 0.35);
  }

  private onStep(time: number): void {
    const song = this.song;
    const s = this.step % 16;
    if (s === 0) {
      if (this.nextSong) {
        this.song = this.nextSong;
        this.nextSong = null;
        this.applySongParams(false);
        this.bar = 0;
      }
      const barIdx = this.bar;
      Tone.getDraw().schedule(() => this.emit('bar', barIdx), time);
    }
    if (s % 4 === 0) {
      const beat = s / 4;
      Tone.getDraw().schedule(() => this.emit('beat', beat), time);
    }

    // Smoothly approach the layer mix for the current intensity.
    const target = song.layers;
    const lerp = (cur: number, on: boolean) => cur + ((on ? 1 : 0) - cur) * 0.08;
    this.layerGain.drums = lerp(this.layerGain.drums, this.intensity >= target.drums);
    this.layerGain.bass = lerp(this.layerGain.bass, this.intensity >= target.bass);
    this.layerGain.melody = lerp(this.layerGain.melody, this.intensity >= target.melody);

    const prog = this.intensity >= 3 && song.bossProgression ? song.bossProgression : song.progression;
    const chord = prog[this.bar % prog.length];
    const human = () => (Math.random() - 0.5) * 0.012;
    const vel = (base: number) => Math.max(0.05, Math.min(1, base + (Math.random() - 0.5) * 0.15));

    // Keys: chord on beat 1, soft re-strike on the "and" of 3 (classic lofi comping).
    if (s === 0) this.keys.triggerAttackRelease(chord.chord, '2n.', time + human(), vel(0.42));
    if (song.chordRhythm === 'stabs' && (s === 10 || s === 14)) this.keys.triggerAttackRelease(chord.chord.slice(1), '8n', time + human(), vel(0.22));
    if (song.chordRhythm === 'halves' && s === 8) this.keys.triggerAttackRelease(chord.chord, '4n.', time + human(), vel(0.3));

    // Bass
    if (this.layerGain.bass > 0.05) {
      const bv = 0.55 * this.layerGain.bass;
      if (s === 0) this.bass.triggerAttackRelease(chord.bass, '4n.', time, vel(bv));
      if (s === 7) this.bass.triggerAttackRelease(chord.bass, '16n', time, vel(bv * 0.6));
      if (s === 10) this.bass.triggerAttackRelease(transport7th(chord.bass), '8n', time, vel(bv * 0.8));
    }

    // Drums
    if (this.layerGain.drums > 0.05) {
      const g = this.layerGain.drums;
      const d = song.drums;
      if (d.kick[s] === 'x') this.kick.triggerAttackRelease('C1', '8n', time, vel(0.8 * g));
      if (d.snare[s] === 'x') this.snare.triggerAttackRelease('16n', time + 0.006, vel(0.55 * g));
      if (d.hat[s] === 'x' || (d.hat[s] === 'o' && Math.random() < 0.5)) this.hat.triggerAttackRelease('32n', time + human(), vel((s % 4 === 2 ? 0.5 : 0.32) * g));
    }

    // Melody: sparse pentatonic noodles, walking mostly stepwise.
    if (this.layerGain.melody > 0.05 && s % 2 === 0 && Math.random() < song.melodyDensity) {
      this.melodyPos += Math.random() < 0.7 ? (Math.random() < 0.5 ? -1 : 1) : Math.random() < 0.5 ? -2 : 2;
      this.melodyPos = Math.max(-2, Math.min(9, this.melodyPos));
      const note = scaleNote(song.key.root, 'majorPentatonic', 4, this.melodyPos + (song.key.scale === 'minor' || song.key.scale === 'dorian' ? 5 : 0));
      this.melody.triggerAttackRelease(note, '8n', time + human(), vel(0.5 * this.layerGain.melody));
    }

    this.step++;
    if (this.step % 16 === 0) this.bar++;
  }

  // ------------------------------------------------------------------ SFX

  /** Notes of the current key's pentatonic, starting at `octave`. */
  private penta(octave: number, degree: number): string {
    const k = this.song.key;
    const isMinor = k.scale === 'minor' || k.scale === 'dorian';
    return scaleNote(k.root, isMinor ? 'minorPentatonic' : 'majorPentatonic', octave, degree);
  }

  /** Stage lead melody (16 degrees) played one note per caught star (DESIGN.md §5 "Harmonie"). */
  private melodyDef: { root: string; scale: 'majorPentatonic' | 'minorPentatonic'; degrees: number[] } = { root: 'C', scale: 'majorPentatonic', degrees: [2, 3, 4, 3, 5, 4, 3, 2, 1, 2, 3, 1, 0, 1, 2, 0] };
  private melodyIdx = 0;
  private lastStarNote = -1;

  setMelody(root: string, scale: 'majorPentatonic' | 'minorPentatonic', degrees: number[]): void {
    this.melodyDef = { root, scale, degrees };
    this.melodyIdx = 0;
  }

  /** Plays the next melody note (a big star adds the fifth). Never resets within a stage. */
  starNote(big = false): void {
    if (!this.started) return;
    const now = Tone.now();
    if (now - this.lastStarNote < 0.045) return;
    this.lastStarNote = now;
    const m = this.melodyDef;
    const deg = m.degrees[this.melodyIdx % m.degrees.length];
    this.melodyIdx++;
    try {
      const note = scaleNote(m.root, m.scale, 5, deg);
      this.bell.triggerAttackRelease(big ? [note, transpose(note, 7)] : note, '16n', now + 0.005, 0.32);
    } catch {
      /* ignore */
    }
  }

  /** Level-up / tea break "tape stop": music detunes down and stops; reverse on resume. */
  tapeStop(on: boolean): void {
    if (!this.started) return;
    this.setMuffled(on);
    const tr = Tone.getTransport();
    if (on) tr.pause('+0.4');
    else if (this.musicPlaying) tr.start('+0.05');
  }

  /** Radio in the next room: one signal left. */
  setLowSignal(on: boolean): void {
    if (!this.started) return;
    this.warmth.frequency.rampTo(on ? 1200 : this.song.brightness, 2);
  }

  sfx(name: SfxName, opts: { pitch?: number } = {}): void {
    if (!this.started) return;
    name = ALIAS[name] ?? name;
    const now = Tone.now();
    // Per-sound rate limiting keeps busy moments from turning into noise.
    const minGap: Partial<Record<SfxName, number>> = { shot: 0.11, hit: 0.07, pop: 0.06, star: 0.035, telegraph: 0.25, uiMove: 0.04 };
    const last = this.lastSfx[name] ?? -1;
    if (now - last < (minGap[name] ?? 0.02)) return;
    this.lastSfx[name] = now;
    const t = now + 0.005;
    try {
      switch (name) {
        case 'shot':
          this.tick.triggerAttackRelease(this.penta(4, (opts.pitch ?? 0) % 5), '64n', t, 0.35);
          break;
        case 'hit':
          this.tick.triggerAttackRelease(this.penta(3, 2), '64n', t, 0.5);
          break;
        case 'pop':
          this.soft.triggerAttackRelease([this.penta(4, Math.floor(Math.random() * 5))], '16n', t, 0.45);
          this.thud.triggerAttackRelease('G2', '16n', t, 0.25);
          break;
        case 'star': {
          // Consecutive stars climb the scale — the signature "twinkle run".
          if (now - this.starComboTime > 1.1) this.starCombo = 0;
          this.starComboTime = now;
          const deg = Math.min(this.starCombo, 14);
          this.starCombo++;
          this.bell.triggerAttackRelease(this.penta(5, deg), '16n', t, 0.35);
          break;
        }
        case 'capsule':
          this.bell.triggerAttackRelease([this.penta(5, 0), this.penta(5, 2)], '8n', t, 0.4);
          break;
        case 'weapon':
          [0, 2, 4].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '8n', t + i * 0.07, 0.45));
          break;
        case 'weaponMax':
          [0, 2, 4, 5, 7].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '8n', t + i * 0.06, 0.45));
          break;
        case 'hurt':
          this.thud.triggerAttackRelease('D2', '8n', t, 0.7);
          this.soft.triggerAttackRelease([this.penta(3, 1), this.penta(3, 0)], '8n', t + 0.06, 0.35);
          break;
        case 'shield':
          this.pad.triggerAttackRelease([this.penta(4, 0), this.penta(4, 3)], '8n', t, 0.4);
          break;
        case 'heart':
          this.bell.triggerAttackRelease([this.penta(5, 0), this.penta(5, 3), this.penta(6, 0)], '8n', t, 0.4);
          break;
        case 'levelUp':
          [0, 1, 2, 3, 4, 5, 7].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '8n', t + i * 0.075, 0.42));
          this.pad.triggerAttackRelease(this.song.progression[0].chord, '1n', t, 0.35);
          break;
        case 'wishReady':
          this.bell.triggerAttackRelease([this.penta(6, 0), this.penta(6, 2)], '4n', t, 0.3);
          break;
        case 'wish':
          this.air.triggerAttackRelease('1n', t, 0.8);
          this.pad.triggerAttackRelease(this.song.progression[0].chord.map((n) => transpose(n, 12)), '1n', t + 0.1, 0.5);
          [0, 2, 4, 7, 9].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '8n', t + 0.25 + i * 0.09, 0.32));
          break;
        case 'constellation':
          [0, 4, 7, 9, 12].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '4n', t + i * 0.12, 0.35));
          break;
        case 'bossWarn':
          this.pad.triggerAttackRelease([this.penta(2, 0), this.penta(3, 0), this.penta(3, 2)], '1m', t, 0.55);
          this.air.triggerAttackRelease('2n', t, 0.5);
          break;
        case 'bossPhase':
          this.pad.triggerAttackRelease([this.penta(3, 0), this.penta(3, 3)], '2n', t, 0.5);
          break;
        case 'bossDown':
          this.pad.triggerAttackRelease(this.song.progression[0].chord, '1m', t, 0.6);
          [0, 2, 4, 5, 7, 9, 10, 12].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '8n', t + 0.2 + i * 0.1, 0.38));
          break;
        case 'stageClear':
          [0, 2, 4, 7].forEach((d, i) => this.bell.triggerAttackRelease(this.penta(5, d), '4n', t + i * 0.16, 0.42));
          break;
        case 'telegraph':
          this.soft.triggerAttackRelease([this.penta(3, 4)], '32n', t, 0.15);
          break;
        case 'uiMove':
          this.tick.triggerAttackRelease(this.penta(5, 0), '64n', t, 0.5);
          break;
        case 'uiSelect':
          this.bell.triggerAttackRelease([this.penta(5, 2), this.penta(5, 4)], '16n', t, 0.35);
          break;
        case 'uiBack':
          this.bell.triggerAttackRelease([this.penta(4, 4), this.penta(4, 2)], '16n', t, 0.3);
          break;
        case 'pause':
          this.soft.triggerAttackRelease([this.penta(4, 0)], '8n', t, 0.3);
          break;
      }
    } catch {
      /* voice stealing edge-cases must never crash gameplay */
    }
  }
}

/** Approach note a fifth above (common lofi bass walk). */
function transport7th(note: string): string {
  return transpose(note, 7);
}

/** Generates ~3 s of vinyl crackle: soft hiss + random clicks of varying sharpness. */
function makeCrackle(sampleRate: number): Float32Array {
  const len = Math.floor(sampleRate * 3);
  const out = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    lp = lp * 0.97 + white * 0.03; // dark hiss
    out[i] = lp * 0.35;
  }
  const clicks = 70;
  for (let c = 0; c < clicks; c++) {
    const pos = Math.floor(Math.random() * (len - 200));
    const amp = (Math.random() ** 3) * 0.9 + 0.05;
    const width = 2 + Math.floor(Math.random() * 30);
    for (let j = 0; j < width; j++) out[pos + j] += (Math.random() * 2 - 1) * amp * (1 - j / width);
  }
  return out;
}

export const audio = new AudioDirectorImpl();
