/** Small grey-image helpers. Scanning brings no image library along. */
export interface Gray { w: number; h: number; d: Uint8Array }
export const gray = (w: number, h: number, fill = 0): Gray => ({ w, h, d: new Uint8Array(w * h).fill(fill) });

/** Brightness of a colour picture (RGBA), see-through parts as white paper. */
export function fromRgba(w: number, h: number, p: ArrayLike<number>): Gray {
  const o = gray(w, h);
  for (let i = 0, j = 0; i < o.d.length; i++, j += 4) {
    const v = 0.299 * p[j] + 0.587 * p[j + 1] + 0.114 * p[j + 2], a = p[j + 3];
    o.d[i] = a === 255 ? v + 0.5 : (v * a + 255 * (255 - a)) / 255;
  }
  return o;
}

/** Resizes. Shrinking averages every pixel it covers, so thin lines stay, growing blends neighbours. */
export function resize(s: Gray, w: number, h: number): Gray {
  if (w === s.w && h === s.h) return { w, h, d: s.d.slice() };
  const tmp = new Float32Array(w * s.h), o = gray(w, h);
  const X = spans(s.w, w), Y = spans(s.h, h);
  for (let y = 0; y < s.h; y++) for (let x = 0, r = y * s.w; x < w; x++) {
    const { from, k } = X[x]; let v = 0;
    for (let i = 0; i < k.length; i++) v += s.d[r + from + i] * k[i];
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) {
    const { from, k } = Y[y];
    for (let x = 0; x < w; x++) { let v = 0; for (let i = 0; i < k.length; i++) v += tmp[(from + i) * w + x] * k[i]; o.d[y * w + x] = v + 0.5; }
  }
  return o;
}
function spans(from: number, to: number): { from: number; k: number[] }[] {
  const r = from / to, half = Math.max(1, r), out = [];
  for (let i = 0; i < to; i++) {
    const c = (i + 0.5) * r, a = Math.max(0, Math.ceil(c - half - 0.5)), b = Math.min(from - 1, Math.floor(c + half - 0.5)), k = [];
    let sum = 0;
    for (let j = a; j <= b; j++) { const v = Math.max(0, 1 - Math.abs(j + 0.5 - c) / half); k.push(v); sum += v; }
    out.push(sum ? { from: a, k: k.map(v => v / sum) } : { from: Math.min(from - 1, Math.floor(c)), k: [1] });
  }
  return out;
}

/** Draws a new picture by asking where each of its points lies in the old one. */
export function remap(s: Gray, w: number, h: number, at: (x: number, y: number, o: Float64Array) => void, fill = 255): Gray {
  const o = gray(w, h, fill), p = new Float64Array(2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    at(x, y, p);
    const fx = Math.floor(p[0]), fy = Math.floor(p[1]);
    if (fx < 0 || fy < 0 || fx >= s.w || fy >= s.h) continue;
    const x1 = Math.min(fx + 1, s.w - 1), y1 = Math.min(fy + 1, s.h - 1), a = p[0] - fx, b = p[1] - fy;
    const t = s.d[fy * s.w + fx] * (1 - a) + s.d[fy * s.w + x1] * a, u = s.d[y1 * s.w + fx] * (1 - a) + s.d[y1 * s.w + x1] * a;
    o.d[y * w + x] = t * (1 - b) + u * b + 0.5;
  }
  return o;
}

/** Evens out light and shade with local contrast, limited so paper grain is not blown up (8 by 8 fields). */
export function evenLight(s: Gray, clip = 1, n = 8): Gray {
  const o = gray(s.w, s.h), tw = Math.ceil(s.w / n), th = Math.ceil(s.h / n), maps: Uint8Array[] = [];
  const area = tw * th, limit = Math.max(1, Math.floor((clip * area) / 256));
  for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
    const hist = new Int32Array(256);
    for (let y = ty * th; y < (ty + 1) * th; y++) { const r = mirror(y, s.h) * s.w; for (let x = tx * tw; x < (tx + 1) * tw; x++) hist[s.d[r + mirror(x, s.w)]]++; }
    let over = 0;
    for (let i = 0; i < 256; i++) if (hist[i] > limit) { over += hist[i] - limit; hist[i] = limit; }
    const each = Math.floor(over / 256); let left = over - each * 256;
    for (let i = 0; i < 256; i++) hist[i] += each;
    if (left) for (let i = 0, step = Math.max(1, Math.floor(256 / left)); i < 256 && left > 0; i += step, left--) hist[i]++;
    const m = new Uint8Array(256); let sum = 0;
    for (let i = 0; i < 256; i++) { sum += hist[i]; m[i] = Math.min(255, (sum * 255) / area + 0.5); }
    maps.push(m);
  }
  for (let y = 0; y < s.h; y++) {
    const fy = y / th - 0.5, y0 = Math.floor(fy), b = fy - y0, a0 = Math.max(0, y0), a1 = Math.min(n - 1, y0 + 1);
    for (let x = 0; x < s.w; x++) {
      const fx = x / tw - 0.5, x0 = Math.floor(fx), a = fx - x0, c0 = Math.max(0, x0), c1 = Math.min(n - 1, x0 + 1), v = s.d[y * s.w + x];
      o.d[y * s.w + x] = (maps[a0 * n + c0][v] * (1 - a) + maps[a0 * n + c1][v] * a) * (1 - b) + (maps[a1 * n + c0][v] * (1 - a) + maps[a1 * n + c1][v] * a) * b + 0.5;
    }
  }
  return o;
}
const mirror = (i: number, n: number) => (i < n ? i : Math.max(0, 2 * n - 2 - i));

export interface Blob4 { x0: number; y0: number; x1: number; y1: number; n: number }
/** Connected areas of everything the test accepts, with the label of each point (0 for none). */
export function areas(w: number, h: number, on: (i: number) => boolean): { label: Int32Array; list: Blob4[] } {
  const label = new Int32Array(w * h), list: Blob4[] = [], stack: number[] = [];
  for (let i = 0; i < label.length; i++) {
    if (label[i] || !on(i)) continue;
    const id = list.length + 1, b: Blob4 = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    label[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop()!, x = j % w, y = (j - x) / w;
      b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, k = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && !label[k] && on(k)) { label[k] = id; stack.push(k); }
      }
    }
    list.push(b);
  }
  return { label, list };
}
export const median = (a: ArrayLike<number>) => { const s = Array.from(a).sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };
