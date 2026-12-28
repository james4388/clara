/**
 * Decides which hand plays each note.
 *
 * 1. Use what the file says: hand bits, track names, or two piano tracks.
 * 2. Otherwise split by a beam search that follows both hands through the piece
 *    and prices how far each would have to stretch and jump.
 */
import { noteEnd } from './types.ts';
import type { Hand, Note, Part, PartRole, Song } from './types.ts';
import { TempoMap } from './time.ts';

const RIGHT = /\b(right|rh|r\.?h\.?|treble|upper|up|droite|rechts?|derecha|destra|main droite)\b|右手/i;
const LEFT = /\b(left|lh|l\.?h\.?|bass clef|lower|down|gauche|links?|izquierda|sinistra|main gauche)\b|左手/i;

export function nameHand(name: string): Hand | null {
  const r = RIGHT.test(name), l = LEFT.test(name);
  return r === l ? null : r ? 'R' : 'L';
}

const isPiano = (p: Part) => !p.drums && p.program <= 7;

/** Picks a role for every part. */
export function guessRoles(parts: Part[], guide = { r: 0, l: 0 }): PartRole[] {
  const roles: PartRole[] = parts.map(() => 'backing');
  const pitched = parts.filter(p => !p.drums);
  if (!pitched.length) return roles;
  const set = (p: Part, r: PartRole) => { roles[p.index] = r; };

  const named = pitched.map(p => ({ p, h: nameHand(p.name) })).filter(x => x.h);
  if (named.some(x => x.h === 'R') && named.some(x => x.h === 'L')) {
    for (const { p, h } of named) set(p, h!);
    return roles;
  }
  if (guide.r && guide.l && guide.r !== guide.l) {
    const r = pitched.filter(p => p.channel === guide.r - 1), l = pitched.filter(p => p.channel === guide.l - 1);
    if (r.length && l.length) { r.forEach(p => set(p, 'R')); l.forEach(p => set(p, 'L')); return roles; }
  }
  let piano = pitched.filter(isPiano);
  if (!piano.length) piano = pitched.length <= 2 ? pitched : [pitched.reduce((a, b) => (b.noteCount > a.noteCount ? b : a))];
  // Tiny leftovers beside two real parts do not decide anything.
  const most = Math.max(...piano.map(p => p.noteCount));
  const real = piano.filter(p => p.noteCount >= most * 0.04);
  if (real.length === 2) {
    const [a, b] = real;
    const gap = Math.abs(a.meanPitch - b.meanPitch);
    if (gap >= 3) {
      const hi = a.meanPitch > b.meanPitch ? a : b;
      set(hi, 'R'); set(hi === a ? b : a, 'L');
      for (const p of piano) if (!real.includes(p)) set(p, Math.abs(p.meanPitch - hi.meanPitch) < Math.abs(p.meanPitch - (hi === a ? b : a).meanPitch) ? 'R' : 'L');
      return roles;
    }
  }
  for (const p of piano) set(p, 'split');
  return roles;
}

export function decideHands(song: Song, guide = { r: 0, l: 0 }, fixed: Map<Note, Hand> = new Map()): void {
  const roles = guessRoles(song.parts, guide);
  if (fixed.size) {
    // The file marks hands note by note: a part whose marks agree is that hand.
    for (const p of song.parts) {
      const marks = [...fixed].filter(([n]) => n.part === p.index).map(([, h]) => h);
      if (!marks.length) continue;
      const r = marks.filter(h => h === 'R').length / marks.length;
      roles[p.index] = r > 0.98 ? 'R' : r < 0.02 ? 'L' : 'split';
    }
  }
  assignParts(song, roles, fixed);
}

/** Applies part roles, splitting where asked. Call again when the player changes a role. */
export function assignParts(song: Song, roles: PartRole[], fixed: Map<Note, Hand> = new Map()): void {
  song.parts.forEach((p, i) => { p.role = roles[i] ?? 'backing'; });
  const toSplit: Note[] = [];
  for (const n of song.notes) {
    const role = song.parts[n.part].role;
    n.hand = role === 'R' ? 'R' : role === 'L' ? 'L' : null;
    if (role === 'split') toSplit.push(n);
  }
  song.handSource = toSplit.length ? 'auto' : 'file';
  if (toSplit.length) {
    const tempo = new TempoMap(song.tempos, song.ppq);
    const hands = splitHands(toSplit, t => tempo.toSec(t), fixed);
    toSplit.forEach((n, i) => { n.hand = hands[i]; });
  }
}

interface HandState { lo: number; hi: number; time: number; held: { pitch: number; end: number }[] }
interface Hyp { cost: number; L: HandState; R: HandState; prev: Hyp | null; cut: number }

export const splitWeights = {
  stretch: 0.35, wide: 5, move: 0.055, moveFast: 0.035, prior: 0.012, cross: 0.6, crowd: 3, many: 1.5, idle: 0.25, near: 0.02,
};

