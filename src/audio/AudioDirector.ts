import * as Tone from 'tone';
import { settings } from '../core/settings';
import { TypedEmitter } from '../core/emitter';
import { Rng } from '../core/rng';
import { buildGraph, setGainDb, type AudioGraph } from './graph';
import { GAIN_LAYERS, LayerMixer, NO_LAYERS, layersForIntensity } from './layers';
import { AMBIENCE_DB, BUS_DB, GROOVE, MIX, SFX_INSTRUMENT_DB } from './mix';
import { planStep, rubatoBpm, type NoteEvent } from './sequencer';
import { SFX_RECIPES, resolveSfx, type SfxHost, type SfxName } from './sfx';
import { SfxGate } from './sfxGate';
import { SONGS, chordAt, melodyKeyFor, resolveSongId, type ChordBar, type MelodyKey, type SongDef, type SongId } from './songs';
import { StarNoteQueue, StepClock } from './starNotes';
import {
  chordTones,
  dbToGain,
  pentatonicFifthDegree,
  scaleNote,
  sliderToDb,
  transpose,
  velocityFor,
  type ChordTones,
} from './theory';
import type { LeanNoise, LeanSynth, NoteHandle, Shape } from './voices';

export type { SfxName } from './sfx';
export type { SongId } from './songs';

/**
 * STARHUSH FM's radio: a procedural lofi soundtrack and musical SFX, all synthesized with Tone.js
 * (no audio files). DESIGN.md §4 is the spec; this class is the one door the game talks through.
 *
 * - One 16th-note step on Tone.Transport (swing 0.25 on 8ths) drives the pure sequencer
 *   (sequencer.ts) over the song tables (songs.ts). Song changes land on the next downbeat.
 * - Layers M0–M2 follow `setIntensity`; M3, the lead, is played only by caught stars (`starNote`).
 * - Every instrument and effect is built once at the first user gesture (graph.ts). Instruments
 *   are lean native-node voices (voices.ts) with a fixed polyphony that replaces the oldest note
 *   at the limit; only the one-shot oscillators of a note are started per note (as Tone does), so
 *   silent instruments cost no CPU.
 * - SFX obey the loudness rules (sfxGate.ts) and are tuned to the chord sounding right now.
 */

type AudioEvents = {
  /** Once per quarter note on the audio clock (via Tone.Draw): beat index in the bar, 0 = downbeat. */
  beat: number;
  /** Once per bar: bar index since the song started. */
  bar: number;
  /** Page focus lost (false) / regained (true). With "pause on focus loss" the context is suspended meanwhile. */
  focus: boolean;
};

type MelodyScale = MelodyKey['scale'];

class AudioDirectorImpl extends TypedEmitter<AudioEvents> {
  private started = false;
  private starting: Promise<void> | null = null;
  private g: AudioGraph | null = null;
  /** Song requested before the audio was unlocked (started as soon as it is). */
  private requested: SongId | null = null;

  // ---- music state
  private song: SongDef = SONGS.menu;
  private pendingSong: SongDef | null = null;
  private musicPlaying = false;
  private step = 0;
  /** Bar within the current song (chords, motifs). */
  private bar = 0;
  /** Bars since boot, never reset (layer timing). */
  private globalBar = 0;
  private intensity = 0;
  private mixer = new LayerMixer();
  private bossPhase = 1;
  private explicitPhase = false;
  private goodnightBar = -1;
  private goodnightPending = false;
  private loopRestartPending = false;
  private lastDownbeat = 0;
  private chordBar: ChordBar = SONGS.menu.progression[0];
  private tones: ChordTones = chordTones(SONGS.menu.progression[0].chord, SONGS.menu.progression[0].bass);
  private readonly rng = new Rng(0x57a2);
  private readonly rnd = () => this.rng.next();
  private readonly clock = new StepClock();

  // ---- mix state
  private tapeStopped = false;
  private tapePauseAt = 0;
  private lowSignal = false;
  private muffled = false;
  private hitUntil = 0;
  private skyHz = 0;
  private enemyCount: number | null = null;
  private muted = false;
  private hiddenSuspended = false;

