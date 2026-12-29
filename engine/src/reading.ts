/** Something new to read, as often as wanted: short pieces made up on the spot, at one of nine levels. Same seed, same piece. */
import { addNote, emptySong } from './make.ts';
import { autoFinger } from './fingering.ts';
import { byTime } from './types.ts';
import type { Hand, Song } from './types.ts';

type Left = 'none' | 'turns' | 'hold' | 'walk' | 'fifths' | 'broken' | 'chords' | 'oompah' | 'rolling';
interface Level {
  /** Key signatures it may use, and whether minor keys come up. */
  keys: number[]; minor: boolean; meters: [number, number][]; bars: number; bpm: number;
  /** Bars of rhythm for each metre, in quarter notes. `r` before a number is a rest. */
  rhythms: Record<string, string[]>;
  /** The widest step of the tune, in scale steps, and how far it may roam. */
  skip: number; room: number; left: Left[];
  /** Share of long notes that get a second note under them, and of notes that lean on a neighbour a semitone away. */
  pairs: number; chroma: number;
}
const Q4 = ['1 1 1 1', '2 1 1', '1 1 2', '2 2'], Q3 = ['1 1 1', '2 1', '1 2'];
const E4 = [...Q4, '1 .5 .5 1 1', '.5 .5 1 2', '1 1 .5 .5 1', '1 1 1 r1'], E3 = [...Q3, '1 .5 .5 1', '.5 .5 1 1', '1 1 r1'];
const D4 = [...E4, '1.5 .5 1 1', '1.5 .5 2', '2 1.5 .5', '.5 .5 .5 .5 2'], D3 = [...E3, '1.5 .5 1', '1 1.5 .5'];
const C6 = ['1.5 1.5', '1 .5 1 .5', '.5 .5 .5 1.5', '1 .5 1.5', '1.5 1 .5'];
const S4 = [...D4, '.5 .5 .25 .25 .25 .25 1 1', '1 .5 .25 .25 1 1', '.75 .25 1 1 1'], S3 = [...D3, '.5 .25 .25 1 1', '.75 .25 1 1'];
const X4 = [...S4, '.5 1 .5 1 1', '.5 1 .5 2', 'r.5 .5 .5 .5 1 1', '1 .5 1 .5 1'], X3 = [...S3, '.5 1 .5 1', 'r.5 .5 1 1'], X6 = [...C6, '.5 .5 .5 .5 .5 .5', '.75 .25 .5 1 .5'];
const Z4 = [...X4, '.25 .25 .25 .25 .5 .5 1 1', '.5 .25 .25 .5 .25 .25 1 1', '.33 .33 .34 1 .5 .5 1'], Z2 = ['.5 .5 .5 .5', '1 .5 .5', '.25 .25 .25 .25 1', '.75 .25 .5 .5', '.5 1 .5', '1 1'];
export const READING: Level[] = [
  { keys: [0], minor: false, meters: [[4, 4]], bars: 4, bpm: 72, rhythms: { '4/4': ['1 1 2', '1 1 1 1', '2 2'] }, skip: 1, room: 5, left: ['none'], pairs: 0, chroma: 0 },
  { keys: [0, 1, -1], minor: false, meters: [[4, 4], [3, 4]], bars: 4, bpm: 76, rhythms: { '4/4': Q4, '3/4': Q3 }, skip: 2, room: 5, left: ['turns'], pairs: 0, chroma: 0 },
  { keys: [0, 1, -1], minor: true, meters: [[4, 4], [3, 4]], bars: 4, bpm: 76, rhythms: { '4/4': E4, '3/4': E3 }, skip: 2, room: 5, left: ['hold', 'turns'], pairs: 0, chroma: 0 },
  { keys: [0, 1, 2, -1], minor: true, meters: [[4, 4], [3, 4]], bars: 8, bpm: 80, rhythms: { '4/4': D4, '3/4': D3 }, skip: 3, room: 6, left: ['walk', 'hold'], pairs: 0, chroma: 0 },
  { keys: [0, 1, 2, -1, -2], minor: true, meters: [[4, 4], [3, 4], [6, 8]], bars: 8, bpm: 80, rhythms: { '4/4': D4, '3/4': D3, '6/8': C6 }, skip: 4, room: 8, left: ['fifths', 'walk'], pairs: 0, chroma: 0.03 },
  { keys: [1, 2, 3, -1, -2, -3], minor: true, meters: [[4, 4], [3, 4], [6, 8]], bars: 8, bpm: 80, rhythms: { '4/4': S4, '3/4': S3, '6/8': C6 }, skip: 4, room: 9, left: ['broken', 'fifths', 'chords'], pairs: 0.1, chroma: 0.05 },
  { keys: [2, 3, 4, -2, -3, -4], minor: true, meters: [[4, 4], [3, 4], [6, 8]], bars: 8, bpm: 84, rhythms: { '4/4': X4, '3/4': X3, '6/8': X6 }, skip: 5, room: 10, left: ['oompah', 'broken', 'chords'], pairs: 0.25, chroma: 0.08 },
  { keys: [3, 4, 5, -3, -4, -5], minor: true, meters: [[4, 4], [2, 4], [6, 8]], bars: 8, bpm: 84, rhythms: { '4/4': Z4, '2/4': Z2, '6/8': X6 }, skip: 6, room: 12, left: ['oompah', 'rolling'], pairs: 0.35, chroma: 0.1 },
  { keys: [4, 5, 6, -4, -5, -6], minor: true, meters: [[4, 4], [2, 4], [6, 8]], bars: 8, bpm: 92, rhythms: { '4/4': Z4, '2/4': Z2, '6/8': X6 }, skip: 7, room: 13, left: ['rolling', 'oompah'], pairs: 0.45, chroma: 0.13 },
];

