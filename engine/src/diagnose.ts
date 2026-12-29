/**
 * The coach's ear: turns a take into the few things worth working on, each with its exact place, its likely cause and numbers to
 * show for it. It gives reasons, never sentences: the app puts them into words. `drill` turns one of them into practice steps.
 */
import type { HandChoice, PracticeSession } from './practice.ts';
import type { Take } from './take.ts';
import type { Hand, Note, Song } from './types.ts';
import type { LessonStep } from './coach.ts';
import { blurs } from './pedal.ts';
import { keyAt, songKeys, spell } from './theory.ts';
import { barAt } from './time.ts';

export type Cause =
  /** A sharp, flat or natural was forgotten: the key next door with the same letter. */
  | 'accidental'
  /** The same wrong key again and again. */
  | 'swap'
  /** Only part of a chord came. */
  | 'chord'
  /** It goes wrong where the hand has to travel. */
  | 'leap'
  /** It goes wrong where the thumb passes under, or a finger over it. */
  | 'crossing'
  /** Each hand's notes go wrong only where the other hand plays too. */
  | 'together'
  /** The notes are right, one keeps coming early or late. */
  | 'rhythm'
  /** The music halts before a note. */
  | 'stop'
  /** Notes were left out. */
  | 'missed'
  /** A run or passage of which only a part came. */
  | 'thin'
  /** The pedal stayed down while the harmony changed. */
  | 'pedal'
  /** Wrong keys with no pattern. */
  | 'slips';
export interface Spot {
  cause: Cause;
  hands: HandChoice;
  /** First and last note that need work, in ticks. */
  from: number; to: number;
  /** The loop to practise: from the note before to the note after. */
  loop: { from: number; to: number };
  bar: number; lastBar: number;
  /** How bad, from 0. Above 1 is a spot nobody can overhear. */
  weight: number;
  /** It went wrong this many times out of `of`. */
  times: number; of: number;
  /** The note it is about. */
  note?: Note;
  /** The key struck instead. */
  instead?: number;
  /** Rhythm: ms from where it belongs, negative = early. Stop: ms waited. */
  ms?: number;
  /** Notes of the chord that stayed away. */
  gone?: number[];
  /** Semitones the hand has to travel. */
  leap?: number;
  /** The same slip at this many places. */
  places?: number;
  /** Pedal: how long it stayed down, in seconds, and how often the harmony changed meanwhile. */
  secs?: number; changes?: number;
  /** Known from an earlier day. */
  again?: boolean;
}
export type Whole =
  | { kind: 'tooFast'; speed: number }
  /** The music runs away or sinks back, in ms per beat. */
  | { kind: 'rush' | 'drag'; ms: number }
  | { kind: 'early' | 'late'; ms: number }
  /** The accompaniment covers the tune, in MIDI loudness. */
  | { kind: 'balance'; by: number }
  /** Notes of the same length come out unequal, 0.1 = 10%. */
  | { kind: 'uneven'; by: number; hand: Hand };
export interface Praise { kind: 'clean' | 'steady' | 'fixed' | 'most'; /** Most: the part that was right, 0 to 1. */ share?: number; from?: number; to?: number; bars?: number; notes?: number }
export interface Diagnosis { spots: Spot[]; whole: Whole[]; praise: Praise[]; heard: number }

const med = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

interface About { note: Note; tries: number; miss: number; slip: number; wrongs: number[]; off: number[]; stops: number[] }
interface Moment { tick: number; notes: Note[]; bad: number; tries: number; miss: number; slip: number; late: number; stop: number; wrongs: { note: Note; pitch: number }[] }

/** Where in a song the same hand strikes, chord by chord. */
function moments(song: Song, hand: Hand, from: number, to: number): { tick: number; notes: Note[] }[] {
  const out: { tick: number; notes: Note[] }[] = [];
  for (const n of song.notes) { if (n.hand !== hand || n.start < from || n.start >= to) continue; const l = out[out.length - 1]; if (l && n.start - l.tick < song.ppq / 12) l.notes.push(n); else out.push({ tick: n.start, notes: [n] }); }
  return out;
}
const centre = (ns: Note[]) => avg(ns.map(n => n.pitch));