  // ---- stars
  private melody: { root: string; scale: MelodyScale; degrees: number[] } = {
    root: 'C',
    scale: 'majorPentatonic',
    degrees: [2, 3, 4, 3, 5, 4, 3, 2, 1, 2, 3, 1, 0, 1, 2, 0],
  };
  private melodyIdx = 0;
  private readonly starQueue = new StarNoteQueue();

  // ---- sfx
  private readonly gate = new SfxGate();
  private readonly sfxStops = new Map<number, ((time: number) => void)[]>();
  private capture: ((time: number) => void)[] | null = null;
  private rotations = new Map<string, number>();

  constructor() {
    super();
    this.installGestureUnlock();
  }

  get isReady(): boolean {
    return this.started;
  }

  // ================================================================== lifecycle

  /** Builds the audio graph (once). Call from a user gesture; safe to call repeatedly. */
  unlock(): Promise<void> {
    if (this.started) {
      void this.resumeContext();
      return Promise.resolve();
    }
    if (this.starting) {
      // a start is pending: this may be the gesture that is allowed to unlock (iOS: touchend)
      void this.resumeContext();
      return this.starting;
    }
    this.starting = (async () => {
      try {
        // Tone.start() stays pending until the browser allows audio; build anyway, the gesture
        // listener resumes the context on the next input.
        await Promise.race([Tone.start(), new Promise((r) => setTimeout(r, 300))]);
        this.build();
      } catch (e) {
        console.warn('audio unavailable', e);
        this.starting = null;
      }
    })();
    return this.starting;
  }

  private build(): void {
    const g = buildGraph();
    this.g = g;
    const tr = Tone.getTransport();
    // 16th steps with 8n swing need no finer grid: PPQ 48 walks 4x fewer ticks than Tone's 192 (less GC).
    // Set before swingSubdivision and scheduleRepeat, which convert to ticks when they are set.
    tr.PPQ = 48;
    tr.swing = GROOVE.swing;
    tr.swingSubdivision = GROOVE.swingSubdivision;
    tr.scheduleRepeat((time) => this.onStep(time), '16n', 0);
    g.dustPlayer.start();
    this.started = true;
    settings.on('change', () => this.applySettings());
    this.applySettings();
    this.installFocusHandling();
    this.updateStation(0.1);
    if (this.requested) {
      const id = this.requested;
      this.requested = null;
      this.playSong(id);
    }
  }

  /**
   * First input anywhere unlocks audio (§4 "beim ersten Input"), also on debug entry points. Every
   * candidate gesture resumes the context until it runs, also while the first start is still pending:
   * iOS Safari only unlocks Web Audio in touchend / click, not in touchstart / pointerdown.
   */
  private installGestureUnlock(): void {
    if (typeof window === 'undefined') return;
    const onInput = () => {
      if (!this.hiddenSuspended) void this.resumeContext();
      if (!this.started && !this.starting) void this.unlock();
    };
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'] as const) window.addEventListener(type, onInput, { capture: true, passive: true });
  }

  /** Blur / hidden tab suspends the context (with "pause on focus loss", the default). */
  private installFocusHandling(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    let focused = true;
    const lose = () => {
      if (!focused) return;
      focused = false;
      if (settings.get('pauseOnBlur')) {
        this.hiddenSuspended = true;
        void this.suspendContext();
      }
      this.emit('focus', false);
    };
    const gain = () => {
      if (focused) return;
      focused = true;
      if (this.hiddenSuspended) {
        this.hiddenSuspended = false;
        // the game resumes through the tea break (tapeStop(false)); the context comes back now so
        // its menu can click and hum
        void this.resumeContext();
      }
      this.emit('focus', true);
    };
    window.addEventListener('blur', lose);
    window.addEventListener('focus', gain);
    document.addEventListener('visibilitychange', () => (document.hidden ? lose() : gain()));
  }

  private async suspendContext(): Promise<void> {
    try {
      const raw = Tone.getContext().rawContext as unknown as { state: string; suspend?: () => Promise<void> };
      if (raw.state === 'running') await raw.suspend?.();
    } catch {
      /* some browsers refuse while closing; harmless */
    }
  }

  private async resumeContext(): Promise<void> {
    try {
      if (Tone.getContext().state !== 'running') await Tone.getContext().resume();
    } catch {
      /* needs a gesture; the next input retries */
    }
  }

