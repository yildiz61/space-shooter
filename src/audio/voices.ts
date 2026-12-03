import * as Tone from 'tone';
import { dbToGain } from './theory';

/**
 * Lean instruments on raw Web Audio nodes.
 *
 * Why not Tone's synths: every Tone `Signal` is a ConstantSourceNode that renders all the time,
 * even while the synth is silent and even when it is disconnected. Measured offline, one idle
 * FMSynth costs ~0.35 % of a core; the full set of voice pools idled at ~27 %, far too much for
 * a phone that also renders the game. These instruments write their envelopes as AudioParam
 * automation instead, so a silent instrument costs nothing at all.
 *
 * Instruments (output gains, polyphony slots, shared buffers, effects) are built once at boot
 * (DESIGN.md §4). A note's oscillators are one-shot sources started on `play`, exactly as Tone's
 * own oscillators are on every trigger; when they end, the note's nodes are disconnected and
 * collected. Polyphony is a hard cap: at the limit the oldest note is faded out in ~15 ms.
 */

export type LeanKind = 'fm' | 'am' | 'tone' | 'membrane';

/** Envelope in seconds; sustain 0..1 (0 = percussive: the note dies after its decay). */
export interface Shape {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

export interface LeanOptions extends Shape {
  kind: LeanKind;
  polyphony: number;
  /** Level at the instrument output, dB. */
  volume: number;
  /** Carrier waveform (default sine). */
  type?: OscillatorType;
  /** Custom carrier partials (amplitudes of harmonics 1, 2, 3 …) instead of `type`. */
  partials?: number[];
  /** fm / am: modulator frequency = carrier × harmonicity. */
  harmonicity?: number;
  /** fm: peak deviation = index × carrier frequency. am: modulation depth 0..1. */
  modulationIndex?: number;
  modType?: OscillatorType;
  /** fm: modulation envelope (attack, decay towards modSustain × peak). */
  modAttack?: number;
  modDecay?: number;
  modSustain?: number;
  /** membrane: the pitch starts this many octaves up and falls within pitchDecay seconds. */
  octaves?: number;
  pitchDecay?: number;
  /** Music instruments follow the tape-stop detune bus. */
  detune?: DetuneBus;
}

/** One ConstantSource whose offset (cents) feeds the detune of every music note (tape stop). */
export interface DetuneBus {
  node: ConstantSourceNode;
  cents: Tone.Param<'cents'>;
}

export function makeDetuneBus(): DetuneBus {
  const node = Tone.getContext().createConstantSource();
  node.offset.value = 0;
  node.start();
  return { node, cents: new Tone.Param<'cents'>({ param: node.offset, units: 'cents', value: 0 }) };
}

/** A small handle on a sounding note (pitch glides for yawns, the hurt sine, the "plopp"). */
export interface NoteHandle {
  glide(toHz: number, seconds: number, time: number): void;
}

interface Note {
  /** Eviction gate (no automation of its own, so it can always fade cleanly). */
  gate: GainNode;
  sources: AudioScheduledSourceNode[];
  carrier: OscillatorNode | null;
  modulator: OscillatorNode | null;
  freq: number;
  start: number;
  /** Time the note has died away completely. */
  end: number;
}

const FADE = 0.015;
const NO_GLIDE: NoteHandle = { glide: () => undefined };

/**
 * Writes a linear-attack, exponential decay/release envelope onto `p` (values in 0..vel) and
 * returns when the note is inaudible (< −45 dB below its peak).
 */
export function writeEnvelope(p: AudioParam, s: Shape, time: number, dur: number, vel: number): number {
  const relAt = time + Math.max(dur, s.attack);
  const decayDone = time + s.attack + s.decay * 1.8;
  p.setValueAtTime(0, time);
  p.linearRampToValueAtTime(vel, time + s.attack);
  p.setTargetAtTime(vel * s.sustain, time + s.attack, Math.max(0.001, s.decay / 3));
  if (s.sustain > 0 || relAt < decayDone) {
    p.setTargetAtTime(0, relAt, Math.max(0.001, s.release / 4));
    return relAt + s.release * 1.6;
  }
  return decayDone + 0.02;
}

/** Shared polyphony bookkeeping for lean instruments. */
abstract class LeanPool {
  readonly output: Tone.Gain;
  protected readonly notes: (Note | null)[];

