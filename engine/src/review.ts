/**
 * Listening to a recording afterwards. With the piece at hand, every key is laid beside its note, however freely it was played,
 * and what differs is sorted into the few things worth saying. Without it, the player is compared with themselves: a passage
 * that comes several times and once goes differently, and the pedal.
 *
 *   review(recording, piece)      // piece may be left out
 *   review(recording, piece, { once: run.once() })   // some places were played twice: listen to these stretches only
 *   findPiece(recording, songs)   // which of these is it?
 */
import { around } from './diagnose.ts';
import type { Spot } from './diagnose.ts';
import { PracticeSession } from './practice.ts';
import { blurs } from './pedal.ts';
import { barAt, songTimes } from './time.ts';
import type { Stretch } from './run.ts';
import type { Note, Song } from './types.ts';

/** A place in a recording, in seconds, and where that is in the piece. */
export interface Found {
  cause: 'swap' | 'thin' | 'pedal' | 'missed' | 'slips' | 'differs';
  /** Where in the recording. More than one when the same thing comes back. */
  at: number[]; until: number;
  /** The place in the piece, ready to practise. */
  spot?: Spot;
  want?: number; got?: number;
  /** Thin: notes heard of notes written. Differs: how often it went the other way. */
  heard?: number; of?: number;
  /** Pedal: how long it stayed down, and how often the harmony changed meanwhile. */
  secs?: number; changes?: number;
  weight: number;
}
export interface Review {
  found: Found[];
  /** Notes of the piece that came, of all that were due between its first and last note played. Null without a piece. */
  share: number | null; notes: number;
  /** Keys that belong to the piece, of all that were struck on purpose. Null without a piece. */
  right: number | null;
  /** The longest stretch without a fault, in seconds of the recording. */
  clean: { from: number; to: number } | null;
  /** From here to there it went much slower than the rest, at this part of its speed. */
  slow: { from: number; to: number; speed: number } | null;
  /** Very soft touches that belong to no note, and are not counted against the player. */
  brushes: number;
  /** The part of the piece that was played, in ticks. */
  from: number; to: number;
}

interface P { t: number; end: number; pitch: number; vel: number; note: Note }
const timed = (s: Song): P[] => { const { tempo } = songTimes(s), off = new Set(s.parts.filter(p => p.role === 'backing').map(p => p.index)); return s.notes.filter(n => !off.has(n.part)).map(n => ({ t: tempo.toSec(n.start), end: tempo.toSec(n.start + n.dur), pitch: n.pitch, vel: n.vel, note: n })).sort((a, b) => a.t - b.t || a.pitch - b.pitch); };
/** Notes that sound together, by index. */
function groups(a: P[]): { t: number; ids: number[] }[] {
  const out: { t: number; ids: number[]; last: number }[] = [];
  a.forEach((n, i) => { const g = out[out.length - 1]; if (g && n.t - g.last < 0.03 && n.t - g.t < 0.08) { g.ids.push(i); g.last = n.t; } else out.push({ t: n.t, ids: [i], last: n.t }); });
  return out;
}
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

