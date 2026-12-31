/**
 * Easier versions of a song, made from its own notes.
 *
 * The tune and the bass are found first and are the last to go. Around them each hand gets a limit for every level: how many
 * strokes a second, how many keys at once, how wide, how far to jump. Notes give way in the order an arranger would take them:
 * ornaments, doubled notes, the middle of thick chords, notes between the beats of a fast run, wide leaps (moved by an
 * octave, so the harmony stays), a busy accompaniment. Nothing is added, and bars that are easy already stay as they are.
 */
import { byTime } from './types.ts';
import type { Hand, Note, Song } from './types.ts';
import { TempoMap, buildBars, barAt } from './time.ts';
import type { Bar } from './time.ts';
import { findTune } from './tune.ts';
import { autoFinger } from './fingering.ts';
import { autoPedal } from './pedal.ts';
import { songLevel } from './level.ts';

/** What each hand may be asked at a level. Between levels the numbers are blended. */
interface Limits { /** Strokes a second. */ rRate: number; lRate: number; /** Keys at once. */ rKeys: number; lKeys: number; /** Half steps under one hand. */ rSpan: number; lSpan: number; /** Half steps the left hand may jump in a second, beyond what it reaches. */ leap: number }
const LIMITS: Limits[] = [
  { rRate: 1.7, lRate: 0.5, rKeys: 1, lKeys: 1, rSpan: 0, lSpan: 0, leap: 2 },
  { rRate: 2.4, lRate: 0.8, rKeys: 1, lKeys: 2, rSpan: 0, lSpan: 7, leap: 4 },
  { rRate: 3.2, lRate: 1.3, rKeys: 1, lKeys: 2, rSpan: 7, lSpan: 7, leap: 7 },
  { rRate: 4.2, lRate: 2.2, rKeys: 2, lKeys: 2, rSpan: 9, lSpan: 9, leap: 11 },
  { rRate: 5.4, lRate: 3.4, rKeys: 2, lKeys: 3, rSpan: 10, lSpan: 12, leap: 18 },
  { rRate: 7, lRate: 5, rKeys: 3, lKeys: 3, rSpan: 12, lSpan: 12, leap: 28 },
  { rRate: 9, lRate: 7, rKeys: 3, lKeys: 4, rSpan: 12, lSpan: 14, leap: 42 },
  { rRate: 12, lRate: 10, rKeys: 4, lKeys: 5, rSpan: 13, lSpan: 16, leap: 70 },
  { rRate: 40, lRate: 40, rKeys: 10, lKeys: 10, rSpan: 40, lSpan: 40, leap: 999 },
];
export function limits(ease: number): Limits {
  const e = Math.max(1, Math.min(9, ease)), a = LIMITS[Math.floor(e) - 1], b = LIMITS[Math.min(8, Math.floor(e))], f = e - Math.floor(e), mix = (k: keyof Limits) => a[k] + (b[k] - a[k]) * f;
  return { rRate: mix('rRate'), lRate: mix('lRate'), rKeys: Math.round(mix('rKeys')), lKeys: Math.round(mix('lKeys')), rSpan: Math.round(mix('rSpan')), lSpan: Math.round(mix('lSpan')), leap: mix('leap') };
}

export type Change = 'ornaments' | 'runs' | 'octaves' | 'chords' | 'leaps' | 'left' | 'rhythm' | 'hands';
export interface Easier {
  song: Song;
  /** What was asked for, and what it came out at by Clara's own estimate. */
  asked: number; level: number;
  /** How often each kind of simplification was used. */
  changes: Record<Change, number>;
  /** The speed the level is for, as a part of the song's own. Below 1 where the tune is too quick for the level at full speed. */
  speed: number;
  /** Share of the tune's notes that are still there, the same for those on the beats and their halves, and how alike the harmony is. */
  whole: number; tune: number; harmony: number;
}

interface Chord { root: number; third: number; fifth: number; seventh: number }
interface Study { song: Song; tempo: TempoMap; bars: Bar[]; tune: Set<Note>; strong: (tick: number) => number; chord: (tick: number) => Chord; sec: Map<Note, number>; end: Map<Note, number> }

const KINDS: [number, number, number][] = [[4, 7, -1], [3, 7, -1], [4, 7, 10], [3, 7, 10], [4, 7, 11], [3, 6, -1], [3, 6, 9], [4, 8, -1]];

