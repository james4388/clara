/** How a hand moves through some notes: where it is, how it carries itself and what each finger does, at any moment. Made from the notes and their fingers. */
import { emptySong, writeLine } from '../../engine/src/index.ts';
import type { Hand } from '../../engine/src/index.ts';
import { DIP, HIGH } from './hand3d.ts';
import type { Frame } from './hand3d.ts';

/** The manner of playing. Heights in millimetres, times in seconds. */
export interface Style {
  /** How long a key stays down, as a part of the note. A little over 1 joins the notes. */
  gate?: number; /** How long a key takes to go down. */ press?: number; /** How high a finger lifts before it plays. */ lift?: number;
  /** The wrist gives way under each note, and comes up again as the keys are let go. */ drop?: number;
  /** The whole hand comes up between the notes. */ bounce?: number;
  /** The forearm turns towards the finger that plays, in degrees. */ rock?: number; /** A lean that stays, towards the little finger. */ lean?: number;
  /** The hand stays in the middle of its notes. */ steady?: boolean;
  /** The hand is put over instead of the thumb under. */ over?: boolean;
  /** How early the hand is over its next place, after a jump. */ early?: number;
  /** The hand starts and ends this high above the keys. */ from?: number;
  /** The arc of a jump. */ arc?: number;
  /** Fingers that are not needed ride higher. */ clear?: number; /** The size of the hand. */ size?: number;
}
export interface Note { on: number; off: number; pitch: number; vel: number; /** 0 is the thumb. */ finger: number; /** Its place along the keyboard, mirrored for the left hand. */ at: number; black: boolean }
export interface Motion { hand: Hand; length: number; /** When the first note begins. */ lead: number; notes: Note[]; base: number; count: number; frame(t: number): Frame; held(t: number): Map<number, number>; eye(t: number): number }

const WHITE = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6], IS_BLACK = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0], HOME = [-2, -1, 0, 1, 2], REACH = [0.013, 0.044, 0.05, 0.044, 0.028];
/** The middle of a key, in white keys from the lowest C. A black one lies on the line between two white ones. */
const place = (p: number) => 7 * Math.floor(p / 12) + WHITE[p % 12] + (IS_BLACK[p % 12] ? 1 : 0.5);
const RATE = 120, clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (u: number) => { const x = clamp(u); return x * x * (3 - 2 * x); };

/** Runs through points without overshooting, and without stopping at each. */
function curve(points: [number, number][]): (t: number) => number {
  const p = points.filter((x, i) => i === 0 || x[0] > points[i - 1][0] + 1e-4), n = p.length; if (n < 2) return () => p[0]?.[1] ?? 0;
  const d = p.slice(1).map((x, i) => (x[1] - p[i][1]) / (x[0] - p[i][0])), m = p.map((_, i) => (i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])));
  return t => { if (t <= p[0][0]) return p[0][1]; if (t >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (t > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], u = (t - p[i][0]) / h, a = u * u * (3 - 2 * u), b = u * (1 - u) * (1 - u), c = u * u * (u - 1); return p[i][1] * (1 - a) + p[i + 1][1] * a + h * (b * m[i] + c * m[i + 1]); };
}
/** The same line with its corners rounded off, over `s` seconds to each side. */
function soften(a: Float32Array, s: number): Float32Array { let v = a; const r = Math.round(s * RATE); if (r < 1) return a; for (let k = 0; k < 2; k++) { const o = new Float32Array(v.length); let sum = 0; for (let i = -r; i <= r; i++) sum += v[clamp(i, 0, v.length - 1)]; for (let i = 0; i < v.length; i++) { o[i] = sum / (2 * r + 1); sum += v[Math.min(v.length - 1, i + r + 1)] - v[Math.max(0, i - r)]; } v = o; } return v; }

