/**
 * Automatic fingering for one hand at a time.
 *
 * A second-order Viterbi search over groups of notes that start together. The cost
 * follows the published ergonomic rules of Parncutt et al. (1997): comfortable and
 * practical spans for each finger pair, hand position changes, weak fingers, thumb on
 * black keys and thumb passing. Chords and held notes are handled as sets of fingers.
 * Fingers that came with the file, or that the player set, are kept and the rest is
 * fitted around them.
 */
import { noteEnd } from './types.ts';
import type { Hand, Note, Song } from './types.ts';
import { TempoMap } from './time.ts';

/** [MinPrac, MinComf, MinRel, MaxRel, MaxComf, MaxPrac] semitones, right hand, low finger to high finger. */
const SPANS: Record<string, number[]> = {
  '12': [-5, -3, 1, 5, 8, 10], '13': [-4, -2, 3, 7, 10, 12], '14': [-3, -1, 5, 9, 12, 14], '15': [-1, 1, 7, 10, 13, 15],
  '23': [1, 1, 1, 2, 3, 5], '24': [1, 1, 3, 4, 5, 7], '25': [2, 2, 5, 6, 8, 10],
  '34': [1, 1, 1, 2, 2, 4], '35': [1, 1, 3, 4, 5, 7], '45': [1, 1, 1, 2, 3, 5],
};
const isBlack = (p: number) => ((1 << (p % 12)) & 0b010101001010) !== 0;

export const fingerWeights = {
  comfort: 0.32, relSmall: 0.65, relLarge: 0.6, prac: 20, change: 2.0, halfChange: 0.8, changeSize: 0.35, weak: 0.4, middleRing: 0.4, t345: 0.5,
  ringBlack: 0.4, thumbBlack: 6.5, fiveBlack: 2.5, pass: 0.4, passBlack: 12, same: 12, repeat: 0.4, chordScale: 1.5, hold: 8,
};
type W = typeof fingerWeights;

/** Cost of playing pitch p1 with finger f1 then p2 with f2 (right-hand orientation). */
function pairCost(p1: number, f1: number, p2: number, f2: number, legato: number, w: W): number {
  if (f1 === f2) {
    if (p1 === p2) return 0;
    // One finger moves to another key: a jump, cheap only when there is time.
    return (w.same + Math.min(6, Math.abs(p2 - p1) * 0.5)) * legato + 0.15;
  }
  if (p1 === p2) return w.repeat * legato;
  let d = p2 - p1, a = f1, b = f2;
  if (a > b) { d = -d; a = f2; b = f1; }
  const s = SPANS[a * 10 + b + ''];
  let c = 0;
  if (d < s[1]) c += (s[1] - d) * w.comfort; else if (d > s[4]) c += (d - s[4]) * w.comfort;
  if (d < s[2]) c += (s[2] - d) * (a === 1 ? w.relSmall : w.relSmall * 1.6);
  else if (d > s[3]) c += (d - s[3]) * (a === 1 ? w.relLarge : w.relLarge * 1.6);
  if (d < s[0] || d > s[5]) c += w.prac;
  if ((f1 === 3 && f2 === 4) || (f1 === 4 && f2 === 3)) c += w.middleRing * 0.35;
  // Thumb passing under, or a finger passing over the thumb.
  if (a === 1 && d < 0) {
    const lowBlack = isBlack(f1 === 1 ? p2 : p1), thumbBlack = isBlack(f1 === 1 ? p1 : p2);
    c += thumbBlack && !lowBlack ? w.passBlack : w.pass;
    if (b === 5) c += 4; else if (b === 2) c += 0.6;
  }
  return Math.min(c, 30) * legato;
}

/** Cost of one note on its own. */
function soloCost(p: number, f: number, w: W): number {
  let c = f === 4 || f === 5 ? w.weak * 0.5 : 0;
  if (isBlack(p)) { if (f === 1) c += w.thumbBlack; else if (f === 5) c += w.fiveBlack * 0.6; else if (f === 4) c += w.ringBlack * 0.3; }
  return c;
}