/** Everything about the song that does not depend on the level. */
export function study(song: Song): Study {
  const tempo = new TempoMap(song.tempos, song.ppq), bars = buildBars(song.meters, song.ppq, song.endTick), mine = song.notes.filter(n => n.hand), sec = new Map<Note, number>(), end = new Map<Note, number>();
  for (const n of mine) { sec.set(n, tempo.toSec(n.start)); end.set(n, tempo.toSec(n.start + n.dur)); }
  const slack = song.ppq * 0.06;
  // How strong a place in the bar is. The steps between the ranks are large, so that a thinned run lands on its beats.
  const rank = (tick: number) => {
    const b = barAt(bars, tick + slack), at = tick - b.start, on = (len: number) => { const r = ((at % len) + len) % len; return Math.min(r, len - r) <= slack; };
    if (Math.abs(at) <= slack) return 4; const beats = Math.round((b.end - b.start) / b.beat);
    if (beats % 2 === 0 && on((b.end - b.start) / 2)) return 3.4; if (on(b.beat)) return 2.8;
    const sub = b.beat > song.ppq * 1.2 ? 3 : 2; if (on(b.beat / sub)) return 1.3; if (on(b.beat / (sub * 2))) return 0.45; if (sub === 2 && on(b.beat / 3)) return 0.4; return 0.15;
  };
  // A recording made without a click has no bars to speak of.
  const near = mine.filter(n => rank(n.start) >= 0.45).length / Math.max(1, mine.length), strong = near > 0.6 ? rank : () => 1;
  // The harmony of each beat, or of each half bar where beats are short.
  const chords: { from: number; c: Chord }[] = []; { let k = 0; const list = mine;
    for (const b of bars) { const n = Math.max(1, Math.round((b.end - b.start) / b.beat)), long = tempo.toSec(b.start + b.beat) - tempo.toSec(b.start) > 0.55 || n % 2 === 1 ? 1 : 2;
      for (let i = 0; i < n; i += long) { const a = b.start + i * b.beat, z = Math.min(b.end, a + long * b.beat), w = new Array(12).fill(0); let low = 200, lowW = 0; while (k < list.length && list[k].start < a - song.ppq * 8) k++;
        for (let j = k; j < list.length && list[j].start < z - slack; j++) { const x = list[j], over = Math.min(z, x.start + x.dur) - Math.max(a, x.start); if (over <= 0) continue; const v = over / (z - a) + (x.start >= a - slack ? 0.25 : 0); w[x.pitch % 12] += v; if (x.pitch < low) { low = x.pitch; lowW = v; } }
        let best: Chord | null = null, bs = -1e9; for (let r = 0; r < 12; r++) for (const [t, f, s] of KINDS) { const sum = w[r] * 1.1 + w[(r + t) % 12] + w[(r + f) % 12] * 0.9 + (s >= 0 ? w[(r + s) % 12] * 0.8 - 0.25 : 0), all = w.reduce((p, q) => p + q, 0), x = sum - (all - sum) * 0.6 + (low % 12 === r && lowW ? 0.35 : 0) - (w[(r + t) % 12] ? 0 : 0.4); if (x > bs) { bs = x; best = { root: r, third: (r + t) % 12, fifth: (r + f) % 12, seventh: s >= 0 ? (r + s) % 12 : -1 }; } }
        chords.push({ from: a, c: w.some(Boolean) || !chords.length ? best! : chords[chords.length - 1].c }); } }
  }
  const chord = (tick: number) => { let lo = 0, hi = chords.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (chords[m].from <= tick + slack) lo = m; else hi = m - 1; } return chords[lo]?.c ?? { root: 0, third: 4, fifth: 7, seventh: -1 }; };
  return { song, tempo, bars, tune: new Set(findTune(song)), strong, chord, sec, end };
}

interface Stroke { t: number; tick: number; ns: Note[]; w: number; /** One of an even stream of quick notes. */ run: boolean; gap: number }