export interface DiagnoseOptions { /** Spots known from before. */ known?: { from: number; to: number; hands: HandChoice }[]; max?: number }

export function diagnose(take: Take, o: DiagnoseOptions = {}): Diagnosis {
  const { session } = take, { song, bars, tempo } = session, { mode, windowMs } = session.settings, timed = mode === 'flow' && !session.settings.anyKey, exact = take.source === 'midi';
  const heard = take.tries.filter(t => t.verdict !== 'missed').length;
  const out: Diagnosis = { spots: [], whole: [], praise: [], heard };
  if (heard < 4) return out;
  const strays = take.slips, keys = songKeys(song), byId = new Map(song.notes.map(n => [n.id, n]));

  // ---- what became of each note
  const about = new Map<number, About>(), at = (n: Note) => { let a = about.get(n.id); if (!a) about.set(n.id, (a = { note: n, tries: 0, miss: 0, slip: 0, wrongs: [], off: [], stops: [] })); return a; };
  for (const t of take.tries) { const a = at(t.note); a.tries++; if (t.verdict === 'missed') a.miss++; else if (timed) a.off.push(t.deltaMs); }
  // A stray key is laid to the note it most likely stood for.
  for (const s of strays) {
    const near = s.due.length ? s.due.map(id => byId.get(id)!) : take.tries.filter(t => t.round === s.round && t.verdict === 'missed' && Math.abs(tempo.toSec(t.note.start) - tempo.toSec(s.tick)) < 0.45 * session.settings.speed).map(t => t.note);
    const n = near.sort((a, b) => Math.abs(a.pitch - s.pitch) - Math.abs(b.pitch - s.pitch))[0];
    if (n && Math.abs(n.pitch - s.pitch) < 13) at(n).wrongs.push(s.pitch);
  }
  // Slips count once per note and round, however many keys were tried.
  const slipped = new Set<string>();
  for (const s of strays) for (const id of s.due) { const a = about.get(id), k = `${id}|${s.round}`; if (a && !slipped.has(k)) { slipped.add(k); if (a.wrongs.includes(s.pitch)) a.slip++; } }

  // ---- time: the player's own small delay is nobody's fault, and neither is the device's
  const all = [...about.values()].flatMap(a => a.off), usual = med(all), lag = Math.max(-60, Math.min(60, usual));
  if (timed && all.length >= 8 && Math.abs(usual) > 75) out.whole.push({ kind: usual < 0 ? 'early' : 'late', ms: Math.round(usual) });

  // ---- halts, against how long the player usually takes
  const line = take.keys.filter(k => k.note), pauses: { note: Note; extra: number; want: number }[] = [];
  if (mode === 'wait' || mode === 'perform') {
    const pace = mode === 'perform' ? session.pace : session.settings.speed;
    for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; if (a.round !== b.round || b.note!.start <= a.note!.start) continue; const want = ((tempo.toSec(b.note!.start) - tempo.toSec(a.note!.start)) * 1000) / pace; pauses.push({ note: b.note!, extra: b.at - a.at - want, want }); }
    const base = med(pauses.map(p => p.extra)), spread = med(pauses.map(p => Math.abs(p.extra - base)));
    for (const p of pauses) if (p.extra - base > Math.max(700, spread * 5, p.want * 0.9)) for (const a of about.values()) if (a.note.start === p.note.start) a.stops.push(p.extra - Math.min(0, base)); // both hands may be due, and either can be the reason
  }

  // ---- moments that went wrong, hand by hand
  const first = Math.min(...[...about.values()].map(a => a.note.start)), last = Math.max(...[...about.values()].map(a => a.note.start)) + 1;
  const raw: { hand: Hand; list: Moment[]; all: { tick: number; notes: Note[] }[]; i: number; j: number }[] = [];
  for (const hand of ['R', 'L'] as const) {
    const ms = moments(song, hand, first, last);
    const judged: (Moment | null)[] = ms.map(m => {
      const as = m.notes.map(n => about.get(n.id)).filter((a): a is About => !!a); if (!as.length) return null;
      const tries = Math.max(...as.map(a => a.tries)), miss = Math.max(...as.map(a => a.miss)), slip = Math.max(...as.map(a => a.slip));
      const offs = as.flatMap(a => a.off), stops = as.flatMap(a => a.stops);
      const x: Moment = { tick: m.tick, notes: m.notes, tries, miss, slip, late: offs.length ? med(offs) - lag : 0, stop: stops.length / Math.max(1, tries) > 0.34 ? med(stops) : 0, bad: 0, wrongs: as.flatMap(a => a.wrongs.map(pitch => ({ note: a.note, pitch }))) };
      return x;
    });
    // Late against its neighbours, so that a passage that drags as a whole is told apart from one note that is wrong.
    const lates = judged.map(m => m?.late ?? 0), local = lates.map((_, i) => med(lates.slice(Math.max(0, i - 3), i + 4)));
    judged.forEach((m, i) => {
      if (!m) return;
      const rhythm = timed && Math.abs(lates[i] - local[i]) > windowMs * 0.42 && Math.abs(lates[i]) > windowMs * 0.3;
      if (!rhythm) m.late = 0;
      // Once in three rounds or more is chance, not a habit.
      if (m.tries >= 3 && m.miss + m.slip === 1) m.miss = m.slip = 0;
      m.bad = Math.min(1, (m.miss + m.slip * 0.8) / m.tries + (m.stop ? 0.5 : 0) + (rhythm ? 0.45 : 0));
    });
    // Neighbours that fail belong together, with at most one good moment between them, and never more than two bars.
    for (let i = 0; i < judged.length; i++) {
      if (!judged[i] || judged[i]!.bad < 0.2) continue;
      let j = i; const span = 2 * (barAt(bars, ms[i].tick).end - barAt(bars, ms[i].tick).start);
      for (let k = i + 1; k < judged.length && k - j <= 2 && ms[k].tick - ms[i].tick < span; k++) if (judged[k] && judged[k]!.bad >= 0.2) j = k;
      raw.push({ hand, list: judged.slice(i, j + 1).filter((m): m is Moment => !!m && m.bad >= 0.2), all: ms, i, j });
      i = j;
    }
  }

  const both = session.settings.hands === 'both';
  const spots: Spot[] = raw.map(r => {
    const { hand, list, all: ms, i, j } = r, worst = list.reduce((a, b) => (b.bad > a.bad + 1e-6 ? b : a));
    const weight = list.reduce((s, m) => s + m.bad, 0) / Math.sqrt(list.length) * Math.min(1, 0.55 + 0.15 * worst.tries);
    const key = (n: Note) => { const k = keyAt(keys, n.start); return spell(n.pitch, k.fifths, k.minor); };
    const s: Spot = { cause: 'missed', hands: hand, from: ms[i].tick, to: ms[j].tick, loop: { from: 0, to: 0 }, bar: barAt(bars, ms[i].tick).index, lastBar: barAt(bars, ms[j].tick).index, weight, times: Math.max(1, Math.min(worst.tries, worst.miss + worst.slip || Math.round(worst.tries * worst.bad))), of: worst.tries, note: worst.notes[0] };
    // The wrong key heard most, for the note that suffers most.
    const seen = new Map<string, { note: Note; pitch: number; n: number }>();
    for (const m of list) for (const w of m.wrongs) { const k = `${w.note.id}|${w.pitch}`, x = seen.get(k); if (x) x.n++; else seen.set(k, { ...w, n: 1 }); }
    const top = [...seen.values()].sort((a, b) => b.n - a.n)[0], total = list.reduce((x, m) => x + m.miss + m.slip, 0);
    const k = ms.findIndex(m => m.tick === worst.tick), prev = ms[k - 1], jump = prev ? Math.min(...worst.notes.map(n => Math.min(...prev.notes.map(p => Math.abs(p.pitch - n.pitch))))) : 0;
    const travel = prev ? Math.abs(centre(worst.notes) - centre(prev.notes)) : 0;
    const passes = !!prev && worst.notes.length === 1 && prev.notes.length === 1 && worst.notes[0].finger > 0 && prev.notes[0].finger > 0 && thumbPass(hand, prev.notes[0], worst.notes[0]);
    const wrongKeys = list.some(m => m.miss + m.slip > 0);
    if (wrongKeys) {
      const e = top && key(top.note), natural = e ? top.note.pitch - e.alter : 0;
      if (top && e && Math.abs(top.pitch - top.note.pitch) === 1 && ((e.alter && top.pitch === natural) || (!e.alter && Math.abs(keyAt(keys, top.note.start).fifths) > 0 && letterOf(top.pitch, keyAt(keys, top.note.start)) === e.step)) && top.n >= Math.max(1, total * 0.34)) { s.cause = 'accidental'; s.note = top.note; s.instead = top.pitch; s.times = top.n; s.of = Math.max(top.n, about.get(top.note.id)!.tries); }
      else if (worst.notes.length > 1 && !worst.wrongs.length && worst.notes.some(n => (about.get(n.id)?.miss ?? 0) < (about.get(n.id)?.tries ?? 0))) { s.cause = 'chord'; s.gone = worst.notes.filter(n => (about.get(n.id)?.miss ?? 0) / Math.max(1, about.get(n.id)?.tries ?? 1) > 0.3).map(n => n.pitch); if (!s.gone.length) s.gone = undefined; }
      else if (jump >= 8 || travel >= 10) { s.cause = 'leap'; s.leap = Math.round(Math.max(jump, travel)); }
      else if (passes) s.cause = 'crossing';
      else if (top && top.n >= 2 && top.n >= total * 0.5) { s.cause = 'swap'; s.note = top.note; s.instead = top.pitch; s.times = top.n; s.of = Math.max(top.n, about.get(top.note.id)!.tries); }
      else s.cause = list.reduce((x, m) => x + m.slip, 0) + (top ? 1 : 0) > list.reduce((x, m) => x + m.miss, 0) ? 'slips' : 'missed';
      // What was struck instead is worth saying even when it is no habit.
      if ((s.cause === 'missed' || s.cause === 'slips') && top && list.length === 1) { s.note = top.note; s.instead = top.pitch; }
    } else if (worst.stop) { s.cause = jump >= 8 || travel >= 10 ? 'leap' : passes ? 'crossing' : 'stop'; s.ms = Math.round(worst.stop); s.leap = s.cause === 'leap' ? Math.round(Math.max(jump, travel)) : undefined; }
    else { s.cause = 'rhythm'; s.ms = Math.round(worst.late); }
    return s;
  });

  // Both hands in trouble at the same place, and neither for a reason of its own: they do not fit together yet.
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    const a = spots[i], b = spots[j]; if (!both || a.hands === b.hands || a.hands === 'both' || b.hands === 'both' || a.to < b.from - song.ppq || b.to < a.from - song.ppq) continue;
    const own = (s: Spot) => ['accidental', 'swap', 'leap'].includes(s.cause) && s.of > 1;
    if (own(a) && own(b)) continue;
    const keep = a.weight >= b.weight ? a : b, plain = !own(a) && !own(b);
    spots[i] = { ...keep, from: Math.min(a.from, b.from), to: Math.max(a.to, b.to), bar: Math.min(a.bar, b.bar), lastBar: Math.max(a.lastBar, b.lastBar), hands: 'both', weight: Math.hypot(a.weight, b.weight), cause: a.cause === 'stop' && b.cause === 'stop' ? 'stop' : plain ? 'together' : keep.cause, ...(plain ? { instead: undefined, gone: undefined } : {}) };
    spots.splice(j--, 1);
  }
  // The same wrong key for the same note, at several places, is one habit with one cure.
  for (let i = 0; i < spots.length; i++) { const a = spots[i]; if (a.instead === undefined || !a.note) continue; for (let j = i + 1; j < spots.length; j++) { const b = spots[j]; if (b.instead !== a.instead || b.note?.pitch !== a.note.pitch || b.hands !== a.hands) continue; a.places = (a.places ?? 1) + 1; a.weight = Math.hypot(a.weight, b.weight) * 1.15; if (a.cause === 'missed' || a.cause === 'slips') a.cause = 'swap'; spots.splice(j--, 1); } }
  // The pedal, where it stayed down through many harmonies.
  if (exact && mode !== 'wait' && take.feet.length) {
    const t0 = take.keys[0]?.at ?? 0, feet: [number, number][] = []; let on: number | null = null; for (const f of take.feet) { if (f.down) on ??= f.at; else if (on !== null) { feet.push([(on - t0) / 1000, (f.at - t0) / 1000]); on = null; } } if (on !== null) feet.push([(on - t0) / 1000, ((take.keys.at(-1)?.at ?? on) - t0) / 1000]);
    const b = blurs(feet, take.keys.map(k => ({ t: (k.at - t0) / 1000, pitch: k.pitch, vel: k.vel }))).sort((a, c) => c.changes - a.changes)[0], in_ = b ? take.keys.filter(k => k.note && (k.at - t0) / 1000 >= b.from && (k.at - t0) / 1000 <= b.to) : [];
    if (b && in_.length) { const from = in_[0].note!.start, to = Math.max(from, in_.at(-1)!.note!.start); spots.push({ cause: 'pedal', hands: 'both', from, to, loop: { from: 0, to: 0 }, bar: barAt(bars, from).index, lastBar: barAt(bars, to).index, weight: 0.6 + Math.min(1, b.changes / 12), times: 1, of: 1, secs: b.to - b.from, changes: b.changes }); }
  }
  for (const s of spots) {
    s.loop = around(session, s);
    if (o.known?.some(k => k.from <= s.to && k.to >= s.from && (k.hands === s.hands || k.hands === 'both' || s.hands === 'both'))) { s.again = true; s.weight *= 1.3; }
  }
  spots.sort((a, b) => b.weight - a.weight || a.from - b.from);
  out.spots = spots.filter(s => s.weight > 0.28).slice(0, o.max ?? 3);

  // ---- the piece as a whole
  const g = take.grade();
  const share = g.total ? (g.hit - take.tries.filter(t => t.verdict !== 'missed' && t.slips).length) / g.total : 1;
  if (g.total >= 12 && share < 0.72 && session.settings.speed > 0.45 && mode !== 'perform') out.whole.push({ kind: 'tooFast', speed: Math.max(0.4, Math.round(session.settings.speed * (share < 0.5 ? 0.6 : 0.75) * 20) / 20) });
  if (timed && all.length >= 16) { const d = drift(take, lag); if (d) out.whole.push(d); }
  if (exact && timed) for (const hand of ['R', 'L'] as const) { const u = unevenness(take, hand); if (u !== null && u > 0.17) out.whole.push({ kind: 'uneven', by: Math.round(u * 100) / 100, hand }); }
  if (exact && both && mode !== 'wait') { const b = loudness(take, 'L'), a = loudness(take, 'R'); if (a && b && a.n >= 12 && b.n >= 12 && b.mean - a.mean > 5) out.whole.push({ kind: 'balance', by: Math.round(b.mean - a.mean) }); }

  // ---- what went well, from the longest stretch without a fault
  let run = 0, best = 0, bestTo = -1;
  const bad = new Set(take.tries.filter(t => t.verdict === 'missed' || t.slips).map(t => barAt(bars, t.note.start).index)), played = new Set(take.tries.map(t => barAt(bars, t.note.start).index));
  for (const s of strays) bad.add(barAt(bars, s.tick).index);
  for (const b of bars) { if (played.has(b.index) && !bad.has(b.index)) { if (++run > best) { best = run; bestTo = b.index; } } else if (bad.has(b.index)) run = 0; }
  for (const k of o.known ?? []) if (take.tries.some(t => t.note.start >= k.from && t.note.start <= k.to) && !raw.some(r => r.all[r.i].tick <= k.to && r.all[r.j].tick >= k.from)) out.praise.push({ kind: 'fixed', from: barAt(bars, k.from).index, to: barAt(bars, k.to).index });
  if (g.total >= 60 && g.clean / g.total >= 0.9 && strays.length < g.total * 0.1) out.praise.push({ kind: 'most', share: g.clean / g.total, notes: g.total });
  if (best >= 2 || (best && bars.length < 3)) out.praise.push({ kind: 'clean', from: bestTo - best + 1, to: bestTo, bars: best });
  if (timed && all.length >= 12 && med(all.map(x => Math.abs(x - usual))) < 28) out.praise.push({ kind: 'steady' });
  return out;
}

