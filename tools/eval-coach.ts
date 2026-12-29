// How well the coach finds what went wrong: a simulated player makes one known mistake, again and again, on top of ordinary
// human unevenness and a few stray slips. Prints how often the coach's first pick is that place, and names its cause.
// node tools/eval-coach.ts
import { readFileSync, readdirSync } from 'node:fs';
import { PracticeSession, Take, autoFinger, barAt, diagnose, keyAt, readMidi, songKeys, spell, thumbPass } from '../engine/src/index.ts';
import type { Mode, Note, Song } from '../engine/src/index.ts';

const dir = new URL('../app/songs/', import.meta.url).pathname;
const songs = readdirSync(dir).filter(f => f.endsWith('.mid')).map(f => { const s = readMidi(new Uint8Array(readFileSync(dir + f)), { title: f }); autoFinger(s); return s; });
let seed = 1; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());

export interface Fault { kind: string; note: Note; pitch?: number; ms?: number; skip?: boolean }
/** Plays a part of a song three times. The fault happens in at least two of them. */
export function perform(song: Song, mode: Mode, from: number, to: number, fault: Fault | null, noise = 24, slip = 0.004, rounds = Number(process.env.ROUNDS ?? 3)) {
  const s = new PracticeSession(song, { mode, speed: 0.8, loop: { from, to }, countInBeats: 0 }), take = new Take(s, 'midi');
  let now = 1000, done = 0, shift = 0; s.on(e => { if (e.type === 'loop') { done++; shift = 0; } });
  const planned = new Set<string>(), queue: { at: number; pitch: number; vel: number }[] = [], strict = rounds <= 1 ? [0] : [0, 1, 2].filter(() => rnd() < 0.85); while (strict.length < Math.min(2, rounds)) strict.push(strict.includes(0) ? 1 : 0);
  s.play(now); const start = done;
  while (done - start < rounds && now < 4e6) {
    now += 8; const r = done - start, bad = fault && strict.includes(r);
    if (mode === 'flow') for (const n of s.expectedSoon(0.4)) {
      const key = `${n.id}|${r}`; if (planned.has(key)) continue; planned.add(key);
      const t = now + ((s.tempo.toSec(n.start) - s.sec) * 1000) / 0.8 + 12 + gauss() * noise, vel = 70 + gauss() * 8; let pitch = n.pitch, late = 0, skip = rnd() < slip;
      if (rnd() < slip) pitch += rnd() < 0.5 ? 1 : -1;
      if (bad && fault!.note.id === n.id) { if (fault!.pitch) pitch = fault!.pitch; late = fault!.ms ?? 0; skip = !!fault!.skip; }
      if (!skip) queue.push({ at: t + late, pitch, vel });
    } else if (!queue.length) {
      // Waits for its turn: plays what is due, with the usual human delay.
      const due = s.expected(); if (due.length && s.waiting) {
        const f = bad ? due.find(n => n.id === fault!.note.id) : undefined, key = f ? `${f.id}|${r}` : ''; let t = now + 40 + Math.abs(gauss()) * 70;
        if (f && !planned.has(key)) { planned.add(key); if (fault!.ms) t += fault!.ms; if (fault!.pitch) { queue.push({ at: t, pitch: fault!.pitch, vel: 70 }); t += 350; } }
        else if (rnd() < slip * due.length) { queue.push({ at: t, pitch: due[0].pitch + (rnd() < 0.5 ? 2 : -1), vel: 70 }); t += 300; }
        for (const n of due) queue.push({ at: t + Math.abs(gauss()) * 12, pitch: n.pitch, vel: 70 });
      }
    }
    s.advance(now);
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0].at <= now) { const q = queue.shift()!; take.noteOn(q.pitch, q.vel, q.at); take.noteOff(q.pitch, q.at + 120); }
  }
  return { session: s, take };
}

