/** Scales, arpeggios and other patterns written out with the fingers pianists use for them. They come out as lines of text for `writeLine`. */
import { parsePitch } from './make.ts';

/** A short piece as data: one line of notes per hand, in the notation of `writeLine`. */
export interface TuneData {
  title?: string; by?: string;
  right?: string; left?: string;
  bpm: number;
  meter?: [number, number];
  /** Sharps, or flats when negative. */
  key?: number; minor?: boolean;
  /** Pedal held, in quarter notes from the start. */
  pedal?: [number, number][];
}
export type Tonic = 'C' | 'G' | 'D' | 'A' | 'E' | 'B' | 'F' | 'Bb' | 'Eb' | 'Ab' | 'Db' | 'F#' | 'C#';

const FIFTHS: Record<Tonic, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5 };
export const fifthsOf = (t: Tonic, minor = false) => FIFTHS[t] - (minor ? 3 : 0);
const SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'], FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];
const name = (p: number, flat: boolean) => (flat ? FLAT : SHARP)[p % 12] + (Math.floor(p / 12) - 1);

// Fingers for one octave going up, from the keynote. The last finger of each list is for the very top (right) or the very start (left).
const R: Record<string, [string, number]> = { C: ['1231234', 5], G: ['1231234', 5], D: ['1231234', 5], A: ['1231234', 5], E: ['1231234', 5], B: ['1231234', 5], F: ['1234123', 4], Bb: ['4123123', 4], Eb: ['3123412', 3], Ab: ['3412312', 3], Db: ['2312341', 2], 'F#': ['2341231', 2], Fm: ['1234123', 4], 'F#m': ['3412312', 3], 'C#m': ['3412312', 3] };
const L: Record<string, [string, number]> = { C: ['1432132', 5], G: ['1432132', 5], D: ['1432132', 5], A: ['1432132', 5], E: ['1432132', 5], F: ['1432132', 5], B: ['1321432', 4], Bb: ['3214321', 3], Eb: ['3214321', 3], Ab: ['3214321', 3], Db: ['3214321', 3], 'F#': ['4321321', 4], Bm: ['1321432', 4], 'F#m': ['4321321', 4], 'C#m': ['3214321', 3] };
const STEPS = { major: [0, 2, 4, 5, 7, 9, 11], harmonic: [0, 2, 3, 5, 7, 8, 11], natural: [0, 2, 3, 5, 7, 8, 10] };

export interface PatternOptions { bpm: number; octaves?: number; hands?: 'both' | 'R' | 'L'; /** Length of each note in quarters. */ value?: number; minor?: 'harmonic' | 'natural'; /** The hands go apart and come back. */ contrary?: boolean; from?: number }

/** Joins notes into a line whose last note fills its bar. */
function line(notes: { p: string; f: number }[], value: number, bar: number): string {
  const n = notes.length - 1, used = n * value, rest = Math.ceil((used + Math.min(1, value * 2)) / bar - 1e-9) * bar - used;
  return notes.map((x, i) => `${x.p}/${x.f}:${i === n ? round(rest) : round(value)}`).join(' ');
}
const round = (x: number) => { for (const d of [1, 2, 3, 4, 6, 8, 12]) if (Math.abs(x * d - Math.round(x * d)) < 1e-6) return d === 1 ? String(Math.round(x)) : `${Math.round(x * d)}/${d}`; return String(x); };

export function scale(tonic: Tonic, o: PatternOptions): TuneData {
  const { octaves = 1, hands = 'both', value = 0.5, minor, contrary = false } = o, steps = STEPS[minor ?? 'major'], fifths = fifthsOf(tonic, !!minor), flat = fifths < 0;
  const pc = parsePitch(tonic + '4') % 12, id = tonic + (minor ? 'm' : ''), pick = (t: typeof R) => t[id] ?? t[tonic];
  const up = (root: number, [f, end]: [string, number], right: boolean) => {
    const out: { p: string; f: number }[] = [];
    for (let k = 0; k < octaves; k++) steps.forEach((s, i) => out.push({ p: name(root + k * 12 + s, flat), f: !right && k === 0 && i === 0 ? end : Number(f[i]) }));
    out.push({ p: name(root + octaves * 12, flat), f: right ? end : Number(f[0]) });
    return out;
  };
  const there = (a: { p: string; f: number }[]) => [...a, ...a.slice(0, -1).reverse()], low = (o.from ?? 60) + ((pc - ((o.from ?? 60) % 12) + 12) % 12);
  const right = up(low, pick(R), true), leftRoot = contrary ? low - 12 * octaves : low - 12, left = up(leftRoot, pick(L), false);
  return { bpm: o.bpm, key: fifths, minor: !!minor, right: hands === 'L' ? undefined : line(there(right), value, 4), left: hands === 'R' ? undefined : line(contrary ? (() => { const d = [...left].reverse(); return [...d, ...d.slice(0, -1).reverse()]; })() : there(left), value, 4) };
}

export function arpeggio(tonic: Tonic, o: PatternOptions): TuneData {
  const { octaves = 1, hands = 'both', value = 0.5, minor } = o, third = minor ? 3 : 4, fifths = fifthsOf(tonic, !!minor), flat = fifths < 0, pc = parsePitch(tonic + '4') % 12, black = [1, 3, 6, 8, 10].includes((pc + third) % 12);
  const low = (o.from ?? 60) + ((pc - ((o.from ?? 60) % 12) + 12) % 12), run = (root: number, right: boolean) => {
    const out: { p: string; f: number }[] = [];
    for (let k = 0; k < octaves; k++) [0, third, 7].forEach((s, i) => out.push({ p: name(root + k * 12 + s, flat), f: right ? i + 1 : i === 0 ? (k ? 1 : 5) : i === 1 ? (black ? 3 : 4) : 2 }));
    out.push({ p: name(root + octaves * 12, flat), f: right ? 5 : 1 });
    return [...out, ...out.slice(0, -1).reverse()];
  };
  return { bpm: o.bpm, key: fifths, minor: !!minor, right: hands === 'L' ? undefined : line(run(low, true), value, 4), left: hands === 'R' ? undefined : line(run(low - 12, false), value, 4) };
}

/** Every key in turn: 3 on the black ones, thumb on the white ones, 2 where two white ones meet. */
export function chromatic(from: string, o: PatternOptions): TuneData {
  const root = parsePitch(from), { octaves = 1, hands = 'R', value = 0.5 } = o, black = (p: number) => [1, 3, 6, 8, 10].includes(p % 12);
  const run = (r: number, right: boolean) => { const a = Array.from({ length: octaves * 12 + 1 }, (_, i) => r + i).map(p => ({ p: name(p, false), f: black(p) ? 3 : right ? (p % 12 === 5 || p % 12 === 0 ? 2 : 1) : p % 12 === 4 || p % 12 === 11 ? 2 : 1 })); return [...a, ...a.slice(0, -1).reverse()]; };
  return { bpm: o.bpm, key: 0, right: hands === 'L' ? undefined : line(run(root, true), value, 4), left: hands === 'R' ? undefined : line(run(root - (hands === 'both' ? 12 : 0), false), value, 4) };
}
