/** What the reader's numbers mean, and the clean-up of its habits. Follows homr's vocabulary and passes. */
import type { Tokens } from './nets.ts';

/** Time in small whole steps: a whole note is WHOLE, so triplets, fifths and sevenths come out even. */
export const WHOLE = 40320;
export type Voice = '' | 'upper' | 'upper2' | 'lower' | 'lower2';
export interface Sym { r: string; pitch: string; lift: string; slur: string; voice: Voice; x: number; y: number; row: number }

const cross = (a: (string | number)[], b: string[]) => a.flatMap(x => b.map(y => `${x}${y}`));
const MARKS = ['', '.', '..', 'G', 'G.', 'G..'], KERN = [...cross([0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 32, 64, 128], MARKS), ...[7, 11, 13, 18, 20, 21, 22, 24, 26, 28, 30, 34, 36, 40, 48, 56, 96].map(String)];
export const RHYTHM = ['PAD', 'BOS', 'EOS', 'chord', 'barline', 'doublebarline', 'bolddoublebarline', 'repeatStart', 'repeatEnd', 'repeatEndStart', 'voltaStart', 'voltaStop', 'voltaDiscontinue',
  'clef_F3', 'clef_F4', 'clef_F5', 'clef_C1', 'clef_C2', 'clef_C3', 'clef_C4', 'clef_C5', 'clef_G1', 'clef_G2', 'clef_TAB5',
  ...Array.from({ length: 15 }, (_, i) => `keySignature_${i - 7}`), ...[1, 2, 3, 4, 6, 8, 12, 16, 32, 48].map(d => `timeSignature/${d}`), ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `rest_${n}m`),
  ...KERN.map(k => 'note_' + k), ...KERN.map(k => 'rest_' + k), ...Array.from({ length: 18 }, () => 'dynamic'),
  'clef_G2_8vb', 'clef_G2_8va', 'clef_F4_8vb', 'clef_F4_8va', 'octaveShift_8va', 'octaveShift_8vb', 'octaveShiftStop'];
const PITCH = ['.', '_', ...Array.from({ length: 10 }, (_, o) => ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map(n => n + o)).flat().reverse()];
const LIFT = ['.', '_', '#', '##', 'N', 'b', 'bb'], VOICE: Voice[] = ['', 'upper', 'upper2', 'lower', 'lower2'];
const SLUR = ['', '', 'start stop', 'start', 'stop', ...[1, 2, 3].flatMap(() => ['', 'start stop', 'start', 'stop'])];

export const isTimed = (s: Sym) => /^(note|rest)_/.test(s.r);
export const isBar = (s: Sym) => /barline|repeat/.test(s.r);
export const isLow = (s: Sym) => s.voice.startsWith('lower');
/** Length of a note or rest, none for grace notes. Rests that fill a bar count as a whole note until the bar is known. */
export function lengthOf(r: string): number {
  if (/G|m$/.test(r)) return r.endsWith('m') ? WHOLE : 0;
  const m = /_(\d+)(\.*)/.exec(r); if (!m) return 0;
  const n = Number(m[1]); if (n === 0) return WHOLE;
  let base = WHOLE / 2 ** Math.floor(Math.log2(n)), add = base / 2, sum = base;
  for (let i = 0; i < m[2].length; i++) { sum += add; add /= 2; }
  base = 2 ** Math.floor(Math.log2(n));
  return Math.round((sum * base) / n);
}

export function decode(t: Tokens, row: number, pair: boolean): Sym[] {
  const out: Sym[] = [];
  for (let i = 0; i < t.t.length; i += 6) {
    const s: Sym = { r: RHYTHM[t.t[i]] ?? 'PAD', pitch: PITCH[t.t[i + 1]] ?? '.', lift: LIFT[t.t[i + 2]] ?? '.', slur: SLUR[t.t[i + 4]] ?? '', voice: VOICE[t.t[i + 5]] ?? '', x: t.at[i / 3], y: t.at[i / 3 + 1], row };
    if (pair || !isLow(s)) out.push(s);
  }
  return out;
}

/** How far above its staff's bottom line each note was written, counted in half line distances, or NaN for all else. */
export function heights(t: Tokens): number[] {
  const low: Record<string, number> = { G2: 30, G1: 32, F4: 18, F3: 20, F5: 16, C1: 28, C2: 26, C3: 24, C4: 22, C5: 20 }, clef = [30, 18], out: number[] = [];
  for (let i = 0; i < t.t.length; i += 6) {
    const r = RHYTHM[t.t[i]] ?? '', p = PITCH[t.t[i + 1]] ?? '.', lower = (VOICE[t.t[i + 5]] ?? '').startsWith('lower') ? 1 : 0;
    if (r.startsWith('clef_')) clef[lower] = low[r.slice(5, 7)] ?? clef[lower];
    out.push(r.startsWith('note') && p.length === 2 ? 'CDEFGAB'.indexOf(p[0]) + 7 * Number(p[1]) - clef[lower] : NaN);
  }
  return out;
}