/** Cost of three notes in a row: hand position changes. */
function tripleCost(p0: number, f0: number, p1: number, f1: number, p2: number, f2: number, w: W): number {
  let c = 0;
  if (f0 !== f2) {
    let d = p2 - p0, a = f0, b = f2;
    if (a > b) { d = -d; a = f2; b = f0; }
    const s = SPANS[a * 10 + b + ''];
    const off = d < s[1] ? s[1] - d : d > s[4] ? d - s[4] : 0;
    if (off > 0) {
      const mono = (p1 - p0) * (p2 - p1) > 0;
      const full = f1 === 1 && mono && (d < s[0] || d > s[5]);
      c += (full ? w.change : w.halfChange) + Math.min(off, 12) * w.changeSize;
    }
  } else if (p0 !== p2) c += w.halfChange + Math.min(6, Math.abs(p2 - p0)) * w.changeSize;
  else if (f0 !== f2) c += 1;
  const set = [f0, f1, f2].sort().join('');
  if (set === '345') c += w.t345;
  return c;
}

interface Group { notes: Note[]; t: number; end: number; states: number[][]; own: number[] }

const COMBOS: number[][][] = (() => {
  const r: number[][][] = [[], [], [], [], [], []];
  for (let m = 1; m < 32; m++) { const s = [1, 2, 3, 4, 5].filter(f => m & (1 << (f - 1))); r[s.length].push(s); }
  return r;
})();

/** Finger choices for a chord, low to high in right-hand orientation. */
function chordStates(n: number): number[][] {
  if (n <= 5) return COMBOS[n];
  // More notes than fingers: thumb, then little finger, take two keys.
  const extra = n - 5;
  const s = [...Array(Math.min(extra, n - 5)).fill(1), 1, 2, 3, 4, 5];
  return [s.slice(s.length - n)];
}

/**
 * Assigns fingers to one hand. `pitch` is mirrored for the left hand so that both
 * hands share the right-hand rules (black and white keys mirror around D).
 */
