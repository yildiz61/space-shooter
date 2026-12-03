import * as Tone from 'tone';

/**
 * Structural type of Tone's monophonic synths (FMSynth, AMSynth, Synth, MonoSynth, MembraneSynth).
 * Tone does not export its Monophonic base class, so the pool only relies on what it uses.
 */
export interface MonoVoice {
  triggerAttackRelease(note: Tone.Unit.Frequency, duration: Tone.Unit.Time, time?: Tone.Unit.Time, velocity?: number): unknown;
  triggerRelease(time?: Tone.Unit.Time): unknown;
  readonly detune: Tone.Signal<'cents'>;
  readonly frequency: Tone.Signal<'frequency'>;
  readonly envelope: { cancel(after?: Tone.Unit.Time): unknown };
  connect(destination: Tone.InputNode): unknown;
}

type WithExtraEnvelopes = {
  modulationEnvelope?: { cancel(after?: Tone.Unit.Time): unknown };
  filterEnvelope?: { cancel(after?: Tone.Unit.Time): unknown };
};

/**
 * A fixed set of monophonic voices, built once at boot (DESIGN.md §4: no nodes at runtime).
 * Replaces Tone.PolySynth, which allocates and garbage-collects voices while playing and drops
 * notes at its limit: here the polyphony cap is hard and the oldest voice is replaced.
 */
export class VoicePool<V extends MonoVoice> {
  readonly output: Tone.Gain;
  readonly voices: V[];
  private busyUntil: number[];
  private startedAt: number[];

  /**
   * @param make  builds one voice (called `size` times, right now)
   * @param tail  seconds a voice keeps ringing after its release starts (its envelope release)
   */
  constructor(make: () => V, size: number, private readonly tail: number) {
    this.output = new Tone.Gain(1);
    this.voices = [];
    for (let i = 0; i < size; i++) {
      const v = make();
      v.connect(this.output);
      this.voices.push(v);
    }
    this.busyUntil = this.voices.map(() => 0);
    this.startedAt = this.voices.map(() => -Infinity);
  }

  /** Plays a note; returns the voice index used. */
  play(note: Tone.Unit.Frequency, duration: number, time: number, velocity: number): number {
    const i = this.pick(time);
    const v = this.voices[i];
    if (this.busyUntil[i] > time) {
      // stealing: drop the old note's pending release so it cannot cut the new note short
      v.envelope.cancel(time);
      v.frequency.cancelScheduledValues(time); // and any glide it was still doing
      const x = v as unknown as WithExtraEnvelopes;
      x.modulationEnvelope?.cancel(time);
      x.filterEnvelope?.cancel(time);
    }
    v.triggerAttackRelease(note, Math.max(0.01, duration), time, velocity);
    this.busyUntil[i] = time + duration + this.tail;
    this.startedAt[i] = time;
    return i;
  }

  /** Releases one voice early (used when the SFX gate replaces an older sound). */
  release(i: number, time: number): void {
    const v = this.voices[i];
    if (!v || this.busyUntil[i] <= time) return;
    v.envelope.cancel(time);
    v.triggerRelease(time);
    this.busyUntil[i] = Math.min(this.busyUntil[i], time + this.tail);
  }

  /** Releases every voice (stop music). */
  releaseAll(time: number): void {
    for (let i = 0; i < this.voices.length; i++) this.release(i, time);
  }

  /** Ramps every voice's detune (tape stop / tape start). */
  rampDetune(cents: number, seconds: number, time: number): void {
    for (const v of this.voices) {
      v.detune.cancelScheduledValues(time);
      v.detune.setValueAtTime(v.detune.getValueAtTime(time), time);
      v.detune.linearRampToValueAtTime(cents, time + seconds);
    }
  }

  get size(): number {
    return this.voices.length;
  }

  /** Voices still sounding at `time` (tests / debug). */
  busyAt(time: number): number {
    return this.busyUntil.filter((t) => t > time).length;
  }

  private pick(time: number): number {
    let free = -1;
    let oldest = 0;
    for (let i = 0; i < this.voices.length; i++) {
      if (this.busyUntil[i] <= time && (free < 0 || this.busyUntil[i] < this.busyUntil[free])) free = i;
      if (this.startedAt[i] < this.startedAt[oldest]) oldest = i;
    }
    return free >= 0 ? free : oldest;
  }
}

/** Something that plays one pitched note with a velocity (pluck voices, fallbacks). */
export interface NoteVoice {
  play(note: Tone.Unit.Frequency, time: number, velocity: number): void;
  release(time: number): void;
}

/** Round-robin over a fixed set of instruments that are not Tone monophonic synths. */
export class RoundRobin<T> {
  private i = 0;
  constructor(readonly items: T[]) {}
  next(): T {
    const t = this.items[this.i];
    this.i = (this.i + 1) % this.items.length;
    return t;
  }
}