function faults(song: Song, kind: string, from: number, to: number): Fault | null {
  const keys = songKeys(song), pool: Fault[] = [], last: Record<string, Note | undefined> = {};
  for (const n of song.notes) {
    if (!n.hand) continue; const p = last[n.hand]; last[n.hand] = n; if (n.start < from + 480 || n.start >= to - 480 || !p || p.start === n.start) continue;
    const mates = song.notes.filter(x => x.hand === n.hand && x.start === n.start), k = keyAt(keys, n.start), e = spell(n.pitch, k.fifths, k.minor);
    if (kind === 'accidental' && e.alter && mates.length === 1) pool.push({ kind, note: n, pitch: n.pitch - e.alter });
    if (kind === 'swap' && mates.length === 1 && Math.abs(n.pitch - p.pitch) < 8 && !thumbPass(n.hand, p, n) && !e.alter) pool.push({ kind, note: n, pitch: n.pitch + 3 });
    if (kind === 'leap' && mates.length === 1 && Math.abs(n.pitch - p.pitch) >= 9 && !e.alter) pool.push({ kind, note: n, pitch: n.pitch + 2 });
    if (kind === 'crossing' && mates.length === 1 && p.finger && thumbPass(n.hand, p, n) && n.start - p.start <= song.ppq) pool.push({ kind, note: n, skip: true });
    if (kind === 'chord' && mates.length > 1) pool.push({ kind, note: n, skip: true });
    if (kind === 'missed' && mates.length === 1 && !thumbPass(n.hand, p, n) && Math.abs(n.pitch - p.pitch) < 8) pool.push({ kind, note: n, skip: true });
    if (kind === 'rhythm' && mates.length === 1) pool.push({ kind, note: n, ms: rnd() < 0.5 ? -125 : 125 });
    if (kind === 'stop' && mates.length === 1 && !thumbPass(n.hand, p, n) && Math.abs(n.pitch - p.pitch) < 8) pool.push({ kind, note: n, ms: 1600 });
  }
  return pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
}

if (import.meta.url.endsWith(process.argv[1]?.split('/').pop() ?? '-')) {
  const N = Number(process.argv[2] ?? 40), rows: string[] = []; let P = 0, C = 0, T = 0;
  for (const [mode, kinds] of [['flow', ['accidental', 'swap', 'leap', 'crossing', 'chord', 'missed', 'rhythm']], ['wait', ['accidental', 'swap', 'leap', 'stop']]] as const) for (const kind of kinds) {
    let n = 0, place = 0, cause = 0, second = 0; const other: Record<string, number> = {};
    for (let i = 0; n < N && i < N * 6; i++) {
      const song = songs[i % songs.length], bars = new PracticeSession(song).bars, b = Math.floor(rnd() * Math.max(1, bars.length - 9)), from = bars[b].start, to = bars[Math.min(bars.length, b + 8) - 1].end, f = faults(song, kind, from, to); if (!f) continue;
      const { take } = perform(song, mode, from, to, f), d = diagnose(take); n++;
      const hit = (s?: { from: number; to: number; hands: string }) => !!s && s.from <= f.note.start + 5 && s.to >= f.note.start - 5 && (s.hands === 'both' || s.hands === f.note.hand);
      if (hit(d.spots[0])) { place++; if (d.spots[0].cause === kind) cause++; else other[d.spots[0].cause] = (other[d.spots[0].cause] ?? 0) + 1; } else if (d.spots.some(hit)) second++; else other[d.spots[0] ? 'elsewhere' : 'nothing'] = (other[d.spots[0] ? 'elsewhere' : 'nothing'] ?? 0) + 1;
    }
    P += place; C += cause; T += n;
    rows.push(`${mode.padEnd(5)} ${kind.padEnd(11)} n=${n} place first ${Math.round((place / n) * 100)}%  in list ${Math.round(((place + second) / n) * 100)}%  cause right ${Math.round((cause / n) * 100)}%  ${JSON.stringify(other)}`);
  }
  console.log(rows.join('\n')); console.log(`all: place ${Math.round((P / T) * 100)}%, cause ${Math.round((C / T) * 100)}%`);
  // Someone who plays well should not be told off.
  for (const mode of ['flow', 'wait'] as const) { let quiet = 0, whole: Record<string, number> = {}; for (let i = 0; i < N; i++) { const song = songs[i % songs.length], bars = new PracticeSession(song).bars, b = Math.floor(rnd() * Math.max(1, bars.length - 9)); const { take } = perform(song, mode, bars[b].start, bars[Math.min(bars.length, b + 8) - 1].end, null, 24, 0.001); const d = diagnose(take); if (!d.spots.length) quiet++; for (const w of d.whole) whole[w.kind] = (whole[w.kind] ?? 0) + 1; } console.log(`${mode}, clean playing: nothing to fix in ${Math.round((quiet / N) * 100)}% ${JSON.stringify(whole)}`); }
}
