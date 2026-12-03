import * as Tone from 'tone';
import { crusherCurve, makeTapeDust } from './dsp';
import { AMBIENCE_DB, BUS_DB, INSTRUMENT_DB, MASTER_TRIM_DB, MIX, SFX_INSTRUMENT_DB } from './mix';
import { Rng } from '../core/rng';
import { dbToGain } from './theory';
import { RoundRobin, VoicePool, type NoteVoice } from './voices';

/**
 * The whole signal graph of STARHUSH FM, built exactly once after the first user gesture
 * (DESIGN.md §4 "Signalkette"; no synth or effect is created while playing):
 *
 *   keys(FM ×6) → Tremolo 4 Hz/0.2 → keysLPF ──┐ (+10 % → reverb)
 *   bass (M2 gain) ────────────────────────────┤
 *   kick/hat (M1) + snare (M2) → drumBus LPF 6 kHz ─┬─ dry ──┤
 *                                 └─ 10-bit "dust" 15 % ─┤
 *   pad (layer gain, 45 % → reverb) ──────────────┤→ musicIn → wow (Vibrato 0.4 Hz) → musicLPF
 *   lead + music box → soft LPF → delay "8n." 15 % ┤   → duck → tape → music −12 dB ─┐
 *   tape hiss (M0) ────────────────────────────────┤                                  │
 *   sharedReverb (3.5 s, generated once) ─────────┘                                  │
 *   sfx voices → sfxIn → LPF 5 kHz → sfx −14 dB ────────────────────────────────────┤
 *   station noise + cassette dust → ambience −26 dB ──────────────────────────────────┤
 *                       sum → trim → Compressor (−18 dB, 3:1) → HP 40 Hz → Limiter −3 dB
 *                           → master (slider) → out (mono switch) → speakers
 *
 * Bending (wow, LPF dips, tape stop, duck, dust) only ever touches the music bus, never SFX.
 */
export interface AudioGraph {
  // ---- buses
  musicIn: Tone.Gain;
  wow: Tone.Vibrato;
  musicLpf: Tone.Filter;
  duck: Tone.Gain;
  tape: Tone.Gain;
  musicVol: Tone.Volume;
  sfxIn: Tone.Gain;
  sfxVol: Tone.Volume;
  ambIn: Tone.Gain;
  ambVol: Tone.Volume;
  master: Tone.Volume;
  out: Tone.Gain;
  limiter: Tone.Limiter;
  // ---- music
  keys: VoicePool<Tone.FMSynth>;
  keysLpf: Tone.Filter;
  bass: VoicePool<Tone.MonoSynth>;
  kick: VoicePool<Tone.MembraneSynth>;
  snare: Tone.NoiseSynth;
  hat: Tone.NoiseSynth;
  layerM1: Tone.Gain;
  layerM2Drums: Tone.Gain;
  layerM2Bass: Tone.Gain;
  layerPad: Tone.Gain;
  dustDry: Tone.Gain;
  dustWet: Tone.Gain;
  pad: VoicePool<Tone.AMSynth>;
  lead: VoicePool<Tone.FMSynth>;
  box: VoicePool<Tone.FMSynth>;
  leadDelay: Tone.FeedbackDelay;
  hiss: Tone.Gain;
  // ---- ambience
  station: Tone.Gain;
  dust: Tone.Gain;
  dustPlayer: Tone.Player;
  noises: Tone.Noise[];
  // ---- sfx
  felt: Tone.NoiseSynth;
  tok: VoicePool<Tone.MembraneSynth>;
  pluck: RoundRobin<NoteVoice>;
  glide: VoicePool<Tone.FMSynth>;
  sine: VoicePool<Tone.Synth>;
  bell: VoicePool<Tone.FMSynth>;
  celesta: VoicePool<Tone.FMSynth>;
  sfxPad: VoicePool<Tone.AMSynth>;
  deepBell: VoicePool<Tone.FMSynth>;
  air: Tone.NoiseSynth;
  airFilter: Tone.Filter;
  /** Every tonal music voice pool (tape-stop detune). */
  musicPools: VoicePool<Tone.FMSynth | Tone.AMSynth | Tone.MonoSynth | Tone.MembraneSynth>[];
}