const NAT: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** The letter a key would have here if it were meant as an altered note of the same name. */
function letterOf(pitch: number, k: { fifths: number }): string {
  const pc = pitch % 12; if ([1, 3, 6, 8, 10].includes(pc)) return Object.keys(NAT).find(l => (NAT[l] + (k.fifths > 0 ? 1 : 11)) % 12 === pc)!;
  return Object.keys(NAT).find(l => NAT[l] === pc)!;
}
/** Does the hand turn here: the thumb under a finger, or a finger over the thumb? */
export function thumbPass(hand: Hand, a: Note, b: Note): boolean {
  const up = b.pitch > a.pitch, out = hand === 'R' ? up : !up;
  if (a.pitch === b.pitch || Math.abs(a.pitch - b.pitch) > 5) return false;
  return out ? b.finger === 1 && a.finger > 1 : a.finger === 1 && b.finger > 1;
}

/** A loop from the note before a spot to the note after it, never shorter than two beats. */
export function around(session: PracticeSession, s: { from: number; to: number; hands: HandChoice }): { from: number; to: number } {
  const { song, bars } = session, mine = [...new Set(song.notes.filter(n => n.hand && (s.hands === 'both' || n.hand === s.hands)).map(n => n.start))].sort((a, b) => a - b);
  const near = song.ppq / 12, before = mine.filter(t => t < s.from - near), after = mine.filter(t => t > s.to + near);
  let from = before.at(-1) ?? s.from; const b = barAt(bars, s.from);
  // Not further back than a bar: a long rest helps nobody.
  if (s.from - from > b.end - b.start) from = s.from;
  let to = after[1] ?? bars[bars.length - 1].end;
  if (after[0] !== undefined && to - after[0] > b.end - b.start) to = barAt(bars, after[0]).end;
  for (let i = before.length - 2; to - from < b.beat * 2 && i >= 0; i--) from = before[i];
  return { from, to };
}

