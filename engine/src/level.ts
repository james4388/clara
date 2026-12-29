/**
 * How hard a song is to play, from 1 to 9, worked out from its notes alone: how fast each hand has to move, how far it has to
 * travel, how much it holds at once, and how little the hands have in common. An estimate, to be corrected by whoever plays it.
 */
import type { Hand, Note, Song } from './types.ts';
import { TempoMap } from './time.ts';

export const FEATURES = ['speed', 'left', 'notes', 'travel', 'chords', 'apart', 'cross', 'black', 'long'] as const;
// Fitted to 16 known pieces and the easier lesson tunes, with levels given by judgement. Left out one at a time, the pieces come out
// 0.7 of a level off on average, and 85% within one level. The top of the scale rests on two estimates, not on real scores.
const WEIGHTS = [0.6, 0.1, 0.86, 0.05, 0.31, 0.05, 0.99, 1.29, 0.05], BASE = 0.22;

interface Hit { t: number; ns: Note[]; low: number; high: number }
function hits(song: Song, tempo: TempoMap, hand: Hand): Hit[] {
  const out: Hit[] = [];
  for (const n of song.notes) { if (n.hand !== hand) continue; const t = tempo.toSec(n.start), l = out[out.length - 1]; if (l && t - l.t < 0.035) { l.ns.push(n); l.low = Math.min(l.low, n.pitch); l.high = Math.max(l.high, n.pitch); } else out.push({ t, ns: [n], low: n.pitch, high: n.pitch }); }
  return out;
}
/** The value that a share of the piece stays below: hard passages count more than easy ones, but one odd bar does not decide. */
const at = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

export function levelFeatures(song: Song): number[] {
  const tempo = new TempoMap(song.tempos, song.ppq), R = hits(song, tempo, 'R'), L = hits(song, tempo, 'L'), mine = song.notes.filter(n => n.hand); if (!mine.length) return FEATURES.map(() => 0);
  const end = tempo.toSec(Math.max(...mine.map(n => n.start))) + 0.5, W = 3, rows: number[][] = [];
  for (let a = 0; a < Math.max(end - W * 0.5, 0.1); a += 1.5) {
    const len = Math.max(1.5, Math.min(W, end - a)), r = R.filter(h => h.t >= a && h.t < a + W), l = L.filter(h => h.t >= a && h.t < a + W); if (!r.length && !l.length) continue;
    const go = (h: Hit[]) => { let s = 0; for (let i = 1; i < h.length; i++) s += Math.max(0, Math.max(h[i].high - h[i - 1].high, h[i - 1].low - h[i].low, h[i].low - h[i - 1].low, h[i - 1].high - h[i].high) - 4); return Math.min(60, s) / len; };
    const big = (h: Hit[]) => h.reduce((s, x) => s + Math.min(4, x.ns.length - 1) * 0.6 + Math.max(0, x.high - x.low - 6) * 0.12, 0) / Math.max(1, h.length);
    const fast = Math.max(r.length, l.length) / len, slow = Math.min(r.length, l.length) / len, together = r.filter(x => l.some(y => Math.abs(y.t - x.t) < 0.03)).length;
    const alone = r.length + l.length - 2 * together, both = r.length && l.length ? alone / len : 0;
    // Threes against twos: strokes that fall between each other's, closer than either hand's own.
    let cross = 0; if (r.length > 3 && l.length > 3) { const own = Math.min(gap(r), gap(l)); cross = r.filter(x => l.some(y => { const d = Math.abs(y.t - x.t); return d > 0.035 && d < own * 0.72; })).length / r.length; }
    rows.push([Math.log2(1 + fast), Math.log2(1 + slow), Math.log2(1 + (r.concat(l)).reduce((s, x) => s + x.ns.length, 0) / len), Math.log2(1 + go(r) + go(l)), Math.log2(1 + big(r) + big(l)), Math.log2(1 + Math.min(both, 2 * slow)), cross]);
  }
  const col = (i: number) => rows.map(r => r[i]), mix = (i: number) => (at(col(i), 0.5) + at(col(i), 0.88)) / 2;
  return [...[0, 1, 2, 3, 4, 5, 6].map(mix), Math.min(0.6, mine.filter(n => [1, 3, 6, 8, 10].includes(n.pitch % 12)).length / mine.length), Math.log2(1 + Math.min(400, end) / 20)];
}
const gap = (h: Hit[]) => { const d = h.slice(1).map((x, i) => x.t - h[i].t).sort((a, b) => a - b); return d[d.length >> 1] ?? 1; };

/** The estimate, with a decimal for sorting. Round it to show it. */
export function songLevel(song: Song): number {
  const x = BASE + levelFeatures(song).reduce((s, f, i) => s + f * WEIGHTS[i], 0);
  // Below the middle the notes differ less than the levels do.
  return Math.max(1, Math.min(9, x < 4 ? 4 - (4 - x) * 1.4 : x));
}
