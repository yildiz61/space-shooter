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