export type Chord = Sym[];
export function chords(list: Sym[]): Chord[] {
  const out: Chord[] = []; let joined = false;
  for (const s of list) { if (s.r === 'chord') joined = true; else if (joined && out.length) { out.at(-1)!.push(s); joined = false; } else out.push([s]); }
  return out;
}
const bars = (c: Chord[]) => { const out: Chord[][] = [[]]; for (const x of c) { out.at(-1)!.push(x); if (x.length && isBar(x[0])) out.push([]); } if (!out.at(-1)!.length) out.pop(); return out; };
const plain = (r: string) => { const m = /^(note|rest)_(\d+)(.*)$/.exec(r); if (!m || m[3] === 'm') return r; const n = Number(m[2]); return n && n % 3 === 0 ? `${m[1]}_${(n / 3) * 2}${m[3]}` : n && n % 5 === 0 ? `${m[1]}_${(n / 5) * 4}${m[3]}` : n && n % 7 === 0 ? `${m[1]}_${(n / 7) * 4}${m[3]}` : r; };

const SHARPS = 'FCGDAEB';
/** A key that only one line claims, between lines that agree on another, was misread. Its notes are put into the key of the others. */
export function agreeOnKeys(rows: Sym[][]): Sym[][] {
  const at = (r: Sym[]) => r.slice(0, Math.max(0, r.findIndex(isTimed))).findLast(s => s.r.startsWith('keySignature')), num = (s?: Sym) => (s ? Number(s.r.split('_')[1]) : NaN), keys = rows.map(r => num(at(r)));
  const later = rows.map(r => num(r.findLast(s => s.r.startsWith('keySignature')))); let now = keys[0] === keys[1] || rows.length < 3 || keys[1] !== keys[2] ? keys[0] : keys[1];
  return rows.map((r, i) => {
    const k = keys[i], was = i ? later[i - 1] : now;
    if (k === now || Number.isNaN(now) || Number.isNaN(k) || k === was && i > 0 || (i + 1 < rows.length ? keys[i + 1] === k : rows.length < 3)) { if (!Number.isNaN(later[i])) now = later[i]; return r; }
    const has = (key: number, step: string) => (key > 0 ? SHARPS.slice(0, key).includes(step) ? '#' : '' : key < 0 && SHARPS.slice(7 + key).includes(step) ? 'b' : ''), sign = at(r);
    if (later[i] === k) later[i] = now;
    return r.map(s => (s === sign ? { ...s, r: 'keySignature_' + now } : isTimed(s) && s.pitch.length === 2 && (s.lift === '_' || s.lift === has(k, s.pitch[0])) && has(k, s.pitch[0]) !== has(now, s.pitch[0]) ? { ...s, lift: has(now, s.pitch[0]) || '_' } : s));
  });
}

/** Puts the reader's known habits right: triplets where none fit, a left hand without a clef, notes read twice. */
export function tidy(list: Sym[]): Chord[] {
  const span = (b: Chord[]) => b.reduce((t, c) => { const l = c.filter(isTimed).map(s => lengthOf(s.r)).filter(v => v > 0); return t + (l.length ? Math.min(...l) : 0); }, 0);
  const all = bars(chords(list)), usual = all.map(span).sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
  let out = all.flatMap(b => (span(b) < usual ? b.map(c => c.map(s => ({ ...s, r: plain(s.r) }))) : b));
  let row = -1, start = 0, low = false;
  out = out.map((c, i) => {
    if (c[0].row !== row) { row = c[0].row; start = i; low = false; }
    return c.map(s => { if (low) return s; if (i - start < 5 && s.r.startsWith('clef') && isLow(s)) { low = true; return s; } return isLow(s) ? { ...s, voice: s.voice.replace('lower', 'upper') as Voice } : s; });
  });
  out = out.map(c => { // the longer of two readings of one note
    if (c.length < 2 || !isTimed(c[0])) return c;
    const seen = new Map<string, Sym>();
    for (const s of c) { const k = s.pitch + s.voice, o = seen.get(k); if (!o || lengthOf(s.r) > lengthOf(o.r)) seen.set(k, s); }
    return [...seen.values()];
  });
  return split(restoreTriplets(out));
}

/** A clef or bar line that was read into a chord gets its own place again. */
function split(cs: Chord[]): Chord[] {
  const out: Chord[] = []; let cut = false;
  for (const c of cs) {
    const notes = c.filter(isTimed), rest = c.filter(s => !isTimed(s));
    const parts: Chord[] = !notes.length || !rest.length ? [c] : [...['clef', 'keySignature', 'timeSignature', ''].map(k => rest.filter(s => !isBar(s) && (k ? s.r.startsWith(k) : !/^(clef|keySig|timeSig)/.test(s.r)))).filter(p => p.length), notes, ...rest.filter(isBar).map(s => [s])];
    if (cut && parts.length === 1 && isBar(c[0])) { cut = false; if (c[0].r === 'barline' && out.at(-1)![0].r !== 'barline') continue; out.pop(); }
    out.push(...parts); cut = parts.length > 1 && isBar(out.at(-1)![0]);
  }
  return out;
}

