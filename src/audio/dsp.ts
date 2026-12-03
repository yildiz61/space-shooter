/**
 * Tiny pure DSP helpers for things Tone.js builds once at boot (no Tone import here).
 */

/**
 * WaveShaper curve that quantizes to `bits` of resolution: the "dust" bitcrusher (§4, 10 bit).
 * A staircase curve needs no AudioWorklet, so it also works on plain-http LAN test setups.
 */
export function crusherCurve(bits: number, length = 4096): Float32Array {
  const steps = Math.pow(2, bits - 1);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const x = (i / (length - 1)) * 2 - 1;
    out[i] = Math.round(x * steps) / steps;
  }
  return out;
}

/**
 * Generates a loop of cassette dust: a whisper of dark hiss with rare, soft, rounded crinkles.
 * Deliberately gentle: crinkles are smoothed (no sharp clicks) and never louder than −14 dBFS.
 */
export function makeTapeDust(sampleRate: number, seconds: number, rand: () => number): Float32Array {
  const len = Math.max(1, Math.floor(sampleRate * seconds));
  const out = new Float32Array(len);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    lp = lp * 0.985 + (rand() * 2 - 1) * 0.015; // very dark hiss
    out[i] = lp * 0.25;
  }
  // ~5 crinkles per second, each a short, Hann-windowed burst of filtered noise
  const crinkles = Math.round(seconds * 5);
  for (let c = 0; c < crinkles; c++) {
    const width = Math.floor(sampleRate * (0.002 + rand() * 0.006));
    const pos = Math.floor(rand() * Math.max(1, len - width - 1));
    const amp = 0.04 + Math.pow(rand(), 3) * 0.16;
    let f = 0;
    for (let j = 0; j < width; j++) {
      f = f * 0.6 + (rand() * 2 - 1) * 0.4;
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / Math.max(1, width - 1));
      out[pos + j] += f * amp * w;
    }
  }
  // seamless loop: fade the last few ms into the first sample's level
  const fade = Math.min(len, Math.floor(sampleRate * 0.01));
  for (let j = 0; j < fade; j++) {
    const k = j / fade;
    out[len - fade + j] = out[len - fade + j] * (1 - k) + out[0] * k;
  }
  return out;
}

export type NoiseColor = 'white' | 'pink' | 'brown';

/**
 * A loopable noise buffer at Tone.js's levels (white ±1, Kellet pink × 0.11, brown × 3.5), so the
 * instrument dB values stay calibrated against Tone's NoiseSynth.
 */
export function makeNoise(color: NoiseColor, sampleRate: number, seconds: number, rand: () => number): Float32Array {
  const len = Math.max(1, Math.floor(sampleRate * seconds));
  const out = new Float32Array(len);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = rand() * 2 - 1;
    if (color === 'white') out[i] = white;
    else if (color === 'pink') {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    } else {
      last = (last + 0.02 * white) / 1.02;
      out[i] = last * 3.5;
    }
  }
  return out;
}

/**
 * Stereo impulse response for the one shared reverb: softly darkened noise with a short fade-in
 * over the pre-delay and an exponential tail. The time constant follows Tone.Reverb's own
 * (ln(decay + 1) / ln 200), so the mix sounds as it was tuned; the buffer ends at −60 dB.
 */
export function makeReverbIR(sampleRate: number, decay: number, preDelay: number, rand: () => number): [Float32Array, Float32Array] {
  const tau = Math.log(decay + 1) / Math.log(200);
  const seconds = preDelay + tau * 6.9;
  const len = Math.max(1, Math.floor(sampleRate * seconds));
  const pre = Math.max(1, Math.floor(sampleRate * preDelay));
  const a = Math.exp((-2 * Math.PI * 5500) / sampleRate); // one-pole LPF ~5.5 kHz: a warm room
  const chans: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
  for (const ch of chans) {
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp = lp * a + (rand() * 2 - 1) * (1 - a);
      const t = (i - pre) / sampleRate;
      const env = i < pre ? i / pre : Math.exp(-t / tau);
      ch[i] = lp * env;
    }
  }
  return chans;
}