/** The best-weighted choice of strokes that leaves the hand its time: single quick pairs may stay, streams may not. */
function thin(list: Stroke[]): Set<Stroke> {
  const n = list.length, out = new Set<Stroke>(); if (n < 3) return new Set(list);
  const tie = 1e-3, prev: number[][] = [], score: Map<number, { s: number; h: number }>[] = [];
  const ok1 = (i: number, j: number) => { const g = Math.max(list[i].gap, list[j].gap) * 0.98; return list[j].t - list[i].t >= g * (list[i].run && list[j].run ? 0.92 : 0.5) - tie; };
  const ok2 = (h: number, j: number) => list[j].t - list[h].t >= Math.max(list[h].gap, list[j].gap) * 1.75 - tie;
  for (let j = 0; j < n; j++) {
    prev[j] = []; for (let i = j - 1, g = list[j].gap; i >= 0 && (i === j - 1 || list[j].t - list[i].t <= 2.6 * (g = Math.max(g, list[i].gap))) && j - i < 90; i--) prev[j].push(i);
    const m = new Map<number, { s: number; h: number }>(); m.set(-1, { s: list[j].w, h: -1 });
    for (const i of prev[j]) { if (!ok1(i, j)) continue; let best = -Infinity, bh = -1; for (const [h, v] of score[i]) if ((h < 0 || ok2(h, j)) && v.s > best) { best = v.s; bh = h; } if (best > -Infinity) m.set(i, { s: best + list[j].w, h: bh }); }
    // Starting afresh is only for the first few strokes. Where no choice leaves the time asked for, the best one so far goes on.
    if (j > 8) { m.delete(-1); if (!m.size) { let b = -Infinity, bi = j - 1, bh = -1; for (const i of prev[j]) for (const [h, v] of score[i]) if (v.s > b) { b = v.s; bi = i; bh = h; } m.set(bi, { s: b + list[j].w, h: bh }); } } score[j] = m;
  }
  let j = -1, i = -1, best = -Infinity; for (let k = n - 1; k >= Math.max(0, n - 12); k--) for (const [p, v] of score[k]) if (v.s > best) { best = v.s; j = k; i = p; }
  while (j >= 0) { out.add(list[j]); const h = i >= 0 ? score[j].get(i)!.h : -1; j = i; i = h; } return out;
}

const strokes = (notes: Note[], A: Study): Stroke[] => {
  const out: Stroke[] = []; for (const n of notes) { const t = A.tempo.toSec(n.start), l = out[out.length - 1]; if (l && t - l.t < 0.035) l.ns.push(n); else out.push({ t, tick: n.start, ns: [n], w: 0, run: false, gap: 0 }); }
  const d = (i: number) => (i >= 0 && i + 1 < out.length ? out[i + 1].t - out[i].t : 9);
  out.forEach((s, i) => { let k = 0; for (let a = i - 3; a < i + 3; a++) if (Math.abs(d(a) - Math.min(d(i), d(i - 1))) < 0.25 * Math.min(d(i), d(i - 1))) k++; s.run = k >= 4; }); return out;
};