  constructor(volumeDb: number, polyphony: number) {
    this.output = new Tone.Gain(dbToGain(volumeDb));
    this.notes = new Array<Note | null>(Math.max(1, polyphony)).fill(null);
  }

  get size(): number {
    return this.notes.length;
  }

  /** Fades note `i` out quickly (the SFX gate replaced it, or the music stopped). */
  release(i: number, time: number): void {
    const n = this.notes[i];
    if (n && n.end > time) this.fade(n, time);
  }

  releaseAll(time: number): void {
    for (let i = 0; i < this.notes.length; i++) this.release(i, time);
  }

  /** Notes still sounding at `time` (tests / debug). */
  busyAt(time: number): number {
    return this.notes.filter((n) => n && n.end > time).length;
  }

  /** A free slot, or the oldest note's slot (which is faded out at `time`). */
  protected claim(time: number): number {
    let free = -1;
    let oldest = -1;
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (!n || n.end <= time) {
        if (free < 0) free = i;
      } else if (oldest < 0 || n.start < (this.notes[oldest] as Note).start) oldest = i;
    }
    const i = free >= 0 ? free : Math.max(0, oldest);
    const old = this.notes[i];
    if (old && old.end > time) this.fade(old, time);
    return i;
  }

  /** Registers a new note; its nodes leave the graph when its sources have ended. */
  protected keep(i: number, note: Note, detune?: DetuneBus): void {
    for (const s of note.sources) s.stop(note.end);
    note.sources[0].onended = () => {
      try {
        note.gate.disconnect();
      } catch {
        /* already disconnected */
      }
      if (detune) {
        for (const o of [note.carrier, note.modulator]) {
          if (!o) continue;
          try {
            detune.node.disconnect(o.detune);
          } catch {
            /* not connected */
          }
        }
      }
    };
    this.notes[i] = note;
  }

  private fade(n: Note, time: number): void {
    n.gate.gain.setTargetAtTime(0, time, FADE / 3);
    const stopAt = Math.max(time, n.start) + FADE * 3;
    if (stopAt < n.end) {
      n.end = stopAt;
      for (const s of n.sources) {
        try {
          s.stop(stopAt);
        } catch {
          /* already stopped */
        }
      }
    }
  }
}

/** Tonal instrument: FM bell/Rhodes, AM pad, plain tone, membrane "tok"/kick. */
export class LeanSynth extends LeanPool {
  private readonly wave: PeriodicWave | null;

  constructor(private readonly o: LeanOptions) {
    super(o.volume, o.polyphony);
    if (o.partials) {
      const real = new Float32Array(o.partials.length + 1);
      const imag = new Float32Array(o.partials.length + 1);
      o.partials.forEach((a, k) => (imag[k + 1] = a));
      this.wave = Tone.getContext().createPeriodicWave(real, imag);
    } else this.wave = null;
  }

