import { Howl, Howler } from 'howler';

/**
 * All sound effects are synthesised procedurally at start-up (original, no
 * licensing concerns), encoded to WAV and played through Howler.js.
 */
const SR = 22050;

type SoundName =
  | 'pistol' | 'shotgun' | 'mg' | 'empty' | 'reload' | 'switch' | 'hit' | 'headshot' | 'groan'
  | 'explosion' | 'shield' | 'freeze' | 'ultimate' | 'honk' | 'laugh' | 'wave' | 'hurt' | 'gameover'
  | 'click' | 'achievement' | 'pickup' | 'dodge' | 'roar' | 'spit' | 'victory' | 'grenade_throw';

// ---- tiny DSP toolkit -------------------------------------------------------
let seed = 1337;
const noise = (): number => {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
};

function buffer(seconds: number, fn: (t: number, i: number) => number): Float32Array {
  const n = Math.floor(seconds * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i);
  return out;
}

/** Simple RBJ biquad filter (lowpass / highpass / bandpass). */
function biquad(input: Float32Array, type: 'lp' | 'hp' | 'bp', freq: number | ((t: number) => number), q = 0.707): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const f = typeof freq === 'number' ? freq : freq(i / SR);
    const w0 = (2 * Math.PI * Math.min(f, SR * 0.45)) / SR;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    let b0: number, b1: number, b2: number;
    if (type === 'lp') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2; }
    else if (type === 'hp') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
    const x0 = input[i];
    const y0 = (b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    out[i] = y0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
  }
  return out;
}

function mix(...layers: [Float32Array, number][]): Float32Array {
  const len = Math.max(...layers.map(([b]) => b.length));
  const out = new Float32Array(len);
  for (const [b, g] of layers) for (let i = 0; i < b.length; i++) out[i] += b[i] * g;
  return out;
}

function normalize(b: Float32Array, peak = 0.9): Float32Array {
  let m = 0;
  for (const v of b) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < b.length; i++) b[i] = (b[i] / m) * peak;
  return b;
}

const env = (t: number, attack: number, decay: number): number => (t < attack ? t / attack : Math.exp(-(t - attack) * decay));
const saw = (ph: number): number => 2 * (ph - Math.floor(ph + 0.5));
const square = (ph: number): number => (ph % 1 < 0.5 ? 1 : -1);

/** Phase accumulator oscillator for pitch sweeps. */
function osc(seconds: number, freq: (t: number) => number, shape: (ph: number) => number, amp: (t: number) => number): Float32Array {
  let ph = 0;
  return buffer(seconds, (t) => {
    ph += freq(t) / SR;
    return shape(ph) * amp(t);
  });
}
const sine = (ph: number): number => Math.sin(2 * Math.PI * ph);

function toWavUrl(samples: Float32Array): string {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, SR, true); data.setUint32(28, SR * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true);
  w(36, 'data'); data.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return URL.createObjectURL(new Blob([data], { type: 'audio/wav' }));
}