/** The song at one ease, which may differ from bar to bar. */
export function arrange(A: Study, easeAt: (tick: number) => number): { song: Song; changes: Record<Change, number> } {
  const { song, tempo, tune } = A, changes: Record<Change, number> = { ornaments: 0, runs: 0, octaves: 0, chords: 0, leaps: 0, left: 0, rhythm: 0, hands: 0 };
  const copy = new Map<Note, Note>(), isTune = new Set<Note>(); let work: Note[] = [];
  for (const n of song.notes) { if (!n.hand) continue; const c = { ...n }; copy.set(n, c); work.push(c); if (tune.has(n)) isTune.add(c); }
  const lim = new Map<number, Limits>(), L = (tick: number) => { const e = Math.round(easeAt(tick) * 8) / 8; let l = lim.get(e); if (!l) lim.set(e, (l = limits(e))); return l; };
  const drop = new Set<Note>(), sec = (n: Note) => tempo.toSec(n.start);

  // 1. Ornaments: trills become their main note, grace notes go.
  for (const hand of ['R', 'L'] as Hand[]) {
    const s = strokes(work.filter(n => n.hand === hand), A);
    for (let i = 0; i < s.length; i++) {
      const e = easeAt(s[i].tick); if (e >= 7.6) continue;
      let k = i; const top = (x: Stroke) => Math.max(...x.ns.map(n => n.pitch)), a = top(s[i]);
      while (k + 1 < s.length && s[k + 1].t - s[k].t < 0.15 && s[k + 1].ns.length === 1 && Math.abs(top(s[k + 1]) - top(s[k])) <= 2 && top(s[k + 1]) !== top(s[k]) && (k === i || top(s[k + 1]) === top(s[k - 1]))) k++;
      if (k - i >= 4) { const main = s[i].ns.find(n => n.pitch === a)!, last = s[k].ns[0]; main.dur = Math.max(main.dur, last.start + last.dur - main.start); if (s.slice(i, k + 1).some(x => x.ns.some(n => isTune.has(n)))) isTune.add(main); for (let j = i + 1; j <= k; j++) for (const n of s[j].ns) { drop.add(n); isTune.delete(n); } changes.ornaments++; i = k; continue; }
      if (e < 6.6 && i + 1 < s.length && s[i].ns.length === 1 && s[i + 1].t - s[i].t < 0.09 && !s[i].run && (i + 2 >= s.length || s[i + 2].t - s[i + 1].t > 0.13)) { drop.add(s[i].ns[0]); if (isTune.delete(s[i].ns[0]) && !s[i + 1].ns.some(n => isTune.has(n))) isTune.add(s[i + 1].ns.reduce((p, q) => (q.pitch > p.pitch ? q : p))); changes.ornaments++; }
    }
  }
  work = work.filter(n => !drop.has(n));

  // 2. Below the middle levels the right hand has the tune and the left hand all that goes with it.
  {
    const all = strokes(work, A); let high = 0, until = -1, leftT = -9; const lt = all.map(s => (s.ns.some(n => n.hand === 'L') ? (leftT = s.t) : leftT));
    all.forEach((s, i) => {
      const e = easeAt(s.tick), x = s.ns.find(n => isTune.has(n)); if (x) { high = x.pitch; until = sec(x) + Math.max(0.4, tempo.toSec(x.start + x.dur) - sec(x)); } if (e >= 5.6) return;
      if (x && x.hand === 'L' && x.pitch >= 50) { x.hand = 'R'; changes.hands++; for (const n of s.ns) if (n !== x && n.hand === 'R' && n.pitch < x.pitch) n.hand = 'L'; }
      const alone = s.t - lt[i] > 0.55;
      for (const n of s.ns) {
        if (n === x || n.hand !== 'R') continue; if (x && n.pitch < x.pitch && x.hand === 'R') continue;
        // The right hand's own accompaniment, beside or above the tune.
        const under = s.t < until ? high : 76; let p = n.pitch; while (p > under - 3) p -= 12;
        if (alone && !x && p >= 43 && p <= 67) { n.pitch = p; n.hand = 'L'; changes.hands++; } else { drop.add(n); changes[x ? 'chords' : 'left']++; }
      }
    });
    work = work.filter(n => !drop.has(n));
  }

  // 3. The right hand: which strokes stay, and which keys of each.
  const right = strokes(work.filter(n => n.hand === 'R').sort(byTime), A);
  right.forEach((s, i) => {
    const x = s.ns.find(n => isTune.has(n)), top = Math.max(...s.ns.map(n => n.pitch)), b = i ? Math.max(...right[i - 1].ns.map(n => n.pitch)) : top, c = i + 1 < right.length ? Math.max(...right[i + 1].ns.map(n => n.pitch)) : top;
    s.gap = 1 / L(s.tick).rRate; const long = Math.max(...s.ns.map(n => tempo.toSec(n.start + n.dur))) - s.t, rest = i ? s.t - right[i - 1].t : 9;
    s.w = 0.4 + A.strong(s.tick) * (x && !s.run ? 0.45 : 1) + Math.min(1.5, long) * 1.4 + (x ? (s.run ? 1.6 : 2.6) : 0) + ((top - b) * (c - top) < 0 ? 0.5 : 0) + (rest > 0.6 ? 0.8 : 0) + (s.ns[0].vel - 70) / 100 - (i && top === b && !s.run ? 0.3 : 0);
  });
  const keepR = thin(right); for (const s of right) if (!keepR.has(s)) { changes.runs++; for (const n of s.ns) drop.add(n); }
  let kr = right.filter(s => keepR.has(s));
  // A key far from the tune, with no time to get there and back.
  kr = kr.filter((s, i) => {
    if (s.ns.some(n => isTune.has(n))) return true; const e = easeAt(s.tick); if (e >= 8.2) return true;
    const far = [kr[i - 1], kr[i + 1]].some(o => o && Math.abs(o.t - s.t) < (8.4 - e) * 0.12 + 0.06 && Math.min(...o.ns.map(a => Math.min(...s.ns.map(b => Math.abs(a.pitch - b.pitch))))) > 11); if (far) { for (const n of s.ns) drop.add(n); changes.leaps++; } return !far;
  });
  kr.forEach((s, i) => {
    const l = L(s.tick), e = easeAt(s.tick), room = Math.min(i ? s.t - kr[i - 1].t : 9, i + 1 < kr.length ? kr[i + 1].t - s.t : 9); if (e >= 8.9) return;
    const main = s.ns.find(n => isTune.has(n)) ?? s.ns.reduce((p, q) => (q.pitch > p.pitch ? q : p)), c = A.chord(s.tick); let keys = l.rKeys;
    if (e < 7) { if (room < 1.1 / l.rRate * 1.5) keys = Math.min(keys, e >= 6 ? 2 : 1); if (e < 5 && (room < 0.38 || A.strong(s.tick) < 2)) keys = 1; }
    const octave = s.ns.some(n => n !== main && Math.abs(n.pitch - main.pitch) === 12), big = s.ns.length >= 3;
    const worth = (n: Note) => { const pc = n.pitch % 12, d = main.pitch - n.pitch; if (d < 0 && e < 7) return -1; if (Math.abs(d) > l.rSpan) return -1; if (Math.abs(d) < 3 && e < 6.5) return -1; if (Math.abs(d) === 12) return e >= 6.4 && (big || octave) ? 2.6 : -1; return pc === c.third ? 3 : pc === c.seventh ? 2.3 : pc === c.root ? 1.6 : pc === c.fifth ? 1.2 : 0.6; };
    const others = s.ns.filter(n => n !== main).map(n => ({ n, v: worth(n) })).sort((a, b) => b.v - a.v), chosen = new Set<Note>([main]);
    for (const o of others) { const span = Math.max(...[...chosen, o.n].map(n => n.pitch)) - Math.min(...[...chosen, o.n].map(n => n.pitch)); if (o.v > 0 && chosen.size < keys && span <= Math.max(l.rSpan, 0) && ![...chosen].some(n => n.pitch === o.n.pitch)) chosen.add(o.n); else { drop.add(o.n); changes[Math.abs(o.n.pitch - main.pitch) === 12 ? 'octaves' : 'chords']++; } }
  });
  work = work.filter(n => !drop.has(n));

  // 4. The left hand: the bass and the changes of harmony come first.
  const heads = kr.map(s => s.t), withR = (t: number) => { let lo = 0, hi = heads.length; while (lo < hi) { const m = (lo + hi) >> 1; if (heads[m] < t - 0.035) lo = m + 1; else hi = m; } return { on: lo < heads.length && heads[lo] <= t + 0.035, before: lo ? t - heads[lo - 1] : 9, after: lo < heads.length ? heads[lo] - t : 9 }; };
  let left = strokes(work.filter(n => n.hand === 'L').sort(byTime), A), lastRoot = -1;
  // A beat where the hands divide the time differently.
  left = left.filter((s, i) => { const e = easeAt(s.tick); if (e >= 6.2 || A.strong(s.tick) >= 2.8 || s.ns.some(n => isTune.has(n))) return true; const r = withR(s.t); if (r.on) return true; const own = Math.min(i ? s.t - left[i - 1].t : 9, i + 1 < left.length ? left[i + 1].t - s.t : 9), between = r.before + r.after; if (r.before > 0.03 && between < 0.9 && Math.min(r.before, r.after) < 0.72 * Math.min(own, between) && Math.abs(r.before - r.after) > 0.12 * between || (e < 4 && between < 0.55)) { for (const n of s.ns) drop.add(n); changes.rhythm++; return false; } return true; });
  left.forEach((s, i) => {
    const c = A.chord(s.tick), low = Math.min(...s.ns.map(n => n.pitch)), nb = [left[i - 1], left[i + 1], left[i + 2]].filter(Boolean).map(x => Math.min(...x.ns.map(n => n.pitch))), long = Math.max(...s.ns.map(n => tempo.toSec(n.start + n.dur))) - s.t;
    s.gap = 1 / L(s.tick).lRate; s.w = 0.4 + A.strong(s.tick) + Math.min(1.5, long) * 0.8 + (nb.length && low < Math.min(...nb) - 2 ? 1.2 : 0) + (c.root !== lastRoot ? 1.2 : 0) + (withR(s.t).on ? 0.6 : 0) + (s.ns.some(n => isTune.has(n)) ? 2 : 0) + (i && s.t - left[i - 1].t > 1 ? 0.8 : 0) + (s.ns[0].vel - 70) / 100; lastRoot = c.root;
  });
  const keepL = thin(left); for (const s of left) if (!keepL.has(s)) { changes.left++; for (const n of s.ns) drop.add(n); }
  const kl = left.filter(s => keepL.has(s)); let ri = 0; const roof = (t: number) => { while (ri + 1 < kr.length && kr[ri + 1].t <= t + 0.035) ri++; const s = kr[ri]; return s && s.t <= t + 0.035 ? Math.min(...s.ns.filter(n => !drop.has(n)).map(n => n.pitch)) : 84; };
  let hand: { lo: number; hi: number; t: number } | null = null;
  for (const s of kl) {
    const l = L(s.tick), e = easeAt(s.tick), over = roof(s.t); if (e >= 8.9) { hand = { lo: Math.min(...s.ns.map(n => n.pitch)), hi: Math.max(...s.ns.map(n => n.pitch)), t: s.t }; continue; }
    const ns = [...s.ns].sort((a, b) => a.pitch - b.pitch), sung = ns.find(n => isTune.has(n)), bass = sung && l.lKeys < 2 ? sung : ns[0], c = A.chord(s.tick), chosen: Note[] = [bass];
    const worth = (n: Note) => { const pc = n.pitch % 12; if (n === sung) return 9; if (pc === bass.pitch % 12) return e >= 6.4 && ns.length < 3 ? 2 : 0.3; return pc === c.third ? 3 : pc === c.seventh ? 2.2 : pc === c.root ? 2 : pc === c.fifth ? 1.5 : 0.7; };
    for (const n of ns.filter(n => n !== bass).sort((a, b) => worth(b) - worth(a) || a.pitch - b.pitch)) {
      let p = n.pitch; if (n.pitch > bass.pitch && n !== sung) while (p - bass.pitch > l.lSpan && p - 12 > bass.pitch + 2) p -= 12;
      const wide = Math.abs(p - bass.pitch) > l.lSpan, muddy = e < 7 && bass.pitch < 45 && Math.abs(p - bass.pitch) < 5;
      if (chosen.length < l.lKeys && !wide && !muddy && !(e < 6.4 && worth(n) < 0.5) && !chosen.some(x => Math.abs(x.pitch - p) < (e < 6 ? 3 : 1))) { if (p !== n.pitch) changes.leaps++; n.pitch = p; chosen.push(n); } else { drop.add(n); changes[(n.pitch - bass.pitch) % 12 === 0 ? 'octaves' : 'chords']++; }
    }
    // Where the hand has no time to jump, the whole grip comes nearer by octaves. Lower levels stay round one place.
    let lo = Math.min(...chosen.map(n => n.pitch)), hi = Math.max(...chosen.map(n => n.pitch)), by = 0; const fixed = chosen.some(n => isTune.has(n)) && e >= 4;
    const fits = (d: number) => lo + d >= 29 && hi + d < over - (e < 6 ? 2 : 0);
    if (!fixed && e < 8.2) {
      const from = hand, home = e < 4.2 ? 1 : 0, far = (d: number) => { const a = lo + d, b = hi + d; let x = home * Math.max(0, 43 - a, b - 62) * 1.5; if (from) { const reach = 12 + l.leap * Math.min(1.5, s.t - from.t), need = Math.max(from.lo - a, b - from.hi, 0); x += Math.max(0, need - reach + (e < 4.2 ? 5 : 0)); } return x; };
      let best = far(0) + (fits(0) || !over ? 0 : 8); for (const d of [12, -12, 24, 36]) { if (!fits(d)) continue; const x = far(d) + Math.abs(d) * 0.12; if (x < best - 0.5) { best = x; by = d; } }
    }
    if (by) { for (const n of chosen) n.pitch += by; lo += by; hi += by; changes.leaps++; } hand = { lo, hi, t: s.t };
  }
  work = work.filter(n => !drop.has(n));

  // 5. What is left takes up the time of what went, and lets go before the hand has to move on.
  for (const h of ['R', 'L'] as Hand[]) {
    const before = strokes(song.notes.filter(n => n.hand === h), A), s = strokes(work.filter(n => n.hand === h).sort(byTime), A); let k = 0;
    s.forEach((x, i) => {
      const e = easeAt(x.tick); if (e >= 8.9) return; const next = s[i + 1]?.tick ?? Infinity, lo = Math.min(...x.ns.map(n => n.pitch)), nlo = s[i + 1] ? Math.min(...s[i + 1].ns.map(n => n.pitch)) : lo, nhi = s[i + 1] ? Math.max(...s[i + 1].ns.map(n => n.pitch)) : lo;
      while (k < before.length && before[k].t < x.t - 0.02) k++; const was = before[k + 1]; let end = x.tick;
      if (was && was.tick < next - 1) { let j = k + 1; end = Math.max(...x.ns.map(n => n.start + n.dur)); while (j < before.length && before[j].tick < next - 1) { const b = Math.max(...before[j].ns.map(n => n.start + n.dur)); if (before[j].tick <= end + song.ppq * 0.55) end = Math.max(end, b); else break; j++; } }
      for (const n of x.ns) {
        if (end > n.start + n.dur) n.dur = Math.min(end, n.start + song.ppq * 4 * 2, next) - n.start;
        // Holding one key while others are struck is a skill of its own.
        const grip = Math.max(nhi, n.pitch) - Math.min(nlo, n.pitch); if (n.start + n.dur > next && (e < 5.6 || grip > (h === 'R' ? 12 : 13))) n.dur = Math.max(1, next - n.start);
        if (work.length && n.dur < 1) n.dur = 1;
      }
    });
  }
  // The same key twice at once, or struck again while it is held.
  work.sort(byTime); const held = new Map<number, Note>(), out: Note[] = []; for (const n of work) { const b = held.get(n.pitch); if (b && b.start + b.dur > n.start) { if (n.start - b.start < song.ppq * 0.05) { if (isTune.has(n) && !isTune.has(b)) { out.splice(out.indexOf(b), 1); } else { b.dur = Math.max(b.dur, n.dur); continue; } } else b.dur = n.start - b.start; } held.set(n.pitch, n); out.push(n); }

  const touched = out.length !== song.notes.filter(n => n.hand).length || changes.leaps || changes.hands;
  const next: Song = { ...song, notes: [...out, ...song.notes.filter(n => !n.hand).map(n => ({ ...n }))].sort(byTime), parts: song.parts.map(p => ({ ...p })), pedals: song.pedals.map(p => ({ ...p })), feet: undefined };
  if (touched) for (const n of next.notes) if (n.hand && n.finger) { n.finger = 0; n.fingerSource = 'none'; }
  return { song: next, changes };
}