  /** Plays a note (name or Hz) for `dur` seconds at `time`; returns the slot index used. */
  play(note: string | number, dur: number, time: number, velocity: number): number {
    const o = this.o;
    const ctx = Tone.getContext();
    const f = typeof note === 'number' ? note : Tone.Frequency(note).toFrequency();
    const i = this.claim(time);

    const gate = ctx.createGain();
    gate.connect(this.output.input);
    const env = ctx.createGain();
    env.gain.value = 0;
    env.connect(gate);

    const car = ctx.createOscillator();
    if (this.wave) car.setPeriodicWave(this.wave);
    else car.type = o.type ?? 'sine';
    car.frequency.value = f;
    let mod: OscillatorNode | null = null;
    const vel = Math.max(0, Math.min(1, velocity));
    const end = writeEnvelope(env.gain, o, time, dur, vel);
    const relAt = time + Math.max(dur, o.attack);

    if (o.kind === 'fm' || o.kind === 'am') {
      mod = ctx.createOscillator();
      mod.type = o.modType ?? 'sine';
      mod.frequency.value = f * (o.harmonicity ?? 1);
      const depth = ctx.createGain();
      mod.connect(depth);
      if (o.kind === 'fm') {
        // frequency modulation with its own envelope: the bright tine that mellows
        const peak = (o.modulationIndex ?? 1) * f;
        const mA = o.modAttack ?? 0.002;
        depth.gain.setValueAtTime(0, time);
        depth.gain.linearRampToValueAtTime(peak, time + mA);
        depth.gain.setTargetAtTime(peak * (o.modSustain ?? 0), time + mA, Math.max(0.001, (o.modDecay ?? 0.3) / 3));
        if (relAt < end) depth.gain.setTargetAtTime(0, relAt, Math.max(0.001, o.release / 3));
        depth.connect(car.frequency);
        car.connect(env);
      } else {
        // amplitude modulation: gain = (1 − d/2) + (d/2)·mod
        const d = Math.max(0, Math.min(1, o.modulationIndex ?? 0.5));
        const am = ctx.createGain();
        am.gain.value = 1 - d / 2;
        depth.gain.value = d / 2;
        depth.connect(am.gain);
        car.connect(am);
        am.connect(env);
      }
    } else {
      car.connect(env);
    }

    if (o.kind === 'membrane') {
      car.frequency.setValueAtTime(f * Math.pow(2, o.octaves ?? 2), time);
      car.frequency.exponentialRampToValueAtTime(f, time + (o.pitchDecay ?? 0.05));
    }

    if (o.detune) {
      o.detune.node.connect(car.detune);
      if (mod) o.detune.node.connect(mod.detune);
    }

    car.start(time);
    mod?.start(time);
    this.keep(i, { gate, sources: mod ? [car, mod] : [car], carrier: car, modulator: mod, freq: f, start: time, end }, o.detune);
    return i;
  }

  /** A handle for note `i` (as returned by `play`). */
  handle(i: number): NoteHandle {
    const n = this.notes[i];
    if (!n || !n.carrier) return NO_GLIDE;
    return {
      glide: (toHz, seconds, time) => {
        if (n.end <= time || !n.carrier) return;
        const ratio = toHz / n.freq;
        n.carrier.frequency.setValueAtTime(n.freq, time);
        n.carrier.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), time + seconds);
        if (n.modulator) {
          const mf = n.freq * (this.o.harmonicity ?? 1);
          n.modulator.frequency.setValueAtTime(mf, time);
          n.modulator.frequency.exponentialRampToValueAtTime(Math.max(1, mf * ratio), time + seconds);
        }
      },
    };
  }
}

/** Noise hits (felt "tk", snare, hats, air) from one shared, looping noise buffer. */
export class LeanNoise extends LeanPool {
  private cursor = 0;

  constructor(
    private readonly buffer: AudioBuffer,
    private readonly shape: Shape,
    volume: number,
    polyphony = 2,
  ) {
    super(volume, polyphony);
  }

  /** Plays a noise burst for `dur` seconds; `shape` overrides the default envelope. */
  play(dur: number, time: number, velocity: number, shape: Shape = this.shape): number {
    const ctx = Tone.getContext();
    const i = this.claim(time);
    const gate = ctx.createGain();
    gate.connect(this.output.input);
    const env = ctx.createGain();
    env.gain.value = 0;
    env.connect(gate);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    src.connect(env);
    const end = writeEnvelope(env.gain, shape, time, dur, Math.max(0, Math.min(1, velocity)));
    // walk through the buffer so consecutive hits never sound identical
    this.cursor = (this.cursor + 0.6180339) % 1;
    src.start(time, this.cursor * this.buffer.duration);
    this.keep(i, { gate, sources: [src], carrier: null, modulator: null, freq: 0, start: time, end });
    return i;
  }
}

