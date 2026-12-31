/**
 * The arithmetic under the hearing network, in two forms with the same answers: WebAssembly (tools/listen/kernels.c), four numbers
 * at a time, and plain TypeScript for places that do not allow it. All arrays live in one block of memory and are named by
 * their byte position in it.
 */
import { WASM } from './wasm.ts';

export interface Kernels {
  relu(y: number, n: number): void;
  /** Writes `b` (`out` numbers) into `y`, `m` times over. */
  fill(y: number, b: number, out: number, m: number): void;
  /** Adds a convolution along the frequencies: `n` places of `inp` numbers in, `m` places of `out` numbers out. */
  conv(x: number, w: number, y: number, inp: number, out: number, k: number, n: number, stride: number, m: number): void;
  /** For every key, a mix of what lies at its own pitch and at its overtones. */
  gather(l: number, w: number, bias: number, pos: number, x: number, place: number, places: number, d: number, h: number, keys: number, semis: number): void;
  /** Adds the key `dk` further along, each feature with its own weight. */
  shift(g: number, w: number, y: number, dk: number, h: number, keys: number): void;
  /** to = x + a small two-layer network of y, for every key. */
  mix(y: number, x: number, to: number, m: number, b: number, a: number, ab: number, z: number, zb: number, mid: number, h: number, wide: number, keys: number): void;
}

export class Memory {
  readonly buffer: ArrayBufferLike;
  readonly run: Kernels;
  readonly fast: boolean;
  private top = 1 << 17;

  constructor(bytes: number, fast = true) {
    const size = this.top + bytes;
    let run: Kernels | null = null, buffer: ArrayBufferLike | null = null;
    if (fast) try {
      const s = atob(WASM), b = new Uint8Array(s.length);
      for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
      const memory = new WebAssembly.Memory({ initial: Math.ceil(size / 65536) });
      run = new WebAssembly.Instance(new WebAssembly.Module(b), { env: { memory } }).exports as unknown as Kernels;
      buffer = memory.buffer;
    } catch { run = null; }
    this.fast = !!run;
    this.buffer = buffer ?? new ArrayBuffer(size);
    this.run = run ?? plain(new Float32Array(this.buffer), new Int32Array(this.buffer));
  }
  private place(n: number): number { const at = this.top; this.top += (n * 4 + 15) & ~15; return at; }
  floats(n: number | Float32Array): Float32Array { const a = new Float32Array(this.buffer, this.place(typeof n === 'number' ? n : n.length), typeof n === 'number' ? n : n.length); if (typeof n !== 'number') a.set(n); return a; }
  ints(l: number[]): Int32Array { const a = new Int32Array(this.buffer, this.place(l.length), l.length); a.set(l); return a; }
}

/** The same loops as kernels.c. */
function plain(M: Float32Array, I: Int32Array): Kernels {
  const axpy = (y: number, w: number, v: number, n: number) => { for (let o = 0; o < n; o++) M[y + o] += v * M[w + o]; };
  return {
    relu(y, n) { y >>= 2; for (let e = y + n; y < e; y++) if (M[y] < 0) M[y] = 0; },
    fill(y, b, out, m) { y >>= 2; b >>= 2; for (let j = 0; j < m; j++, y += out) for (let o = 0; o < out; o++) M[y + o] = M[b + o]; },
    conv(x, w, y, inp, out, k, n, stride, m) {
      x >>= 2; w >>= 2; y >>= 2;
      const half = k >> 1;
      for (let j = 0; j < m; j++) for (let c = j * stride - half, b = Math.max(0, -c); b < k && c + b < n; b++) for (let i = 0; i < inp; i++) {
        const v = M[x + (c + b) * inp + i];
        if (v !== 0) axpy(y + j * out, w + (b * inp + i) * out, v, out);
      }
    },
    gather(l, w, bias, pos, x, place, places, d, h, keys, semis) {
      l >>= 2; w >>= 2; bias >>= 2; pos >>= 2; const y = x >> 2; place >>= 2;
      for (let k = 0; k < keys; k++) {
        for (let o = 0; o < h; o++) M[y + k * h + o] = M[bias + o] + M[pos + k * h + o];
        for (let p = 0; p < places; p++) {
          const s = k + 1 + I[place + p];
          if (s >= 0 && s < semis) for (let i = 0; i < d; i++) { const u = M[l + s * d + i]; if (u !== 0) axpy(y + k * h, w + (p * d + i) * h, u, h); }
        }
      }
      this.relu(x, keys * h);
    },
    shift(g, w, y, dk, h, keys) {
      g >>= 2; w >>= 2; y >>= 2;
      for (let k = Math.max(0, -dk), e = Math.min(keys, keys - dk); k < e; k++) for (let c = 0; c < h; c++) M[y + k * h + c] += M[w + c] * M[g + (k + dk) * h + c];
    },
    mix(y, x, to, m, b, a, ab, z, zb, mid, h, wide, keys) {
      y >>= 2; x >>= 2; to >>= 2; m >>= 2; b >>= 2; a >>= 2; ab >>= 2; z >>= 2; zb >>= 2; mid >>= 2;
      for (let k = 0; k < keys; k++) {
        for (let j = 0; j < wide; j++) M[mid + j] = M[ab + j];
        for (let c = 0; c < h; c++) axpy(mid, a + c * wide, M[y + k * h + c] * M[m + c] + M[b + c], wide);
        for (let c = 0; c < h; c++) M[to + k * h + c] = M[x + k * h + c] + M[zb + c];
        for (let j = 0; j < wide; j++) { const u = M[mid + j]; if (u > 0) axpy(to + k * h, z + j * h, u, h); }
      }
    },
  };
}
