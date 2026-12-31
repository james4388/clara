/**
 * The network that hears piano keys. It gets the spectrum once every 20 ms, remembers the last second, looks at every key together
 * with its overtones and its neighbours, and says of each key how likely it is that it was just struck. It answers several
 * times: soon after the strike, and again a little later, when it is surer.
 * It was trained by tools/listen/train.py on piano sound with talking, noise and rooms mixed in.
 */
import { BANDS, HOP, RATE } from './spectrum.ts';
import { Memory } from './kernels.ts';

export const KEYS = 88;
const SEMIS = 104, DECAY = -Math.log(0.996);

export interface Shape {
  /** Numbers kept per key, and how much wider they get inside a block. */
  h: number; ex: number;
  /** Features per band after each of the three first layers. */
  c: number[];
  /** Where a key is looked for, in semitones from its pitch. */
  places: number[];
  blocks: { /** Frames back. */ ago: number[]; /** Keys along. */ key: number[] }[];
  /** Answers per key. The last one is whether it sounds at all; the others come this many seconds after the strike. */
  heads: number; delay: number[];
}

/** Outputs of one layer for the last few frames. */
class Ring {
  private readonly f: Float32Array[]; private at = 0;
  constructor(m: Memory, frames: number, size: number) { this.f = Array.from({ length: frames }, () => m.floats(size)); }
  next(): Float32Array { this.at = (this.at + 1) % this.f.length; return this.f[this.at]; }
  ago(n: number): Float32Array { return this.f[(this.at - n + this.f.length) % this.f.length]; }
}

/** A small convolution over time and frequency, one frame at a time. */
class Conv {
  private readonly w: Float32Array; private readonly bias: Float32Array; private readonly m: Memory;
  private readonly inp: number; private readonly out: number; private readonly t: number; private readonly k: number; private readonly stride: number;
  constructor(m: Memory, take: (n: number) => Float32Array, inp: number, out: number, t: number, k: number, stride = 1) {
    this.m = m; this.inp = inp; this.out = out; this.t = t; this.k = k; this.stride = stride;
    const w = take(out * inp * t * k), r = new Float32Array(w.length);
    // Turned so that all outputs of one input lie together.
    for (let o = 0; o < out; o++) for (let i = 0; i < inp; i++) for (let a = 0; a < t; a++) for (let b = 0; b < k; b++) r[((a * k + b) * inp + i) * out + o] = w[((o * inp + i) * t + a) * k + b];
    this.w = m.floats(r); this.bias = m.floats(take(out));
  }
  run(from: Ring, y: Float32Array): void {
    const { inp, out, t, k, stride } = this, run = this.m.run, places = Math.ceil(BANDS / stride);
    run.fill(y.byteOffset, this.bias.byteOffset, out, places);
    for (let a = 0; a < t; a++) run.conv(from.ago(t - 1 - a).byteOffset, this.w.byteOffset + a * k * inp * out * 4, y.byteOffset, inp, out, k, BANDS, stride, places);
    run.relu(y.byteOffset, y.length);
  }
}

interface Block { in: Ring; ago: number[]; key: number[]; w: Float32Array; m: Float32Array; b: Float32Array; a: Float32Array; ab: Float32Array; z: Float32Array; zb: Float32Array }

export class KeyNet {
  readonly shape: Shape;
  /** Whether the fast form of the arithmetic is in use. */
  readonly fast: boolean;
  /** Chances from 0 to 1, at [answer * 88 + key]. */
  readonly out: Float32Array;
  private readonly m: Memory;
  private readonly seen: Ring; private readonly l1: Ring; private readonly l2: Ring; private readonly l3: Float32Array;
  private readonly c1: Conv; private readonly c2: Conv; private readonly c3: Conv;
  private readonly dense: Float32Array; private readonly bias: Float32Array; private readonly pos: Float32Array; private readonly places: Int32Array;
  private readonly blocks: Block[];
  private readonly ow: Float32Array; private readonly ob: Float32Array;
  private readonly last: Float32Array; private readonly sum: Float32Array; private readonly mid: Float32Array;
  private readonly slow = new Float32Array(BANDS);
  private loud = -99; private fresh = true;