// ------------------------------------------------------------------ lean effects

/** A native-node effect with Tone.Gain junctions on both ends. */
export interface LeanEffect {
  input: Tone.Gain;
  output: Tone.Gain;
}

/** Amplitude tremolo: one LFO swinging a gain between 1 − depth and 1 (Tone.Tremolo's range). */
export function makeTremolo(hz: number, depth: number): LeanEffect {
  const ctx = Tone.getContext();
  const input = new Tone.Gain(1);
  const output = new Tone.Gain(1);
  const vca = ctx.createGain();
  vca.gain.value = 1 - depth / 2;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = hz;
  const amount = ctx.createGain();
  amount.gain.value = depth / 2;
  lfo.connect(amount);
  amount.connect(vca.gain);
  input.connect(vca);
  vca.connect(output.input);
  lfo.start();
  return { input, output };
}

export interface LeanWow extends LeanEffect {
  /** 0..1 of the ±25 ms swing (Tone.Vibrato's convention). */
  depth: Tone.Param<'normalRange'>;
}

/** Tape wow: a slowly swinging delay line, so the pitch bends gently around the true pitch. */
export function makeWow(hz: number, depth: number, maxDelay = 0.05): LeanWow {
  const ctx = Tone.getContext();
  const input = new Tone.Gain(1);
  const output = new Tone.Gain(1);
  const delay = ctx.createDelay(maxDelay + 0.01);
  delay.delayTime.value = maxDelay / 2;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = hz;
  const depthGain = ctx.createGain();
  const scale = ctx.createGain();
  scale.gain.value = maxDelay / 2;
  lfo.connect(depthGain);
  depthGain.connect(scale);
  scale.connect(delay.delayTime);
  input.connect(delay);
  delay.connect(output.input);
  lfo.start();
  return { input, output, depth: new Tone.Param<'normalRange'>({ param: depthGain.gain, units: 'normalRange', value: depth }) };
}

export interface LeanEcho extends LeanEffect {
  delayTime: Tone.Param<'time'>;
}

/** Feedback echo: dry + (delay ↺ feedback) × wet. */
export function makeEcho(seconds: number, feedback: number, wet: number, maxDelay = 1.2): LeanEcho {
  const ctx = Tone.getContext();
  const input = new Tone.Gain(1);
  const output = new Tone.Gain(1);
  const delay = ctx.createDelay(maxDelay);
  const fb = ctx.createGain();
  fb.gain.value = feedback;
  const wetGain = ctx.createGain();
  wetGain.gain.value = wet;
  input.connect(output);
  input.connect(delay);
  delay.connect(fb);
  fb.connect(delay);
  delay.connect(wetGain);
  wetGain.connect(output.input);
  return { input, output, delayTime: new Tone.Param<'time'>({ param: delay.delayTime, units: 'time', value: seconds }) };
}

/** The shared reverb: one native convolver with a pre-rendered impulse response. */
export function makeConvolver(ir: [Float32Array, Float32Array]): LeanEffect {
  const ctx = Tone.getContext();
  const input = new Tone.Gain(1);
  const output = new Tone.Gain(1);
  const buf = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
  buf.copyToChannel(ir[0] as Float32Array<ArrayBuffer>, 0);
  buf.copyToChannel(ir[1] as Float32Array<ArrayBuffer>, 1);
  const conv = ctx.createConvolver();
  conv.buffer = buf;
  input.connect(conv);
  conv.connect(output.input);
  return { input, output };
}

/** An AudioBuffer from mono samples. */
export function monoBuffer(data: Float32Array): AudioBuffer {
  const ctx = Tone.getContext();
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  return buf;
}
