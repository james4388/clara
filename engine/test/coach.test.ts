import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fb from '../src/index.ts';

const song = (r: string, l = '') => { const s = fb.emptySong(); fb.writeLine(s, 'R', r); if (l) fb.writeLine(s, 'L', l); fb.autoFinger(s); return s; };
const R = 'c4:1 d4 e4 f4 g4 a4 g4 f4 e4 d4 c4 e4 d4 c4 b3 d4 c4:4', L = 'c3:2 g3 c3 f3 c3 g3 g2 g3 c3:4';
/** Plays a session to its end. `how` changes what is struck. */
function play(p: fb.PracticeSession, t: fb.Take, how: (n: fb.Note, round: number) => { pitch?: number; skip?: boolean; late?: number; vel?: number } = () => ({}), rounds = 1): void {
  let now = 1000, round = 0; const due: { at: number; up?: number; pitch: number; vel: number }[] = []; let last = -1; p.on(e => { if (e.type === 'loop') { round++; last = -1; } });
  p.play(now);
  for (let k = 0; k < 4e5 && p.playing && round < rounds; k++) {
    now += 5; p.advance(now); if (p.countingIn || p.restLeft) continue;
    for (const n of p.song.notes) if (p.isMine(n) && n.start > last && n.start <= p.tick) { const h = how(n, round); if (!h.skip) due.push({ at: now + (h.late ?? 0), pitch: h.pitch ?? n.pitch, vel: h.vel ?? 80 }); }
    last = Math.max(last, p.tick);
    for (let i = due.length - 1; i >= 0; i--) if (due[i].at <= now) { const d = due.splice(i, 1)[0]; t.noteOn(d.pitch, d.vel, now); t.noteOff(d.pitch, now + 150); }
  }
  p.pause();
}

