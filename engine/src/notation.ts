/**
 * Turns timed notes into sheet music: bars, two staves, voices, note values, ties,
 * triplets, clefs. Output is plain data; the app draws it with any engraving library.
 */
import type { Hand, Note, Song } from './types.ts';
import { buildBars } from './time.ts';
import type { Bar } from './time.ts';
import { keyAt, songKeys, spell } from './theory.ts';
import type { Spelling } from './theory.ts';

export type Value = 'w' | 'h' | 'q' | '8' | '16' | '32';
export interface ScorePitch extends Spelling { id: number; pitch: number; tieIn: boolean; tieOut: boolean; finger: number }
export interface ScoreItem {
  start: number;
  dur: number;
  value: Value;
  dots: number;
  /** Non-zero: this item belongs to a triplet group with this number, unique in the bar. */
  tuplet: number;
  /** Empty for a rest. */
  pitches: ScorePitch[];
}
export interface ScoreStaff { clef: 'treble' | 'bass'; voices: ScoreItem[][] }
export interface ScoreBar { /** Time signature to print here, or null when nothing changes or the bar is only a pickup. */ meter: { num: number; den: number } | null; bar: Bar; fifths: number; minor: boolean; right: ScoreStaff; left: ScoreStaff }
export interface Score { bars: ScoreBar[]; ppq: number }

interface QNote { n: Note; s: number; e: number }

/** Picks a grid for each beat: halves, quarters, eighths of a beat, or thirds and sixths. */
class Grid {
  private readonly map = new Map<number, number>();
  private readonly bars: Bar[];
  private readonly ppq: number;
  constructor(notes: Note[], bars: Bar[], ppq: number) {
    this.bars = bars;
    this.ppq = ppq;
    const on = new Map<number, number[]>();
    for (const n of notes) { const b = this.cell(n.start); (on.get(b.at) ?? on.set(b.at, []).get(b.at)!).push(n.start - b.at); }
    for (const [at, list] of on) {
      const len = this.cell(at).len;
      let best = 1, bs = Infinity;
      for (const [d, pen] of [[1, 0], [2, 0.03], [4, 0.08], [3, 0.1], [6, 0.2], [8, 0.22]] as const) {
        const g = len / d;
        let err = 0;
        for (const x of list) { const q = Math.abs(x - Math.round(x / g) * g) / len; err += q * q * 60 + q; }
        const s = err / list.length + pen * 0.35;
        if (s < bs - 1e-9) { bs = s; best = d; }
      }
      this.map.set(at, best);
    }
  }
  /** The quarter-note cell (eighth in 3/8, 6/8 ...) that holds a tick. */
  cell(t: number): { at: number; len: number } {
    let lo = 0, hi = this.bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.bars[m].start <= t) lo = m; else hi = m - 1; }
    const b = this.bars[lo];
    const len = b.den >= 8 ? (this.ppq * 4) / b.den : this.ppq;
    return { at: b.start + Math.floor((t - b.start) / len + 1e-6) * len, len };
  }
  isTriplet(at: number) { return (this.map.get(at) ?? 1) % 3 === 0; }
  snap(t: number): number {
    const c = this.cell(t);
    const d = this.map.get(c.at) ?? this.map.get(c.at - c.len) ?? 1;
    const g = c.len / (d < 4 && d !== 3 ? 4 : d);
    return c.at + Math.round((t - c.at) / g) * g;
  }
  snapOn(t: number): number {
    const c = this.cell(t);
    const g = c.len / (this.map.get(c.at) ?? 1);
    return c.at + Math.round((t - c.at) / g) * g;
  }
}

const VALUES: [number, Value, number][] = [[4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.375, '16', 1], [0.25, '16', 0], [0.125, '32', 0]];
const TRIPLETS: [number, Value][] = [[2 / 3, 'q'], [1 / 3, '8'], [1 / 6, '16'], [1 / 12, '32']];