/** Returns a hand for each note. Notes must be sorted by start. */
export function splitHands(notes: Note[], toSec: (tick: number) => number, fixed: Map<Note, Hand> = new Map(), w = splitWeights): Hand[] {
  const out: Hand[] = new Array(notes.length).fill('R');
  // Group notes that start together (within 30 ms).
  const groups: { idx: number[]; t: number }[] = [];
  notes.forEach((n, i) => {
    const t = toSec(n.start);
    const g = groups[groups.length - 1];
    if (g && t - g.t < 0.03) g.idx.push(i); else groups.push({ idx: [i], t });
  });
  const fresh = (c: number): HandState => ({ lo: c - 4, hi: c + 4, time: -10, held: [] });
  let beam: Hyp[] = [{ cost: 0, L: fresh(50), R: fresh(69), prev: null, cut: 0 }];

  const place = (h: HandState, side: Hand, pitches: number[], ends: number[], t: number): [number, HandState] => {
    const held = h.held.filter(x => x.end > t + 0.04);
    if (!pitches.length) {
      const first = held.length !== h.held.length;
      return [w.idle, first ? { ...h, held } : h];
    }
    const lo = pitches[0], hi = pitches[pitches.length - 1];
    let cost = 0;
    const span = hi - lo;
    if (span > 12) cost += (span - 12) * w.wide;
    else if (span > 7) cost += (span - 7) * w.stretch * 0.4;
    if (pitches.length > 4) cost += (pitches.length - 4) * w.many;
    if (pitches.length > 5) cost += 20;
    // Notes the hand is still holding.
    if (held.length) {
      const l2 = Math.min(lo, ...held.map(x => x.pitch)), h2 = Math.max(hi, ...held.map(x => x.pitch));
      if (h2 - l2 > 12) cost += Math.min(6, (h2 - l2 - 12) * w.stretch);
      if (held.length + pitches.length > 5) cost += w.crowd;
    }
    // Distance from where the hand was. Notes inside its reach are free.
    const dt = Math.max(0.05, t - h.time);
    const c0 = (h.lo + h.hi) / 2, c1 = (lo + hi) / 2;
    const out = Math.max(0, h.lo - lo, hi - h.hi, Math.abs(c1 - c0) - 5);
    cost += out * (w.move + w.moveFast / Math.min(dt, 1)) + Math.abs(c1 - c0) * w.near;
    // Mild pull of each hand to its own half of the keyboard.
    const over = side === 'L' ? Math.max(0, c1 - 60) : Math.max(0, 60 - c1);
    cost += over * over * w.prior;
    // New resting place: a five-finger window around the notes, eased from the old one.
    let nlo = h.lo, nhi = h.hi;
    if (dt > 2) { nlo = c1 - 4; nhi = c1 + 4; }
    if (lo < nlo) { nhi -= nlo - lo; nlo = lo; }
    if (hi > nhi) { nlo += hi - nhi; nhi = hi; }
    if (nhi - nlo < 8) { const m = (nlo + nhi) / 2; nlo = Math.min(lo, m - 4); nhi = Math.max(hi, m + 4); }
    return [cost, { lo: nlo, hi: nhi, time: t, held: [...held, ...pitches.map((pitch, i) => ({ pitch, end: ends[i] }))] }];
  };

  for (const g of groups) {
    const idx = [...g.idx].sort((a, b) => notes[a].pitch - notes[b].pitch);
    g.idx = idx;
    const pit = idx.map(i => notes[i].pitch);
    const ends = idx.map(i => toSec(noteEnd(notes[i])));
    const next: Hyp[] = [];
    let cuts = Array.from({ length: pit.length + 1 }, (_, i) => i);
    const marks = idx.map(i => fixed.get(notes[i]));
    if (marks.some(Boolean)) {
      const ok = cuts.filter(c => marks.every((m, i) => !m || (i < c) === (m === 'L')));
      if (ok.length) cuts = ok;
    }
    for (const h of beam) {
      for (const cut of cuts) {
        const [cl, L] = place(h.L, 'L', pit.slice(0, cut), ends.slice(0, cut), g.t);
        const [cr, R] = place(h.R, 'R', pit.slice(cut), ends.slice(cut), g.t);
        let cost = h.cost + cl + cr;
        const lc = (L.lo + L.hi) / 2, rc = (R.lo + R.hi) / 2;
        if (lc > rc - 3) cost += (lc - rc + 3) * w.cross;
        next.push({ cost, L, R, prev: h, cut });
      }
    }
    next.sort((a, b) => a.cost - b.cost);
    const seen = new Set<string>();
    beam = [];
    for (const h of next) {
      const k = `${h.L.lo | 0},${h.L.hi | 0},${h.R.lo | 0},${h.R.hi | 0},${h.L.held.length},${h.R.held.length}`;
      if (seen.has(k)) continue;
      seen.add(k);
      beam.push(h);
      if (beam.length >= 48) break;
    }
  }
  let h: Hyp | null = beam[0];
  for (let gi = groups.length - 1; gi >= 0 && h?.prev; gi--, h = h.prev) {
    groups[gi].idx.forEach((i, k) => { out[i] = k < h!.cut ? 'L' : 'R'; });
  }
  return out;
}
