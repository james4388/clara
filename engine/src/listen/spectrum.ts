/**
 * Audio front end: turns microphone samples into a piano-shaped spectrum,
 * three bands per semitone, about every 20 ms.
 */

export const RATE = 22050;
export const HOP = 441;
export const PER_SEMI = 3;
/** Centre of band 0, as a MIDI number. */
export const LOW = 20;
export const BANDS = 104 * PER_SEMI;
const LONG = 4096, SHORT = 2048;
/** Below this MIDI pitch the long window is used, for its finer resolution. */
const SPLIT = 67;

/** In-place radix-2 FFT for a fixed size. */
export class FFT {
  readonly n: number;
  private readonly cos: Float32Array;
  private readonly sin: Float32Array;
  private readonly rev: Uint32Array;
  constructor(n: number) {
    this.n = n;
    this.cos = new Float32Array(n / 2); this.sin = new Float32Array(n / 2); this.rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); this.rev[i] = r; }
  }
  run(re: Float32Array, im: Float32Array): void {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half;
        const tr = re[b] * cos[k] + im[b] * sin[k], ti = im[b] * cos[k] - re[b] * sin[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

/** Streaming sample-rate converter: windowed low-pass, then interpolation. */
class Resampler {
  private readonly ratio: number;
  private readonly taps: Float32Array;
  private buf: Float32Array;
  private pos: number;
  constructor(from: number) {
    this.ratio = from / RATE;
    const half = 16, fc = Math.min(0.5, 0.46 / this.ratio);
    this.taps = new Float32Array(half * 2 + 1);
    let sum = 0;
    for (let i = -half; i <= half; i++) {
      const s = i === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * i) / (Math.PI * i);
      sum += this.taps[i + half] = s * (0.54 + 0.46 * Math.cos((Math.PI * i) / half));
    }
    for (let i = 0; i < this.taps.length; i++) this.taps[i] /= sum;
    this.buf = new Float32Array(this.taps.length);
    this.pos = this.taps.length - 1;
  }
  push(x: Float32Array): Float32Array {
    const T = this.taps.length;
    const b = new Float32Array(this.buf.length + x.length);
    b.set(this.buf); b.set(x, this.buf.length);
    const at = (i: number) => { let s = 0; for (let k = 0; k < T; k++) s += b[i - k] * this.taps[k]; return s; };
    const out: number[] = [];
    let p = this.pos;
    while (p + 1 < b.length) { const i = Math.floor(p), f = p - i; const a = at(i); out.push(f < 1e-6 ? a : a + (at(i + 1) - a) * f); p += this.ratio; }
    const drop = Math.max(0, Math.min(b.length, Math.floor(p) - T));
    this.buf = b.slice(drop);
    this.pos = p - drop;
    return Float32Array.from(out);
  }
}

export class Spectrum {
  private readonly rs: Resampler | null;
  private readonly ring = new Float32Array(LONG);
  private fill = 0;
  private readonly long = new FFT(LONG);
  private readonly short = new FFT(SHORT);
  private readonly winL = window(LONG);
  private readonly winS = window(SHORT);
  private readonly reL = new Float32Array(LONG); private readonly imL = new Float32Array(LONG);
  private readonly reS = new Float32Array(SHORT); private readonly imS = new Float32Array(SHORT);
  private readonly bands: { long: boolean; from: number; w: Float32Array }[] = [];
  /** Loudness of the newest hop, RMS. */
  rms = 0;

  constructor(sampleRate: number) {
    this.rs = sampleRate === RATE ? null : new Resampler(sampleRate);
    for (let b = 0; b < BANDS; b++) {
      const m = LOW + b / PER_SEMI;
      const f = 440 * 2 ** ((m - 69) / 12);
      const long = m < SPLIT, n = long ? LONG : SHORT;
      const c = (f * n) / RATE, width = Math.max(0.75, c * (2 ** (0.62 / PER_SEMI / 12) - 1) * 1.6);
      const from = Math.max(1, Math.floor(c - width * 2)), to = Math.min(n / 2 - 1, Math.ceil(c + width * 2));
      const w = new Float32Array(Math.max(0, to - from + 1));
      let sum = 0;
      for (let k = from; k <= to; k++) sum += w[k - from] = Math.exp(-0.5 * ((k - c) / width) ** 2);
      for (let k = 0; k < w.length; k++) w[k] /= Math.sqrt(sum) || 1;
      this.bands.push({ long, from, w });
    }
  }

  /** Feeds samples; calls `frame` once per hop with the band magnitudes (reused array). */
  push(samples: Float32Array, frame: (v: Float32Array) => void): void {
    const x = this.rs ? this.rs.push(samples) : samples;
    for (let i = 0; i < x.length;) {
      const n = Math.min(HOP - this.fill, x.length - i);
      this.ring.copyWithin(0, n);
      this.ring.set(x.subarray(i, i + n), LONG - n);
      this.fill += n; i += n;
      if (this.fill === HOP) { this.fill = 0; frame(this.analyse()); }
    }
  }

  private readonly out = new Float32Array(BANDS);
  private analyse(): Float32Array {
    const { ring, reL, imL, reS, imS, winL, winS, out } = this;
    for (let i = 0; i < LONG; i++) reL[i] = ring[i] * winL[i];
    imL.fill(0);
    this.long.run(reL, imL);
    const o = LONG - SHORT;
    for (let i = 0; i < SHORT; i++) reS[i] = ring[o + i] * winS[i];
    imS.fill(0);
    this.short.run(reS, imS);
    let e = 0;
    for (let i = LONG - HOP; i < LONG; i++) e += ring[i] * ring[i];
    this.rms = Math.sqrt(e / HOP);
    for (let b = 0; b < BANDS; b++) {
      const { long, from, w } = this.bands[b];
      const re = long ? reL : reS, im = long ? imL : imS;
      let s = 0;
      for (let k = 0; k < w.length; k++) s += (re[from + k] ** 2 + im[from + k] ** 2) * w[k];
      out[b] = Math.sqrt(s);
    }
    return out;
  }
}

/** Hann window leaning towards the newest samples, for less delay. Scaled so both sizes give equal tone levels. */
function window(n: number): Float32Array {
  const w = new Float32Array(n), peak = Math.round(n * 0.62);
  let s = 0;
  for (let i = 0; i < n; i++) s += w[i] = i < peak ? 0.5 - 0.5 * Math.cos((Math.PI * i) / peak) : 0.5 + 0.5 * Math.cos((Math.PI * (i - peak)) / (n - peak));
  for (let i = 0; i < n; i++) w[i] /= s;
  return w;
}