test('clean playing gives praise and nothing to work on', () => {
  const p = new fb.PracticeSession(song(R, L), { mode: 'flow' }), t = new fb.Take(p); play(p, t); const d = fb.diagnose(t);
  assert.equal(d.spots.length, 0); assert.ok(d.praise.some(x => x.kind === 'clean')); assert.ok(t.grade().score > 0.99);
});
test('one wrong key at one place is found there, with the key that was struck', () => {
  const s = song(R, L), p = new fb.PracticeSession(s, { mode: 'flow', loop: { from: 0, to: s.endTick } }), t = new fb.Take(p), bad = s.notes.filter(n => n.hand === 'R')[9];
  play(p, t, n => (n === bad ? { pitch: n.pitch + 2 } : {}), 3); const d = fb.diagnose(t);
  assert.equal(d.spots[0].cause, 'swap'); assert.equal(d.spots[0].note!.id, bad.id); assert.equal(d.spots[0].instead, bad.pitch + 2); assert.equal(d.spots[0].hands, 'R');
});
test('a finger that brushes the next key is no mistake', () => {
  const p = new fb.PracticeSession(song(R, L), { mode: 'flow' }), t = new fb.Take(p); let k = 0;
  const off = p.on(e => { if (e.type === 'result' && k++ % 6 === 2) t.noteOn(e.result.note.pitch + 1, 9, 0); }); play(p, t); off();
  assert.ok(t.strays.length > 3); assert.equal(t.slips.length, 0); assert.ok(t.grade().score > 0.99);
});
test('the same slip at several places is one thing to work on', () => {
  const s = song('c4:1 e4 g4 e4 d4 f4 a4 f4 c4 e4 g4 e4 d4 f4 a4 f4 c4 e4 g4 e4 c4:4'), p = new fb.PracticeSession(s, { mode: 'flow', loop: { from: 0, to: s.endTick } }), t = new fb.Take(p);
  play(p, t, n => (n.pitch === 69 ? { pitch: 67 } : {}), 3); const d = fb.diagnose(t); assert.equal(d.spots.length, 1); assert.equal(d.spots[0].places, 2);
});
test('practice for a spot goes from very slow up, once without the notes, and back into the piece', () => {
  const s = song(R, L), p = new fb.PracticeSession(s), n = s.notes.filter(x => x.hand === 'R')[9], spot: fb.Spot = { cause: 'swap', hands: 'R', from: n.start, to: n.start, loop: fb.around(p, { from: n.start, to: n.start, hands: 'R' }), bar: 2, lastBar: 2, weight: 1, times: 1, of: 1 };
  const d = fb.drill(p, spot, 1); assert.deepEqual(d.map(x => x.tag), ['climb', 'blind', 'joined', 'back']); assert.equal(d[0].climb!.from, 0.1); assert.equal(d[0].climb!.to, 1); assert.ok(d[2].anchors); assert.ok(d[0].settings.loop!.from < n.start && d[0].settings.loop!.to > n.start);
});
test('a song is learned a few bars at a time: right hand, left hand, both', () => {
  const s = song(R, L), p = new fb.PracticeSession(s), l = fb.planSong(s, p.bars), a = l.parts![0], st = l.steps.slice(a.from, a.to);
  assert.equal(st[1].settings.hands, 'R'); assert.ok(st[1].climb && st[1].climb.from === 0.1); assert.ok(st[2].blind); assert.equal(st[3].settings.hands, 'L'); assert.ok(st[4].blind); assert.equal(st[5].settings.hands, 'both'); assert.ok(st[5].anchors);
  assert.equal(l.parts!.at(-1)!.to, l.steps.length); l.parts!.forEach((x, i) => { if (i) assert.equal(x.from, l.parts![i - 1].to); });
});
test('a step climbs after good rounds, comes down after two bad ones, and shows hidden notes again after a miss', () => {
  const s = song(R), p = new fb.PracticeSession(s, { mode: 'flow' }), loop = { from: 0, to: s.endTick }, seen: string[] = [];
  const run = new fb.LessonRunner(p, { title: '', steps: [{ title: '', settings: { mode: 'flow', hands: 'R', loop }, climb: { from: 0.1, to: 0.6 }, goal: { accuracy: 0.9 } }, { title: '', settings: { mode: 'flow', hands: 'R', loop, speed: 1 }, blind: true, goal: { accuracy: 0.9 } }] }, e => { seen.push(e.type + ('speed' in e ? ' ' + e.speed : 'on' in e ? ' ' + e.on : '')); });
  run.start(); assert.equal(p.settings.speed, 0.1); assert.equal(p.settings.metronome, false); assert.ok(p.settings.leadIn > 0); assert.ok(p.settings.windowMs > 300);
  const t = new fb.Take(p); play(p, t, (_, r) => (r === 1 || r === 2 ? { skip: true } : {}), 6);
  assert.deepEqual(seen.filter(x => !x.startsWith('step')).slice(0, 6), ['faster 0.3', 'again', 'again', 'slower 0.2', 'faster 0.4', 'faster 0.6']); assert.ok(seen.includes('passed'));
  seen.length = 0; run.go(1); play(p, t, (_, r) => (r === 0 ? { skip: true } : {}), 3); assert.deepEqual(seen.slice(1), ['again', 'peek true', 'peek false', 'passed']); run.stop(); assert.equal(p.settings.windowMs, 180);
});
test('a first note that comes a little early, before the count is over, is taken', () => {
  const s = song('c4:1 d4 e4 f4'), p = new fb.PracticeSession(s, { mode: 'flow', countInBeats: 4 }), seen: string[] = []; p.on(e => { if (e.type === 'result' || e.type === 'wrong') seen.push(e.type === 'result' ? e.result.verdict : 'wrong'); });
  p.play(0); let t = 0; while (p.countInLeft > 0.12) p.advance(t += 5); p.noteOn(60, 80, t); assert.deepEqual(seen, ['early']); const q = new fb.PracticeSession(s, { mode: 'flow', countInBeats: 4 }); q.play(0); q.advance(100); assert.equal(q.noteOn(60, 80, 100), null);
});
test('a rhythm can be tapped on any key', () => {
  const s = song('c4:1 d4 e4:2 c4:1 d4 e4:2'), p = new fb.PracticeSession(s, { mode: 'flow', anyKey: true }), t = new fb.Take(p); play(p, t, () => ({ pitch: 60 })); assert.equal(t.grade().missed, 0);
});
test('a part cut from a song starts at nothing and keeps its hands', () => { const s = song(R, L), c = fb.cutSong(s, 1920, 3840); assert.equal(Math.min(...c.notes.map(n => n.start)), 0); assert.ok(c.notes.some(n => n.hand === 'L') && c.notes.some(n => n.hand === 'R')); assert.ok(c.notes.length < s.notes.length); });

