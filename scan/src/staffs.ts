/**
 * Finds the staves of a page from its marked parts and cuts each one out straight.
 * Lines are followed from left to right in narrow slices, so tilt, bends and small gaps do not matter.
 */
import { areas, gray, median, remap } from './image.ts';
import type { Gray } from './image.ts';
import { HIGH, PART, WIDE } from './nets.ts';

const S = 8; // slice width
/** Five lines, sampled every S points from x0: the middle line's height and the distance between lines. */
export interface Track { from: number; mid: number[]; unit: number[]; u: number }
const xOf = (t: Track, i: number) => (t.from + i + 0.5) * S;
const last = (t: Track) => t.from + t.mid.length - 1;
const at = (t: Track, x: number) => { // height and spacing at x, carried on straight past the ends
  const p = x / S - 0.5 - t.from, n = t.mid.length;
  if (p <= 0 || p >= n - 1) {
    const e = p <= 0 ? 0 : n - 1, k = Math.min(12, n - 1), o = p <= 0 ? k : n - 1 - k, slope = k ? (t.mid[e] - t.mid[o]) / (e - o) : 0;
    return { y: t.mid[e] + (p - e) * slope, u: t.unit[e] };
  }
  const i = Math.floor(p), f = p - i;
  return { y: t.mid[i] * (1 - f) + t.mid[i + 1] * f, u: t.unit[i] * (1 - f) + t.unit[i + 1] * f };
};

