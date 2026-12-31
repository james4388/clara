import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fb from '../../engine/src/index.ts';
import { Takes, shortName, sortTakes } from '../src/takes.ts';
import type { TakeInfo } from '../src/takes.ts';
import type { StoredSong } from '../src/store.ts';

function piece(): fb.Song {
  const s = fb.emptySong('A piece'); s.tempos = [{ tick: 0, bpm: 100 }];
  const R = 'c4:1 e4 g4 e4 f4 a4 c5 a4 g4 b4 d5 b4 c5 g4 e4 c4 d4 f4 a4 f4 e4 g4 c5 g4 b4 g4 f4 d4 c4 e4 g4 c5', L = 'c3:2 g3 f3 c3 g3 d3 c3 e3 d3 a3 c3 g3 g3 b3 c3 g3';
  fb.writeLine(s, 'R', Array(3).fill(R).join(' ')); fb.writeLine(s, 'L', Array(3).fill(L).join(' ')); return s;
}
/** The player screen without the screen: a session in Perform, the keys of a simulated pianist, and the takes. */
function desk(o: { on?: boolean; hands?: fb.HandChoice; shift?: number; loop?: fb.Loop } = {}) {
  const song = piece(), p = new fb.PracticeSession(song, { mode: 'perform', hands: o.hands ?? 'both', loop: o.loop ?? null }), saves: { s: StoredSong; data: Uint8Array; i: TakeInfo }[] = []; let n = 0, now = 1000;
  const t = new Takes(() => ({ of: 'piece', title: song.title, hands: o.hands ?? 'both', shift: o.shift ?? 0, pedal: true }), (s, i) => { saves.push({ s, data: s.data, i }); }, () => `t${++n}`); t.on = o.on ?? true;
  p.on(e => { if (e.type === 'seek' && !e.looped) t.cut(now); else if (e.type === 'ended') t.end(now); });
  const wait = (ms: number) => { for (const to = now + ms; now < to;) { now = Math.min(to, now + 16); p.advance(now); t.tick(now); } };
  const down = (pitch: number, vel = 75) => { const hit = p.noteOn(pitch, vel, now); if (p.playing) t.key(pitch, vel, now, hit, p.sec); }, up = (pitch: number) => t.up(pitch, now);
  const mine = song.notes.filter(x => o.hands === undefined || o.hands === 'both' || x.hand === o.hands), beats = [...new Set(mine.map(x => x.start))].map(at => mine.filter(x => x.start === at));
  /** Plays the beats from a to b, `ms` each. `how` may change a key. */
  const play = (a: number, b: number, ms = 400, how: (x: fb.Note) => number = x => x.pitch) => { for (let i = a; i < b; i++) { const keys = beats[i].map(how); keys.forEach(k => down(k)); wait(ms * 0.8); keys.forEach(up); wait(ms * 0.2); } };
  const begin = () => p.play(now), stop = () => { p.pause(); t.pause(now); };
  const last = () => { const x = saves.at(-1)!; return { ...x, song: fb.readMidi(x.data, { title: x.s.title }) }; };
  return { song, p, t, saves, wait, down, up, play, begin, stop, last, beats, get now() { return now; } };
}