export function buildScore(song: Song): Score {
  const ppq = song.ppq;
  const bars = buildBars(song.meters, ppq, song.endTick);
  const keys = songKeys(song);
  // Each hand has its own grid, so three against two prints as it should.
  const grids = { R: new Grid(song.notes.filter(n => n.hand === 'R'), bars, ppq), L: new Grid(song.notes.filter(n => n.hand === 'L'), bars, ppq) };
  const staves = { R: layHand(song, 'R', grids.R, ppq), L: layHand(song, 'L', grids.L, ppq) };
  const meters = printedMeters(bars);
  const clef: Record<Hand, 'treble' | 'bass'> = { R: 'treble', L: 'bass' };
  const out = bars.map((bar, bi) => {
    const k = keyAt(keys, bar.start);
    const make = (h: Hand): ScoreStaff => {
      const here = staves[h].map(v => v.filter(q => q[0].s < bar.end && q[0].e > bar.start));
      const pitches = here.flat(2).filter(q => q.s >= bar.start).map(q => q.n.pitch);
      if (pitches.length) {
        const mean = pitches.reduce((a, b) => a + b, 0) / pitches.length;
        // A little stickiness, so the clef does not flicker around middle C.
        if (clef[h] === 'treble' ? mean < 54 : mean > 66) clef[h] = clef[h] === 'treble' ? 'bass' : 'treble';
        else if (h === 'R' && clef.R === 'bass' && mean > 59) clef.R = 'treble';
        else if (h === 'L' && clef.L === 'treble' && mean < 61) clef.L = 'bass';
      }
      const voices = here.filter(v => v.length).map(v => fillVoice(v, bar, k.fifths, k.minor, grids[h], ppq));
      return { clef: clef[h], voices: voices.length ? voices : [fillVoice([], bar, k.fifths, k.minor, grids[h], ppq)] };
    };
    return { meter: meters[bi], bar, fifths: k.fifths, minor: k.minor, right: make('R'), left: make('L') };
  });
  return { bars: out, ppq };
}

/** Short stray bars (pickups, repeat joins) keep the signature around them. */
function printedMeters(bars: Bar[]): ({ num: number; den: number } | null)[] {
  const name = (b: Bar) => b.num + '/' + b.den, len = (b: Bar) => b.num / b.den;
  const count = new Map<string, number>();
  for (const b of bars) count.set(name(b), (count.get(name(b)) ?? 0) + 1);
  let now = '';
  return bars.map((b, i) => {
    let show = b;
    const main = bars.slice(i, i + 4).concat(bars.slice(Math.max(0, i - 3), i)).reduce((a, x) => ((count.get(name(x)) ?? 0) > (count.get(name(a)) ?? 0) ? x : a), b);
    let run = 0;
    for (let j = i; j < bars.length && name(bars[j]) === name(b); j++) run++;
    for (let j = i - 1; j >= 0 && name(bars[j]) === name(b); j--) run++;
    if (run < 3 && len(b) < len(main)) show = main;
    if (name(show) === now) return null;
    now = name(show);
    return { num: show.num, den: show.den };
  });
}

/** Snaps one hand to the grid and sorts its chords into at most two voices. */
function layHand(song: Song, hand: Hand, grid: Grid, ppq: number): QNote[][][] {
  const qs: QNote[] = song.notes.filter(n => n.hand === hand).map(n => {
    const s = grid.snapOn(n.start);
    return { n, s, e: Math.max(grid.snap(n.start + n.dur), s) };
  });
  const starts = [...new Set(qs.map(q => q.s))].sort((a, b) => a - b);
  const next = new Map(starts.map((s, i) => [s, starts[i + 1] ?? Infinity]));
  const groups = new Map<number, QNote[]>();
  for (const q of qs) {
    const nx = next.get(q.s)!;
    const ioi = nx - q.s;
    // Players release early; print the note up to the next one when the gap is small.
    if (q.e < nx && nx !== Infinity) {
      const gap = nx - (q.n.start + q.n.dur);
      if (gap <= Math.max(ppq / 8, Math.min(ioi * 0.5, ppq * 0.6)) || q.e <= q.s) q.e = nx;
    } else if (q.e > nx && q.n.start + q.n.dur - nx < ppq / 6) q.e = nx;
    if (q.e <= q.s) q.e = q.s + Math.min(ppq / 2, ioi);
    (groups.get(q.s) ?? groups.set(q.s, []).get(q.s)!).push(q);
  }
  const v1: QNote[][] = [], v2: QNote[][] = [];
  const endOf = (v: QNote[][]) => (v.length ? v[v.length - 1][0].e : -Infinity);
  const cut = (v: QNote[][], at: number) => { for (const q of v[v.length - 1] ?? []) if (q.e > at) q.e = at; };
  for (const s of starts) {
    const g = groups.get(s)!.sort((a, b) => a.n.pitch - b.n.pitch).filter((q, i, l) => !i || q.n.pitch !== l[i - 1].n.pitch);
    const ends = [...new Set(g.map(q => q.e))].sort((a, b) => a - b);
    let hi: QNote[], lo: QNote[] = [];
    if (ends.length === 1) hi = g;
    else {
      // Split by length, keeping each voice one pitch region where that is possible.
      const mid = (ends[0] + ends[ends.length - 1]) / 2;
      const long = g.filter(q => q.e > mid), short = g.filter(q => q.e <= mid);
      const mean = (l: QNote[]) => l.reduce((a, q) => a + q.n.pitch, 0) / l.length;
      [hi, lo] = mean(long) > mean(short) ? [long, short] : [short, long];
      for (const v of [hi, lo]) { const e = Math.max(...v.map(q => q.e)); v.forEach(q => { q.e = e; }); }
    }
    if (lo.length) {
      if (endOf(v1) > s) cut(v1, s);
      if (endOf(v2) > s) cut(v2, s);
      v1.push(hi); v2.push(lo);
    } else {
      const f1 = endOf(v1) <= s, f2 = endOf(v2) <= s;
      const lastHi = v1.length ? Math.max(...v1[v1.length - 1].map(q => q.n.pitch)) : 0;
      if (f1) v1.push(hi);
      else if (f2) {
        if (hi[0].n.pitch > lastHi && v1.length && v1[v1.length - 1][0].s < s && endOf(v2) <= v1[v1.length - 1][0].s) {
          // The held note is the lower one: hand it to the second voice.
          v2.push(v1.pop()!); v1.push(hi);
        } else v2.push(hi);
      } else { cut(v1, s); v1.push(hi); }
    }
  }
  return [v1, v2];
}