export function findTracks(m: Uint8Array, w: number, h: number): Track[] {
  const cols = Math.floor(w / S), lines: number[][] = [];
  for (let c = 0; c < cols; c++) {
    const n = new Uint8Array(h);
    for (let y = 0; y < h; y++) for (let x = c * S, r = y * w; x < (c + 1) * S; x++) if (m[r + x] === PART.line) n[y]++;
    const out: number[] = [];
    for (let y = 0; y < h; y++) if (n[y] >= 3) { let s = 0, k = 0, y1 = y; for (; y1 < h && n[y1] >= 2; y1++) { s += y1 * n[y1]; k += n[y1]; } if (y1 - y < 14) out.push(s / k); y = y1; }
    lines.push(out);
  }
  // The usual distance between lines.
  const gaps = new Float64Array(80);
  for (const l of lines) for (let i = 0; i + 4 < l.length; i++) { const g = (l[i + 4] - l[i]) / 4; if (g > 5 && g < 70 && [1, 2, 3].every(k => Math.abs(l[i + k] - l[i] - k * g) < 0.2 * g)) for (let d = -2; d <= 2; d++) { const j = Math.round(g) + d; if (j >= 0 && j < 80) gaps[j] += 3 - Math.abs(d); } }
  let U = 0; for (let i = 0; i < 80; i++) if (gaps[i] > gaps[U]) U = i;
  if (!gaps[U]) return [];

  const near = (l: number[], y: number, tol: number) => { let b = -1; for (const v of l) if (Math.abs(v - y) <= tol && (b < 0 || Math.abs(v - y) < Math.abs(b - y))) b = v; return b; };
  // Clear starting places: exactly five evenly spaced lines and nothing one step further.
  interface Seed { c: number; mid: number; u: number }
  const seeds: Seed[] = [];
  lines.forEach((l, c) => { for (let i = 0; i + 4 < l.length; i++) for (let j = i + 4; j < l.length && l[j] - l[i] < 5.6 * U; j++) {
    const g = (l[j] - l[i]) / 4; if (g < 0.7 * U) continue;
    const hit = [1, 2, 3].map(k => near(l, l[i] + k * g, 0.18 * g));
    if (hit.some(v => v < 0) || near(l, l[i] - g, 0.25 * g) >= 0 || near(l, l[j] + g, 0.25 * g) >= 0) continue;
    seeds.push({ c, mid: (l[i] + l[j] + hit[0] + hit[1] + hit[2]) / 5, u: g });
  } });
  const used = new Set<Seed>(), tracks: Track[] = [];
  const claimed = (c: number, y: number, u: number) => tracks.some(t => c >= t.from && c <= last(t) && Math.abs(t.mid[c - t.from] - y) < 3.2 * u);
  // Start where seeds agree with their neighbours best.
  const byCol = new Map<number, Seed[]>(); for (const s of seeds) byCol.set(s.c, [...(byCol.get(s.c) ?? []), s]);
  const friends = (s: Seed) => { let n = 0; for (let d = -6; d <= 6; d++) if (d && byCol.get(s.c + d)?.some(o => Math.abs(o.mid - s.mid) < 0.5 * s.u + Math.abs(d) * S * 0.2 && Math.abs(o.u - s.u) < 0.12 * s.u)) n++; return n; };
  const ranked = seeds.map(s => ({ s, n: friends(s) })).filter(x => x.n >= 4).sort((a, b) => b.n - a.n);
  for (const { s } of ranked) {
    if (used.has(s) || claimed(s.c, s.mid, s.u)) continue;
    const pts = new Map<number, { mid: number; u: number }>([[s.c, { mid: s.mid, u: s.u }]]);
    for (const dir of [-1, 1]) {
      let recent = [{ c: s.c, mid: s.mid, u: s.u }], miss = 0;
      if (dir === 1) recent = [...pts].map(([c, p]) => ({ c, ...p })).sort((a, b) => a.c - b.c).slice(0, 24).reverse();
      for (let c = s.c + dir; c >= 0 && c < cols && miss * S < 9 * U; c += dir) {
        const near24 = recent.slice(-24), p = guess(near24, c), l = lines[c], got: { k: number; y: number }[] = [];
        for (let k = -2; k <= 2; k++) { const y = near(l, p.mid + k * p.u, 0.28 * p.u); if (y >= 0) got.push({ k, y }); }
        if (got.length < 3) { miss++; continue; }
        // Best fit of middle and spacing through the lines that were seen.
        const kk = got.reduce((a, g) => a + g.k, 0) / got.length, yy = got.reduce((a, g) => a + g.y, 0) / got.length;
        const num = got.reduce((a, g) => a + (g.k - kk) * (g.y - yy), 0), den = got.reduce((a, g) => a + (g.k - kk) ** 2, 0);
        let u = den ? num / den : p.u; u = got.length === 5 ? 0.7 * p.u + 0.3 * u : 0.9 * p.u + 0.1 * u;
        const pt = { c, mid: yy - kk * u, u };
        if (claimed(c, pt.mid, u)) break;
        recent.push(pt); pts.set(c, pt); miss = 0;
      }
    }
    const cs = [...pts.keys()].sort((a, b) => a - b), a = cs[0], b = cs.at(-1)!;
    if (b - a < (14 * U) / S || cs.length < (b - a) * 0.4) continue;
    const t: Track = { from: a, mid: [], unit: [], u: 0 };
    for (let c = a, k = 0; c <= b; c++) {
      while (k + 1 < cs.length && cs[k + 1] <= c) k++;
      const p = pts.get(cs[k])!, q = pts.get(cs[Math.min(k + 1, cs.length - 1)])!, f = cs[k + 1] ? (c - cs[k]) / (cs[k + 1] - cs[k]) : 0;
      t.mid.push(p.mid + (q.mid - p.mid) * f); t.unit.push(p.u + (q.u - p.u) * f);
    }
    t.mid = smooth(t.mid, 5); t.unit = smooth(t.unit, 20); t.u = median(t.unit);
    settle(t, lines);
    tracks.push(t);
  }
  const big = median(tracks.map(t => t.u));
  return join(tracks.filter(t => t.u > 0.6 * big && t.u < 1.6 * big)).filter(t => t.mid.length * S > 20 * t.u).sort((a, b) => at(a, w / 2).y - at(b, w / 2).y);
}
/** A straight line through the last points, and their usual spacing. */
function guess(p: { c: number; mid: number; u: number }[], c: number) {
  const n = p.length, u = p.reduce((s, q) => s + q.u, 0) / n;
  if (n < 5) return { mid: p[n - 1].mid, u };
  const mc = p.reduce((s, q) => s + q.c, 0) / n, mm = p.reduce((s, q) => s + q.mid, 0) / n;
  const k = p.reduce((s, q) => s + (q.c - mc) * (q.mid - mm), 0) / p.reduce((s, q) => s + (q.c - mc) ** 2, 0);
  return { mid: mm + Math.max(-4, Math.min(4, k)) * (c - mc), u };
}
function smooth(a: number[], r: number): number[] {
  return a.map((_, i) => { // local straight-line fit, so slopes at the ends stay
    const lo = Math.max(0, i - r), hi = Math.min(a.length - 1, i + r); let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let j = lo; j <= hi; j++) { n++; sx += j; sy += a[j]; sxx += j * j; sxy += j * a[j]; }
    const d = n * sxx - sx * sx; return d ? ((n * sxy - sx * sy) / d) * i + (sy - ((n * sxy - sx * sy) / d) * sx) / n : a[i];
  });
}
/** A run of ledger lines can pull a track one line off. The five lines with the most ink are the staff. */
function settle(t: Track, lines: number[][]) {
  const seen = (k: number) => { let n = 0; t.mid.forEach((y, i) => { if (lines[t.from + i].some(v => Math.abs(v - y - k * t.unit[i]) < 0.25 * t.unit[i])) n++; }); return n; };
  const n = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(seen); let b = 0, top = -1;
  for (let s = -2; s <= 2; s++) { let v = 0; for (let k = -2; k <= 2; k++) v += n[s + k + 4] ?? 0; if (v > top * (s === 0 ? 0.999 : 1.02)) { top = v; b = s; } }
  if (b) t.mid = t.mid.map((y, i) => y + b * t.unit[i]);
}
/** Joins two pieces of one staff that a crease or a shadow broke apart. */
function join(ts: Track[]): Track[] {
  const out = [...ts].sort((a, b) => a.from - b.from);
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j]; if (b.from <= last(a) || (b.from - last(a)) * S > 40 * a.u) continue;
    const x = (xOf(a, a.mid.length - 1) + xOf(b, 0)) / 2, p = at(a, x), q = at(b, x);
    if (Math.abs(p.y - q.y) > p.u || Math.abs(p.u - q.u) > 0.2 * p.u) continue;
    const gap = b.from - last(a) - 1, y0 = a.mid.at(-1)!, u0 = a.unit.at(-1)!;
    for (let k = 1; k <= gap; k++) { a.mid.push(y0 + ((b.mid[0] - y0) * k) / (gap + 1)); a.unit.push(u0 + ((b.unit[0] - u0) * k) / (gap + 1)); }
    a.mid.push(...b.mid); a.unit.push(...b.unit); a.u = median(a.unit); out.splice(j, 1); j = i;
  }
  return out;
}