export function buildGraph(): AudioGraph {
  const ctx = Tone.getContext();

  // ---------------------------------------------------------------- master
  const out = new Tone.Gain(1).toDestination();
  out.channelCountMode = 'explicit';
  out.channelCount = 2;
  const master = new Tone.Volume(0).connect(out);
  const limiter = new Tone.Limiter(-3).connect(master);
  const hp = new Tone.Filter({ type: 'highpass', frequency: MIX.masterHpHz, rolloff: -24, Q: 0.5 }).connect(limiter);
  const comp = new Tone.Compressor({ threshold: MIX.compThreshold, ratio: MIX.compRatio, attack: 0.015, release: 0.25, knee: 8 }).connect(hp);
  const trim = new Tone.Volume(MASTER_TRIM_DB).connect(comp);

  // ---------------------------------------------------------------- buses
  const musicVol = new Tone.Volume(BUS_DB.music).connect(trim);
  const tape = new Tone.Gain(1).connect(musicVol);
  const duck = new Tone.Gain(1).connect(tape);
  const musicLpf = new Tone.Filter({ type: 'lowpass', frequency: MIX.openHz, rolloff: -12, Q: 0.4 }).connect(duck);
  const wow = new Tone.Vibrato({ frequency: MIX.wowHz, depth: MIX.wowDepth, maxDelay: 0.05, wet: 1 }).connect(musicLpf);
  const musicIn = new Tone.Gain(1).connect(wow);

  const sfxVol = new Tone.Volume(BUS_DB.sfx).connect(trim);
  const sfxLpf = new Tone.Filter({ type: 'lowpass', frequency: MIX.sfxLpfHz, rolloff: -12, Q: 0.4 }).connect(sfxVol);
  const sfxIn = new Tone.Gain(1).connect(sfxLpf);

  const ambVol = new Tone.Volume(BUS_DB.ambience).connect(trim);
  const ambIn = new Tone.Gain(1).connect(ambVol);

  // the one shared reverb (sends: pad 45 %, lead 15 %, keys 10 %); its IR renders once, offline
  const reverb = new Tone.Reverb({ decay: MIX.reverbDecay, preDelay: 0.03, wet: 1 }).connect(musicIn);
  const send = (amount: number) => new Tone.Gain(amount).connect(reverb);

  // ---------------------------------------------------------------- keys (Rhodes)
  const keysLpf = new Tone.Filter({ type: 'lowpass', frequency: 2600, rolloff: -12, Q: 0.5 }).connect(musicIn);
  keysLpf.connect(send(MIX.sendKeys));
  const tremolo = new Tone.Tremolo({ frequency: 4, depth: 0.2, spread: 50 }).connect(keysLpf).start();
  const keys = new VoicePool(
    () =>
      new Tone.FMSynth({
        harmonicity: 3,
        modulationIndex: 1.8,
        oscillator: { type: 'sine' },
        modulation: { type: 'sine' },
        envelope: { attack: 0.005, decay: 1.4, sustain: 0.25, release: 1.6 },
        modulationEnvelope: { attack: 0.004, decay: 0.6, sustain: 0.2, release: 1.2 },
        volume: INSTRUMENT_DB.keys,
      }),
    6,
    1.6,
  );
  keys.output.connect(tremolo);

  // ---------------------------------------------------------------- bass (M2)
  const layerM2Bass = new Tone.Gain(0).connect(musicIn);
  const bass = new VoicePool(
    () =>
      new Tone.MonoSynth({
        // a sine with a breath of 2nd/3rd harmonic, so it still exists on phone speakers
        oscillator: { type: 'custom', partials: [1, 0.3, 0.1] },
        filter: { type: 'lowpass', Q: 0.7, rolloff: -24 },
        filterEnvelope: { baseFrequency: 380, octaves: 0.4, attack: 0.01, decay: 0.3, sustain: 0.5, release: 0.4 },
        envelope: { attack: 0.012, decay: 0.4, sustain: 0.65, release: 0.35 },
        portamento: 0.03,
        volume: INSTRUMENT_DB.bass,
      }),
    1,
    0.35,
  );
  bass.output.connect(layerM2Bass);

  // ---------------------------------------------------------------- drums
  const drumBus = new Tone.Filter({ type: 'lowpass', frequency: MIX.drumLpfHz, rolloff: -12, Q: 0.3 });
  const dustDry = new Tone.Gain(1).connect(musicIn);
  const dustWet = new Tone.Gain(0).connect(musicIn);
  const crusher = new Tone.WaveShaper(crusherCurve(MIX.dustBits));
  drumBus.connect(dustDry);
  drumBus.chain(crusher, dustWet);
  const layerM1 = new Tone.Gain(0).connect(drumBus);
  const layerM2Drums = new Tone.Gain(0).connect(drumBus);
  const kick = new VoicePool(
    () =>
      new Tone.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 4,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.002, decay: 0.32, sustain: 0, release: 0.08 },
        volume: INSTRUMENT_DB.kick,
      }),
    1,
    0.1,
  );
  kick.output.connect(layerM1);
  const snareBp = new Tone.Filter({ type: 'bandpass', frequency: 1800, Q: 0.8 }).connect(layerM2Drums);
  const snare = new Tone.NoiseSynth({
    noise: { type: 'pink' },
    envelope: { attack: 0.004, decay: 0.14, sustain: 0, release: 0.06 },
    volume: INSTRUMENT_DB.snare,
  }).connect(snareBp);
  const hatHp = new Tone.Filter({ type: 'highpass', frequency: 7000, Q: 0.3 }).connect(layerM1);
  const hat = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.03, sustain: 0, release: 0.02 },
    volume: INSTRUMENT_DB.hat,
  }).connect(hatHp);

  // ---------------------------------------------------------------- boss pad (layer, 45 % reverb)
  const layerPad = new Tone.Gain(0).connect(musicIn);
  layerPad.connect(send(MIX.sendPad));
  const pad = new VoicePool(
    () =>
      new Tone.AMSynth({
        harmonicity: 2,
        oscillator: { type: 'triangle' },
        modulation: { type: 'sine' },
        envelope: { attack: 1.5, decay: 0.6, sustain: 0.8, release: 3 },
        modulationEnvelope: { attack: 1.2, decay: 0.5, sustain: 0.6, release: 3 },
        volume: INSTRUMENT_DB.pad,
      }),
    4,
    3,
  );
  pad.output.connect(layerPad);

  // ---------------------------------------------------------------- star bell (lead, M3) + music box
  const leadDelay = new Tone.FeedbackDelay({ delayTime: '8n.', feedback: 0.25, wet: 0.15, maxDelay: 1.2 }).connect(musicIn);
  const leadLpf = new Tone.Filter({ type: 'lowpass', frequency: 4500, rolloff: -12, Q: 0.3 }).connect(leadDelay);
  leadLpf.connect(send(MIX.sendLead));
  const bellVoice = (modulationIndex: number, volume: number) =>
    new Tone.FMSynth({
      harmonicity: 3.01,
      modulationIndex,
      oscillator: { type: 'sine' },
      modulation: { type: 'sine' },
      envelope: { attack: 0.002, decay: 0.9, sustain: 0, release: 0.9 },
      modulationEnvelope: { attack: 0.002, decay: 0.35, sustain: 0, release: 0.4 },
      volume,
    });
  const lead = new VoicePool(() => bellVoice(10, INSTRUMENT_DB.lead), 4, 0.9);
  lead.output.connect(leadLpf);
  const box = new VoicePool(() => bellVoice(6, INSTRUMENT_DB.musicBox), 3, 0.9);
  box.output.connect(leadLpf);

  // ---------------------------------------------------------------- tape hiss (M0, on the music bus)
  const hiss = new Tone.Gain(0).connect(musicIn);
  const hissLpf = new Tone.Filter({ type: 'lowpass', frequency: 5000, rolloff: -12 }).connect(hiss);
  const hissNoise = new Tone.Noise({ type: 'pink', volume: AMBIENCE_DB.tapeHiss - BUS_DB.music }).connect(hissLpf);

  // ---------------------------------------------------------------- ambience
  const station = new Tone.Gain(0).connect(ambIn);
  const stationBp = new Tone.Filter({ type: 'bandpass', frequency: 1200, Q: 1.1 }).connect(station);
  const stationNoise = new Tone.Noise({ type: 'brown', volume: 0 }).connect(stationBp);
  const dust = new Tone.Gain(0).connect(ambIn);
  const dustHp = new Tone.Filter({ type: 'highpass', frequency: 600, rolloff: -12 }).connect(dust);
  const dustBuffer = Tone.ToneAudioBuffer.fromArray(makeTapeDust(ctx.sampleRate, 7, rngFn(0x7a9e)));
  const dustPlayer = new Tone.Player({ url: dustBuffer, loop: true, volume: AMBIENCE_DB.dust - BUS_DB.ambience, fadeIn: 0.5, fadeOut: 0.5 }).connect(dustHp);

  // ---------------------------------------------------------------- sfx
  const sfxEcho = new Tone.FeedbackDelay({ delayTime: 0.13, feedback: 0.16, wet: 0.14 }).connect(sfxIn);

  const feltLpf = new Tone.Filter({ type: 'lowpass', frequency: 1200, rolloff: -12, Q: 0.4 }).connect(sfxIn);
  const felt = new Tone.NoiseSynth({
    noise: { type: 'pink' },
    envelope: { attack: 0.001, decay: 0.02, sustain: 0, release: 0.01 },
    volume: SFX_INSTRUMENT_DB.felt,
  }).connect(feltLpf);

  const tok = new VoicePool(
    () =>
      new Tone.MembraneSynth({
        pitchDecay: 0.018,
        octaves: 1.6,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.002, decay: 0.09, sustain: 0, release: 0.05 },
        volume: SFX_INSTRUMENT_DB.tok,
      }),
    3,
    0.06,
  );
  tok.output.connect(sfxIn);

  const pluck = new RoundRobin<NoteVoice>(Array.from({ length: 3 }, () => makePluck(sfxIn, sfxEcho)));

  const glide = new VoicePool(
    () =>
      new Tone.FMSynth({
        harmonicity: 1,
        modulationIndex: 2,
        oscillator: { type: 'sine' },
        modulation: { type: 'triangle' },
        envelope: { attack: 0.04, decay: 0.25, sustain: 0.4, release: 0.25 },
        modulationEnvelope: { attack: 0.05, decay: 0.3, sustain: 0.3, release: 0.3 },
        volume: SFX_INSTRUMENT_DB.glide,
      }),
    2,
    0.25,
  );
  glide.output.connect(sfxIn);

  const sine = new VoicePool(
    () =>
      new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.015, decay: 0.3, sustain: 0.5, release: 0.3 },
        volume: SFX_INSTRUMENT_DB.sine,
      }),
    2,
    0.3,
  );
  sine.output.connect(sfxIn);

  const bell = new VoicePool(() => bellVoice(8, SFX_INSTRUMENT_DB.bell), 5, 0.9);
  bell.output.connect(sfxEcho);

  const celesta = new VoicePool(
    () =>
      new Tone.FMSynth({
        harmonicity: 4,
        modulationIndex: 2.5,
        oscillator: { type: 'sine' },
        modulation: { type: 'sine' },
        envelope: { attack: 0.002, decay: 0.6, sustain: 0, release: 0.6 },
        modulationEnvelope: { attack: 0.002, decay: 0.15, sustain: 0, release: 0.2 },
        volume: SFX_INSTRUMENT_DB.celesta,
      }),
    4,
    0.6,
  );
  celesta.output.connect(sfxEcho);

  const sfxPad = new VoicePool(
    () =>
      new Tone.AMSynth({
        harmonicity: 2,
        oscillator: { type: 'triangle' },
        modulation: { type: 'sine' },
        envelope: { attack: 0.6, decay: 0.3, sustain: 0.7, release: 0.9 },
        modulationEnvelope: { attack: 0.5, decay: 0.3, sustain: 0.5, release: 0.8 },
        volume: SFX_INSTRUMENT_DB.sfxPad,
      }),
    4,
    0.9,
  );
  sfxPad.output.connect(sfxIn);

  const deepBell = new VoicePool(
    () =>
      new Tone.FMSynth({
        harmonicity: 1.41,
        modulationIndex: 5,
        oscillator: { type: 'sine' },
        modulation: { type: 'sine' },
        envelope: { attack: 0.004, decay: 2.2, sustain: 0, release: 2 },
        modulationEnvelope: { attack: 0.004, decay: 0.8, sustain: 0, release: 1 },
        volume: SFX_INSTRUMENT_DB.deepBell,
      }),
    1,
    2,
  );
  deepBell.output.connect(sfxEcho);

  const airFilter = new Tone.Filter({ type: 'bandpass', frequency: 800, Q: 1.4 }).connect(sfxIn);
  const air = new Tone.NoiseSynth({
    noise: { type: 'pink' },
    envelope: { attack: 0.02, decay: 0.1, sustain: 0, release: 0.1 },
    volume: SFX_INSTRUMENT_DB.air,
  }).connect(airFilter);

  // ---------------------------------------------------------------- free-running noise sources
  const noises = [hissNoise.start(), stationNoise.start()];

  return {
    musicIn, wow, musicLpf, duck, tape, musicVol, sfxIn, sfxVol, ambIn, ambVol, master, out, limiter,
    keys, keysLpf, bass, kick, snare, hat, layerM1, layerM2Drums, layerM2Bass, layerPad, dustDry, dustWet,
    pad, lead, box, leadDelay, hiss,
    station, dust, dustPlayer, noises,
    felt, tok, pluck, glide, sine, bell, celesta, sfxPad, deepBell, air, airFilter,
    musicPools: [keys, bass, kick, pad, lead, box],
  };
}

