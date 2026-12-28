// Renders random piano music from recorded notes and saves labelled spectrum patches for training the note detector.
// Usage: node tools/make-training.ts <samples root> <out prefix> <seed> <clips>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Spectrum, RATE, BANDS } from '../engine/src/listen/spectrum.ts';
import { History, PATCH } from '../engine/src/listen/patch.ts';
import { parsePitch } from '../engine/src/make.ts';
const [root, out, seedS, clipsS] = process.argv.slice(2);
let sd = Number(seedS) * 7919 + 17; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return ((sd >> 8) & 0x3fffff) / 0x400000; };
const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1)); const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
type Bank = Map<number, { x: Float32Array; on: number }>;
const load = (d: string): Bank => new Map(readdirSync(`${root}/${d}`).filter(f => f.endsWith('.f32')).map(f => {
  const b = readFileSync(`${root}/${d}/${f}`); const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); let on = 0; while (Math.abs(x[on]) < pk * 0.04) on++; for (let i = 0; i < x.length; i++) x[i] /= pk; return [parsePitch(f.replace('.f32', '')), { x, on: Math.max(0, on - 20) }]; }));
const layers = ['sal2', 'sal5', 'sal8', 'sal12', 'sal15'].map(load);
const others = ['gm/acoustic_grand_piano', 'gm/bright_acoustic_piano', 'gm/electric_grand_piano'].map(load);
const patches: Uint8Array[] = []; const labels: number[] = [];
const scales = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 11], [0, 2, 3, 5, 7, 8, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
for (let c = 0; c < Number(clipsS); c++) {
  const DUR = 9, x = new Float32Array(DUR * RATE);
  const sal = rnd() < 0.62, bank = sal ? null : pick(others), cents = (rnd() - 0.5) * 30;
  const notes: { p: number; t: number; e: number; v: number }[] = [];
  const key = ri(0, 11), sc = pick(scales), beat = 0.28 + rnd() * 0.6, pedal = rnd() < 0.45;
  const deg = (o: number, d: number) => { const n = sc.length; return 12 * o + key + sc[((d % n) + n) % n] + 12 * Math.floor(d / n); };
  const chordy = rnd(), ro = pick([5, 5, 4, 6]), oct = rnd() < 0.2, dense = pick([1, 2, 2, 4]); let m = ri(-2, 9);
  for (let t = 0.3; t < DUR - 0.6; t += beat / dense) {
    if (rnd() < 0.12) continue; m = Math.max(-6, Math.min(16, m + ri(-3, 3)));
    const n = rnd() < chordy * 0.6 ? ri(2, 4) : 1; let d = m;
    for (let i = 0; i < n; i++) { if (oct && !i) notes.push({ p: deg(ro, d) + 12, t: t + rnd() * 0.012, e: t + (beat / dense) * (0.6 + rnd() * 0.7), v: 0.25 + rnd() * 0.75 }); notes.push({ p: deg(ro, d), t: t + rnd() * 0.012, e: t + (beat / dense) * (0.6 + rnd() * 0.7), v: 0.25 + rnd() * 0.75 }); d += pick([2, 2, 3, 4, 7]); }
  }
  const lh = pick([1, 1, 2, 0.5, 0]), lo = pick([3, 3, 2, 2, 1]), dbl = rnd() < 0.3; if (lh) { let r = ri(0, 6); for (let t = 0.3; t < DUR - 0.6; t += beat / lh) { if (rnd() < 0.15) continue; if (rnd() < 0.4) r = ri(-5, 6); const n = pick([1, 1, 2, 3]); let d = r + (rnd() < 0.3 ? pick([2, 4, 7]) : 0); for (let i = 0; i < n; i++) { notes.push({ p: deg(lo, d), t: t + rnd() * 0.012, e: t + (beat / lh) * (0.7 + rnd()), v: 0.2 + rnd() * 0.7 }); if (dbl) notes.push({ p: deg(lo, d) + 12, t: t + rnd() * 0.012, e: t + (beat / lh) * (0.7 + rnd()), v: 0.2 + rnd() * 0.7 }); d += pick([2, 4, 7, 7]); } } }
  if (rnd() < 0.3) for (let i = 0; i < 6; i++) { const t = 0.3 + rnd() * (DUR - 1); notes.push({ p: ri(21, 108), t, e: t + 0.5, v: 0.4 + rnd() * 0.6 }); }
  const list = notes.filter(n => n.p >= 21 && n.p <= 108).sort((a, b) => a.t - b.t);
  // same key again ends the earlier one
  const last = new Map<number, typeof list[0]>(); const keep: typeof list = [];
  for (const n of list) { const o = last.get(n.p); if (o) { if (n.t - o.t < 0.09) continue; o.e = Math.min(o.e, n.t - 0.01); } last.set(n.p, n); keep.push(n); }
  if (pedal) { const bar = beat * pick([2, 4]); for (const n of keep) { n.e = Math.max(n.e, (Math.floor(n.t / bar) + 1) * bar); } for (const n of keep) { const nx = keep.find(k => k.p === n.p && k.t > n.t); if (nx) n.e = Math.min(n.e, nx.t); } }
  for (const n of keep) {
    const b = bank ?? layers[Math.min(4, Math.floor(n.v * 5))]; let best = 0, bd = 99; for (const k of b.keys()) if (Math.abs(k - n.p) < bd) { bd = Math.abs(k - n.p); best = k; }
    const s = b.get(best)!, r = 2 ** ((n.p - best + cents / 100) / 12), a = n.v ** 1.6 * (n.p < 45 ? 1.2 : 1); let g = a; const s0 = Math.round(n.t * RATE), e0 = Math.round(n.e * RATE);
    for (let i = s0, q = s.on; i < x.length; i++, q += r) { const j = q | 0; if (j + 1 >= s.x.length) break; if (i > e0) { g *= 0.9994 - (n.p > 60 ? 0.0004 : 0); if (g < a * 0.002) break; } x[i] += (s.x[j] + (s.x[j + 1] - s.x[j]) * (q - j)) * g; }
  }
  let y = x; const wet = rnd() < 0.7 ? rnd() * 0.8 : 0;
  if (wet) { y = x.slice(); const len = 0.1 + rnd() * 0.5; for (let k = 0; k < 36; k++) { const d = Math.floor((0.004 + rnd() ** 1.5 * len) * RATE), g = wet * 0.45 * Math.exp(-3.5 * d / (len * RATE)) * (rnd() < 0.5 ? -1 : 1); for (let i = d; i < y.length; i++) y[i] += x[i - d] * g; } }
  let pk = 0; for (const v of y) pk = Math.max(pk, Math.abs(v)); const gain = (0.02 + rnd() ** 2 * 0.8) / pk, nz = gain * pk * 10 ** (-(28 + rnd() * 45) / 20); let pn = 0; const col = rnd();
  for (let i = 0; i < y.length; i++) { const w = rnd() * 2 - 1; pn = pn * 0.97 + w * 0.2; y[i] = y[i] * gain + (w * col + pn * (1 - col)) * nz; }
  if (rnd() < 0.4) for (let k = ri(1, 5); k > 0; k--) { const at = ri(0, y.length - 2000), g = gain * pk * rnd() * 0.5; let e = 1; for (let i = 0; i < 1500; i++) { y[at + i] += (rnd() * 2 - 1) * g * e; e *= 0.995; } }
  // room and microphone colour, as a smooth curve over the bands
  const eq = new Float32Array(BANDS); { const pts = Array.from({ length: 9 }, () => (rnd() - 0.5) * 14); if (rnd() < 0.5) { pts[0] -= 14; pts[1] -= 6; } for (let b = 0; b < BANDS; b++) { const u = (b / BANDS) * 8, i = Math.floor(u); eq[b] = 10 ** ((pts[i] + (pts[i + 1] - pts[i]) * (u - i)) / 20); } }
  const sp = new Spectrum(RATE), hi = new History(); let f = 0; const buf = new Float32Array(PATCH);
  sp.push(y, v0 => {
    f++; const t = (f * 441) / RATE; const v = v0.map((a, b) => a * eq[b]); hi.push(v); if (f < 10) return;
    const pos = new Set<number>(), grey = new Set<number>(), on = new Set<number>();
    for (const n of keep) { const d = t - n.t; if (d >= 0.035 && d <= 0.125) pos.add(n.p); else if (d > -0.03 && d < 0.2) grey.add(n.p); if (d > 0.2 && t < n.e) on.add(n.p); }
    if (!pos.size && rnd() > 0.2) return; if (pos.size && rnd() > 0.65) return;
    const neg = new Set<number>(); for (const p of pos) for (let i = 0; i < 3; i++) neg.add(p + pick([-1, 1, -1, 1, 2, -2, 12, -12, 12, -12, 19, 24, 7, -7, 5, 4, 3, -24, -19])); let kk = 0; for (const p of on) if (kk++ < 3) neg.add(p); for (let i = 0; i < 2; i++) neg.add(ri(21, 108));
    const put = (p: number, l: number) => { if (p < 21 || p > 108) return; hi.patch(p, buf); const u = new Uint8Array(PATCH); for (let i = 0; i < PATCH; i++) u[i] = Math.max(0, Math.min(255, Math.round((buf[i] + 1) * 127.5))); patches.push(u); labels.push(l); };
    for (const p of pos) put(p, 1); for (const p of neg) if (!pos.has(p) && !grey.has(p)) put(p, 0);
  });
}
const all = new Uint8Array(patches.length * PATCH); patches.forEach((u, i) => all.set(u, i * PATCH)); writeFileSync(`${out}.x`, all); writeFileSync(`${out}.y`, Uint8Array.from(labels));
console.log(patches.length, 'patches', (100 * labels.reduce((a, b) => a + b, 0) / labels.length).toFixed(0) + '% notes');