/** How much of the tune is still where it was (in any octave), and how alike the harmony is, bar by bar. */
export function likeness(A: Study, song: Song): { tune: number; beats: number; harmony: number } {
  const at = new Map<number, Set<number>>(), key = (t: number) => Math.round(t / 0.06), mine = song.notes.filter(n => n.hand); for (const n of mine) { const k = key(A.tempo.toSec(n.start)); (at.get(k) ?? at.set(k, new Set()).get(k)!).add(n.pitch % 12); }
  let hit = 0, on = 0, onAll = 0; for (const n of A.tune) { const k = key(A.sec.get(n)!), ok = [k - 1, k, k + 1].some(q => at.get(q)?.has(n.pitch % 12)); if (ok) hit++; if (A.strong(n.start) >= 1) { onAll++; if (ok) on++; } }
  const share = (list: Note[]) => { const v = A.bars.map(() => new Array(12).fill(0)); for (const n of list) { const b = barAt(A.bars, n.start); if (v[b.index]) v[b.index][n.pitch % 12] += Math.min(n.dur, b.end - n.start) + A.song.ppq * 0.25; } return v; };
  const a = share(A.song.notes.filter(n => n.hand)), b = share(mine); let sum = 0, w = 0; a.forEach((x, i) => { const y = b[i], dot = x.reduce((s, q, k) => s + Math.sqrt(q * y[k]), 0), nx = x.reduce((s, q) => s + q, 0), ny = y.reduce((s, q) => s + q, 0); if (nx) { w++; sum += ny ? dot / Math.sqrt(nx * ny) : 0; } });
  return { tune: A.tune.size ? hit / A.tune.size : 1, beats: onAll ? on / onAll : 1, harmony: w ? sum / w : 1 };
}