export function motion(text: string, hand: Hand, bpm: number, st: Style = {}, lead = 1, tail = 1, vel?: number[]): Motion {
  const song = emptySong(), beat = 60 / bpm, press = st.press ?? 0.07, gate = st.gate ?? 1.02; for (const line of text.split('&')) writeLine(song, hand, line.trim()); const last = Math.max(...song.notes.map(n => n.start + n.dur)) / song.ppq * beat, length = lead + last + tail, N = Math.ceil(length * RATE) + 2;
  const notes: Note[] = song.notes.map((n, i) => { const on = lead + n.start / song.ppq * beat, x = place(n.pitch); return { on, off: on + Math.max(0.05, n.dur / song.ppq * beat * gate), pitch: n.pitch, vel: vel?.[i % vel.length] ?? n.vel, finger: (n.finger || 3) - 1, at: hand === 'L' ? -x : x, black: !!IS_BLACK[n.pitch % 12] }; }).sort((a, b) => a.on - b.on || a.finger - b.finger);
  // Notes that begin together, and where the hand has to be for them.
  const groups: { on: number; off: number; k: Note[]; h: number }[] = [];
  for (const n of notes) { const g = groups.at(-1); if (g && n.on - g.on < 0.015) { g.k.push(n); g.off = Math.max(g.off, n.off); } else groups.push({ on: n.on, off: n.off, k: [n], h: 0 }); }
  for (const g of groups) { const k = [...g.k, ...notes.filter(n => n.on < g.on - 0.01 && n.off > g.on + 0.1 && n.off - n.on > 0.2 && !g.k.some(q => q.finger === n.finger))]; const span = Math.max(...k.map(n => n.at)) - Math.min(...k.map(n => n.at)); g.h = k.reduce((s, n) => s + n.at - HOME[n.finger] * (st.steady ? 0.3 : 1), 0) / k.length + Math.max(0, span - 4) * 0.08; }
  if (st.steady) { const h = groups.map(g => g.h); groups.forEach((g, i) => { const near = groups.map((x, j) => [Math.abs(x.on - g.on), h[j]]).filter(x => x[0] < 0.9 * Math.max(1, beat)); g.h = near.reduce((s, x) => s + x[1], 0) / near.length; }); }
  // What does not cross belongs to one place of the hand, so an open shape stretches out and folds in evenly.
  const turns = (a: typeof groups[0], b: typeof groups[0]) => a.k.length === 1 && b.k.length === 1 && (b.k[0].at - a.k[0].at) * (b.k[0].finger - a.k[0].finger) < 0;
  if (!st.steady) for (let i = 0, j = 0; i < groups.length; i = j + 1) { j = i; while (j + 1 < groups.length && !turns(groups[j], groups[j + 1]) && groups[j + 1].k.length === 1 && groups[i].k.length === 1) j++; const part = groups.slice(i, j + 1), mean = part.reduce((q, g) => q + g.h, 0) / part.length; if (Math.max(...part.map(g => Math.abs(g.h - mean))) < 2.6) for (const g of part) g.h += (mean - g.h) * 0.5; }
  if (st.over) groups.forEach((g, i) => { if (groups[i + 1] && turns(g, groups[i + 1])) for (const n of g.k) g.off = n.off = n.on + (n.off - n.on) * 0.55; });
  const path: [number, number][] = [[0, groups[0].h]], arcs: [number, number, number][] = [], under = new Set<Note>();
  groups.forEach((g, i) => {
    const p = groups[i - 1], q = groups[i + 1]; let h = g.h, from = g.h;
    const single = (a?: typeof g, b?: typeof g) => !!a && !!b && a.k.length === 1 && b.k.length === 1 && !st.steady;
    const crossing = (a?: typeof g, b?: typeof g) => (!single(a, b) ? '' : b!.k[0].at > a!.k[0].at && b!.k[0].finger === 0 && a!.k[0].finger > 0 ? 'under' : b!.k[0].at < a!.k[0].at && a!.k[0].finger === 0 && b!.k[0].finger > 0 ? 'over' : '');
    const was = crossing(p, g), will = crossing(g, q);
    if (st.over && (was || will)) { if (will) { path.push([g.on, h], [g.on + (q!.on - g.on) * 0.55, h + (q!.h - h) * 0.12]); return; } path.push([g.on, h]); return; }
    // The thumb passes under while the hand is still on its way, and a finger goes over while the thumb holds.
    if (was === 'under') { under.add(g.k[0]); const far = Math.abs(g.h - p!.h) > 4; h = far ? g.k[0].at - 0.4 : p!.h + (g.h - p!.h) * 0.42; if (far) path.push([Math.min(p!.off, g.on - 0.06), p!.h + (g.h - p!.h) * 0.2]); } else if (was === 'over') h = g.h - (g.h - p!.h) * 0.36;
    if (will === 'under') from = g.h + (q!.h - g.h) * 0.06; if (will === 'over') from = g.h + (q!.h - g.h) * 0.12; if (!was) h = from;
    const jump = p && !was && Math.abs(g.h - p.h) > 0.9 && !st.steady && g.on > p.off - 0.08;
    if (jump) { const a = Math.min(p!.off, g.on - 0.2 * beat), b = Math.max(a + 0.08, g.on - (st.early ?? 0.1)); path.push([a, p!.h], [b, h]); arcs.push([a, g.on - press, Math.min(40, (st.arc ?? 5) * Math.sqrt(Math.abs(g.h - p!.h)))]); }
    path.push([g.on, h]); if (jump) path.push([g.on + 0.06, h]);
  });
  const end = groups.at(-1)!; path.push([end.off, end.h]); if (Math.abs(end.h - groups[0].h) > 0.3) { path.push([length - 0.1, groups[0].h]); arcs.push([end.off, length - 0.1, 14]); }
  path.sort((a, b) => a[0] - b[0]);
  const make = (f: (t: number, i: number) => number) => Float32Array.from({ length: N }, (_, i) => f(i / RATE, i)), along = curve(path), at = soften(make(along), st.steady ? 0.12 : 0.035);
  // Up and down: the whole hand, and the wrist by itself.
  const bump = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : Math.sin(Math.PI * (t - a) / (b - a)) ** 1.5), up = st.from ?? 0;
  const high = soften(make(t => { let y = up ? up * (1 - ease((t - lead * 0.25) / (lead * 0.55))) + up * ease((t - (length - tail * 0.7)) / (tail * 0.6)) : 0; for (const [a, b, h] of arcs) y += h * bump(t, a, b); if (st.bounce) { for (let i = 0; i < groups.length; i++) { const a = groups[i].off, b = (groups[i + 1]?.on ?? a + 0.5) - press; if (b - a > 0.03) y += Math.min(st.bounce, 60 * (b - a)) * bump(t, a, b); } } return y / 1000; }), 0.02);
  const give = soften(make(t => { let y = 0; if (st.drop) for (const g of groups) { const on = g.on - press * 0.5; const big = 0.3 + g.k[0].vel / 114; y += big * (t < on - 0.16 || t > g.off + 0.3 ? 0 : t < on ? st.drop * 0.7 * ease((t - on + 0.16) / 0.1) * (1 - ease((t - on + 0.06) / 0.06)) : t < g.off ? -st.drop * ease((t - on) / 0.12) * (1 - 0.7 * ease((t - on - 0.15) / Math.max(0.1, g.off - on - 0.15))) : -st.drop * 0.3 * (1 - ease((t - g.off) / 0.06)) + st.drop * 0.8 * bump(t, g.off, g.off + 0.3)); } return y / 1000; }), 0.03);
  const tilt = soften(make(t => { if (!st.rock) return st.lean ?? 0; let k = 0, w = 0; for (const g of groups) { const d = Math.abs(t - g.on), s = Math.max(0, 1 - d / Math.max(0.09, beat * 0.5)); k += s * g.k.reduce((a, n) => a + HOME[n.finger] / 2, 0) / g.k.length; w += s; } return (st.lean ?? 0) + (w ? st.rock * k / Math.max(1, w) : 0); }), 0.03);
  // Wide chords open the hand, and the fingers grow longer for it.
  const open = soften(make(t => { let k = 0; for (const g of groups) { const s = clamp((Math.max(...g.k.map(n => n.at)) - Math.min(...g.k.map(n => n.at)) - 4) / 3); if (s) k = Math.max(k, s * (1 - ease(Math.max(g.on - t, t - g.off, 0) / (1.2 * beat)))); } return k; }), 0.06);
  const deep = soften(make(t => { let k = 0; for (const g of groups) if (g.k.some(n => n.black)) k = Math.max(k, clamp(1 - (Math.max(g.on - t, t - g.off, 0) / (0.6 * beat)))); return k; }), 0.06);
  const x: Float32Array[] = [], y: Float32Array[] = [], z: Float32Array[] = [], down: Float32Array[] = [];
  for (let f = 0; f < 5; f++) {
    const mine = notes.filter(n => n.finger === f), centre = (t: number) => at[clamp(Math.round(t * RATE), 0, N - 1)];
    // Beside the hand: at home between notes, and early on the way to the next key.
    const marks: [number, number][] = [[0, mine.length && mine[0].on - lead < 0.05 ? mine[0].at - centre(mine[0].on) : HOME[f]]], deepAt: [number, number][] = [[0, 0]], rise: [number, number][] = [[0, up ? 6 : 1]];
    mine.forEach((n, i) => {
      const prev = mine[i - 1], next = mine[i + 1], gap = n.on - (prev?.off ?? 0), slide = under.has(n), g = groups.find(q => q.k.includes(n))!, before = groups[groups.indexOf(g) - 1], wide = g.k.length > 1;
      const start = slide ? Math.max(prev?.off ?? 0, (groups[groups.indexOf(g) - 2]?.on ?? n.on - beat) + 0.05) : wide && before ? Math.max(prev?.off ?? 0, before.off) + 0.02 : n.on - Math.min(gap * 0.7, 0.3), a = n.at - centre(n.on), b = n.at - centre(n.off);
      if (start > marks.at(-1)![0] + 0.02) marks.push([start, prev && gap < 0.3 ? marks.at(-1)![1] : wide && prev ? marks.at(-1)![1] : HOME[f] * (slide ? 0.95 : 1)]);
      marks.push([n.on - Math.min(0.05, gap * 0.2), a], [n.on, a], [n.off, b]); if (!next || next.on - n.off > 0.35) { if (!wide || !next) marks.push([n.off + 0.3, HOME[f]]); }
      deepAt.push([Math.max(deepAt.at(-1)![0] + 0.01, n.on - Math.min(gap * 0.6, 0.25)), deepAt.at(-1)![1]], [n.on - press, n.black ? 1 : 0], [n.off, n.black ? 1 : 0]); if (!next || next.on - n.off > 0.3) deepAt.push([n.off + 0.15, 0]);
      const s = Math.min(1, gap / (press + 0.24)), top = (st.lift ?? 7) * (0.35 + n.vel / 125), floor = n.black ? HIGH * 1000 : 0, rest = st.clear ?? 1.5;
      if (gap > 0.02) rise.push([Math.max(rise.at(-1)![0] + 0.004, n.on - (press + 0.16) * s), rest + floor * 0.3], [n.on - press * s - 0.015 * s, floor + top], [n.on, floor - DIP * 950]);
      rise.push([Math.max(n.on + 0.02, n.off - 0.02), floor - DIP * 950], [n.off + Math.min(0.09, ((next?.on ?? 9) - n.off) * 0.4), floor + rest + 1.5]); if (!next || next.on - n.off > 0.5) rise.push([n.off + 0.28, rest]);
    });
    const beside = curve(marks), black = curve(deepAt), height = curve(rise);
    down.push(make(t => { let k = 0; for (const n of mine) k = Math.max(k, t >= n.on - 0.03 && t <= n.off ? 1 : 1 - ease(Math.max(n.on - 0.03 - t, t - n.off) / 0.09)); return k; }));
    x.push(make((t, i) => at[i] + beside(t))); y.push(make((t, i) => height(t) / 1000 + high[i])); z.push(make((t, i) => REACH[f] + (0.076 - REACH[f]) * black(t) + (f === 0 ? 0.012 * deep[i] * (1 - black(t)) - 0.006 * open[i] : 0)));
  }
  // Fingers keep their order. One that plays pushes its neighbours aside; the thumb may go under.
  for (let i = 0; i < N; i++) for (let p = 1; p < 5; p++) { const w = down[p][i]; if (w < 0.01) continue; const edge = x[p][i]; for (let f = p - 1; f > 0; f--) if (down[f][i] < 0.5) x[f][i] += w * Math.min(0, edge - 0.66 * (p - f) - x[f][i]); for (let f = p + 1; f < 5; f++) if (down[f][i] < 0.5) x[f][i] += w * Math.max(0, edge + 0.66 * (f - p) - x[f][i]); }
  for (let f = 0; f < 5; f++) { const soft = soften(x[f], 0.03); for (let i = 0; i < N; i++) { const w = down[f][i]; x[f][i] = soft[i] * (1 - w) + x[f][i] * w; } }
  // Over a black key a free finger stays above it.
  const isBlack = (v: number) => { const k = Math.round(hand === 'L' ? -v : v), s = ((k % 7) + 7) % 7; return s !== 0 && s !== 3 && Math.abs(v - Math.round(v)) < 0.36; };
  const lo = Math.min(...notes.map(n => n.at)), hi = Math.max(...notes.map(n => n.at)), base = Math.floor(Math.min(lo, Math.min(...groups.map(g => g.h)) - 2)) - 3, count = Math.ceil(Math.max(hi, Math.max(...groups.map(g => g.h)) + 2)) + 3 - base, wide = soften(at, 0.5);
  const take = (a: Float32Array, t: number) => { const i = clamp(t * RATE, 0, N - 1.001), k = Math.floor(i); return a[k] + (a[k + 1] - a[k]) * (i - k); };
  return {
    hand, length, lead, notes, base, count, eye: t => take(wide, t),
    held: t => { const m = new Map<number, number>(); for (const n of notes) if (t > n.on - press - 0.05 && t < n.off + 0.15) { const d = clamp(-(take(y[n.finger], t) - (n.black ? HIGH : 0)) / (DIP * 0.95)); if (d > 0.01) m.set(n.at, Math.max(d, m.get(n.at) ?? 0)); } return m; },
    frame: t => {
      const c = take(at, t), h = take(high, t), g = take(give, t), a = take(tilt, t), d = take(deep, t), o = take(open, t), k = Math.sin(a * Math.PI / 180) * 0.0235;
      return { at: c, knuckles: 0.058 + h + g * 0.35, wrist: 0.05 + h * 0.85 + g, back: 0.008 - 0.016 * d, size: st.size, turn: -6 * o, tilt: a, bend: [42 - 14 * o, 42 - 14 * o, 42 - 20 * o, 42 - 30 * o], nail: [24 - 8 * o, 24 - 8 * o, 24 - 12 * o, 24 - 16 * o],
        tips: x.map((v, f) => { const px = take(v, t), free = 1 - take(down[f], t); let py = take(y[f], t) - free * k * (px - c); const pz = take(z[f], t); if (free > 0.5 && pz > 0.056 && isBlack(px)) py = Math.max(py, HIGH + 0.002); return { x: px, y: py, reach: pz }; }) };
    },
  };
}
