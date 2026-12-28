/**
 * The two readers behind scanning, run with ONNX Runtime wherever that runs (a web page, Node).
 * The Android shell runs the same files natively and answers through the same interface.
 */
export interface Nets {
  /** Marks what each point of a 320 by 320 grey tile belongs to, see PART. Tiles follow each other in one array. */
  segment(tiles: Uint8Array): Promise<Uint8Array>;
  /** Reads one straightened staff picture of 1280 by 256 grey points. */
  read(staff: Uint8Array): Promise<Tokens>;
  close?(): void;
}
/** Six numbers per step (rhythm, pitch, lift, articulation, slur, position) and where on the picture it looked. */
export interface Tokens { t: Int32Array; at: Float32Array }
export const PART = { paper: 0, stem: 1, head: 2, clef: 3, line: 4, sign: 5 };
export const TILE = 320, WIDE = 1280, HIGH = 256, STEPS = 608;

interface T { type: string; dims: readonly number[]; data: unknown; dispose?(): void }
interface Session { run(f: Record<string, unknown>): Promise<Record<string, T>>; release?(): Promise<void> }
/** The part of onnxruntime this uses. */
export interface Ort { Tensor: new (type: string, data: unknown, dims: number[]) => unknown }

const half = (() => { // numbers in half precision, as the smaller model files want them
  const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  return (v: number) => {
    f[0] = v; const x = u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
    return e <= 0 ? s : e > 30 ? s | 0x7c00 : s | (e << 10) | ((m + 0x1000) >> 13);
  };
})();
const whole = (v: number) => { const s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 31, m = v & 1023; return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15); };
const floats = (t: T): Float32Array => (t.type === 'float16' && !(t.data instanceof Float32Array) && (t.data as Uint16Array).BYTES_PER_ELEMENT === 2 && t.data instanceof Uint16Array ? Float32Array.from(t.data, whole) : Float32Array.from(t.data as ArrayLike<number>));
const best = (t: T) => { const d = t.data as ArrayLike<number>; let b = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[b]) b = i; return b; };

/** `open` hands out one file at a time, so that only the reader in use takes up memory. */
export function ortNets(ort: Ort, open: (which: 'seg' | 'enc' | 'dec') => Promise<Session>): Nets {
  const live = new Map<string, Promise<Session>>();
  const get = (w: 'seg' | 'enc' | 'dec') => { let s = live.get(w); if (!s) live.set(w, s = open(w)); return s; };
  const drop = async (w: string) => { const s = live.get(w); live.delete(w); await (await s)?.release?.(); };
  const int = (v: number, dims: number[]) => new ort.Tensor('int64', BigInt64Array.of(BigInt(v)), dims);
  return {
    async segment(tiles) {
      const n = tiles.length / (TILE * TILE), area = TILE * TILE, out = new Uint8Array(tiles.length), s = await get('seg');
      const lut = Uint16Array.from({ length: 256 }, (_, i) => half(i)), x = new Uint16Array(3 * area);
      for (let k = 0; k < n; k++) {
        for (let i = 0; i < area; i++) x[i] = x[i + area] = x[i + 2 * area] = lut[tiles[k * area + i]];
        const r = (await s.run({ input: new ort.Tensor('float16', x, [1, 3, TILE, TILE]) })).output, d = r.data as ArrayLike<number>;
        if (r.type === 'float16' && r.data instanceof Uint16Array) { const f = floats(r); for (let i = 0; i < area; i++) out[k * area + i] = top(f, i, area); }
        else for (let i = 0; i < area; i++) out[k * area + i] = top(d, i, area);
      }
      return out;
    },
    async read(staff) {
      if (live.has('seg')) await drop('seg');
      const lut = Uint16Array.from({ length: 256 }, (_, i) => half((i / 255 - 0.7931) / 0.1738));
      const seen = (await (await get('enc')).run({ input: new ort.Tensor('float16', Uint16Array.from(staff, v => lut[v]), [1, 1, HIGH, WIDE]) })).output;
      const ctx = floats(seen), dec = await get('dec'), t: number[] = [], at: number[] = [];
      const full = new ort.Tensor('float32', ctx, [1, 1280, 512]), first = new ort.Tensor('float32', ctx.slice(0, 512), [1, 1, 512]);
      let last = [1, 0, 0, 0, 0], cache: unknown[] = Array.from({ length: 32 }, () => new ort.Tensor('float32', new Float32Array(0), [1, 8, 0, 64]));
      for (let step = 0; step < STEPS; step++) {
        const feed: Record<string, unknown> = { rhythms: int(last[0], [1, 1]), pitchs: int(last[1], [1, 1]), lifts: int(last[2], [1, 1]), articulations: int(last[3], [1, 1]), slurs: int(last[4], [1, 1]), context: step ? first : full, cache_len: int(step, [1]) };
        cache.forEach((c, i) => { feed['cache_in' + i] = c; });
        const o = await dec.run(feed);
        for (const c of cache) (c as T).dispose?.();
        cache = cache.map((_, i) => o['cache_out' + i]);
        last = [best(o.out_rhythms), best(o.out_pitchs), best(o.out_lifts), best(o.out_articulations), best(o.out_slurs)];
        if (last[0] === 2) break;
        t.push(...last, best(o.out_positions));
        const a = o.attention.data as ArrayLike<number>; at.push(Number(a[0]), Number(a[1]));
      }
      for (const c of cache) (c as T).dispose?.();
      return { t: Int32Array.from(t), at: Float32Array.from(at) };
    },
    close() { for (const w of [...live.keys()]) void drop(w); },
  };
}
const top = (d: ArrayLike<number>, i: number, area: number) => { let b = 0; for (let c = 1; c < 6; c++) if (d[i + c * area] > d[i + b * area]) b = c; return b; };