/** Arrangements of the whole song from hardest to easiest, and how hard each stretch of a few bars is in each. Made once, used for every level. */
export interface EasePlan { song: Song; speed: number; A: Study; steps: number[]; parts: { from: number; to: number }[]; levels: number[][] }
const RUNGS = [8.8, 8, 7.4, 6.8, 6.3, 5.8, 5.3, 4.8, 4.3, 3.8, 3.3, 2.8, 2.3, 1.8, 1.4, 1];
export function planEase(whole: Song, speed = 1): EasePlan { const w = planSteps(whole, speed); for (;;) { const r = w.next(); if (r.done) return r.value; } }
function* planSteps(whole: Song, speed: number): Generator<void, EasePlan> {
  const song = speed === 1 ? whole : { ...whole, tempos: whole.tempos.map(t => ({ ...t, bpm: t.bpm * speed })) }, A = study(song), parts: EasePlan['parts'] = [], sec = (b: Bar) => A.tempo.toSec(b.end) - A.tempo.toSec(b.start);
  // Stretches of four bars, or of about twelve seconds where bars are long or short.
  for (let i = 0; i < A.bars.length;) { let k = i, t = 0; while (k < A.bars.length && (k - i < 2 || t + sec(A.bars[k]) <= 13) && k - i < 8) t += sec(A.bars[k++]); parts.push({ from: A.bars[i].start, to: A.bars[k - 1].end }); i = k; }
 const levels = parts.map(() => [] as number[]);
  for (const e of RUNGS) { yield; const s = arrange(A, () => e).song; let k = 0; for (let i = 0; i < parts.length; i++) { const p = parts[i], ns: Note[] = []; while (k < s.notes.length && s.notes[k].start < p.to) { if (s.notes[k].hand && s.notes[k].start >= p.from) ns.push(s.notes[k]); k++; } levels[i].push(ns.length > 3 ? songLevel({ ...s, notes: ns }, p.from) : 1); } }
  return { song: whole, speed, A, steps: RUNGS, parts, levels };
}

