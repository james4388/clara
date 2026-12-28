/** The view of the spectrum the note detector gets for one key: its harmonics, now and a moment ago. */
import { BANDS, LOW, PER_SEMI } from './spectrum.ts';

/** Distance in semitones from the key to the places worth looking: two below it, itself, and overtones. */
const PLACES = [-12, -19.02, 0, 12, 19.02, 24, 27.86, 31.02, 33.69, 36, 40, 43];
const SIDE = 3;
/** Frames back in time, 20 ms each. */
const AGO = [0, 2, 4, 7];
export const HISTORY = 8;
export const PATCH = PLACES.length * (SIDE * 2 + 1) * AGO.length + 4;
const OFFSETS = PLACES.flatMap(p => Array.from({ length: SIDE * 2 + 1 }, (_, i) => Math.round(p * PER_SEMI) + i - SIDE));

/** Keeps the last few frames on a log scale, relative to how loud the playing has been. */
export class History {
  private readonly frames = Array.from({ length: HISTORY }, () => new Float32Array(BANDS));
  private at = 0;
  level = 1e-5;
  /** Quietest level that still counts as playing. */
  floor = 2e-5;
  push(v: Float32Array): void {
    let max = 0;
    for (let b = 0; b < BANDS; b++) if (v[b] > max) max = v[b];
    this.level = Math.max(this.floor, max, this.level * 0.996);
    this.at = (this.at + 1) % HISTORY;
    const f = this.frames[this.at], g = 400 / this.level;
    for (let b = 0; b < BANDS; b++) f[b] = Math.log1p(v[b] * g) * 0.1669; // 0 to 1
  }
  frame(ago: number): Float32Array { return this.frames[(this.at - ago + HISTORY) % HISTORY]; }
  patch(pitch: number, out: Float32Array, o = 0): void {
    const c = Math.round((pitch - LOW) * PER_SEMI);
    for (const a of AGO) {
      const f = this.frame(a);
      for (const d of OFFSETS) { const b = c + d; out[o++] = b >= 0 && b < BANDS ? f[b] : 0; }
    }
    const x = (pitch - 64) / 44;
    out[o++] = x; out[o++] = x * x; out[o++] = Math.max(0, -x - 0.4) * 2; out[o++] = Math.max(0, x - 0.4) * 2;
  }
}

export const LAYERS = [PATCH, 48, 24, 1];

/** Small network that answers: was this key struck in the last tenth of a second? */
export class StrikeNet {
  private readonly w: Float32Array;
  private readonly a = new Float32Array(LAYERS[1]);
  private readonly b = new Float32Array(LAYERS[2]);
  constructor(weights: Float32Array) { this.w = weights; }
  /** Returns 0 to 1. */
  run(x: Float32Array): number {
    const { w, a, b } = this;
    const [D, A, B] = LAYERS;
    let o = 0;
    a.fill(0);
    for (let i = 0; i < D; i++) { const v = x[i]; if (v !== 0) for (let j = 0; j < A; j++) a[j] += v * w[o + j]; o += A; }
    for (let j = 0; j < A; j++) { const v = a[j] + w[o + j]; a[j] = v > 0 ? v : 0; }
    o += A;
    b.fill(0);
    for (let i = 0; i < A; i++) { const v = a[i]; if (v) for (let j = 0; j < B; j++) b[j] += v * w[o + j]; o += B; }
    for (let j = 0; j < B; j++) { const v = b[j] + w[o + j]; b[j] = v > 0 ? v : 0; }
    o += B;
    let s = w[o + B];
    for (let i = 0; i < B; i++) s += b[i] * w[o + i];
    return 1 / (1 + Math.exp(-s));
  }
}