  // ================================================================== settings

  private applySettings(): void {
    const g = this.g;
    if (!g) return;
    setVolume(g.master, this.muted ? -Infinity : sliderToDb(settings.get('masterVolume')));
    setVolume(g.musicVol, BUS_DB.music + sliderToDb(settings.get('musicVolume')) + (this.muffled ? MIX.muffleDb : 0));
    setVolume(g.sfxVol, BUS_DB.sfx + sliderToDb(settings.get('sfxVolume')));
    setVolume(g.ambVol, BUS_DB.ambience + sliderToDb(settings.get('ambienceVolume')));
    g.out.channelCount = settings.get('mono') ? 1 : 2;
    const wet = settings.get('dust') ? MIX.dustWet : 0;
    g.dustWet.gain.rampTo(wet, 0.2);
    g.dustDry.gain.rampTo(1 - wet, 0.2);
    if (Tone.immediate() >= this.hitUntil) g.wow.depth.rampTo(this.wowDepth, 0.3);
  }

  private get wowDepth(): number {
    return settings.get('tapeWow') ? MIX.wowDepth : 0;
  }

  /** Mute everything (the M key / tea break toggle). */
  setMuted(on: boolean): void {
    this.muted = on;
    this.applySettings();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  // ================================================================== songs

  /** Plays a song; while music runs, the change lands on the next downbeat. */
  playSong(id: SongId | 'title' | 'stage1'): void {
    const resolved = resolveSongId(id) ?? 'a1';
    const def = SONGS[resolved];
    if (!this.g) {
      this.requested = resolved;
      return;
    }
    if (!this.musicPlaying) {
      this.startSong(def);
      return;
    }
    const sleeping = this.goodnightBar >= 0 || this.goodnightPending;
    if (def.id === this.song.id && !sleeping) {
      this.pendingSong = null;
      return;
    }
    this.pendingSong = def;
  }

  /**
   * Plays a song by id: 'menu', 'menu_midnight', 'a1', 'a1_boss', 'a2', 'a2_boss', 'b1', 'b1_boss',
   * 'b2', 'b2_boss', 'dawn'. Unknown ids fall back to a sensible song instead of silence.
   */
  playSongById(id: string): void {
    const resolved = resolveSongId(id) ?? (id.includes('boss') ? 'a1_boss' : id.startsWith('menu') ? 'menu' : 'a1');
    this.playSong(resolved);
  }

  stopMusic(): void {
    const g = this.g;
    if (!g || !this.musicPlaying) return;
    const t = Tone.immediate();
    this.musicPlaying = false;
    this.pendingSong = null;
    this.goodnightBar = -1;
    this.goodnightPending = false;
    Tone.getTransport().stop(t);
    // notes the Transport already scheduled into its look-ahead are cancelled too
    for (const p of g.musicPools) p.releaseAll(t + 0.005);
    setGainDb(g.hiss, -Infinity, 0.4, t);
    for (const k of GAIN_LAYERS) for (const node of this.layerNodes(k)) node.gain.rampTo(0, 0.3, t);
    this.mixer.force(NO_LAYERS, this.globalBar);
    this.clock.clear();
    this.updateStation(1);
  }

  private startSong(def: SongDef): void {
    const g = this.g;
    if (!g) return;
    const tr = Tone.getTransport();
    const t = Tone.immediate();
    if (this.tapeStopped) this.releaseTape(t, 0.05);
    this.song = def;
    this.pendingSong = null;
    this.goodnightBar = -1;
    this.goodnightPending = false;
    this.bar = 0;
    this.step = 0;
    this.clock.clear();
    tr.stop(t);
    // set the tempo at the real "now" (bpm.value would land at now + lookAhead, after the first step)
    tr.bpm.cancelScheduledValues(t);
    tr.bpm.setValueAtTime(def.bpm, t);
    this.applySongSound(def, t, 0.05);
    const layers = this.mixer.force(this.wantedLayers(), this.globalBar);
    for (const k of GAIN_LAYERS) for (const node of this.layerNodes(k)) node.gain.rampTo(layers[k] ? 1 : 0, 0.3, t);
    setGainDb(g.hiss, 0, 0.8, t);
    this.musicPlaying = true;
    tr.start(t + 0.06);
    this.updateStation(1);
  }

  /** Per-song mix: keys brightness, the lead's dotted-eighth echo, station noise. */
  private applySongSound(def: SongDef, time: number, ramp: number): void {
    const g = this.g;
    if (!g) return;
    this.chordBar = chordAt(def, 0);
    this.tones = chordTones(this.chordBar.chord, this.chordBar.bass);
    g.leadDelay.delayTime.rampTo((60 / def.bpm) * 0.75, Math.max(0.05, ramp), time);
    this.updateKeysFilter(ramp, time);
  }

  private wantedLayers() {
    if (this.goodnightBar >= 0 || this.goodnightPending) return NO_LAYERS;
    return layersForIntensity(this.song.fixedIntensity ?? this.intensity, this.song.boss);
  }

  private layerNodes(k: (typeof GAIN_LAYERS)[number]): Tone.Gain[] {
    const g = this.g;
    if (!g) return [];
    if (k === 'm1') return [g.layerM1];
    if (k === 'm2') return [g.layerM2Drums, g.layerM2Bass];
    return [g.layerPad];
  }

  /**
   * Gameplay intensity: 0 keys only · 1 + snare & bass (waves running) · 2 + kick & hats
   * (enemies on screen) · 3 boss (pad on boss songs; halftime drums for a mid-boss).
   */
  setIntensity(level: number): void {
    const l = Math.max(0, Math.min(3, Math.round(level)));
    if (l === this.intensity) return;
    if (l >= 3 && this.intensity < 3 && !this.explicitPhase) this.bossPhase = 1; // a boss arrives
    if (l < 3 && this.intensity >= 3) {
      // the boss left (calmed, rewind): the next boss song starts in its P1 arrangement
      this.bossPhase = 1;
      this.explicitPhase = false;
    }
    this.intensity = l;
    this.mixer.want(this.wantedLayers());
    if (this.enemyCount === null) this.updateStation(1);
  }

  /** Boss phase (1-based): P2 brings 16th hats, P3 bass octaves. Optional: 'phase' SFX also count. */
  setBossPhase(phase: number): void {
    this.explicitPhase = true;
    const p = Math.max(1, Math.min(3, Math.round(phase)));
    if (p === 3 && this.bossPhase !== 3 && this.song.id === 'b2_boss') this.syncBossLoop();
    this.bossPhase = p;
  }

  /** Restarts the boss progression on the next downbeat (finale phase 3 rides a fixed 0.75 s beat). */
  syncBossLoop(): void {
    this.loopRestartPending = true;
  }

  /** Enemies on screen: the station noise follows (−44 → −36 dB, 1 s ramp). */
  setEnemyCount(n: number): void {
    const c = Math.max(0, Math.min(12, Math.round(n)));
    if (c === this.enemyCount) return;
    this.enemyCount = c;
    this.updateStation(MIX.stationRampSec);
  }

  // ================================================================== transport

  private onStep(time: number): void {
    const g = this.g;
    if (!g || !this.musicPlaying) return;
    const s = this.step % 16;
    if (s === 0) this.onDownbeat(time);
    if (s % 4 === 0) {
      const beat = s / 4;
      Tone.getDraw().schedule(() => this.emit('beat', beat), time);
    }
    this.clock.record(time);
    const events = planStep({
      song: this.song,
      bar: this.bar,
      step: s,
      layers: this.mixer.audible(this.globalBar),
      bossPhase: this.bossPhase,
      goodnightBar: this.goodnightBar,
      rand: this.rnd,
    });
    const stepSec = 15 / Tone.getTransport().bpm.getValueAtTime(time);
    for (const e of events) this.playEvent(e, time, stepSec);
    this.step++;
    if (this.step % 16 === 0) {
      this.bar++;
      this.globalBar++;
    }
  }

  private onDownbeat(time: number): void {
    const g = this.g;
    if (!g) return;
    const tr = Tone.getTransport();
    const bpmNow = tr.bpm.getValueAtTime(time);
    const barSec = (4 * 60) / bpmNow;
    let tempoSet = false;

    // 1) song change (always on the one)
    if (this.pendingSong) {
      const prev = this.song;
      const next = this.pendingSong;
      this.pendingSong = null;
      this.song = next;
      this.bar = 0;
      this.goodnightBar = -1;
      this.goodnightPending = false;
      // bosses: +6 BPM ramped over two bars; other changes glide over one bar
      const bars = next.boss && !prev.boss ? GROOVE.bossRampBars : 1;
      tr.bpm.linearRampTo(next.bpm, bars * barSec, time);
      tempoSet = true;
      this.applySongSound(next, time, barSec);
      // a new song is a natural seam: its layers fade in over this bar, without the 2-bar wait
      this.mixer.force(this.wantedLayers(), this.globalBar);
      this.fadeLayers(time, barSec);
    }
    if (this.loopRestartPending) {
      this.loopRestartPending = false;
      this.bar = 0;
    }

    // 2) "Gute Nacht": the boss fell asleep
    if (this.goodnightBar >= 0) this.goodnightBar++;
    if (this.goodnightPending) {
      this.goodnightPending = false;
      this.goodnightBar = 0;
      this.mixer.force(NO_LAYERS, this.globalBar);
      this.fadeLayers(time, barSec * 0.5);
      if (this.song.goodnight) this.chordBar = this.song.goodnight;
    }

    // 3) layers (one change per two bars, faded over one bar)
    if (this.mixer.onBar(this.globalBar)) this.fadeLayers(time, barSec);

    // 4) dawn rubato: a new tempo target each bar
    if (!tempoSet && this.song.rubato > 0) tr.bpm.linearRampTo(rubatoBpm(this.song.bpm, this.song.rubato, this.rnd), barSec, time);

    // 5) the chord that SFX tune to
    if (this.goodnightBar < 0) this.chordBar = chordAt(this.song, this.bar);
    this.tones = chordTones(this.chordBar.chord, this.chordBar.bass);
    this.lastDownbeat = time;
    const barIdx = this.bar;
    Tone.getDraw().schedule(() => this.emit('bar', barIdx), time);
  }

  private fadeLayers(time: number, sec: number): void {
    const cur = this.mixer.current;
    for (const k of GAIN_LAYERS) for (const node of this.layerNodes(k)) node.gain.linearRampTo(cur[k] ? 1 : 0, Math.max(0.05, sec), time);
    this.updateKeysFilter(sec, time);
  }

  private playEvent(e: NoteEvent, time: number, stepSec: number): void {
    const g = this.g;
    if (!g) return;
    const t = Math.max(Tone.immediate() + 0.002, time + e.offset);
    const dur = e.steps * stepSec;
    switch (e.voice) {
      case 'keys':
        e.notes.forEach((n, i) => g.keys.play(n, dur, t + i * e.strum, e.vel));
        break;
      case 'pad':
        e.notes.forEach((n) => g.pad.play(n, dur, t, e.vel));
        break;
      case 'bass':
        g.bass.play(e.notes[0], dur, t, e.vel);
        break;
      case 'box':
        e.notes.forEach((n) => g.box.play(n, dur, t, e.vel));
        break;
      case 'kick':
        g.kick.play('C2', 0.2, t, e.vel);
        break;
      case 'snare':
        g.snare.play(0.1, t, e.vel);
        break;
      case 'hat':
        g.hat.play(0.03, t, e.vel);
        break;
    }
  }

  /** Audio time of the next downbeat after `time` (estimated with the current tempo). */
  private nextDownbeat(time: number): number {
    if (!this.musicPlaying || this.tapeStopped) return time + 1;
    const barSec = (4 * 60) / Tone.getTransport().bpm.getValueAtTime(time);
    let t = this.lastDownbeat;
    while (t <= time + 0.01) t += barSec;
    return t;
  }

  // ================================================================== mix moves

  /** Pause menus: the music sounds as if through a wall. */
  setMuffled(on: boolean): void {
    if (this.muffled === on) return;
    this.muffled = on;
    if (!this.g) return;
    this.applySettings();
    this.updateMusicFilter(0.35);
  }

  /** One signal left: the music glides to 1.2 kHz in 2 s, a radio in the next room (SFX stay clear). */
  setLowSignal(on: boolean): void {
    if (this.lowSignal === on) return;
    this.lowSignal = on;
    this.updateMusicFilter(MIX.lowSignalSec);
  }

  /**
   * Tape stop (level-up mail, tea break): every music voice detunes to −1200 cents, the music LPF
   * falls to 300 Hz and its gain to 0, all in 0.4 s; then the Transport pauses. `false` reverses it.
   */
  tapeStop(on: boolean): void {
    const g = this.g;
    if (!g) return;
    const t = Tone.immediate();
    const sec = MIX.tapeStopSec;
    if (on) {
      if (this.tapeStopped) return;
      this.tapeStopped = true;
      g.tapeDetune.linearRampTo(MIX.tapeStopCents, sec, t);
      g.tape.gain.linearRampTo(0, sec, t);
      setGainDb(g.hiss, -Infinity, sec, t);
      this.updateMusicFilter(sec);
      this.tapePauseAt = t + sec;
      if (this.musicPlaying) Tone.getTransport().pause(this.tapePauseAt);
    } else {
      void this.resumeContext();
      if (!this.tapeStopped) return;
      // never restart before the scheduled pause has happened, or the pause would win
      const start = Math.max(t + 0.03, this.tapePauseAt + 0.02);
      this.releaseTape(start, sec);
    }
  }

  private releaseTape(start: number, sec: number): void {
    const g = this.g;
    if (!g) return;
    this.tapeStopped = false;
    if (this.musicPlaying) Tone.getTransport().start(start);
    g.tapeDetune.linearRampTo(0, sec, start);
    g.tape.gain.linearRampTo(1, sec, start);
    if (this.musicPlaying) setGainDb(g.hiss, 0, sec, start);
    this.updateMusicFilter(sec, start);
  }

  /** Resolves every reason the music bus LPF might be lowered and glides there. */
  private updateMusicFilter(ramp: number, time?: number): void {
    const g = this.g;
    if (!g) return;
    const t = time ?? Tone.immediate();
    let hz: number = MIX.openHz;
    if (this.lowSignal) hz = Math.min(hz, MIX.lowSignalHz);
    if (this.hitUntil > t) hz = Math.min(hz, MIX.hitLpfHz);
    if (this.muffled) hz = Math.min(hz, MIX.muffleHz);
    if (this.tapeStopped) hz = Math.min(hz, MIX.tapeStopHz);
    g.musicLpf.frequency.exponentialRampTo(hz, Math.max(0.02, ramp), t);
  }

  /** Keys LPF = song brightness + 4 Hz per freed star (≤ +800) + 1 kHz for a mid-boss. */
  private updateKeysFilter(ramp: number, time?: number): void {
    const g = this.g;
    if (!g) return;
    const hz = this.song.brightness + Math.min(MIX.skyHzMax, this.skyHz) + (this.mixer.current.halftime ? MIX.midBossKeysHz : 0);
    g.keysLpf.frequency.exponentialRampTo(hz, Math.max(0.02, ramp), time ?? Tone.immediate());
  }

  /** A freed star brightens the keys (§5 "Himmel öffnet sich"). Pinned stars count too. */
  private openSky(stars: number): void {
    const before = Math.min(MIX.skyHzMax, this.skyHz);
    this.skyHz += stars * MIX.skyHzPerStar;
    if (Math.min(MIX.skyHzMax, this.skyHz) !== before) this.updateKeysFilter(0.6);
  }

  /** A star that drifted home and was pinned to the sky also opens the sky a little. */
  starPinned(): void {
    this.openSky(1);
  }

  private updateStation(ramp: number): void {
    const g = this.g;
    if (!g) return;
    let db = -Infinity;
    const mode = this.song.station;
    if (mode === 'idle' || !this.musicPlaying) db = AMBIENCE_DB.stationIdle;
    else if (mode === 'enemies') {
      const n = this.enemyCount ?? [0, 0, 5, 6][this.intensity] ?? 0;
      db = AMBIENCE_DB.stationMin + ((AMBIENCE_DB.stationMax - AMBIENCE_DB.stationMin) * Math.min(12, n)) / 12;
    }
    setGainDb(g.station, db === -Infinity ? -Infinity : db - BUS_DB.ambience, ramp);
    setGainDb(g.dust, mode === 'off' ? -12 : 0, 2);
  }

  // ================================================================== stars

  /** The stage's lead melody (16 pentatonic degrees), one note per caught star. Resets per stage. */
  setMelody(root: string, scale: MelodyScale, degrees: number[]): void {
    this.melody = { root, scale, degrees: degrees.length ? degrees.slice() : [0] };
    this.melodyIdx = 0;
    this.starQueue.reset();
    this.skyHz = 0;
    this.updateKeysFilter(1);
  }

  /** Plays the next melody note at once (snapped to a near 16th); a big star adds the fifth. */
  starNote(big = false): void {
    const g = this.g;
    if (!g) return;
    const now = Tone.immediate() + 0.004;
    const t = this.starQueue.schedule(now, (x) => (this.musicPlaying && !this.tapeStopped ? this.clock.next(x) : null));
    if (t === null) return; // merged silently into the waiting notes
    const m = this.melody;
    const deg = m.degrees[this.melodyIdx % m.degrees.length];
    this.melodyIdx++;
    // same degrees, but in the sounding song's pentatonic where it differs (dawn: D major, §5 no wrong note)
    const k = melodyKeyFor(this.song, this.goodnightBar >= 0, m);
    g.lead.play(scaleNote(k.root, k.scale, 4, deg), 0.3, t, 0.85);
    if (big) g.lead.play(scaleNote(k.root, k.scale, 4, pentatonicFifthDegree(deg)), 0.3, t + 0.012, 0.55);
    this.openSky(1);
  }

  // ================================================================== sfx

  sfx(name: SfxName, _opts: { pitch?: number } = {}): void {
    if (!this.g) return;
    const kind = resolveSfx(name);
    if (kind === 'star') {
      this.starNote(false);
      return;
    }
    const recipe = SFX_RECIPES[kind];
    if (!recipe) return;
    const now = Tone.immediate();
    const adm = this.gate.admit(kind, now, recipe.dur, recipe.rule);
    if (!adm) return;
    for (const id of adm.evict) {
      for (const stop of this.sfxStops.get(id) ?? []) stop(now);
      this.sfxStops.delete(id);
    }
    this.capture = [];
    try {
      recipe.play(this.host, now + 0.008);
    } catch {
      /* a sound effect must never crash gameplay */
    }
    this.sfxStops.set(adm.id, this.capture);
    this.capture = null;
    while (this.sfxStops.size > 24) this.sfxStops.delete(this.sfxStops.keys().next().value as number);
  }

  /** The narrow interface SFX recipes see (sfx.ts). */
  private readonly host: SfxHost = (() => {
    const self = this;
    return {
      get g() {
        return self.g as AudioGraph;
      },
      get chord() {
        return self.tones;
      },
      get key() {
        return self.song.key;
      },
      voice(pool: LeanSynth, note: string, dur: number, time: number, db: number, instrumentDb: number): NoteHandle {
        const i = pool.play(note, dur, time, velocityFor(db, instrumentDb));
        self.capture?.push((at) => pool.release(i, at));
        return pool.handle(i);
      },
      noise(n: LeanNoise, dur: number, time: number, db: number, instrumentDb: number, shape?: Shape): void {
        const i = n.play(dur, time, velocityFor(db, instrumentDb), shape);
        self.capture?.push((at) => n.release(i, at));
      },
      pluck(note: string, time: number, db: number): void {
        const p = (self.g as AudioGraph).pluck;
        const i = p.play(note, 0.4, time, velocityFor(db, SFX_INSTRUMENT_DB.pluck));
        self.capture?.push((at) => p.release(i, at));
      },
      nextDownbeat: (time: number) => self.nextDownbeat(time),
      rotate(kind: string): number {
        const n = (self.rotations.get(kind) ?? -1) + 1;
        self.rotations.set(kind, n);
        return n;
      },
      hitReaction: (time: number) => self.hitReaction(time),
      goodnight: () => self.goodnight(),
      lullabyMusic: (time: number) => self.lullabyMusic(time),
      bossPhaseStep: () => self.bossPhaseStep(),
    };
  })();

  /** Player hit: music LPF 1.2 s on 1.2 kHz, the tape wobbles briefly (§4 "Treffer"). */
  private hitReaction(time: number): void {
    const g = this.g;
    if (!g) return;
    this.hitUntil = time + MIX.hitSec;
    this.updateMusicFilter(0.08, time);
    g.wow.depth.linearRampTo(MIX.hitWowDepth, 0.1, time);
    g.wow.depth.linearRampTo(this.wowDepth, 0.5, time + MIX.hitSec);
    setTimeout(() => this.updateMusicFilter(0.5), MIX.hitSec * 1000 + 20);
  }

  /** Stage boss asleep: from the next downbeat only one tonic chord remains, then a music box. */
  private goodnight(): void {
    if (!this.musicPlaying) return;
    this.pendingSong = null;
    this.goodnightPending = true;
    this.mixer.want(NO_LAYERS);
  }

  /** Lullaby: the music dips 4 dB for 1.5 s and a music-box arpeggio rides the grid. */
  private lullabyMusic(time: number): void {
    const g = this.g;
    if (!g) return;
    const low = dbToGain(MIX.lullabyDuckDb);
    g.duck.gain.linearRampTo(low, 0.15, time);
    g.duck.gain.linearRampTo(1, 0.5, time + MIX.lullabyDuckSec);
    const start = (this.musicPlaying && !this.tapeStopped ? this.clock.next(time) : null) ?? time;
    const stepSec = 15 / Tone.getTransport().bpm.value;
    const notes = this.chordBar.chord.map((n) => transpose(n, 24));
    [0, 1, 2, 3, 2, 3].forEach((idx, i) => g.box.play(notes[Math.min(idx, notes.length - 1)], 0.25, start + i * stepSec, 0.34));
  }

  private bossPhaseStep(): void {
    if (this.explicitPhase) return;
    this.bossPhase = Math.min(3, this.bossPhase + 1);
    if (this.bossPhase === 3 && this.song.id === 'b2_boss') this.syncBossLoop();
  }

  // ================================================================== debug / tests

  /** Snapshot for tests and the headless check (no side effects). */
  get debugState(): {
    ready: boolean;
    context: string;
    transport: string;
    song: SongId;
    pending: SongId | null;
    playing: boolean;
    bar: number;
    bpm: number;
    intensity: number;
    layers: { m1: boolean; m2: boolean; pad: boolean; halftime: boolean };
    bossPhase: number;
    goodnight: number;
    tapeStopped: boolean;
    sfxActive: number;
  } {
    return {
      ready: this.started,
      context: this.started ? Tone.getContext().state : 'none',
      transport: this.started ? Tone.getTransport().state : 'none',
      song: this.song.id,
      pending: this.pendingSong?.id ?? null,
      playing: this.musicPlaying,
      bar: this.bar,
      bpm: this.started ? Math.round(Tone.getTransport().bpm.value * 10) / 10 : 0,
      intensity: this.intensity,
      layers: { ...this.mixer.current },
      bossPhase: this.bossPhase,
      goodnight: this.goodnightBar,
      tapeStopped: this.tapeStopped,
      sfxActive: this.started ? this.gate.activeAt(Tone.immediate()) : 0,
    };
  }

  private analyser: Tone.Analyser | null = null;

  /** Debug probe: peak and RMS (dBFS) of the final output over the last ~43 ms. */
  probe(): { peakDb: number; rmsDb: number } {
    const g = this.g;
    if (!g) return { peakDb: -Infinity, rmsDb: -Infinity };
    if (!this.analyser) {
      this.analyser = new Tone.Analyser('waveform', 2048);
      g.out.connect(this.analyser);
    }
    const v = this.analyser.getValue() as Float32Array;
    let peak = 0;
    let sum = 0;
    for (const x of v) {
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
    }
    const toDb = (a: number) => (a <= 1e-6 ? -120 : 20 * Math.log10(a));
    return { peakDb: toDb(peak), rmsDb: toDb(Math.sqrt(sum / v.length)) };
  }
}

function setVolume(v: Tone.Volume, db: number): void {
  if (!Number.isFinite(db)) {
    v.mute = true;
    return;
  }
  if (v.mute) v.mute = false;
  v.volume.rampTo(db, 0.1);
}

export const audio = new AudioDirectorImpl();