// ---- sound recipes -----------------------------------------------------------
const RECIPES: Record<SoundName, () => Float32Array> = {
  pistol: () => mix(
    [biquad(buffer(0.28, (t) => noise() * env(t, 0.001, 22)), 'lp', 3200), 1],
    [osc(0.2, (t) => 150 - t * 400, sine, (t) => env(t, 0.001, 28)), 0.9],
  ),
  shotgun: () => mix(
    [biquad(buffer(0.6, (t) => noise() * env(t, 0.002, 8)), 'lp', (t) => 2600 - t * 3000), 1],
    [osc(0.4, (t) => 90 - t * 80, sine, (t) => env(t, 0.002, 10)), 1.2],
  ),
  mg: () => mix(
    [biquad(buffer(0.13, (t) => noise() * env(t, 0.001, 38)), 'bp', 1800, 0.8), 1],
    [osc(0.1, () => 120, sine, (t) => env(t, 0.001, 40)), 0.7],
  ),
  empty: () => biquad(buffer(0.06, (t) => noise() * env(t, 0.0005, 120)), 'hp', 3000),
  reload: () => mix(
    [biquad(buffer(0.5, (t) => noise() * (env(t, 0.001, 90) + (t > 0.3 ? env(t - 0.3, 0.001, 80) : 0))), 'bp', 2500, 2), 1],
    [biquad(buffer(0.3, (t) => (t > 0.08 ? noise() * 0.3 * Math.sin(Math.PI * Math.min(1, (t - 0.08) / 0.2)) : 0)), 'bp', 1200, 1), 0.6],
  ),
  switch: () => biquad(buffer(0.2, (t) => noise() * (env(t, 0.001, 100) + (t > 0.1 ? env(t - 0.1, 0.001, 100) : 0))), 'bp', 1600, 3),
  hit: () => mix(
    [biquad(buffer(0.18, (t) => noise() * env(t, 0.002, 25)), 'bp', (t) => 900 - t * 3000, 1.5), 1],
    [osc(0.15, (t) => 260 - t * 900, sine, (t) => env(t, 0.002, 25)), 0.8],
  ),
  headshot: () => mix(
    [osc(0.25, (t) => 1100 * Math.exp(-t * 14) + 120, sine, (t) => env(t, 0.001, 14)), 1],
    [biquad(buffer(0.2, (t) => noise() * env(t, 0.001, 30)), 'bp', 1400, 1), 0.6],
  ),
  groan: () => biquad(osc(1.1, (t) => 85 + 10 * Math.sin(t * 9) - t * 20, saw, (t) => Math.sin(Math.PI * Math.min(1, t / 1.1)) * 0.8), 'lp', 600, 2),
  explosion: () => mix(
    [biquad(buffer(1.4, (t) => noise() * env(t, 0.005, 3.2)), 'lp', (t) => 1800 * Math.exp(-t * 2) + 120), 1],
    [osc(1.2, (t) => 55 - t * 25, sine, (t) => env(t, 0.005, 3)), 1.3],
  ),
  shield: () => mix(
    [osc(0.7, (t) => 300 + t * 900, sine, (t) => env(t, 0.02, 4)), 1],
    [osc(0.7, (t) => 600 + t * 1800, sine, (t) => env(t, 0.02, 5) * (0.5 + 0.5 * Math.sin(t * 60))), 0.4],
  ),
  freeze: () => {
    const layers: [Float32Array, number][] = [];
    for (let k = 0; k < 10; k++) {
      const start = k * 0.06;
      const f = 1800 + ((k * 733) % 1600);
      layers.push([osc(0.9, () => f, sine, (t) => (t < start ? 0 : env(t - start, 0.002, 9))), 0.5]);
    }
    layers.push([biquad(buffer(0.9, (t) => noise() * env(t, 0.05, 4)), 'hp', 5000), 0.4]);
    return mix(...layers);
  },
  ultimate: () => mix(
    [biquad(buffer(2.4, (t) => noise() * env(t, 0.01, 1.6)), 'lp', (t) => 3000 * Math.exp(-t * 1.5) + 80), 1],
    [osc(2.2, (t) => 45 - t * 12, sine, (t) => env(t, 0.01, 1.4)), 1.5],
    [osc(0.6, (t) => 200 + t * 1600, saw, (t) => (t < 0.5 ? t * 0.4 : 0)), 0.2],
  ),
  honk: () => osc(0.28, (t) => 1100 + 500 * Math.sin(t * 40) * (1 - t * 3), (ph) => sine(ph) * 0.7 + square(ph) * 0.3, (t) => env(t, 0.01, 9)),
  laugh: () => {
    const pulses = buffer(0.9, (t) => {
      const k = Math.floor(t / 0.18);
      const local = t - k * 0.18;
      return k < 4 ? Math.sin(Math.PI * Math.min(1, local / 0.12)) * (local < 0.12 ? 1 : 0) : 0;
    });
    const voice = osc(0.9, (t) => 210 - Math.floor(t / 0.18) * 12, saw, () => 1);
    const v = voice.map((s, i) => s * pulses[i]);
    return mix([biquad(v, 'bp', 800, 2), 1], [biquad(v, 'bp', 1300, 3), 0.6]);
  },
  wave: () => mix(
    [biquad(osc(1.1, () => 220, saw, (t) => env(t, 0.05, 2.2)), 'lp', 1500), 1],
    [biquad(osc(1.1, () => 277, saw, (t) => env(t, 0.05, 2.2)), 'lp', 1500), 0.8],
    [biquad(osc(1.1, () => 330, saw, (t) => env(t, 0.05, 2.2)), 'lp', 1500), 0.6],
  ),
  hurt: () => mix(
    [osc(0.35, (t) => 110 - t * 150, sine, (t) => env(t, 0.003, 10)), 1],
    [biquad(buffer(0.3, (t) => noise() * env(t, 0.002, 18)), 'lp', 900), 0.8],
  ),
  gameover: () => biquad(osc(1.8, (t) => 420 * Math.exp(-t * 1.2) + 40, saw, (t) => env(t, 0.02, 1.4)), 'lp', 1400),
  click: () => osc(0.05, () => 900, sine, (t) => env(t, 0.001, 70)),
  achievement: () => mix(
    ...[523, 659, 784, 1046].map((f, k): [Float32Array, number] => [osc(0.9, () => f, sine, (t) => (t < k * 0.08 ? 0 : env(t - k * 0.08, 0.005, 5))), 0.6]),
  ),
  pickup: () => mix(
    [osc(0.3, (t) => (t < 0.08 ? 660 : 990), sine, (t) => env(t, 0.003, 8)), 1],
  ),
  dodge: () => biquad(buffer(0.35, (t) => noise() * Math.sin(Math.PI * Math.min(1, t / 0.35))), 'bp', (t) => 600 + t * 4000, 2),
  roar: () => mix(
    [biquad(osc(1.6, (t) => 70 + 25 * Math.sin(t * 13), saw, (t) => env(t, 0.1, 1.8)), 'lp', 900, 3), 1],
    [biquad(buffer(1.6, (t) => noise() * env(t, 0.1, 2)), 'bp', 500, 1), 0.6],
  ),
  spit: () => biquad(buffer(0.35, (t) => noise() * env(t, 0.01, 10)), 'bp', (t) => 400 + t * 2000, 2),
  victory: () => mix(
    ...[523, 659, 784, 1046, 1318].map((f, k): [Float32Array, number] => [osc(1.6, () => f, (ph) => sine(ph) * 0.6 + square(ph) * 0.15, (t) => (t < k * 0.12 ? 0 : env(t - k * 0.12, 0.01, 2.5))), 0.5]),
  ),
  grenade_throw: () => biquad(buffer(0.3, (t) => noise() * Math.sin(Math.PI * Math.min(1, t / 0.3))), 'bp', (t) => 2000 - t * 3000, 3),
};