test('a take holds what was really played, with its slips and its waits, and knows the piece', () => {
  const d = desk(); d.begin(); d.play(0, 20); d.wait(3000); d.play(20, 50, 400, x => (x.pitch === 72 ? 71 : x.pitch)); d.play(50, d.beats.length); d.wait(4000);
  assert.ok(d.t.done && d.t.stored); const { s, i, song } = d.last(); assert.equal(new Set(d.saves.map(x => x.s.id)).size, 1); assert.equal(s.recorded, true); assert.equal(s.composer, 'You'); assert.match(s.title, /^A piece, /); assert.deepEqual(i, { of: 'piece', hands: 'both', shift: 0 });
  assert.equal(song.notes.length, d.song.notes.length); assert.ok(song.notes.some(n => n.pitch === 71 && n.hand));
  const sec = fb.songTimes(song).tempo, onsets = [...new Set(song.notes.map(n => sec.toSec(n.start)))]; assert.ok(Math.max(...onsets.slice(1).map((x, k) => x - onsets[k])) > 3.2, 'the wait is in it');
  const r = fb.review(song, d.song); assert.equal(r.found[0].cause, 'swap'); assert.equal(r.found[0].got, 71);
});
test('the hands are the ones the piece says, not a guess', () => { const d = desk(); d.begin(); d.play(0, 40); d.stop(); const a = d.last().song.notes, b = d.song.notes.filter(n => n.start <= d.beats[39][0].start); assert.deepEqual(a.map(n => n.pitch + n.hand!).sort(), b.map(n => n.pitch + n.hand!).sort()); });
test('starting over keeps the take before, but not a false start', () => {
  const d = desk(); d.begin(); d.play(0, 2); d.p.seek(0); assert.equal(d.saves.length, 0);
  d.play(0, 30); const first = d.beats.slice(0, 30).flat().length; d.p.seek(0); assert.equal(d.last().song.notes.length, first); d.play(0, 12); assert.equal(d.t.cut(d.now, true), 'kept');
  assert.deepEqual([...new Set(d.saves.map(x => x.s.id))], ['t1', 't2']); assert.match(d.last().s.title, /, take \d+$/); assert.equal(d.last().song.notes.length, d.beats.slice(0, 12).flat().length);
});
test('leaving keeps even a few keys', () => { const d = desk(); d.begin(); d.play(0, 3); assert.equal(d.t.cut(d.now, true), 'kept'); assert.ok(d.last().song.notes.length >= 3); assert.equal(d.t.cut(d.now, true), null); });
test('while it goes on it is written down now and then, and never twice', () => { const d = desk(); d.begin(); d.play(0, 90); assert.ok(d.saves.length >= 1, 'before anything ended'); assert.equal(new Set(d.saves.map(x => x.s.id)).size, 1); });
test('a pause of the player: one take, and the time away is left out', () => {
  const d = desk(); d.begin(); d.play(0, 20); d.down(60); d.stop(); d.wait(60000); d.begin(); d.play(20, 40); d.stop();
  const { song } = d.last(); assert.equal(new Set(d.saves.map(x => x.s.id)).size, 1); assert.ok(fb.songTimes(song).tempo.toSec(song.endTick) < 40 * 0.4 + 3); assert.ok(song.notes.every(n => fb.songTimes(song).tempo.toSec(n.dur) < 1.2));
});
test('nothing is kept unasked, but it can be kept at the end', () => {
  const d = desk({ on: false }); d.begin(); d.play(0, d.beats.length); d.wait(5000); assert.equal(d.saves.length, 0); assert.ok(d.t.done); const s = d.t.save(d.now); assert.ok(s); assert.equal(d.saves.length, 1); assert.equal(d.t.cut(d.now), null); assert.equal(d.saves.length, 1);
});
test('the last chord may ring on after the end, and a new name stays', () => {
  const d = desk(); d.t.foot(64, 127, d.now); d.begin(); d.play(0, d.beats.length - 1); const end = d.beats.at(-1)!.map(n => n.pitch); end.forEach(k => d.down(k)); d.wait(2500); assert.ok(d.t.done); d.t.stored!.title = 'Mine'; d.wait(1500); end.forEach(d.up); const before = d.saves.length; d.t.foot(64, 0, d.now);
  assert.equal(d.saves.length, before + 1); const { s, song } = d.last(); assert.equal(s.title, 'Mine'); const t = fb.songTimes(song).tempo, z = song.notes.at(-1)!; assert.ok(t.toSec(z.start + z.dur) - t.toSec(z.start) > 3.5); assert.ok(song.pedals.some(p => p.down) && !song.pedals.at(-1)!.down);
});
test('all three pedals are kept', () => { const d = desk(); d.begin(); d.play(0, 4); d.t.foot(67, 90, d.now); d.play(4, 8); d.t.foot(67, 0, d.now); d.t.foot(66, 127, d.now); d.play(8, 12); d.stop(); const f = d.last().song.feet!; assert.ok(f.some(x => x.foot === 67 && x.value === 90) && f.some(x => x.foot === 66 && x.value === 127)); });