// ---- Triplets printed without their 3

type Mark = { voice: Voice; dur: number; c: number; k: number };
const PLAIN = /^(note|rest)_(4|8|16|32|64)$/;
/**
 * Many editions print the 3 only at first, or never. In a bar where a voice does not carry on where it
 * stopped, three equal notes in a row become a triplet if that closes the gap. One or two such bars on a
 * page are more likely misread in another way, so it takes three.
 */
function restoreTriplets(cs: Chord[]): Chord[] {
  const picked: { set: Set<Sym>; value: string }[] = [];
  for (const b of bars(cs)) {
    const m: Mark[][] = b.map((c, ci) => c.map((s, k) => ({ voice: s.voice, dur: lengthOf(s.r), c: ci, k })).filter((_, k) => isTimed(c[k]) && !c[k].r.endsWith('m'))).filter(x => x.length);
    const sym = (x: Mark) => b[x.c][x.k], none = new Set<Sym>(); let now = breaks(m, none, sym);
    if (!now[0] || now[2] > 2 * WHOLE) continue;
    const threes: { set: Set<Sym>; off: boolean; value: string }[] = [];
    for (const v of new Set(m.flat().map(x => x.voice))) {
      const run = m.map(c => c.filter(x => x.voice === v)).filter(c => c.length), val = run.map(c => { const p = new Set(c.map(x => PLAIN.exec(sym(x).r)?.[2] ?? '?')); return p.size === 1 ? [...p][0] : '?'; });
      const single: (Set<Sym> | null)[] = []; let from = 0; const off: boolean[] = [];
      val.forEach((x, i) => { if (i && (x === '?' || x !== val[i - 1])) from = i; const three = run.slice(i, i + 3).flat().map(sym); single.push(x !== '?' && val[i + 1] === x && val[i + 2] === x && three.some(s => s.r.startsWith('note')) ? new Set(three) : null); off.push((i - from) % 3 !== 0); });
      single.forEach((s, i) => { let set = s; for (let n = 0; set && n < 4; n++) { threes.push({ set, off: off[i], value: val[i] }); const next = single[i + 3 * (n + 1)]; set = next && val[i + 3 * (n + 1)] === val[i] ? new Set([...set, ...next]) : null; } });
    }
    const took = new Set<Sym>();
    for (;;) {
      let best: { t: (typeof threes)[0]; r: [number, number, number] } | null = null;
      for (const t of threes) { if ([...t.set].some(s => took.has(s))) continue; const r = breaks(m, new Set([...took, ...t.set]), sym); if (!best || r[0] < best.r[0] || (r[0] === best.r[0] && (r[1] < best.r[1] || (r[1] === best.r[1] && Number(t.off) < Number(best.t.off))))) best = { t, r }; }
      if (!best || best.r[0] >= now[0]) break;
      picked.push(best.t); for (const s of best.t.set) took.add(s); now = best.r;
    }
  }
  const count = new Map<string, number>(); for (const p of picked) count.set(p.value, (count.get(p.value) ?? 0) + 1);
  const all = new Set(picked.filter(p => count.get(p.value)! >= 3).flatMap(p => [...p.set]));
  return cs.map(c => c.map(s => { const m = all.has(s) && PLAIN.exec(s.r); return m ? { ...s, r: `${m[1]}_${(Number(m[2]) * 3) / 2}` } : s; }));
}
/** How often a voice does not carry on where it stopped, by how much in all, and how long the bar is. */
function breaks(m: Mark[][], three: Set<Sym>, sym: (x: Mark) => Sym): [number, number, number] {
  let clock = 0, sound: number[] = [], n = 0, size = 0; const ends = new Map<Voice, number>();
  for (const c of m) {
    const now = new Map<Voice, number>();
    for (const x of c) { const d = three.has(sym(x)) ? (x.dur * 2) / 3 : x.dur; if (d > 0) { now.set(x.voice, Math.max(now.get(x.voice) ?? 0, clock + d)); sound.push(clock + d); } }
    for (const [v, e] of now) { const was = ends.get(v); if (was !== undefined && Math.abs(was - clock) > 1) { n++; size += Math.abs(clock - was); } ends.set(v, e); }
    if (now.size) { sound = sound.filter(e => e > clock + 1); clock = Math.min(...sound); sound = sound.filter(e => e > clock + 1); }
  }
  const end = Math.max(0, ...ends.values()); for (const e of ends.values()) if (end - e > 1) { n++; size += end - e; }
  return [n, size, end];
}