/** Chords as steps of the scale: 0 is the home chord, 4 the fifth. */
const PLANS4 = [[0, 0, 4, 0], [0, 3, 4, 0], [0, 4, 4, 0]], PLANS8 = [[0, 0, 3, 4, 0, 3, 4, 0], [0, 4, 5, 3, 0, 3, 4, 0], [0, 5, 3, 4, 0, 1, 4, 0], [0, 3, 0, 4, 5, 3, 4, 0]];
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];

export function makeReading(level: number, seed: number, hands: 'both' | Hand = 'both'): Song {
  const lv = READING[Math.max(0, Math.min(8, Math.round(level) - 1))];
  let x = (Math.abs(Math.floor(seed)) % 2147483000) + 1; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647, pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length) % a.length];
  for (let i = 0; i < 3; i++) rnd();
  const s = emptySong('Something new', 480), [num, den] = pick(lv.meters), fifths = pick(lv.keys), minor = lv.minor && rnd() < 0.4, q = s.ppq, bar = (num * 4) / den;
  s.meters = [{ tick: 0, num, den }]; s.keys = [{ tick: 0, fifths, minor }]; s.tempos = [{ tick: 0, bpm: den === 8 ? lv.bpm * 1.1 : lv.bpm }]; s.pedalSource = 'user';
  const plan = pick(lv.bars === 4 ? PLANS4 : PLANS8), root = (((fifths + (minor ? 3 : 0)) * 7) % 12 + 12) % 12, shape = minor ? MIN : MAJ;
  /** Step of the scale to key, counted from the keynote nearest above `floor`. */
  const key = (base: number, d: number, raise = false) => { const o = Math.floor(d / 7), i = ((d % 7) + 7) % 7; return base + o * 12 + shape[i] + (raise && minor && i === 6 ? 1 : 0); };
  const near = (mid: number) => { let b = Math.round((mid - root) / 12) * 12 + root; while (b > mid + 6) b -= 12; while (b < mid - 6) b += 12; return b; };
  const hR = near(level < 3 ? 60 : 64), hL = near(level < 3 ? 48 : level > 6 ? 50 : 47), left = pick(lv.left), solo: Hand | null = hands !== 'both' ? hands : left === 'none' ? (rnd() < 0.5 ? 'L' : 'R') : null;
  const chord = (c: number) => [0, 2, 4].map(i => c + i);

  // ---- the tune
  const rh = lv.rhythms[`${num}/${den}`], low = level < 5 ? 0 : -Math.floor(lv.room / 4), high = low + lv.room - 1;
  let at = pick([0, 2, 4].filter(d => d >= low && d <= high)), way = 1, was = '';
  for (let b = 0; b < lv.bars; b++) {
    const hand: Hand = solo ?? (left === 'turns' ? (Math.floor(b / (lv.bars / 2)) % 2 ? 'L' : 'R') : 'R'), base = hand === 'R' ? hR : hL, last = b === lv.bars - 1, half = b === lv.bars / 2 - 1, tones = chord(plan[b]);
    // A bar's rhythm often comes back, as in real tunes, and phrases end on something long.
    let r = last ? (bar === 4 ? pick(['4', '2 2']) : bar === 3 ? (den === 8 ? '1.5 1.5' : '3') : '2') : was && rnd() < 0.35 ? was : pick(rh); if (half && level > 1 && !last) r = pick(rh.filter(y => Number(y.split(' ').at(-1)) >= 1).concat(bar === 4 ? ['2 2'] : [])) ?? r; was = r;
    let t = b * bar; const items = r.split(' ');
    items.forEach((w, i) => {
      const rest = w[0] === 'r', len = Number(rest ? w.slice(1) : w); if (rest) { t += len; return; }
      const first = b === 0 && i === 0, end = last && i === items.length - 1, beat = Math.abs(t % (den === 8 ? 1.5 : 1)) < 0.01, strong = i === 0 || (beat && len >= 1);
      if (!first) {
        if (rnd() < 0.3 || at + way > high || at + way < low) way = -way;
        const max = Math.max(1, Math.min(lv.skip, len < 0.5 ? 1 : lv.skip)), go = rnd() < 0.62 || len < 0.5 ? 1 : 1 + Math.floor(rnd() * max); let to = at + way * (rnd() < 0.08 && level < 6 ? 0 : go);
        if (to > high || to < low) { way = -way; to = at + way; }
        if (strong) { const c = [-2, -1, 0, 1, 2].map(o => to + o).filter(d => d >= low && d <= high && tones.some(z => ((z - d) % 7 + 7) % 7 === 0) && Math.abs(d - at) <= lv.skip && (d !== at || rnd() < 0.15)).sort((a, c2) => Math.abs(a - to) - Math.abs(c2 - to)); if (c.length) to = c[0]; }
        at = to;
      }
      if (end) { const homes = [0, 7, -7].filter(d => d >= low && d <= high); at = homes.sort((a, c) => Math.abs(a - at) - Math.abs(c - at))[0] ?? 0; }
      let p = key(base, at, plan[b] === 4);
      // A leaning note: a semitone below the next chord note, only in passing.
      if (!strong && !end && len <= 0.5 && rnd() < lv.chroma * 2 && !minor) p -= 1;
      const start = Math.round(t * q), dur = Math.round(len * q); addNote(s, { pitch: p, start, dur, hand, vel: 78 });
      if (len >= 1 && rnd() < lv.pairs) { const under = tones.map(z => z + 7 * Math.floor((at - 2 - z) / 7)).filter(d => at - d >= 2 && at - d <= 7).sort((a, c) => c - a)[0]; if (under !== undefined) addNote(s, { pitch: key(base, under, plan[b] === 4), start, dur, hand, vel: 70 }); }
      t += len;
    });
  }
  // ---- what goes under it
  if (!solo && left !== 'turns' && left !== 'none') for (let b = 0; b < lv.bars; b++) {
    const c = plan[b] > 4 ? plan[b] - 7 : plan[b] === 4 ? -3 : plan[b], v = plan[b] === 4, T = b * bar, put = (d: number, t: number, len: number) => addNote(s, { pitch: key(hL, d, v), start: Math.round((T + t) * q), dur: Math.round(len * q), hand: 'L', vel: 62 }), last = b === lv.bars - 1, beat = den === 8 ? 1.5 : 1, beats = Math.round(bar / beat);
    if (last || left === 'hold') { put(c, 0, bar); if (level > 4) put(c + 4, 0, bar); if (level > 6) put(c + 2, 0, bar); }
    else if (left === 'walk') { if (beats === 4) { put(c, 0, 2); put(c + (rnd() < 0.5 ? 2 : 4), 2, 2); } else { put(c, 0, beat * (beats - 1)); put(c + 2, beat * (beats - 1), beat); } }
    else if (left === 'fifths') { const h = beats === 4 ? 2 : bar; for (let t = 0; t < bar - 0.01; t += h) { put(c, t, h); put(c + 4, t, h); } }
    else if (left === 'chords') { const h = beats === 4 ? 2 : bar; for (let t = 0; t < bar - 0.01; t += h) for (const d of [0, 2, 4]) put(c + d, t, h); }
    else if (left === 'broken') { const e = 0.5, fig = den === 8 ? [0, 2, 4] : [0, 4, 2, 4]; for (let i = 0; i * e < bar - 0.01; i++) put(c + fig[i % fig.length], i * e, e); }
    else if (left === 'oompah') { for (let i = 0; i < beats; i++) { const t = i * beat; if (beats === 2 && den === 8) { put(c - 7, t, 0.5); for (const d of [0, 2, 4]) put(c + d, t + 0.5, 1); } else if (i % 2 === 0 && !(beats === 3 && i)) put(c - (i % 4 === 0 ? 7 : 3), t, beat); else for (const d of [0, 2, 4]) put(c + d, t, beat); } }
    else { const e = den === 8 ? 0.5 : level > 8 ? 0.25 : 0.5, fig = den === 8 ? [-7, -3, 0, 2, 0, -3] : [-7, -3, 0, 2, 4, 2, 0, -3]; for (let i = 0; i * e < bar - 0.01; i++) put(c + fig[i % fig.length], i * e, e); }
  }
  s.notes.sort(byTime); s.endTick = Math.round(lv.bars * bar * q);
  // The hands never share a key.
  for (const n of s.notes) if (n.hand === 'L') { while (s.notes.some(m => m.hand === 'R' && m.pitch <= n.pitch && m.start < n.start + n.dur && m.start + m.dur > n.start) && n.pitch > 30) n.pitch -= 12; }
  s.notes.sort(byTime); autoFinger(s);
  return s;
}