/** The ends and the heights of a track, for finding out where on the picture the music is. */
export const outline = (t: Track): [number, number][] => [0, 0.25, 0.5, 0.75, 1].map(f => { const x = xOf(t, 0) + f * (xOf(t, t.mid.length - 1) - xOf(t, 0)); return [x, at(t, x).y]; });

/** One line of music: the staves that sound together, top to bottom. `pair` says which of them are the two hands. */
export interface Row { staves: Track[]; pair: number }

export function groupRows(ts: Track[], m: Uint8Array, w: number, h: number): Row[] {
  // How strongly each staff is tied to the one below: bar lines through the gap, or a shared left edge.
  const tie = ts.slice(0, -1).map((a, i) => {
    const b = ts[i + 1], x0 = Math.max(xOf(a, 0), xOf(b, 0)) - 3 * a.u, x1 = Math.min(xOf(a, a.mid.length - 1), xOf(b, b.mid.length - 1)) + 2 * a.u;
    if (x1 - x0 < 10 * a.u) return { bars: 0, left: false, gap: Infinity };
    let bars = 0, left = false, run = -99;
    const ang = (at(a, x1).y - at(a, x0).y) / (x1 - x0);
    for (let x = x0; x <= x1; x += 2) {
      const p = at(a, x), y0 = p.y + 2.3 * p.u, q = at(b, x), y1 = q.y - 2.3 * q.u; if (y1 - y0 < p.u) continue;
      let best = 0;
      for (const lean of [-ang * 1.3, -ang, -ang * 0.6, 0]) { // bar lines stand square to the staff, give or take
        let on = 0, n = 0;
        for (let y = y0; y <= y1; y += 2) { n++; const X = Math.round(x + (y - y0) * lean), r = Math.round(y) * w; for (let d = -2; d <= 2; d++) { const v = m[r + X + d]; if (X + d >= 0 && X + d < w && (v === PART.stem || v === PART.sign)) { on++; break; } } }
        best = Math.max(best, on / n);
      }
      if (best > 0.85) { if (x - run > p.u) { if (x < x0 + 6 * p.u) left = true; else bars++; } run = x; }
    }
    const c = (x0 + x1) / 2;
    return { bars, left, gap: (at(b, c).y - at(a, c).y) / a.u };
  });
  void h;
  const rows: Row[] = []; let i = 0;
  const strong = tie.map(t => t.bars >= 1), typical = median(tie.filter((_, k) => strong[k]).map(t => t.gap));
  while (i < ts.length) {
    const row: Row = { staves: [ts[i]], pair: strong[i] ? 0 : -1 };
    while (i < tie.length && (strong[i] || tie[i].left) && row.staves.length < 4) {
      i++; row.staves.push(ts[i]); if (row.pair < 0 && strong[i]) row.pair = row.staves.length - 1;
    }
    if (row.pair < 0 && row.staves.length === 2) row.pair = 0;
    rows.push(row); i++;
  }
  // Two lone neighbours at the same distance as the pairs elsewhere on the page belong together too.
  if (typical) for (let r = 0, k = 0; r + 1 < rows.length; r++) {
    const a = rows[r], b = rows[r + 1]; k += a.staves.length;
    if (a.staves.length === 1 && b.staves.length === 1 && tie[k - 1].gap < 1.3 * typical) { rows.splice(r, 2, { staves: [a.staves[0], b.staves[0]], pair: 0 }); k -= 1; }
  }
  // Nothing tied anywhere: staves that come in close twos are still pairs.
  if (rows.length > 1 && rows.every(r => r.staves.length === 1) && rows.length % 2 === 0) {
    const inner = tie.filter((_, k) => k % 2 === 0).map(t => t.gap), outer = tie.filter((_, k) => k % 2 === 1).map(t => t.gap);
    if (outer.length && Math.max(...inner) < 0.8 * Math.min(...outer)) return inner.map((_, k) => ({ staves: [ts[2 * k], ts[2 * k + 1]], pair: 0 }));
  }
  return rows;
}