/** One version for a level: every stretch is eased as little as it takes, so that easy bars stay as they were. */
export function easier(L: EasePlan, target: number): Easier {
  const { A, parts, steps, levels } = L, find = (tick: number) => { let a = 0, b = parts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (parts[m].from <= tick) a = m; else b = m - 1; } return a; };
  const make = (d: number) => {
    // Bars that are easy as they stand are hardly touched, only octaves go for a beginner. In all others the hands get no more than belongs to a level a little higher.
    const e = levels.map(l => { const i = l.findIndex((x, k) => x <= target + d && steps[k] <= (l[0] > target - 0.5 ? target + 1.8 : target > 4 ? 9 : target + 3)); return steps[i < 0 ? steps.length - 1 : i]; });
    // Neighbours stay alike: a storm next to a nursery rhyme is not one piece.
    for (let i = 1; i < e.length; i++) e[i] = Math.min(e[i], e[i - 1] + 2.5); for (let i = e.length - 2; i >= 0; i--) e[i] = Math.min(e[i], e[i + 1] + 2.5);
    const r = arrange(A, t => e[find(t)]); return { ...r, level: songLevel(r.song) };
  };
  let lo = -2.5, hi = 1.6, best = make(lo); for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2, r = make(m); if (r.level <= target + 0.3) { lo = m; best = r; } else hi = m; }
  const song: Song = { ...best.song, tempos: L.song.tempos.map(t => ({ ...t })) }; autoFinger(song); if (song.pedalSource === 'auto') autoPedal(song);
  const like = likeness(A, best.song); return { song, asked: target, level: best.level, speed: L.speed, changes: best.changes, whole: like.tune, tune: like.beats, harmony: like.harmony };
}

