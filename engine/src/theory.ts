/** Key finding, note spelling and chord names. */
import type { KeyEvent, Note, Song } from './types.ts';

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlate(hist: number[], profile: number[], shift: number): number {
  const mh = hist.reduce((a, b) => a + b, 0) / 12, mp = profile.reduce((a, b) => a + b, 0) / 12;
  let n = 0, dh = 0, dp = 0;
  for (let i = 0; i < 12; i++) {
    const h = hist[(i + shift) % 12] - mh, p = profile[i] - mp;
    n += h * p; dh += h * h; dp += p * p;
  }
  return dh ? n / Math.sqrt(dh * dp) : 0;
}

/** Krumhansl key finding over note durations. */
export function findKey(notes: Note[]): { fifths: number; minor: boolean; score: number } {
  const hist = new Array(12).fill(0);
  for (const n of notes) hist[n.pitch % 12] += Math.min(n.dur, 1920);
  let best = { fifths: 0, minor: false, score: -2 };
  for (let t = 0; t < 12; t++) for (const minor of [false, true]) {
    const score = correlate(hist, minor ? MINOR : MAJOR, t);
    if (score > best.score) {
      let f = ((minor ? t + 3 : t) * 7) % 12;
      if (f > 6) f -= 12;
      best = { fifths: f, minor, score };
    }
  }
  return best;
}

/** Key signatures to print. Many files carry a default C major, so that one is checked against the notes. */
export function songKeys(song: Song): KeyEvent[] {
  const pitched = song.notes.filter(n => n.hand);
  const guess = findKey(pitched);
  if (!song.keys.length) return [{ tick: 0, fifths: guess.fifths, minor: guess.minor }];
  if (song.keys.length === 1 && song.keys[0].fifths === 0 && guess.fifths !== 0) {
    // C major is believable only if the notes mostly fit its scale.
    const inC = pitched.filter(n => [0, 2, 4, 5, 7, 9, 11].includes(n.pitch % 12)).length / Math.max(1, pitched.length);
    if (inC < 0.86) return [{ tick: 0, fifths: guess.fifths, minor: guess.minor }];
  }
  // Files rarely say minor. The notes do.
  const keys = song.keys.map((k, i) => {
    const until = song.keys[i + 1]?.tick ?? Infinity;
    const g = findKey(pitched.filter(n => n.start >= k.tick && n.start < until));
    return { ...k, minor: k.minor || (g.minor && g.fifths === k.fifths) };
  });
  if (keys[0].tick > 0) keys.unshift({ ...keys[0], tick: 0 });
  return keys;
}

export function keyAt(keys: KeyEvent[], tick: number): KeyEvent {
  let k = keys[0] ?? { tick: 0, fifths: 0, minor: false };
  for (const x of keys) if (x.tick <= tick) k = x;
  return k;
}

const LETTER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export interface Spelling { step: string; alter: number; octave: number }

/** Spells a pitch for a key: F sharp in G, B flat in F. */
export function spell(pitch: number, fifths: number, minor = false): Spelling {
  // Line of fifths position, F = -1, C = 0, G = 1 ... picked from a window around the key.
  const pc = pitch % 12;
  const low = fifths - (minor ? 2 : 3);
  let p = (pc * 7) % 12;
  while (p < low) p += 12;
  while (p >= low + 12) p -= 12;
  const i = p + 1;
  const step = LETTER[((i % 7) + 7) % 7];
  const alter = Math.floor(i / 7);
  const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[step]!;
  return { step, alter, octave: Math.round((pitch - alter - natural) / 12) - 1 };
}

/** Names that go with the piano and not with a song: every white key by its own letter, and C♯ E♭ F♯ G♯ B♭. */
export const PLAIN = { fifths: 0, minor: false };

const SOLFEGE: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
export type LabelStyle = 'letters' | 'solfege' | 'octaves';

export function noteLabel(pitch: number, style: LabelStyle = 'letters', fifths = 0, minor = false): string {
  const s = spell(pitch, fifths, minor);
  const acc = s.alter > 0 ? '♯'.repeat(s.alter) : '♭'.repeat(-s.alter);
  return (style === 'solfege' ? SOLFEGE[s.step] : s.step) + acc + (style === 'octaves' ? s.octave : '');
}

const SHAPES: [string, number[]][] = [
  ['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['dim', [0, 3, 6]],
  ['m7♭5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]], ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]], ['add9', [0, 2, 4, 7]], ['9', [0, 2, 4, 7, 10]], ['7', [0, 4, 10]], ['m7', [0, 3, 10]], ['5', [0, 7]],
];

/** Names a set of sounding pitches, or '' when no common chord fits. */
export function chordName(pitches: number[], fifths = 0, minor = false): string {
  if (pitches.length < 2) return '';
  const pcs = new Set(pitches.map(p => p % 12));
  const bass = Math.min(...pitches) % 12;
  let best = '', bs = -Infinity;
  for (const root of pcs) for (const [name, shape] of SHAPES) {
    const set = shape.map(i => (root + i) % 12);
    if (!set.every(p => pcs.has(p))) continue;
    const extra = [...pcs].filter(p => !set.includes(p)).length;
    if (extra > 1) continue;
    const s = shape.length * 2 - extra * 3 + (root === bass ? 1.5 : 0) - (name.length > 3 ? 0.4 : 0);
    if (s > bs) {
      bs = s;
      const nm = (pc: number) => noteLabel(60 + pc, 'letters', fifths, minor);
      best = nm(root) + name + (root !== bass ? '/' + nm(bass) : '');
    }
  }
  return best;
}