const VOLUMES: Partial<Record<SoundName, number>> = {
  pistol: 0.5, shotgun: 0.7, mg: 0.35, hit: 0.45, groan: 0.35, explosion: 0.8, ultimate: 0.9, honk: 0.45,
  laugh: 0.4, click: 0.3, empty: 0.5, reload: 0.6, achievement: 0.5,
};

/** Minimum seconds between two plays of the same sound (avoid stacking). */
const THROTTLE: Partial<Record<SoundName, number>> = { groan: 0.9, hit: 0.04, honk: 0.25, laugh: 0.8, hurt: 0.2, mg: 0.05 };

class AudioManager {
  private sounds = new Map<SoundName, Howl>();
  private lastPlayed = new Map<SoundName, number>();
  private initialised = false;
  private ambience: Howl | null = null;

  /** Must be called from a user gesture handler so browsers allow audio. */
  init(): void {
    if (this.initialised) return;
    this.initialised = true;
    for (const name of Object.keys(RECIPES) as SoundName[]) {
      const url = toWavUrl(normalize(RECIPES[name]()));
      this.sounds.set(name, new Howl({ src: [url], format: ['wav'], volume: VOLUMES[name] ?? 0.6, pool: 8 }));
    }
    // Low wind + distant drone ambience loop.
    const amb = normalize(mix(
      [biquad(buffer(6, () => noise()), 'lp', (t) => 300 + 200 * Math.sin(t * 1.05)), 1],
      [osc(6, (t) => 55 + Math.sin(t * Math.PI / 3) * 2, sine, () => 0.3), 0.6],
    ), 0.5);
    this.ambience = new Howl({ src: [toWavUrl(amb)], format: ['wav'], loop: true, volume: 0.18 });
  }

  /** Online host: sees every sound the game plays so it can be replayed on the guest. */
  tap: ((name: SoundName, opts: { rate?: number; volume?: number }) => void) | null = null;

  play(name: SoundName, opts: { rate?: number; volume?: number } = {}): void {
    this.tap?.(name, opts);
    const s = this.sounds.get(name);
    if (!s) return;
    const now = performance.now() / 1000;
    const minGap = THROTTLE[name] ?? 0;
    if (now - (this.lastPlayed.get(name) ?? -10) < minGap) return;
    this.lastPlayed.set(name, now);
    const id = s.play();
    if (opts.rate) s.rate(opts.rate, id);
    if (opts.volume !== undefined) s.volume((VOLUMES[name] ?? 0.6) * opts.volume, id);
  }

  setMasterVolume(v: number): void {
    Howler.volume(v);
  }

  setAmbience(on: boolean): void {
    if (!this.ambience) return;
    if (on && !this.ambience.playing()) this.ambience.play();
    if (!on) this.ambience.stop();
  }
}

export type { SoundName };
export const audio = new AudioManager();
