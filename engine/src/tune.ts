/**
 * Finds the tune: the one line a listener would sing along to. A search over everything that starts together follows a
 * singable line through the piece and weighs height, loudness, length and leaps, so that the tune may lie in either hand,
 * under an accompaniment, or rest while the accompaniment goes on.
 */
import type { Note, Song } from './types.ts';
import { TempoMap } from './time.ts';

/** For a played song, whose tune is louder than the rest, and for a written one, where every note is as loud as the next. Fitted to 40 pop songs whose sung line is known. */
export const tuneWeights = {
  played: { below: 0.33, loud: 1.57, short: 0.25, low: 0.36, leap: 0.18, wide: 8.4, skip: 2.4, under: 0.01, held: 0.18, far: 1.1, left: 0, round: 0.6 },
  written: { below: 1.8, loud: 0.24, short: 0.55, low: 2, leap: 0.03, wide: 0.4, skip: 0.83, under: 0.16, held: 0.8, far: 0.3, left: 0.3, round: 0.8 },
};
type W = typeof tuneWeights.played;

/** Was this played by somebody, or written with a few fixed loudnesses? */
function expressive(song: Song): boolean { const c = new Map<number, number>(); let n = 0; for (const x of song.notes) if (x.hand) { c.set(x.vel, (c.get(x.vel) ?? 0) + 1); n++; } return c.size > 24 && Math.max(...c.values()) < n * 0.25; }

interface Group { t: number; notes: Note[]; /** Highest first. */ end: number[] }
interface Path { note: Note | null; t: number; end: number; cost: number; prev: Path | null }

/** An even stream of broken chords that goes round a longer note: the stream is not the tune, and that note may well be. */
function figures(groups: Group[]): { round: Set<Note>; core: Set<Note>; lone: Set<Note> } {
  const round = new Set<Note>(), core = new Set<Note>(), lone = new Set<Note>(), held: { n: Note; t: number; to: number; seen: number }[] = [];
  const even = groups.map((g, i) => {
    const own = i + 1 < groups.length ? groups[i + 1].t - g.t : g.t - groups[Math.max(0, i - 1)].t, steps: number[] = []; let same = 0, n = 0;
    for (let k = Math.max(0, i - 4); k < Math.min(groups.length - 1, i + 4); k++) { n++; const d = groups[k + 1].t - groups[k].t; if (Math.abs(d - own) < own * 0.22) same++; steps.push(Math.min(...groups[k].notes.map(a => Math.min(...groups[k + 1].notes.map(b => Math.abs(a.pitch - b.pitch)))))); }
    return n > 4 && same >= n - 1 && steps.filter(x => x >= 3).length >= n * 0.6;
  });
  groups.forEach((g, i) => {
    for (let k = held.length - 1; k >= 0; k--) if (held[k].to <= g.t + 0.05) held.splice(k, 1);
    g.notes.forEach((n, j) => { if (n.pitch >= 52 && g.end[j] - g.t > 0.45) held.push({ n, t: g.t, to: g.end[j], seen: 0 }); });
    if (even[i]) g.notes.forEach((n, j) => { const d = g.end[j] - g.t; for (const h of held) if (h.n !== n && Math.abs(h.n.pitch - n.pitch) <= 17 && h.to - h.t > d * 2.4) { round.add(n); if (++h.seen >= 3) core.add(h.n); } });
  });
  // One key struck again and again between the notes of a moving line, as in La Campanella, looked for in each hand by itself.
  for (const hand of ['R', 'L']) {
    const line: { t: number; n: Note[] }[] = []; for (const g of groups) { const n = g.notes.filter(x => x.hand === hand); if (n.length) line.push({ t: g.t, n }); }
    const at = (i: number) => (i >= 0 && i < line.length && (line[i].n.length === 1 || (line[i].n.length === 2 && line[i].n[0].pitch - line[i].n[1].pitch === 12)) ? line[i].n[0].pitch : -1), quick = (i: number) => i > 0 && i < line.length && line[i].t - line[i - 1].t < 0.36;
    for (let i = 0; i < line.length; i++) {
      const p = at(i); if (p < 0 || !quick(i) || !quick(i + 1)) continue; let same = 0, moves = 0; const other = [-5, -3, -1, 1, 3, 5].map(d => at(i + d)).filter(x => x >= 0);
      for (const d of [-6, -4, -2, 2, 4, 6]) { const x = at(i + d); if (x >= 0 && (x - p) % 12 === 0) same++; } for (let k = 1; k < other.length; k++) if (other[k] !== other[k - 1]) moves++;
      const side = Math.sign(p - other[0]); if (same < 3 || moves < 2 || other.length < 3 || other.some(x => (p - x) * side < 4)) continue;
      for (const n of line[i].n) lone.add(n); for (const d of [-1, 1]) for (const n of line[i + d].n) core.add(n);
    }
  }
  for (const n of core) if (!lone.has(n)) round.delete(n); for (const n of lone) { core.delete(n); round.add(n); }
  return { round, core, lone };
}