/** Fills one bar of one voice with notes, rests and ties. */
function fillVoice(groups: QNote[][], bar: Bar, fifths: number, minor: boolean, grid: Grid, ppq: number): ScoreItem[] {
  const items: ScoreItem[] = [];
  let pos = bar.start, tuplet = 0;
  const eps = ppq / 100;
  const unit = bar.den >= 8 ? (ppq * 4) / bar.den : ppq;
  const compound = bar.den >= 8;

  const put = (from: number, to: number, g: QNote[] | null) => {
    let p = from;
    while (to - p > eps) {
      const c = grid.cell(p);
      const cellEnd = c.at + c.len;
      const inCell = p - c.at;
      let dur = 0, value: Value = '32', dots = 0, tup = 0;
      const wholeCell = inCell < eps && to >= cellEnd - eps;
      if (grid.isTriplet(c.at) && !wholeCell) {
        const room3 = Math.min(to, cellEnd) - p;
        for (const [f, v] of TRIPLETS) if (f * c.len <= room3 + eps) { dur = f * c.len; value = v; break; }
        if (c.len < ppq && value !== '32') value = ({ q: '8', '8': '16', '16': '32' } as Record<string, Value>)[value] ?? value;
        tup = c.at + 1;
        if (!dur) dur = room3;
      } else {
        const fromBar = p - bar.start;
        const max = Math.min(to, bar.end) - p;
        const onCell = inCell < eps;
        let limit: number;
        if (!onCell) {
          // Off the beat: up to the beat, or an eighth-quarter-eighth syncopation.
          limit = cellEnd - p;
          if (!compound && Math.abs(inCell - c.len / 2) < eps && max >= c.len - eps && Math.abs(max - c.len) < eps) limit = c.len;
        } else if (compound) {
          const k = Math.round(fromBar / unit) % 3;
          limit = k === 0 ? max : (3 - k) * unit;
        } else {
          const beatNo = Math.round(fromBar / unit);
          limit = bar.num === 4 && beatNo % 2 === 1 ? (beatNo === 1 && Math.abs(max - 2 * unit) < eps && g ? 2 * unit : unit) : bar.num === 4 && beatNo === 2 ? 2 * unit : max;
          if (!g && bar.num === 3) limit = unit;
        }
        limit = Math.min(limit, max);
        for (const [q, v, d] of VALUES) {
          if (q * ppq > limit + eps) continue;
          if (d && !g && !(compound && onCell)) continue;
          dur = q * ppq; value = v; dots = d;
          break;
        }
        if (!dur) dur = to - p;
      }
      const end = p + dur;
      items.push({
        start: p, dur, value, dots, tuplet: tup,
        pitches: g ? g.map(q => ({ ...spell(q.n.pitch, fifths, minor), id: q.n.id, pitch: q.n.pitch, tieIn: p > q.s + eps, tieOut: end < q.e - eps, finger: q.n.finger })) : [],
      });
      p = end;
    }
    pos = to;
  };
  for (const g of groups) {
    const s = Math.max(g[0].s, bar.start), e = Math.min(g[0].e, bar.end);
    if (s - pos > eps) put(pos, s, null);
    if (e - s > eps) put(Math.max(s, pos), e, g);
  }
  if (bar.end - pos > eps) {
    if (!groups.length) items.push({ start: bar.start, dur: bar.end - bar.start, value: 'w', dots: 0, tuplet: 0, pitches: [] });
    else put(pos, bar.end, null);
  }
  // Number the triplet groups 1, 2, 3 ...
  const ids = new Map<number, number>();
  for (const i of items) if (i.tuplet) { if (!ids.has(i.tuplet)) ids.set(i.tuplet, ++tuplet); i.tuplet = ids.get(i.tuplet)!; }
  return items;
}