  constructor(shape: Shape, weights: Float32Array, fast = true) {
    this.shape = shape;
    const { h, ex, c: [a, b, d], places, heads } = shape, deep = shape.blocks.map(l => Math.max(...l.ago) + 1);
    const m = this.m = new Memory(4 * (weights.length + BANDS * (6 + a * 3 + b) + SEMIS * d + KEYS * h * (deep.reduce((x, y) => x + y, 0) + 3)) + 16384, fast);
    this.fast = m.fast;
    let o = 0;
    const take = (n: number) => weights.subarray(o, (o += n));
    this.c1 = new Conv(m, take, 2, a, 3, 5); this.c2 = new Conv(m, take, a, b, 3, 3); this.c3 = new Conv(m, take, b, d, 1, 5, 3);
    this.dense = m.floats(turned(take(h * d * places.length), h)); this.bias = m.floats(take(h)); this.pos = m.floats(take(KEYS * h)); this.places = m.ints(places);
    this.blocks = shape.blocks.map(({ ago, key }, i) => ({
      in: new Ring(m, deep[i], KEYS * h), ago, key, w: m.floats(take(ago.length * h)), m: m.floats(take(h)), b: m.floats(take(h)),
      a: m.floats(turned(take(h * ex * h), h * ex)), ab: m.floats(take(h * ex)), z: m.floats(turned(take(h * h * ex), h)), zb: m.floats(take(h)),
    }));
    this.ow = take(heads * h); this.ob = take(heads);
    if (o !== weights.length) throw new Error(`The network has ${weights.length} weights and needs ${o}`);
    this.seen = new Ring(m, 3, BANDS * 2); this.l1 = new Ring(m, 3, BANDS * a); this.l2 = new Ring(m, 1, BANDS * b); this.l3 = m.floats(SEMIS * d);
    this.last = m.floats(KEYS * h); this.sum = m.floats(KEYS * h); this.mid = m.floats(h * ex);
    this.out = new Float32Array(KEYS * heads);
  }

  /** Takes the next frame of the spectrum. The answer stays valid until the next call. */
  step(v: Float32Array): Float32Array {
    const { h, ex, c: [, , d], heads } = this.shape, { run } = this.m, { slow, sum, mid, l3 } = this;
    // Every band against how loud it has been lately, and against its own recent past.
    let max = 2e-5;
    for (let b = 0; b < BANDS; b++) if (v[b] > max) max = v[b];
    this.loud = Math.max(Math.log(max + 1e-7), this.loud - DECAY);
    const f = this.seen.next();
    for (let b = 0; b < BANDS; b++) {
      const a = Math.max(-10, Math.log(v[b] + 1e-7) - this.loud);
      if (this.fresh) slow[b] = a;
      f[b * 2] = a / 4 + 1.2; f[b * 2 + 1] = (a - slow[b]) / 2;
      slow[b] += (a - slow[b]) * 0.02;
    }
    this.fresh = false;
    this.c1.run(this.seen, this.l1.next()); this.c2.run(this.l1, this.l2.next()); this.c3.run(this.l2, l3);
    let x = this.blocks[0].in.next();
    run.gather(l3.byteOffset, this.dense.byteOffset, this.bias.byteOffset, this.pos.byteOffset, x.byteOffset, this.places.byteOffset, this.places.length, d, h, KEYS, SEMIS);
    this.blocks.forEach((l, n) => {
      const to = this.blocks[n + 1]?.in.next() ?? this.last;
      sum.fill(0);
      for (let i = 0; i < l.ago.length; i++) run.shift(l.in.ago(l.ago[i]).byteOffset, l.w.byteOffset + i * h * 4, sum.byteOffset, l.key[i], h, KEYS);
      run.mix(sum.byteOffset, x.byteOffset, to.byteOffset, l.m.byteOffset, l.b.byteOffset, l.a.byteOffset, l.ab.byteOffset, l.z.byteOffset, l.zb.byteOffset, mid.byteOffset, h, h * ex, KEYS);
      x = to;
    });
    for (let k = 0; k < KEYS; k++) for (let a = 0; a < heads; a++) {
      let s = this.ob[a];
      for (let c = 0; c < h; c++) s += x[k * h + c] * this.ow[a * h + c];
      this.out[a * KEYS + k] = 1 / (1 + Math.exp(-s));
    }
    return this.out;
  }
}

/** Seconds between two frames. */
export const FRAME = HOP / RATE;

/** Rows to columns: [out][in] to [in][out]. */
function turned(w: Float32Array, out: number): Float32Array {
  const inp = w.length / out, r = new Float32Array(w.length);
  for (let o = 0; o < out; o++) for (let i = 0; i < inp; i++) r[i * out + o] = w[o * inp + i];
  return r;
}