/** Speed-up or slow-down within runs of notes, once it adds up to something. */
function drift(take: Take, lag: number): Whole | null {
  const { tempo, song } = take.session, per = tempo.toSec(song.ppq) || 0.5, slopes: { s: number; w: number }[] = [];
  const hits = take.tries.filter(t => t.at !== null);
  for (let i = 0; i + 8 <= hits.length;) {
    // About six beats at a time: over a few quick notes chance looks like a trend.
    let j = i; while (j < hits.length && hits[j].round === hits[i].round && tempo.toSec(hits[j].note.start) - tempo.toSec(hits[i].note.start) < per * 6.5) j++;
    const part = hits.slice(i, j), long = part.length ? tempo.toSec(part[part.length - 1].note.start) - tempo.toSec(part[0].note.start) : 0; i = Math.max(i + 1, j - (part.length >> 1)); if (part.length < 8 || long < per * 4) continue;
    const x = part.map(t => tempo.toSec(t.note.start) / per), y = part.map(t => t.deltaMs - lag), mx = avg(x), my = avg(y);
    const v = x.reduce((a, q) => a + (q - mx) ** 2, 0); if (!v) continue;
    slopes.push({ s: x.reduce((a, q, k) => a + (q - mx) * (y[k] - my), 0) / v, w: 1 });
  }
  if (slopes.length < 3) return null;
  const s = med(slopes.map(x => x.s)), same = slopes.filter(x => Math.sign(x.s) === Math.sign(s)).length / slopes.length;
  return Math.abs(s) > 9 && same > 0.75 ? { kind: s < 0 ? 'rush' : 'drag', ms: Math.round(Math.abs(s)) } : null;
}