function solveHand(notes: Note[], hand: Hand, toSec: (t: number) => number, overwrite: boolean, w: W): void {
  if (!notes.length) return;
  const flip = (p: number) => (hand === 'L' ? 124 - p : p); // D4 (62) maps to itself, keys keep their colour
  const groups: Group[] = [];
  for (const n of notes) {
    const t = toSec(n.start), end = toSec(noteEnd(n));
    const g = groups[groups.length - 1];
    if (g && t - g.t < 0.03 && !g.notes.some(x => x.pitch === n.pitch)) { g.notes.push(n); g.end = Math.max(g.end, end); }
    else groups.push({ notes: [n], t, end, states: [], own: [] });
  }
  const keep = (n: Note) => n.finger > 0 && !(overwrite ? n.fingerSource === 'auto' : false) && n.fingerSource !== 'auto';
  for (const g of groups) {
    g.notes.sort((a, b) => flip(a.pitch) - flip(b.pitch));
    const P = g.notes.map(n => flip(n.pitch));
    let states = chordStates(P.length);
    const fixed = g.notes.map(n => (keep(n) ? n.finger : 0));
    if (fixed.some(Boolean)) {
      const ok = states.filter(s => s.every((f, i) => !fixed[i] || fixed[i] === f));
      states = ok.length ? ok : [fixed.map((f, i) => f || states[0][i])];
    }
    const scored = states.map(s => {
      let c = 0;
      for (let i = 0; i < s.length; i++) {
        c += soloCost(P[i], s[i], w);
        if (i) c += s[i] === s[i - 1] ? 2 : pairCost(P[i - 1], s[i - 1], P[i], s[i], 1, w) * w.chordScale;
        // Fingers in a chord do not cross.
        if (i && P.length > 1 && s[i] < s[i - 1]) c += 20;
      }
      // Method-book triads and sevenths end on the little finger once they span a fifth.
      if (s.length > 2 && s.length < 5 && P[P.length - 1] - P[0] >= 7 && s[s.length - 1] === 4) c += 2;
      if (s.length > 2) c += pairCost(P[0], s[0], P[P.length - 1], s[s.length - 1], 0.6, w);
      return { s, c };
    }).sort((a, b) => a.c - b.c).slice(0, 10);
    g.states = scored.map(x => x.s);
    g.own = scored.map(x => x.c);
  }

  const soft = { ...w, same: w.same * 0.15 };
  // Step cost between two groups: best-matching neighbours of each new note.
  const step = (a: Group, sa: number[], b: Group, sb: number[]): number => {
    const gap = b.t - a.end;
    const legato = gap > 0.6 ? 0.15 : gap > 0.25 ? 0.5 : 1;
    let c = 0;
    const na = a.notes.length, nb = b.notes.length;
    // Moving a whole chord lifts the hand, so a finger may take another key.
    const cw = na > 1 && nb > 1 ? soft : w;
    for (let j = 0; j < nb; j++) {
      const pb = flip(b.notes[j].pitch);
      let best = Infinity, sum = 0;
      for (let i = 0; i < na; i++) {
        const pa = flip(a.notes[i].pitch);
        const x = pairCost(pa, sa[i], pb, sb[j], legato, cw);
        sum += x; if (x < best) best = x;
        // A key still held keeps its finger: nobody else may use it.
        if (sa[i] === sb[j] && pa !== pb && toSec(noteEnd(a.notes[i])) > b.t + 0.08) c += w.hold;
      }
      c += na === 1 ? best : best * 0.4 + (sum / na) * 0.6;
    }
    return c / Math.sqrt(nb);
  };

  const N = groups.length;
  let cost: number[][] = []; // cost[i][j]: groups k-1 in state i, k in state j
  const back: Int8Array[] = [];
  let single = groups[0].own.slice();
  if (N === 1) { apply(groups[0], groups[0].states[argmin(single)]); return; }
  {
    const A = groups[0], B = groups[1];
    cost = A.states.map((sa, i) => B.states.map((sb, j) => single[i] + B.own[j] + step(A, sa, B, sb)));
  }
  for (let k = 2; k < N; k++) {
    const O = groups[k - 2], A = groups[k - 1], B = groups[k];
    const nO = O.states.length, nA = A.states.length, nB = B.states.length;
    const next: number[][] = A.states.map(() => new Array(nB).fill(Infinity));
    const bk = new Int8Array(nA * nB);
    // Position changes are judged on the outer notes of each group.
    const trip = O.notes.length + A.notes.length + B.notes.length <= 6 && B.t - O.end < 0.8;
    const pO = flip(O.notes[O.notes.length - 1].pitch), pA = flip(A.notes[A.notes.length - 1].pitch), pB = flip(B.notes[B.notes.length - 1].pitch);
    for (let i = 0; i < nA; i++) for (let j = 0; j < nB; j++) {
      const sa = A.states[i], sb = B.states[j];
      const s = step(A, sa, B, sb) + B.own[j];
      const fA = sa[sa.length - 1], fB = sb[sb.length - 1];
      let best = Infinity, bo = 0;
      for (let o = 0; o < nO; o++) {
        const so = O.states[o];
        const c = cost[o][i] + (trip ? tripleCost(pO, so[so.length - 1], pA, fA, pB, fB, w) : 0);
        if (c < best) { best = c; bo = o; }
      }
      next[i][j] = best + s;
      bk[i * nB + j] = bo;
    }
    cost = next;
    back.push(bk);
  }
  let bi = 0, bj = 0;
  cost.forEach((row, i) => row.forEach((c, j) => { if (c < cost[bi][bj]) { bi = i; bj = j; } }));
  for (let k = N - 1; k >= 1; k--) {
    apply(groups[k], groups[k].states[bj]);
    const o = k >= 2 ? back[k - 2][bi * groups[k].states.length + bj] : 0;
    if (k === 1) { apply(groups[0], groups[0].states[bi]); break; }
    bj = bi; bi = o;
  }

  function argmin(a: number[]) { return a.reduce((m, v, i) => (v < a[m] ? i : m), 0); }
  function apply(g: Group, s: number[]) {
    g.notes.forEach((n, i) => { if (!keep(n)) { n.finger = s[i]; n.fingerSource = 'auto'; } });
  }
}

export interface FingerOptions {
  /** Only refit notes that start in this tick range. */
  from?: number;
  to?: number;
  hands?: Hand[];
}

/** Fills in fingers for every hand note that has none from the file or the player. */
export function autoFinger(song: Song, opts: FingerOptions = {}, w: W = fingerWeights): void {
  const tempo = new TempoMap(song.tempos, song.ppq);
  const toSec = (t: number) => tempo.toSec(t);
  for (const h of opts.hands ?? (['R', 'L'] as Hand[])) {
    const list = song.notes.filter(n => n.hand === h && n.start >= (opts.from ?? 0) && n.start < (opts.to ?? Infinity));
    solveHand(list, h, toSec, true, w);
  }
}

/** Drops automatic fingers, keeping those from the file or the player. */
export function clearAutoFingers(song: Song): void {
  for (const n of song.notes) if (n.fingerSource === 'auto') { n.finger = 0; n.fingerSource = 'none'; }
}