/** The notes of the tune, one at a time, in order. Backing music is left out. */
export function findTune(song: Song, w: W = expressive(song) ? tuneWeights.played : tuneWeights.written): Note[] {
  const tempo = new TempoMap(song.tempos, song.ppq), groups: Group[] = [];
  for (const n of song.notes) {
    if (!n.hand) continue;
    const t = tempo.toSec(n.start), g = groups[groups.length - 1];
    if (g && t - g.t < 0.045) g.notes.push(n); else groups.push({ t, notes: [n], end: [] });
  }
  if (!groups.length) return [];
  for (const g of groups) { g.notes.sort((a, b) => b.pitch - a.pitch); g.end = g.notes.map(n => tempo.toSec(n.start + n.dur)); }
  // How loud, how high and how close together notes are around each moment.
  const mean = (i: number) => { let v = 0, c = 0; for (let k = Math.max(0, i - 8); k < Math.min(groups.length, i + 9); k++) for (const n of groups[k].notes) { v += n.vel; c++; } return v / c; };
  const { round, core, lone } = figures(groups);
  let paths: Path[] = [{ note: null, t: groups[0].t, end: 0, cost: 0, prev: null }];
  groups.forEach((g, i) => {
    const loud = mean(i), top = g.notes[0], next: Path[] = [];
    for (const p of paths) {
      // The tune rests or holds here, and what starts now is something else.
      const quiet = p.note ? Math.max(0, p.note.pitch - top.pitch) : 0, ringing = p.note && p.end > g.t + 0.05;
      const passes = Math.max(0, w.skip + (top.vel - loud) / 25 * w.loud + Math.min(0.5, g.end[0] - g.t) * w.short - quiet * w.under) * (g.notes.every(n => lone.has(n)) ? 0 : g.notes.every(n => round.has(n)) ? 0.25 : 1) * (ringing && p.note!.pitch > top.pitch ? w.held : 1);
      next.push({ ...p, cost: p.cost + passes + (p.note && g.t - p.end > 1.5 ? 0.05 : 0), prev: p.prev });
      for (let j = 0; j < Math.min(g.notes.length, 6); j++) {
        const n = g.notes[j], leap = p.note && g.t - p.end < 2.5 ? Math.abs(n.pitch - p.note.pitch) : 4;
        const c = Math.min(2.2, (top.pitch - n.pitch) / 7 * w.below + (j ? 0.3 : 0)) + (loud - n.vel) / 25 * w.loud - Math.min(0.8, g.end[j] - g.t) * w.short + (lone.has(n) ? 3 : round.has(n) ? w.round : core.has(n) ? -w.round : 0) + (n.hand === 'L' ? w.left : 0) + (n.pitch < 55 ? (55 - n.pitch) / 12 * w.low : 0)
          + Math.min(w.wide * 3, Math.max(0, leap - 2) * w.leap + (leap > 12 ? w.wide : 0)) + (ringing && p.note!.pitch - n.pitch > 4 ? w.far : 0);
        next.push({ note: n, t: g.t, end: g.end[j], cost: p.cost + c, prev: p });
      }
    }
    // One best way to each last note is enough.
    next.sort((a, b) => a.cost - b.cost); const seen = new Set<Note | null>(); paths = [];
    for (const p of next) if (!seen.has(p.note)) { seen.add(p.note); paths.push(p); if (paths.length >= 14) break; }
  });
  const out: Note[] = []; for (let p: Path | null = paths[0]; p; p = p.prev) if (p.note && p.note !== out[out.length - 1]) out.push(p.note);
  out.reverse();
  // A few notes of the left hand while the right hand rests are its accompaniment, not the tune, unless they go on as a line.
  const line = new Set<Note>(); for (let i = 0; i < out.length;) { let k = i; while (k < out.length && out[k].hand === out[i].hand) k++; if (out[i].hand !== 'L' || k - i >= 6 || k - i === out.length) for (let j = i; j < k; j++) line.add(out[j]); i = k; }
  return out.filter(n => line.has(n));
}
