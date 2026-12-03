/**
 * Audio numbers from DESIGN.md §4 (Audio) and §14 (Ruhe-Grenzen, audio rows) in one place.
 * Pure data: no Tone.js import, so tests can read it.
 *
 * Level convention: bus levels are fader positions; instrument levels are the synth volumes
 * inside their bus (the "Pegel" column of the instrument table). SFX levels from the SFX table
 * are reached through velocity on shared instruments (see `velocityFor`).
 */

/** Calm rules for sound (§14 "SFX_MAX_VOICES … NOTE_QUEUE_MAX"). */
export const AUDIO_LIMITS = {
  /** At most this many SFX at once; the oldest is replaced. */
  SFX_MAX_VOICES: 8,
  /** At most this many of the same SFX at once; the oldest of that kind is replaced. */
  SFX_MAX_PER_KIND: 3,
  /** The same SFX again within this window merges with the previous one. */
  SFX_MERGE_MS: 50,
  /** Peaks never above this (limiter ceiling). */
  PEAK_DBFS: -3,
  /** Caught-star notes snap to the next sixteenth only if it is at most this far away. */
  NOTE_SNAP_MS: 40,
  /** Minimum gap between two star notes. */
  NOTE_MIN_GAP_MS: 45,
  /** Star notes waiting to sound; beyond this they merge silently. */
  NOTE_QUEUE_MAX: 4,
  /** Layer changes: at most one per this many bars, crossfaded over one bar. */
  LAYER_MIN_BARS: 2,
} as const;

/** Bus faders in dB (§4 "Lautheitsregeln"). */
export const BUS_DB = {
  music: -12,
  sfx: -14,
  ambience: -26,
} as const;

/**
 * Pre-compressor trim: lifts the summed buses into the compressor's working range so it glues
 * gently (−18 dB threshold, 3:1) and the game sits at a comfortable loudness next to other tabs.
 * Peaks are still capped by the −3 dB limiter. Tuned by measurement (headless probe).
 */
export const MASTER_TRIM_DB = 16;

/** Instrument volumes inside their bus (§4 instrument table). */
export const INSTRUMENT_DB = {
  keys: -14,
  bass: -16,
  kick: -18,
  snare: -22,
  hat: -28,
  pad: -22,
  lead: -20,
  musicBox: -18,
} as const;

/** SFX instrument volumes = the loudest level each is used at (§4 SFX table); quieter uses scale velocity. */
export const SFX_INSTRUMENT_DB = {
  felt: -26,
  tok: -14,
  pluck: -20,
  glide: -20,
  sine: -14,
  bell: -14,
  celesta: -14,
  sfxPad: -12,
  deepBell: -16,
  air: -12,
} as const;

/** Absolute targets of the ambience sources (§4): converted to in-bus levels with BUS_DB.ambience. */
export const AMBIENCE_DB = {
  /** Tape hiss (pink noise, LPF 5 kHz), part of layer M0. Lives on the music bus. */
  tapeHiss: -42,
  /** Station noise follows the enemy count: quiet sky → busy sky. */
  stationMin: -44,
  stationMax: -36,
  /** Title screen: the radio idling between stations. */
  stationIdle: -47,
  /** Cassette dust: rare soft crinkles. */
  dust: -40,
} as const;

/** Mix moves (§4 "Spielsituation"). */
export const MIX = {
  /** Shared reverb (decay 3.5 s) sends. */
  reverbDecay: 3.5,
  sendPad: 0.45,
  sendLead: 0.15,
  sendKeys: 0.1,
  /** Tape wow (a delay line swinging at 0.4 Hz, depth as Tone.Vibrato). */
  wowHz: 0.4,
  wowDepth: 0.03,
  /** Player hit: music LPF 1.2 s at 1.2 kHz, wow briefly 0.08. */
  hitLpfHz: 1200,
  hitSec: 1.2,
  hitWowDepth: 0.08,
  /** One signal left: music LPF glides to 1.2 kHz in 2 s. */
  lowSignalHz: 1200,
  lowSignalSec: 2,
  /** Pause menus: "music through a wall". */
  muffleHz: 650,
  muffleDb: -6,
  /** Music bus LPF when nothing is happening (warm, but open). */
  openHz: 14000,
  /** Tape stop: everything to −1200 cents, LPF 300 Hz, gain 0, in 0.4 s. */
  tapeStopSec: 0.4,
  tapeStopCents: -1200,
  tapeStopHz: 300,
  /** Lullaby: music −4 dB for 1.5 s. */
  lullabyDuckDb: -4,
  lullabyDuckSec: 1.5,
  /** Sky opens: keys LPF +4 Hz per freed star, at most +800 Hz. */
  skyHzPerStar: 4,
  skyHzMax: 800,
  /** Mid-boss: keys LPF +1 kHz. */
  midBossKeysHz: 1000,
  /** Station noise ramp. */
  stationRampSec: 1,
  /** Drum bus LPF and "dust" (10-bit, 15 %). */
  drumLpfHz: 6000,
  dustBits: 10,
  dustWet: 0.15,
  /** SFX bus LPF. */
  sfxLpfHz: 5000,
  /** Low end: high-pass on the sum. */
  masterHpHz: 40,
  /** Compressor on the sum. */
  compThreshold: -18,
  compRatio: 3,
} as const;

/** Groove (§4 "Grundlagen"). */
export const GROOVE = {
  swing: 0.25,
  swingSubdivision: '8n',
  /** Humanize: onsets ±8 ms, velocity ±12 %. */
  humanizeSec: 0.008,
  humanizeVel: 0.12,
  /** Bosses play this much faster, ramped over two bars. */
  bossBpmBoost: 6,
  bossRampBars: 2,
  /** Keys strum: lowest note first, this far apart. */
  strumSec: 0.011,
  /** Hi-hats drop out at random this often. */
  hatDropout: 0.1,
} as const;