/** Which levels to make for a song: two or three clear steps down, none below 2, where little of a song is left. */
export function easierTargets(level: number): number[] { const n = Math.round(level); return n >= 9 ? [7, 5, 3] : n === 8 ? [6, 4, 2] : n === 7 ? [5, 3] : n === 6 ? [4, 2] : n === 5 ? [3, 2] : n === 4 ? [2] : []; }

/** Good enough to hand to somebody: it reached its level, and what is left is still the song. */
export const holdsUp = (r: Easier) => r.level < r.asked + 0.5 && r.tune >= 0.8 && r.harmony >= 0.68;

/**
 * The easier versions worth having, from hardest to easiest. Where the tune is too quick for a level, the version is made for a slower speed, as
 * arrangers do. One that would no longer sound like the song is left out. `pause` lets a screen breathe between the steps.
 */
export async function easierVersions(song: Song, opts: { level?: number; targets?: number[]; pause?: () => Promise<void>; each?: (r: Easier) => void } = {}): Promise<Easier[]> {
  const plans = new Map<number, EasePlan>(), out: Easier[] = [];
  for (const target of opts.targets ?? easierTargets(opts.level ?? songLevel(song))) { let spare: Easier | null = null; for (const speed of [1, 0.8, 0.65, 0.5]) {
    await opts.pause?.(); let p = plans.get(speed); if (!p) { const w = planSteps(song, speed); for (;;) { const r = w.next(); if (r.done) { p = r.value; break; } await opts.pause?.(); } plans.set(speed, p); }
    const r = easier(p, target); if (!holdsUp(r)) continue;
    // A beginner's version keeps the whole tune and goes slower. Further up, a run may lose the notes between its beats and stay quick.
    if (!spare || r.whole > spare.whole + 0.08) spare = r; if (r.whole >= (target <= 3 ? 0.88 : target === 4 ? 0.78 : 0.65)) break;
  } if (spare) { out.push(spare); opts.each?.(spare); } }
  return out;
}