/** One picture for the reader: a single staff, or a treble and bass pair, with the way back to the page. */
export interface Cut { row: number; part: number; pair: boolean; picture: Gray; back(x: number, y: number): [number, number]; unit: number; /** The top and bottom staff line on the picture. */ top: number; bottom: number }

export function cutOut(rows: Row[], page: Gray, m: Uint8Array): Cut[] {
  const all = rows.flatMap(r => r.staves), out: Cut[] = [], reach = reaches(all, m, page.w, page.h);
  rows.forEach((row, ri) => {
    let part = 0;
    for (let i = 0; i < row.staves.length; i++, part++) {
      const pair = i === row.pair && i + 1 < row.staves.length, a = row.staves[i], b = pair ? row.staves[++i] : a;
      const n = all.indexOf(a), above = all[n - 1], below = all[all.indexOf(b) + 1];
      out.push({ row: ri, part, pair, ...cut(a, b, above, below, page, reach[n].up, reach[all.indexOf(b)].down) });
    }
  });
  return out;
}
/** How far the notes of each staff reach past it, in line distances. Usually four are enough, high and low notes need more. */
function reaches(ts: Track[], m: Uint8Array, w: number, h: number): { up: number; down: number }[] {
  const out = ts.map(() => ({ up: 4, down: 4 })), { label, list } = areas(w, h, i => m[i] === PART.stem || m[i] === PART.head);
  const heads = list.map(() => ({ n: 0, x: 0, y: 0 }));
  for (let i = 0; i < m.length; i++) if (m[i] === PART.head) { const o = heads[label[i] - 1]; o.n++; o.x += i % w; o.y += Math.floor(i / w); }
  list.forEach((b, i) => {
    const o = heads[i]; if (!o.n) return;
    const x = o.x / o.n, y = o.y / o.n; let near = -1, far = 9;
    ts.forEach((t, k) => { if (x < xOf(t, 0) || x > xOf(t, t.mid.length - 1)) return; const p = at(t, x), d = Math.abs(y - p.y) / p.u - 2; if (d < far) { far = d; near = k; } });
    if (near < 0 || o.n < 0.4 * ts[near].u ** 2) return;
    const p = at(ts[near], x), q = out[near];
    q.up = Math.max(q.up, Math.min(8, (p.y - b.y0) / p.u - 2 + 0.8)); q.down = Math.max(q.down, Math.min(8, (b.y1 - p.y) / p.u - 2 + 0.8));
  });
  return out;
}
function cut(a: Track, b: Track, above: Track | undefined, below: Track | undefined, page: Gray, up: number, down: number) {
  const xa = xOf(a, 0), xz = xOf(a, a.mid.length - 1), u = (a.u + b.u) / 2, slope = (at(a, xz).y - at(a, xa).y) / (xz - xa), th = Math.atan(slope), cos = Math.cos(th), sin = Math.sin(th);
  // Work in a frame turned with the staff. Curves are looked up in it as heights over the distance along.
  const ox = xa, oy = at(a, xa).y;
  const turn = (t: Track) => { const X: number[] = [], Y: number[] = [], V: number[] = []; t.mid.forEach((y, i) => { const dx = xOf(t, i) - ox, dy = y - oy; X.push(dx * cos + dy * sin); Y.push(dy * cos - dx * sin); V.push(t.unit[i] * cos); }); return { X, Y, V }; };
  const A = turn(a), B = turn(b), look = (c: { X: number[]; Y: number[]; V: number[] }, x: number) => {
    const n = c.X.length, k = Math.max(0, Math.min(n - 2, Math.floor(((x - c.X[0]) / (c.X[n - 1] - c.X[0])) * (n - 1)))), f = Math.max(-1, Math.min(2, (x - c.X[k]) / (c.X[k + 1] - c.X[k])));
    return { y: c.Y[k] + (c.Y[k + 1] - c.Y[k]) * f, u: c.V[k] + (c.V[k + 1] - c.V[k]) * Math.max(0, Math.min(1, f)) };
  };
  const s0 = Math.min(A.X[0], B.X[0]), s1 = Math.max(A.X.at(-1)!, B.X.at(-1)!), ua = median(A.V), ub = median(B.V), U = (ua + ub) / 2;
  // How far apart the two staves are, and how the left and right edges lean under perspective.
  const gap = a === b ? 0 : median(Array.from({ length: 21 }, (_, i) => { const x = s0 + ((s1 - s0) * i) / 20; return look(B, x).y - look(A, x).y; }));
  let lean = 0;
  if (a !== b && gap) { const l = (B.X[0] - A.X[0]) / gap, r = (B.X.at(-1)! - A.X.at(-1)!) / gap; if (Math.abs(l - r) < 0.12 && Math.abs(l + r) < 0.7) lean = (l + r) / 2; }
  const room = (o: Track | undefined, dir: number, want: number) => { if (!o) return want * U; const x = xa + (xz - xa) / 2, me = at(dir < 0 ? a : b, x), it = at(o, x); return Math.max(U, Math.min(want * U, Math.abs(it.y - me.y) * cos - 4 * U)); };
  const top = 2 * U + room(above, -1, up), bottom = gap + 2 * U + room(below, 1, down), left = s0 - 2 * U, width = s1 - s0 + 4 * U, height = top + bottom;
  const k = Math.min(HIGH / height, WIDE / width), offY = Math.floor((HIGH - Math.round(height * k)) / 2);
  const back = (x: number, y: number): [number, number] => {
    const t = (y + 0.5 - offY) / k - top, s = left + (x + 0.5) / k + lean * t, p = look(A, s), q = a === b ? p : look(B, s); let v: number;
    if (a === b) v = p.y + (t * p.u) / U;
    else if (t <= 2 * U) v = p.y + (t * p.u) / U;
    else if (t >= gap - 2 * U) v = q.y + ((t - gap) * q.u) / U;
    else { const f = (t - 2 * U) / (gap - 4 * U), e = p.y + 2 * p.u, g = q.y - 2 * q.u; v = e + (g - e) * f; }
    return [ox + s * cos - v * sin - 0.5, oy + s * sin + v * cos - 0.5];
  };
  // Shrinking needs an average, not single points: draw larger, then halve.
  const zoom = k < 0.8 ? 2 : 1;
  let pic = remap(page, WIDE * zoom, HIGH * zoom, (x, y, o) => { const X = (x + 0.5) / zoom - 0.5, Y = (y + 0.5) / zoom - 0.5; if (Y < offY || Y >= offY + height * k || X >= width * k) { o[0] = -9; return; } const p = back(X, Y); o[0] = p[0]; o[1] = p[1]; });
  if (zoom === 2) { const h = gray(WIDE, HIGH); for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) { const i = 2 * y * pic.w + 2 * x; h.d[y * WIDE + x] = (pic.d[i] + pic.d[i + 1] + pic.d[i + pic.w] + pic.d[i + pic.w + 1] + 2) >> 2; } pic = h; }
  return { picture: pic, back, unit: u * k, top: offY + (top - 2 * U) * k, bottom: offY + (top + gap + 2 * U) * k };
}

/** The reader points near a bar line, not at it. The dark column that runs through all staff lines is the real place. */
export function barLineNear(c: Cut, x: number): number {
  const { w, d } = c.picture, y0 = Math.round(c.top) + 1, y1 = Math.round(c.bottom) - 1, reach = Math.round(3.2 * c.unit); let best = x, top = 0.72;
  const paper: number[] = []; for (let i = 0; i < 400; i++) paper.push(d[(y0 + ((i * 7) % Math.max(1, y1 - y0))) * w + Math.min(w - 1, Math.max(0, Math.round(x) - 60 + (i % 120)))]); const ink = median(paper) * 0.8;
  for (let q = Math.max(1, Math.round(x) - reach); q <= Math.min(w - 2, x + reach); q++) { let n = 0; for (let y = y0; y <= y1; y++) if (Math.min(d[y * w + q - 1], d[y * w + q], d[y * w + q + 1]) < ink) n++; const v = n / (y1 - y0 + 1) - Math.abs(q - x) * 0.002; if (v > top) { top = v; best = q; } }
  return best;
}