/** Is AudioWorklet available? (Secure context only: https or localhost.) PluckSynth needs it. */
function hasWorklet(): boolean {
  try {
    const raw = Tone.getContext().rawContext as unknown as { audioWorklet?: unknown };
    return typeof globalThis.isSecureContext === 'boolean' && globalThis.isSecureContext && raw.audioWorklet !== undefined;
  } catch {
    return false;
  }
}

/**
 * One soft pluck voice: Tone's Karplus-Strong PluckSynth where AudioWorklets exist, otherwise a
 * short triangle "harp" so plain-http LAN tests on phones still get the calm sound.
 */
function makePluck(dest: Tone.InputNode, echo: Tone.InputNode): NoteVoice {
  if (hasWorklet()) {
    const p = new Tone.PluckSynth({ attackNoise: 0.7, dampening: 2600, resonance: 0.86, release: 0.6, volume: -60 });
    p.connect(dest);
    p.connect(echo);
    return {
      play(note, time, velocity) {
        p.volume.setValueAtTime(SFX_INSTRUMENT_DB.pluck + 20 * Math.log10(Math.max(0.01, velocity)), time);
        p.triggerAttack(note, time);
      },
      release(time) {
        p.triggerRelease(time);
      },
    };
  }
  const lpf = new Tone.Filter({ type: 'lowpass', frequency: 2400, rolloff: -12 }).connect(dest);
  lpf.connect(echo);
  const s = new Tone.Synth({
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.003, decay: 0.45, sustain: 0, release: 0.3 },
    volume: SFX_INSTRUMENT_DB.pluck,
  }).connect(lpf);
  return {
    play(note, time, velocity) {
      s.envelope.cancel(time);
      s.triggerAttackRelease(note, 0.4, time, velocity);
    },
    release(time) {
      s.triggerRelease(time);
    },
  };
}

function rngFn(seed: number): () => number {
  const r = new Rng(seed);
  return () => r.next();
}

/** Level helper for gain nodes in dB. */
export function setGainDb(g: Tone.Gain, db: number, rampSec: number, time?: number): void {
  const t = time ?? Tone.immediate();
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(g.gain.getValueAtTime(t), t);
  g.gain.linearRampToValueAtTime(dbToGain(db), t + Math.max(0.005, rampSec));
}