const share = (d: ReturnType<typeof desk>, song = d.song) => { const x = d.last(); return { with: fb.review(x.song, song, { once: x.i.once }), without: fb.review(x.song, song), once: x.i.once }; };
test('the coach takes a place that was played again once, the way it ended up', () => {
  const d = desk(); d.begin(); d.play(0, 33); d.play(33, 36, 400, x => x.pitch + 1); d.play(24, d.beats.length); d.wait(4000); assert.equal(new Set(d.saves.map(x => x.s.id)).size, 1);
  const r = share(d); assert.equal(r.once!.length, 2, JSON.stringify(r.once)); assert.ok(r.with.share! > 0.97 && r.with.right! > 0.97, `${r.with.share} ${r.with.right}`); assert.ok(r.with.right! >= r.without.right!);
});
test('rounds of a loop are one take, and the coach listens to a whole one', () => {
  const s = piece(), bar = 4 * s.ppq, d = desk({ loop: { from: 0, to: 8 * bar } }); d.begin(); for (let k = 0; k < 4; k++) d.play(0, 32); d.play(0, 6); d.stop();
  assert.equal(new Set(d.saves.map(x => x.s.id)).size, 1); const r = share(d); assert.equal(r.once!.length, 1); const [a, b] = r.once![0]; assert.ok(b - a > 11 && b - a < 15, `${a} ${b}`); assert.ok(r.with.share! > 0.97 && r.with.right! > 0.97, `${r.with.share}`); assert.equal(r.with.found.length, 0, JSON.stringify(r.with.found.map(f => f.cause)));
});
test('one hand: its take is held against that hand', () => {
  const d = desk({ hands: 'R' }); d.begin(); d.play(0, d.beats.length); d.wait(4000); const x = d.last(); assert.equal(x.i.hands, 'R'); assert.equal(x.song.parts.length, 1); fb.assignParts(x.song, ['R']); assert.ok(x.song.notes.every(n => n.hand === 'R'));
  const r = fb.review(x.song, { ...d.song, notes: d.song.notes.filter(n => n.hand === 'R') }); assert.ok(r.share! > 0.98); assert.ok(fb.review(x.song, d.song).share! < 0.8);
});

test('takes go with their piece, and one whose piece is gone stands by itself', () => {
  const songs = ['t1', 'mine', 't2', 'rec', 't3', 't4', 'of-a-take'].map(id => ({ id })), home = { t1: 'mine', t2: 'ode', t3: 'mine', t4: 'gone', rec: '', 'of-a-take': 't1' };
  const r = sortTakes(songs, ['ode', 'warm-up'], home); assert.deepEqual(r.songs.map(s => s.id), ['mine', 'rec', 't4', 'of-a-take']); assert.deepEqual(r.takes.get('mine')!.map(s => s.id), ['t1', 't3']); assert.deepEqual(r.takes.get('ode')!.map(s => s.id), ['t2']); assert.equal([...r.takes.values()].flat().length + r.songs.length, songs.length);
});
test('beside its piece a take goes without the name of the piece', () => { assert.equal(shortName('Ode to Joy, Dec 30 9:08 AM', 'Ode to Joy'), 'Dec 30 9:08 AM'); assert.equal(shortName('My good one', 'Ode to Joy'), 'My good one'); assert.equal(shortName('Ode to Joy', 'Ode to Joy'), 'Ode to Joy'); });
test('a recording belongs with the piece the coach knows it by, a take with the piece it was played in', async () => {
  const { homes, linkPiece, putTake } = await import('../src/store.ts'), s = (id: string) => ({ id, title: id, composer: 'You', data: new Uint8Array(), added: 0, seconds: 0, hasFingers: false });
  linkPiece('rec', 'ode'); linkPiece('unknown', ''); putTake(s('take'), { of: 'elise', hands: 'both', shift: 0 }); linkPiece('take', ''); putTake(s('take-of-a-recording'), { of: '', hands: 'both', shift: 0 }); const h = homes();
  assert.deepEqual([h.rec, h.unknown, h.take, h['take-of-a-recording'], h.other], ['ode', '', 'elise', '', undefined]);
});