/** Lays a recording beside a piece. `pair[i]` is the piece's note for key i, or -1. */
export function align(rec: P[], piece: P[]): { pair: Int32Array; toRec(sec: number): number; toPiece(sec: number): number; from: number; to: number } | null {
  const A = groups(rec), B = groups(piece), n = A.length, m = B.length; if (n < 4 || m < 4 || n * m > 6e7) return null;
  const has = new Uint8Array(m * 128); B.forEach((g, j) => g.ids.forEach(i => { has[j * 128 + piece[i].pitch] = 1; }));
  // The best path through both. The piece may begin and end anywhere, so a part of it is enough.
  const way = new Uint8Array((n + 1) * (m + 1)); let prev = new Float32Array(m + 1), cur = new Float32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    const ps = A[i - 1].ids.map(k => rec[k].pitch), up = 0.35 * Math.min(3, ps.length); cur[0] = prev[0] - up; way[i * (m + 1)] = 2;
    for (let j = 1; j <= m; j++) {
      let c = 0; const o = (j - 1) * 128; for (const p of ps) c += has[o + p];
      const size = B[j - 1].ids.length, d = prev[j - 1] + (c ? 2 * c - 0.4 * (ps.length + size - 2 * c) : -1.3), u = prev[j] - (c ? -1.2 * c + 0.2 : up), l = cur[j - 1] - 0.3 * Math.min(3, size);
      if (d >= u && d >= l) { cur[j] = d; way[i * (m + 1) + j] = 1; } else if (u >= l) { cur[j] = u; way[i * (m + 1) + j] = 2; } else { cur[j] = l; way[i * (m + 1) + j] = 3; }
    }
    [prev, cur] = [cur, prev];
  }
  let j = 0; for (let k = 1; k <= m; k++) if (prev[k] > prev[j]) j = k;
  const knots: [number, number][] = [], path: [number, number][] = [];
  for (let i = n; i > 0 && j > 0;) { const w = way[i * (m + 1) + j]; if (w !== 3) { let c = 0; for (const k of A[i - 1].ids) c += has[(j - 1) * 128 + rec[k].pitch]; if (c) { path.push([i - 1, j - 1]); if (w === 1) knots.push([B[j - 1].t, A[i - 1].t]); } } if (w === 1) { i--; j--; } else if (w === 2) i--; else j--; }
  path.reverse(); knots.reverse(); if (knots.length < 4) return null;
  const line = (x: 0 | 1, y: 0 | 1) => (v: number) => { let a = 0, b = knots.length - 1; if (v <= knots[0][x]) return knots[0][y] + (v - knots[0][x]); if (v >= knots[b][x]) return knots[b][y] + (v - knots[b][x]); while (b - a > 1) { const c = (a + b) >> 1; if (knots[c][x] <= v) a = c; else b = c; } const w = knots[b][x] - knots[a][x]; return knots[a][y] + (w ? (v - knots[a][x]) / w : 0) * (knots[b][y] - knots[a][y]); };
  const toRec = line(0, 1), toPiece = line(1, 0), pair = new Int32Array(rec.length).fill(-1), used = new Uint8Array(piece.length);
  for (const [a, b] of path) for (const k of A[a].ids) { const q = B[b].ids.find(i => !used[i] && piece[i].pitch === rec[k].pitch); if (q !== undefined && pair[k] < 0) { pair[k] = q; used[q] = 1; } }
  // Chords that were rolled, and hands that came apart: the nearest free note of the same name. Close ones choose first.
  const when = piece.map(p => toRec(p.t)), order: [number, number, number][] = []; let lo = 0;
  rec.forEach((r, k) => { if (pair[k] >= 0) return; while (lo < piece.length && when[lo] < r.t - 1.2) lo++; for (let i = lo; i < piece.length && when[i] < r.t + 1.2; i++) if (!used[i] && piece[i].pitch === r.pitch) order.push([Math.abs(when[i] - r.t), k, i]); });
  for (const [, k, i] of order.sort((a, b) => a[0] - b[0])) if (pair[k] < 0 && !used[i]) { pair[k] = i; used[i] = 1; }
  return { pair, toRec, toPiece, from: knots[0][0], to: knots[knots.length - 1][0] };
}

