import * as Tone from 'tone';
import { crusherCurve, makeNoise, makeReverbIR, makeTapeDust } from './dsp';
import { AMBIENCE_DB, BUS_DB, INSTRUMENT_DB, MASTER_TRIM_DB, MIX, SFX_INSTRUMENT_DB } from './mix';
import { Rng } from '../core/rng';
import { dbToGain } from './theory';
import {
  LeanNoise,
  LeanSynth,
  makeConvolver,
  makeDetuneBus,
  makeEcho,
  makeTremolo,
  makeWow,
  monoBuffer,
  type LeanEcho,
  type LeanOptions,
  type LeanWow,
} from './voices';

/**
 * The whole signal graph of STARHUSH FM, built exactly once after the first user gesture
 * (DESIGN.md §4 "Signalkette"; no instrument or effect is created while playing):
 *
 *   keys(FM ×6) → tremolo 4 Hz/0.2 → keysLPF ──┐ (+10 % → reverb)
 *   bass (M2 gain) ────────────────────────────┤
 *   kick/hat (M1) + snare (M2) → drumBus LPF 6 kHz ─┬─ dry ──┤
 *                                 └─ 10-bit "dust" 15 % ─┤
 *   pad (layer gain, 45 % → reverb) ──────────────┤→ musicIn → wow (0.4 Hz) → musicLPF
 *   lead + music box → soft LPF → delay "8n." 15 % ┤   → duck → tape → music −12 dB ─┐
 *   tape hiss (M0) ────────────────────────────────┤                                  │
 *   sharedReverb (3.5 s, rendered once) ──────────┘                                  │
 *   sfx voices → sfxIn → LPF 5 kHz → sfx −14 dB ────────────────────────────────────┤
 *   station noise + cassette dust → ambience −26 dB ──────────────────────────────────┤
 *                       sum → trim → Compressor (−18 dB, 3:1) → HP 40 Hz → Limiter −3 dB
 *                           → master (slider) → out (mono switch) → speakers
 *
 * Bending (wow, LPF dips, tape stop, duck, dust) only ever touches the music bus, never SFX.
 * Instruments are lean native-node voices (voices.ts): silent instruments cost no CPU.
 */
export interface AudioGraph {
  // ---- buses
  musicIn: Tone.Gain;
  wow: LeanWow;
  musicLpf: Tone.BiquadFilter;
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
  /** Detune (cents) of every tonal music note: the tape stop bends it to −1200. */
  tapeDetune: Tone.Param<'cents'>;
  // ---- music
  keys: LeanSynth;
  keysLpf: Tone.BiquadFilter;
  bass: LeanSynth;
  kick: LeanSynth;
  snare: LeanNoise;
  hat: LeanNoise;
  layerM1: Tone.Gain;
  layerM2Drums: Tone.Gain;
  layerM2Bass: Tone.Gain;
  layerPad: Tone.Gain;
  dustDry: Tone.Gain;
  dustWet: Tone.Gain;
  pad: LeanSynth;
  lead: LeanSynth;
  box: LeanSynth;
  leadDelay: LeanEcho;
  hiss: Tone.Gain;
  // ---- ambience
  station: Tone.Gain;
  dust: Tone.Gain;
  dustPlayer: Tone.Player;
  noises: Tone.Noise[];
  // ---- sfx
  felt: LeanNoise;
  tok: LeanSynth;
  pluck: LeanSynth;
  glide: LeanSynth;
  sine: LeanSynth;
  bell: LeanSynth;
  celesta: LeanSynth;
  sfxPad: LeanSynth;
  deepBell: LeanSynth;
  air: LeanNoise;
  airFilter: Tone.BiquadFilter;
  /** Every sequenced music instrument (released together when the music stops). */
  musicPools: (LeanSynth | LeanNoise)[];
}