/** How unequal notes of equal length are, for one hand: the usual difference between neighbours over their length. Null without enough of them. */
export function unevenness(take: Take, hand: Hand | null): number | null {
  // Hands that play together are judged one by one, and the worse one counts.
  if (!hand) { const r = unevenness(take, 'R'), l = unevenness(take, 'L'); return r === null ? l : l === null ? r : Math.max(r, l); }
  const { tempo } = take.session, speed = take.session.settings.speed, k = take.line(hand), r: number[] = [];
  for (let i = 1; i < k.length; i++) {
    const a = k[i - 1], b = k[i], want = ((tempo.toSec(b.note.start) - tempo.toSec(a.note.start)) * 1000) / speed; if (a.round !== b.round || want < 60 || want > 700) continue;
    const c = k[i + 1]; if (!c || c.round !== b.round) continue; const next = ((tempo.toSec(c.note.start) - tempo.toSec(b.note.start)) * 1000) / speed; if (Math.abs(next - want) > want * 0.05) continue;
    r.push(Math.abs((c.at - b.at) - (b.at - a.at)) / (c.at - a.at) * 2);
  }
  return r.length >= 5 ? avg(r) / Math.SQRT2 : null;
}
export function loudness(take: Take, hand: Hand | null, from = -Infinity, to = Infinity): { mean: number; spread: number; n: number } | null {
  const v = take.line(hand).filter(k => k.note.start >= from && k.note.start < to).map(k => k.vel); if (!v.length) return null;
  const mean = avg(v); return { mean, spread: Math.sqrt(avg(v.map(x => (x - mean) ** 2))), n: v.length };
}