/** Presses of the right pedal, in seconds. */
export function presses(s: Song): [number, number][] { const { tempo } = songTimes(s), out: [number, number][] = []; let on: number | null = null; for (const p of s.pedals) { const t = tempo.toSec(p.tick); if (p.down) on ??= t; else if (on !== null) { out.push([on, t]); on = null; } } if (on !== null) out.push([on, tempo.toSec(s.endTick)]); return out; }
export function review(recording: Song, piece: Song | null = null, opts: { max?: number; once?: Stretch[] | null } = {}): Review {
  const once = opts.once?.length ? opts.once : null, rec = timed(recording).filter(r => !once || once.some(([a, b]) => r.t >= a && r.t <= b)), loud = med(rec.map(r => r.vel)), soft = Math.min(22, loud * 0.4), out: Review = { found: [], share: null, notes: rec.length, right: null, clean: null, slow: null, brushes: 0, from: 0, to: 0 };
  if (rec.length < 8) return out;
  /** Is this a time that was left out? Nothing can be said about how it went from one side of it to the other. */
  const torn = (from: number, to: number) => !!once && once.some(([, b], i) => i < once.length - 1 && from < once[i + 1][0] && to > b);
  const map = piece ? timed(piece) : [], al = piece ? align(rec, map) : null, last = rec[rec.length - 1].t;
  const session = piece && al ? new PracticeSession(piece) : null, T = session?.tempo, tick = (sec: number) => Math.max(0, Math.round(T!.toTick(al!.toPiece(sec))));
  const spot = (from: number, to: number, cause: Spot['cause'], hands: Spot['hands'], more: Partial<Spot> = {}): Spot => ({ cause, hands, from, to, loop: around(session!, { from, to, hands }), bar: barAt(session!.bars, from).index, lastBar: barAt(session!.bars, to).index, weight: 1, times: 1, of: 1, ...more });

  // Where the piece keeps the pedal down as well, it is meant. All that is left is one habit, and the longest press shows it best.
  const own = piece && al && piece.pedals.length > 8 ? presses(piece) : null, held = blurs(presses(recording), rec).filter(b => !own || own.filter(f => { const t = al!.toRec(f[1]); return t > b.from && t < b.to; }).length >= 3).sort((a, b) => b.changes - a.changes || b.to - b.from - (a.to - a.from));
  if (held.length) { const b = held[0]; out.found.push({ cause: 'pedal', at: held.map(x => x.from), until: b.to, secs: b.to - b.from, changes: b.changes, weight: 1 + Math.min(3, b.changes / 6), ...(session ? { spot: spot(tick(b.from), tick(b.to), 'pedal', 'both') } : {}) }); }

  if (piece && al && session) {
    const end = al.to + 0.05, due = map.map((p, i) => i).filter(i => map[i].t >= al.from - 0.05 && map[i].t <= end), got = new Set<number>(); al.pair.forEach(i => { if (i >= 0) got.add(i); });
    // A trill or a repeated note may have more or fewer strokes than written.
    const near = (t: number, pitch: number, w: number) => rec.some(r => r.pitch === pitch && Math.abs(r.t - t) < w), many = (i: number) => { let n = 0; for (let k = i - 1; k >= 0 && map[i].t - map[k].t < 0.5; k--) if (map[k].pitch === map[i].pitch) n++; for (let k = i + 1; k < map.length && map[k].t - map[i].t < 0.5; k++) if (map[k].pitch === map[i].pitch) n++; return n >= 2; };
    const missed = due.filter(i => !got.has(i) && !(many(i) && near(al.toRec(map[i].t), map[i].pitch, 0.35))), missAt = new Map(missed.map(i => [i, al.toRec(map[i].t)]));
    const extra = rec.map((_, k) => k).filter(k => al.pair[k] < 0), strays: number[] = [];
    for (const k of extra) { const r = rec[k]; if (r.vel <= soft) out.brushes++; else if (!map.some(p => p.pitch === r.pitch && Math.abs(al.toRec(p.t) - r.t) < 0.5)) strays.push(k); }
    out.right = 1 - strays.length / Math.max(1, rec.length - out.brushes); out.share = due.length ? 1 - missed.length / due.length : null; out.notes = due.length; out.from = map[due[0]]?.note.start ?? 0; out.to = due.length ? map[due[due.length - 1]].note.start + map[due[due.length - 1]].note.dur : 0;

    // ---- one key for another: the missing note beside the stray key
    const chord = (i: number) => map.filter(p => Math.abs(p.t - map[i].t) < 0.05).map(p => p.pitch % 12).filter((p, k, a) => a.indexOf(p) === k).sort((a, b) => a - b);
    const swaps = new Map<string, { want: number; got: number; at: number[]; notes: Note[]; ids: number[]; keys: number[] }>(), taken = new Set<number>();
    for (const k of strays) {
      const r = rec[k], i = missed.filter(x => !taken.has(x) && Math.abs(missAt.get(x)! - r.t) < 0.3 && Math.abs(map[x].pitch - r.pitch) <= 2).sort((a, b) => Math.abs(map[a].pitch - r.pitch) - Math.abs(map[b].pitch - r.pitch) || Math.abs(missAt.get(a)! - r.t) - Math.abs(missAt.get(b)! - r.t))[0]; if (i === undefined) continue; taken.add(i);
      const id = `${map[i].pitch}>${r.pitch}|${chord(i).join()}`, s = swaps.get(id) ?? { want: map[i].pitch, got: r.pitch, at: [], notes: [], ids: [], keys: [] }; s.at.push(r.t); s.notes.push(map[i].note); s.ids.push(i); s.keys.push(k); swaps.set(id, s);
    }
    const told = new Set<number>(), toldKeys = new Set<number>();
    for (const s of swaps.values()) if (s.at.length >= 2) {
      // The same key also slipped in where the right one came too.
      const like = chord(s.ids[0]).join(); for (const k of strays) if (rec[k].pitch === s.got && !s.keys.includes(k) && map.some((p, i) => p.pitch === s.want && Math.abs(al.toRec(p.t) - rec[k].t) < 0.3 && chord(i).join() === like)) { s.keys.push(k); s.at.push(rec[k].t); } s.at.sort((a, b) => a - b); const n = s.notes[0]; s.ids.forEach(i => told.add(i)); s.keys.forEach(k => toldKeys.add(k)); out.found.push({ cause: 'swap', at: s.at, until: s.at[s.at.length - 1], want: s.want, got: s.got, weight: 0.9 + s.at.length * 0.45, spot: spot(n.start, n.start, 'swap', n.hand === 'L' ? 'L' : 'R', { note: n, instead: s.got, times: s.at.length, of: s.at.length }) }); }

    // ---- places where a good part of the notes stayed away, and places with several slips
    const faults = [...missed.filter(i => !told.has(i)).map(i => ({ t: missAt.get(i)!, i, k: -1 })), ...strays.filter(k => !toldKeys.has(k)).map(k => ({ t: rec[k].t, i: -1, k }))].sort((a, b) => a.t - b.t);
    for (let a = 0; a < faults.length;) {
      let b = a; while (b + 1 < faults.length && faults[b + 1].t - faults[b].t < 0.7) b++;
      const from = faults[a].t, to = faults[b].t, gone = faults.slice(a, b + 1).filter(f => f.i >= 0), wrong = b - a + 1 - gone.length, here = due.filter(i => { const t = al.toRec(map[i].t); return t >= from - 0.15 && t <= to + 0.15; }), hands = new Set(gone.map(f => map[f.i].note.hand)), hand = hands.size === 1 ? ([...hands][0] === 'L' ? 'L' : 'R') : 'both';
      if (gone.length + wrong >= 3) { const share = gone.length / Math.max(1, here.length), first = here.length ? map[here[0]].note.start : tick(from), end2 = here.length ? map[here[here.length - 1]].note.start : tick(to), thin = gone.length >= 5 && share > 0.2 && gone.length > wrong * 2; out.found.push({ cause: thin ? 'thin' : gone.length >= wrong ? 'missed' : 'slips', at: [from], until: to, heard: here.length - gone.length, of: here.length, weight: Math.sqrt(gone.length + wrong) * 0.45 * (0.6 + Math.min(1, share)), spot: spot(first, end2, thin ? 'thin' : gone.length >= wrong ? 'missed' : 'slips', hand) }); }
      a = b + 1;
    }
    // ---- the longest stretch without a fault
    const all = [...missAt.values(), ...strays.map(k => rec[k].t), ...(once ?? []).flat().filter(t => t > rec[0].t && t < last)].sort((a, b) => a - b); let s = rec[0].t; for (const t of [...all, last]) { if (!torn(s, t) && t - s > (out.clean ? out.clean.to - out.clean.from : 8)) out.clean = { from: s, to: t }; s = t; }
    // ---- speed, ten seconds at a time, against the piece's own
    const step = 10, sp: number[] = []; for (let t = rec[0].t; t + step <= last; t += step) sp.push(torn(t, t + step) ? NaN : (al.toPiece(t + step) - al.toPiece(t)) / step);
    const usual = med(sp.filter(v => !Number.isNaN(v))); let run = 0; for (let i = 0; i <= sp.length; i++) { if (i < sp.length && sp[i] < usual * 0.6) { run++; continue; } if (run >= 2 && run < sp.length * 0.4 && (!out.slow || run * step > out.slow.to - out.slow.from)) { const from = rec[0].t + (i - run) * step, to = Math.min(last, from + run * step + (i === sp.length ? step : 0)); out.slow = { from, to, speed: (al.toPiece(from + run * step) - al.toPiece(from)) / (run * step) / usual }; } run = 0; }
  } else {
    // ---- the player against themselves: the same surroundings, another note
    const g = groups(rec.filter(r => r.vel > soft)), clear = rec.filter(r => r.vel > soft), set = g.map(x => [...new Set(x.ids.map(i => clear[i].pitch))].sort((a, b) => a - b)), by = new Map<string, number[]>(), W = 3; out.brushes = rec.length - clear.length;
    for (let i = W; i + W < g.length; i++) { const k = [...Array(2 * W + 1).keys()].filter(x => x !== W).map(x => set[i - W + x].join(',')).join(' '); if (new Set(k.split(' ')).size < 4) continue; by.set(k, [...(by.get(k) ?? []), i]); }
    for (const l of by.values()) {
      if (l.length < 3) continue; const v = new Map<string, number[]>(); for (const i of l) { const k = set[i].join(','); v.set(k, [...(v.get(k) ?? []), i]); }
      const o = [...v.values()].sort((a, b) => b.length - a.length); if (o.length < 2 || o[0].length <= o[1].length) continue;
      for (const odd of o.slice(1)) { const a = set[o[0][0]], b = set[odd[0]], want = a.filter(p => !b.includes(p)), got = b.filter(p => !a.includes(p)); if (want.length > 1 || got.length > 1 || (want.length && got.length && Math.abs(want[0] - got[0]) > 2)) continue; out.found.push({ cause: 'differs', at: odd.map(i => g[i].t), until: g[odd[odd.length - 1]].t, want: want[0], got: got[0], heard: o[0].length, of: l.length, weight: 0.6 + 0.3 * odd.length }); }
    }
  }
  out.found = out.found.sort((a, b) => b.weight - a.weight).slice(0, opts.max ?? 3);
  return out;
}

/** The song this recording is most likely of, by the runs of notes they share, or null when none is close. */
export function findPiece<T>(recording: Song, songs: { song: Song; ref: T }[]): T | null {
  const grams = (s: Song) => { const g = groups(timed(s)), n = timed(s), top = g.map(x => Math.max(...x.ids.map(i => n[i].pitch))), o = new Set<string>(); for (let i = 0; i + 4 < top.length; i++) o.add(top.slice(i, i + 5).join()); return o; };
  const a = grams(recording); let best: T | null = null, most = 0.12;
  for (const s of songs) { const b = grams(s.song); let c = 0; for (const x of a) if (b.has(x)) c++; const v = c / Math.max(1, Math.min(a.size, b.size)); if (v > most) { most = v; best = s.ref; } }
  return best;
}