export function buildGraph(): AudioGraph {
  const ctx = Tone.getContext();
  const rand = rngFn(0x5ea5);
  const lp = (frequency: number, Q = 0.4) => new Tone.BiquadFilter({ type: 'lowpass', frequency, Q });

  // ---------------------------------------------------------------- master
  const out = new Tone.Gain(1).toDestination();
  out.channelCountMode = 'explicit';
  out.channelCount = 2;
  const master = new Tone.Volume(0).connect(out);
  const limiter = new Tone.Limiter(-3).connect(master);
  // 24 dB/oct Butterworth high-pass at 40 Hz (two biquads)
  const hp2 = new Tone.BiquadFilter({ type: 'highpass', frequency: MIX.masterHpHz, Q: 1.31 }).connect(limiter);
  const hp1 = new Tone.BiquadFilter({ type: 'highpass', frequency: MIX.masterHpHz, Q: 0.54 }).connect(hp2);
  const comp = new Tone.Compressor({ threshold: MIX.compThreshold, ratio: MIX.compRatio, attack: 0.015, release: 0.25, knee: 8 }).connect(hp1);
  const trim = new Tone.Volume(MASTER_TRIM_DB).connect(comp);

  // ---------------------------------------------------------------- buses
  const musicVol = new Tone.Volume(BUS_DB.music).connect(trim);
  const tape = new Tone.Gain(1).connect(musicVol);
  const duck = new Tone.Gain(1).connect(tape);
  const musicLpf = lp(MIX.openHz).connect(duck);
  const wow = makeWow(MIX.wowHz, MIX.wowDepth);
  wow.output.connect(musicLpf);
  const musicIn = new Tone.Gain(1).connect(wow.input);

  const sfxVol = new Tone.Volume(BUS_DB.sfx).connect(trim);
  const sfxLpf = lp(MIX.sfxLpfHz).connect(sfxVol);
  const sfxIn = new Tone.Gain(1).connect(sfxLpf);

  const ambVol = new Tone.Volume(BUS_DB.ambience).connect(trim);
  const ambIn = new Tone.Gain(1).connect(ambVol);

  // the one shared reverb (sends: pad 45 %, lead 15 %, keys 10 %); its impulse renders once
  const reverb = makeConvolver(makeReverbIR(ctx.sampleRate, MIX.reverbDecay, 0.03, rand));
  reverb.output.connect(musicIn);
  const send = (amount: number) => new Tone.Gain(amount).connect(reverb.input);

  const tapeDetune = makeDetuneBus();
  const music = (o: Omit<LeanOptions, 'detune'>) => new LeanSynth({ ...o, detune: tapeDetune });

  // ---------------------------------------------------------------- keys (Rhodes)
  const keysLpf = lp(2600, 0.5).connect(musicIn);
  keysLpf.connect(send(MIX.sendKeys));
  const tremolo = makeTremolo(4, 0.2);
  tremolo.output.connect(keysLpf);
  const keys = music({
    kind: 'fm', polyphony: 6, volume: INSTRUMENT_DB.keys,
    harmonicity: 3, modulationIndex: 1.8, modAttack: 0.004, modDecay: 0.6, modSustain: 0.2,
    attack: 0.005, decay: 1.4, sustain: 0.25, release: 1.6,
  });
  keys.output.connect(tremolo.input);

  // ---------------------------------------------------------------- bass (M2)
  const layerM2Bass = new Tone.Gain(0).connect(musicIn);
  const bassLpf = new Tone.BiquadFilter({ type: 'lowpass', frequency: 520, Q: 0.7 }).connect(layerM2Bass);
  const bass = music({
    // a sine with a breath of 2nd/3rd harmonic, so it still exists on phone speakers
    kind: 'tone', polyphony: 1, volume: INSTRUMENT_DB.bass, partials: [1, 0.3, 0.1],
    attack: 0.012, decay: 0.4, sustain: 0.65, release: 0.35,
  });
  bass.output.connect(bassLpf);

  // ---------------------------------------------------------------- drums
  const drumBus = lp(MIX.drumLpfHz, 0.3);
  const dustDry = new Tone.Gain(1).connect(musicIn);
  const dustWet = new Tone.Gain(0).connect(musicIn);
  const crusher = new Tone.WaveShaper(crusherCurve(MIX.dustBits));
  drumBus.connect(dustDry);
  drumBus.chain(crusher, dustWet);
  const layerM1 = new Tone.Gain(0).connect(drumBus);
  const layerM2Drums = new Tone.Gain(0).connect(drumBus);
  const kick = music({
    kind: 'membrane', polyphony: 1, volume: INSTRUMENT_DB.kick, octaves: 4, pitchDecay: 0.04,
    attack: 0.002, decay: 0.32, sustain: 0, release: 0.08,
  });
  kick.output.connect(layerM1);
  const pink = monoBuffer(makeNoise('pink', ctx.sampleRate, 2, rand));
  const white = monoBuffer(makeNoise('white', ctx.sampleRate, 2, rand));
  const snareBp = new Tone.BiquadFilter({ type: 'bandpass', frequency: 1800, Q: 0.8 }).connect(layerM2Drums);
  const snare = new LeanNoise(pink, { attack: 0.004, decay: 0.14, sustain: 0, release: 0.06 }, INSTRUMENT_DB.snare);
  snare.output.connect(snareBp);
  const hatHp = new Tone.BiquadFilter({ type: 'highpass', frequency: 7000, Q: 0.3 }).connect(layerM1);
  const hat = new LeanNoise(white, { attack: 0.001, decay: 0.03, sustain: 0, release: 0.02 }, INSTRUMENT_DB.hat);
  hat.output.connect(hatHp);

  // ---------------------------------------------------------------- boss pad (layer, 45 % reverb)
  const layerPad = new Tone.Gain(0).connect(musicIn);
  layerPad.connect(send(MIX.sendPad));
  const pad = music({
    kind: 'am', polyphony: 4, volume: INSTRUMENT_DB.pad, type: 'triangle', harmonicity: 2, modulationIndex: 0.5,
    attack: 1.5, decay: 0.6, sustain: 0.8, release: 3,
  });
  pad.output.connect(layerPad);

  // ---------------------------------------------------------------- star bell (lead, M3) + music box
  const leadDelay = makeEcho(0.5, 0.25, 0.15, 1.2);
  leadDelay.output.connect(musicIn);
  const leadLpf = lp(4500, 0.3).connect(leadDelay.input);
  leadLpf.connect(send(MIX.sendLead));
  const bellOpts = (modulationIndex: number, volume: number, polyphony: number): Omit<LeanOptions, 'detune'> => ({
    kind: 'fm', polyphony, volume, harmonicity: 3.01, modulationIndex, modAttack: 0.002, modDecay: 0.35, modSustain: 0,
    attack: 0.002, decay: 0.9, sustain: 0, release: 0.9,
  });
  const lead = music(bellOpts(10, INSTRUMENT_DB.lead, 4));
  lead.output.connect(leadLpf);
  const box = music(bellOpts(6, INSTRUMENT_DB.musicBox, 3));
  box.output.connect(leadLpf);

  // ---------------------------------------------------------------- tape hiss (M0, on the music bus)
  const hiss = new Tone.Gain(0).connect(musicIn);
  const hissLpf = lp(5000).connect(hiss);
  const hissNoise = new Tone.Noise({ type: 'pink', volume: AMBIENCE_DB.tapeHiss - BUS_DB.music }).connect(hissLpf);

  // ---------------------------------------------------------------- ambience
  const station = new Tone.Gain(0).connect(ambIn);
  const stationBp = new Tone.BiquadFilter({ type: 'bandpass', frequency: 1200, Q: 1.1 }).connect(station);
  const stationNoise = new Tone.Noise({ type: 'brown', volume: 0 }).connect(stationBp);
  const dust = new Tone.Gain(0).connect(ambIn);
  const dustHp = new Tone.BiquadFilter({ type: 'highpass', frequency: 600, Q: 1 }).connect(dust);
  const dustBuffer = Tone.ToneAudioBuffer.fromArray(makeTapeDust(ctx.sampleRate, 7, rngFn(0x7a9e)));
  const dustPlayer = new Tone.Player({ url: dustBuffer, loop: true, volume: AMBIENCE_DB.dust - BUS_DB.ambience, fadeIn: 0.5, fadeOut: 0.5 }).connect(dustHp);

  // ---------------------------------------------------------------- sfx
  const sfxEcho = makeEcho(0.13, 0.16, 0.14, 0.5);
  sfxEcho.output.connect(sfxIn);
  const sfx = (o: LeanOptions, dest: Tone.InputNode = sfxIn) => {
    const s = new LeanSynth(o);
    s.output.connect(dest);
    return s;
  };

  const feltLpf = lp(1200).connect(sfxIn);
  const felt = new LeanNoise(pink, { attack: 0.001, decay: 0.02, sustain: 0, release: 0.01 }, SFX_INSTRUMENT_DB.felt, 3);
  felt.output.connect(feltLpf);

  const tok = sfx({
    kind: 'membrane', polyphony: 3, volume: SFX_INSTRUMENT_DB.tok, octaves: 1.6, pitchDecay: 0.018,
    attack: 0.002, decay: 0.09, sustain: 0, release: 0.05,
  });

  // the soft "pluck" of a calmed enemy: a triangle string with a quick FM twang, through a felt LPF
  const pluckLpf = lp(2600).connect(sfxIn);
  pluckLpf.connect(sfxEcho.input);
  const pluck = sfx(
    {
      kind: 'fm', polyphony: 3, volume: SFX_INSTRUMENT_DB.pluck, type: 'triangle', harmonicity: 2, modulationIndex: 1.4,
      modAttack: 0.001, modDecay: 0.12, modSustain: 0, attack: 0.002, decay: 0.5, sustain: 0, release: 0.3,
    },
    pluckLpf,
  );

  const glide = sfx({
    kind: 'fm', polyphony: 2, volume: SFX_INSTRUMENT_DB.glide, harmonicity: 1, modulationIndex: 2, modType: 'triangle',
    modAttack: 0.05, modDecay: 0.3, modSustain: 0.3, attack: 0.04, decay: 0.25, sustain: 0.4, release: 0.25,
  });

  const sine = sfx({ kind: 'tone', polyphony: 2, volume: SFX_INSTRUMENT_DB.sine, attack: 0.015, decay: 0.3, sustain: 0.5, release: 0.3 });

  const bell = sfx({ ...bellOpts(8, SFX_INSTRUMENT_DB.bell, 5) }, sfxEcho.input);

  const celesta = sfx(
    {
      kind: 'fm', polyphony: 4, volume: SFX_INSTRUMENT_DB.celesta, harmonicity: 4, modulationIndex: 2.5,
      modAttack: 0.002, modDecay: 0.15, modSustain: 0, attack: 0.002, decay: 0.6, sustain: 0, release: 0.6,
    },
    sfxEcho.input,
  );

  const sfxPad = sfx({
    kind: 'am', polyphony: 4, volume: SFX_INSTRUMENT_DB.sfxPad, type: 'triangle', harmonicity: 2, modulationIndex: 0.5,
    attack: 0.6, decay: 0.3, sustain: 0.7, release: 0.9,
  });

  const deepBell = sfx(
    {
      kind: 'fm', polyphony: 1, volume: SFX_INSTRUMENT_DB.deepBell, harmonicity: 1.41, modulationIndex: 5,
      modAttack: 0.004, modDecay: 0.8, modSustain: 0, attack: 0.004, decay: 2.2, sustain: 0, release: 2,
    },
    sfxEcho.input,
  );

  const airFilter = new Tone.BiquadFilter({ type: 'bandpass', frequency: 800, Q: 1.4 }).connect(sfxIn);
  const air = new LeanNoise(pink, { attack: 0.02, decay: 0.1, sustain: 0, release: 0.1 }, SFX_INSTRUMENT_DB.air, 1);
  air.output.connect(airFilter);

  // ---------------------------------------------------------------- free-running noise sources
  const noises = [hissNoise.start(), stationNoise.start()];

  return {
    musicIn, wow, musicLpf, duck, tape, musicVol, sfxIn, sfxVol, ambIn, ambVol, master, out, limiter,
    tapeDetune: tapeDetune.cents,
    keys, keysLpf, bass, kick, snare, hat, layerM1, layerM2Drums, layerM2Bass, layerPad, dustDry, dustWet,
    pad, lead, box, leadDelay, hiss,
    station, dust, dustPlayer, noises,
    felt, tok, pluck, glide, sine, bell, celesta, sfxPad, deepBell, air, airFilter,
    musicPools: [keys, bass, kick, snare, hat, pad, lead, box],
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