/** Practice for one spot: slow and exact, then in time, then back in its surroundings. Titles are for the app to write: `tag` says which step it is. */
export interface DrillStep extends LessonStep { tag: 'climb' | 'blind' | 'joined' | 'tap' | 'back' }
/**
 * Practice for one spot: the hand that has the trouble from very slow up to speed, once without the notes, then both hands slowly
 * again, and at last with the bars around it.
 */
export function drill(session: PracticeSession, s: Spot, speed = session.settings.speed, low = 0.1): DrillStep[] {
  const { bars, song } = session, top = Math.min(1, Math.max(0.3, speed)), from = Math.min(low, top), loop = s.loop, five = (v: number) => Math.max(0.1, Math.round(v * 20) / 20);
  const b = barAt(bars, s.from), wide = { from: bars[Math.max(0, b.index - 1)].start, to: bars[Math.min(bars.length - 1, barAt(bars, s.to).index + 1)].end };
  const inside = (h: Hand) => song.notes.some(n => n.hand === h && n.start >= loop.from && n.start < loop.to), two = inside('R') && inside('L');
  const climb = (hands: HandChoice, start = from): DrillStep => ({ tag: hands === 'both' && two ? 'joined' : 'climb', title: '', settings: { mode: 'flow', hands, loop, playOther: false }, climb: { from: start, to: top }, goal: { accuracy: 0.95 }, anchors: hands === 'both' && two });
  const blind = (hands: HandChoice): DrillStep => ({ tag: 'blind', title: '', settings: { mode: 'flow', hands, speed: five(top * 0.7), loop, playOther: false }, blind: true, goal: { accuracy: 0.9 } });
  const back: DrillStep = { tag: 'back', title: '', settings: { mode: 'flow', hands: 'both', loop: wide }, climb: { from: five(top * 0.8), to: top }, goal: { accuracy: 0.88 } };
  const one = (h: HandChoice) => [climb(h), blind(h)];
  if (s.cause === 'pedal') return [climb('both', Math.max(from, five(top * 0.4))), back];
  if (s.cause === 'rhythm') return [{ tag: 'tap', title: '', settings: { mode: 'flow', hands: s.hands, speed: five(top * 0.7), loop, metronome: true, countInBeats: Math.max(2, Math.round((b.end - b.start) / b.beat)), anyKey: true }, goal: { accuracy: 0.9 }, rounds: 2 }, climb(s.hands, Math.max(from, five(top * 0.4))), back];
  if (s.hands === 'both' && two) return [...one('R'), ...one('L'), climb('both'), back];
  return [...one(s.hands), ...(two ? [climb('both')] : []), back];
}