// ---- recordings
/** Plays a song freely, as a recording. */
function record(s: fb.Song, how: (n: fb.Note, i: number) => { pitch?: number; skip?: boolean; vel?: number } | void = () => {}, feet: [number, number][] = []): fb.Song {
  const { tempo } = fb.songTimes(s), r = new fb.Recorder(), at = (tick: number) => { const x = tempo.toSec(tick); return 1000 + (x * 1.25 + Math.sin(x / 3) * 0.4) * 1000; }, ev: { t: number; f: () => void }[] = [];
  s.notes.forEach((n, i) => { const h = how(n, i) ?? {}; if (h.skip) return; const p = h.pitch ?? n.pitch, a = at(n.start) + ((i * 7) % 5) * 6, b = at(n.start + n.dur) - 20; ev.push({ t: a, f: () => { r.noteOn(p, h.vel ?? 75, a); } }, { t: b, f: () => { r.noteOff(p, b); } }); });
  for (const [a, b] of feet) ev.push({ t: a, f: () => r.foot(64, 127, a) }, { t: b, f: () => r.foot(64, 0, b) });
  ev.sort((a, b) => a.t - b.t); ev.forEach(e => e.f()); return fb.readMidi(fb.writeMidi(r.finish(ev.at(-1)!.t + 10, { title: 'me' })));
}
const LONG = song(Array(6).fill(R.replace(':4', ':4') + ' e4:1 g4 c5 a4 f4 a4 c5 g4 e4 f4 g4 a4 g4:4').join(' '), Array(6).fill(L + ' a2:2 e3 f2 c3 g2 d3 c3:4').join(' '));
test('a recording is laid beside its piece, however freely it was played', () => {
  const r = fb.review(record(LONG), LONG); assert.ok(r.share! > 0.98 && r.right! > 0.98, `${r.share} ${r.right}`); assert.equal(r.found.length, 0); assert.ok(r.clean!.to - r.clean!.from > 20);
});
test('a slip that comes back is one finding, and points into the piece', () => {
  const r = fb.review(record(LONG, n => (n.pitch === 72 ? { pitch: 71 } : undefined)), LONG), f = r.found[0]; assert.equal(f.cause, 'swap'); assert.equal(f.want, 72); assert.equal(f.got, 71); assert.ok(f.at.length >= 4); assert.equal(f.spot!.note!.pitch, 72);
});
test('a long pedal and a thin passage are named, brushes are not', () => {
  const b = fb.songTimes(LONG).bars, r = fb.review(record(LONG, (n, i) => (n.start >= b[20].start && n.start < b[23].start && i % 2 ? { skip: true } : undefined), [[4000, 4600], [5000, 5700], [6000, 6500], [20000, 38000]]), LONG);
  assert.ok(r.found.some(f => f.cause === 'pedal' && Math.abs(f.secs! - 18) < 1), JSON.stringify(r.found.map(f => f.cause))); const t = r.found.find(f => f.cause === 'thin' || f.cause === 'missed')!; assert.ok(t && t.spot!.bar >= 19 && t.spot!.lastBar <= 23);
});
test('the piece of a recording is found among others', () => { const rec = record(LONG), other = song('g4:1/2 a4 b4 c5 d5 b4 g4 d4 e4 f#4 g4 a4 b4 g4 e4 b3 c4 d4 e4 f#4 g4 e4 c4 g3'); assert.equal(fb.findPiece(rec, [{ song: other, ref: 'no' }, { song: LONG, ref: 'yes' }]), 'yes'); assert.equal(fb.findPiece(rec, [{ song: other, ref: 'no' }]), null); });
test('without the piece the player is compared with themselves', () => {
  let k = 0; const f = fb.review(record(LONG, n => (n.pitch === 69 && n.hand === 'R' && ++k === 7 ? { pitch: 70 } : undefined))).found; assert.ok(f.some(x => x.cause === 'differs' && x.want === 69 && x.got === 70), JSON.stringify(f));
});

// ---- the path
test('the level check finds a level in a few tries', () => { for (const real of [1, 3, 5, 7]) { const l = new fb.Ladder(3); for (let i = 0; i < 12 && !l.done; i++) l.answer(l.at <= real); assert.ok(l.done); assert.ok(Math.abs(l.level - real) <= 1, `${real}: ${l.level}`); } });
test('every level has readable new music, each bar full', () => { for (let v = 1; v <= 9; v++) for (let k = 0; k < 6; k++) { const s = fb.makeReading(v, 100 * v + k); assert.ok(s.notes.length > 4); assert.ok(s.notes.every(n => n.pitch >= 21 && n.pitch <= 108 && n.dur > 0)); } });
test('harder music gets a higher number', () => { const quick = { ...LONG, tempos: [{ tick: 0, bpm: 260 }] }, a = fb.songLevel(song('c4:2 d4 e4 d4 c4:4')), b = fb.songLevel(quick); assert.ok(a < b); assert.ok(a >= 1 && b <= 9); });
