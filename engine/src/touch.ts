/** How it was played, beyond the right notes: smooth or short, loud or soft, pedal. Needs a MIDI piano, which reports releases and loudness. */
import { loudness, unevenness } from './diagnose.ts';
import type { Take } from './take.ts';
import type { Hand } from './types.ts';

/** What a lesson can ask of the sound. Places are in quarter notes from the start. */
export type SoundGoal =
  | { kind: 'smooth'; hand?: Hand }
  | { kind: 'short'; hand?: Hand }
  | { kind: 'even'; hand?: Hand }
  | { kind: 'contrast'; loud: [number, number][]; soft: [number, number][] }
  /** Louder towards the first place, softer from there on. */
  | { kind: 'swell'; top: number }
  | { kind: 'balance'; over: Hand }
  /** The pedal changes with each of these chords: up as it sounds, down again right after. */
  | { kind: 'pedal'; at: number[] }
  /** The highest note of each chord sings out. */
  | { kind: 'top'; hand: Hand };
export interface SoundResult { kind: SoundGoal['kind']; /** 0 to 1. */ score: number; passed: boolean; /** The thing to say about it. */ note: 'good' | 'gaps' | 'long' | 'uneven' | 'flat' | 'covered' | 'pedalLate' | 'pedalHeld' | 'pedalNone' | 'few'; value?: number }

export function judgeSound(take: Take, g: SoundGoal): SoundResult {
  const q = take.session.song.ppq, res = (score: number, passAt: number, note: SoundResult['note'], value?: number): SoundResult => ({ kind: g.kind, score, passed: score >= passAt, note: score >= passAt ? 'good' : note, value });
  if (g.kind === 'smooth' || g.kind === 'short') {
    const k = take.line(g.hand ?? null); let ok = 0, n = 0;
    for (const hand of ['R', 'L'] as const) { const l = k.filter(x => x.note.hand === hand); for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i]; let j = i + 1; while (j < l.length && l[j].note.start === a.note.start) j++;
      const b = l[j]; if (!b || b.round !== a.round || a.up === null || b.note.start - a.note.start > q * 4.1 || b.note.start - a.note.start - a.note.dur > q / 4) continue;
      const gap = a.up - b.at, whole = b.at - a.at; n++;
      // The same key twice cannot be joined, so there a short lift is smooth enough.
      if (g.kind === 'smooth' ? (a.pitch === b.pitch ? gap > -260 : gap > -45 && gap < Math.max(180, whole * 0.6)) : a.up - a.at < Math.max(110, whole * 0.55)) ok++;
    } }
    return n < 4 ? { kind: g.kind, score: 0, passed: false, note: 'few' } : res(ok / n, 0.75, g.kind === 'smooth' ? 'gaps' : 'long');
  }
  if (g.kind === 'even') { const u = unevenness(take, g.hand ?? null); return u === null ? { kind: 'even', score: 0, passed: false, note: 'few' } : res(Math.max(0, 1 - u * 3), 0.6, 'uneven', Math.round(u * 100)); }
  if (g.kind === 'contrast') {
    const all = (r: [number, number][]) => { const l = r.map(([a, b]) => loudness(take, null, a * q, b * q)).filter(x => !!x); const n = l.reduce((s, x) => s + x!.n, 0); return n ? l.reduce((s, x) => s + x!.mean * x!.n, 0) / n : null; };
    const a = all(g.loud), b = all(g.soft); if (a === null || b === null) return { kind: 'contrast', score: 0, passed: false, note: 'few' };
    return res(Math.max(0, Math.min(1, (a - b) / 28)), 0.5, 'flat', Math.round(a - b));
  }
  if (g.kind === 'swell') {
    const k = take.line(); if (k.length < 6) return { kind: 'swell', score: 0, passed: false, note: 'few' };
    const want = k.map(x => -Math.abs(x.note.start / q - g.top)), mw = want.reduce((a, b) => a + b, 0) / k.length, mv = k.reduce((a, x) => a + x.vel, 0) / k.length;
    let c = 0, dw = 0, dv = 0; k.forEach((x, i) => { c += (want[i] - mw) * (x.vel - mv); dw += (want[i] - mw) ** 2; dv += (x.vel - mv) ** 2; });
    const r = dw && dv ? c / Math.sqrt(dw * dv) : 0; return res(Math.max(0, r) * Math.min(1, Math.sqrt(dv / k.length) / 5), 0.45, 'flat');
  }
  if (g.kind === 'balance' || g.kind === 'top') {
    let over: number | null = null;
    if (g.kind === 'balance') { const a = loudness(take, g.over), b = loudness(take, g.over === 'R' ? 'L' : 'R'); if (a && b) over = a.mean - b.mean; }
    else { const by = new Map<string, number[]>(); for (const k of take.line(g.hand).sort((a, b) => a.pitch - b.pitch)) { const id = `${k.round}|${k.note.start}`; by.set(id, [...(by.get(id) ?? []), k.vel]); } const d = [...by.values()].filter(v => v.length > 1).map(v => v[v.length - 1] - v.slice(0, -1).reduce((a, b) => a + b, 0) / (v.length - 1)); if (d.length >= 3) over = d.reduce((a, b) => a + b, 0) / d.length; }
    return over === null ? { kind: g.kind, score: 0, passed: false, note: 'few' } : res(Math.max(0, Math.min(1, over / 16)), 0.5, 'covered', Math.round(over));
  }
  // Pedal: for each change, the moment the new chord sounded, and what the foot did around it.
  if (!take.feet.some(f => f.down)) return { kind: 'pedal', score: 0, passed: false, note: 'pedalNone' };
  let ok = 0, n = 0, late = 0, stuck = 0;
  for (const p of g.at) for (const k of take.keys.filter(x => x.note && Math.abs(x.note.start - p * q) < q / 12).filter((x, i, a) => a.findIndex(y => y.round === x.round) === i)) {
    n++; const t = k.at, was = take.feet.filter(f => f.at < t - 60).at(-1)?.down ?? false, up = take.feet.find(f => !f.down && f.at >= t - 60 && f.at < t + 450), down = take.feet.find(f => f.down && f.at >= (up?.at ?? t - 120) && f.at < t + 900);
    // The first press has nothing to clear.
    if (!was ? !!down : up && down && up.at < t + 260) ok++; else if (was && !up) stuck++; else late++;
  }
  return n ? res(ok / n, 0.7, stuck > late ? 'pedalHeld' : 'pedalLate') : { kind: 'pedal', score: 0, passed: false, note: 'few' };
}
