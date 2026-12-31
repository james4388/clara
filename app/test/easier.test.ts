import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as fb from '../../engine/src/index.ts';
import { versionId, versionOf } from '../src/store.ts';

const read = (n: string) => fb.readMidi(readFileSync(new URL(`../songs/${n}.mid`, import.meta.url)));
const hands = (s: fb.Song) => s.notes.filter(n => n.hand);
/** Struck together by one hand. */
function grips(s: fb.Song, h: fb.Hand): fb.Note[][] { const m = new Map<number, fb.Note[]>(); for (const n of s.notes) if (n.hand === h) (m.get(n.start) ?? m.set(n.start, []).get(n.start)!).push(n); return [...m.values()]; }

/** Octaves over quick broken chords, about as hard as Clara's scale goes. */
function storm(): fb.Song {
  const s = fb.emptySong('Storm'); s.tempos = [{ tick: 0, bpm: 132 }];
  const R = 'c5+e5+g5+c6:1 d5+d6:1/2 e5+e6 | g5+c6+e6+g6:1 f5+f6:1/2 e5+e6 | d5+g5+d6:1 e5+e6:1/2 d5+d6 | c5+e5+c6:2', L = 'c2:1/4 g2 c3 e3 g3 e3 c3 g2 | c2 g2 e3 g3 c4 g3 e3 g2 | g1 d2 b2 d3 g3 d3 b2 d2 | c2 g2 c3 e3 g3 c4 e4 c4';
  for (let i = 0; i < 6; i++) { fb.writeLine(s, 'R', R, { start: i * 8 * 480 }); fb.writeLine(s, 'L', L, { start: i * 8 * 480 }); } s.notes.sort(fb.byTime); s.endTick = 48 * 480; return s;
}

test('versions step down in level and leave the song itself alone', async () => {
  for (const s of [read('entertainer'), read('fur-elise'), storm()]) {
    const before = JSON.stringify(s), n = fb.songLevel(s), v = await fb.easierVersions(s);
    assert.ok(v.length >= 1, s.title); assert.equal(JSON.stringify(s), before);
    let last = n; for (const r of v) { assert.ok(r.level < last - 0.7, `${s.title}: ${r.level} after ${last}`); assert.ok(r.level < r.asked + 0.5); assert.ok(hands(r.song).length < hands(s).length); assert.ok(r.speed <= 1); last = r.level; }
  }
});

test('nothing is added: every note sounds a tone the song had in that beat', async () => {
  for (const s of [read('entertainer'), read('fur-elise'), storm()]) for (const r of await fb.easierVersions(s)) {
    const near = new Map<number, Set<number>>(); for (const n of hands(s)) (near.get(n.start) ?? near.set(n.start, new Set()).get(n.start)!).add(n.pitch % 12);
    for (const n of hands(r.song)) assert.ok(near.get(n.start)?.has(n.pitch % 12), `${s.title} level ${r.asked}: ${n.pitch} at ${n.start}`);
  }
});

test('the tune stays on its beats, and hands stay inside what a level allows', async () => {
  const s = storm(), A = fb.study(s); for (const r of await fb.easierVersions(s)) {
    assert.ok(r.tune >= 0.8); assert.ok(fb.likeness(A, r.song).harmony >= 0.68);
    if (r.asked <= 4) for (const h of ['R', 'L'] as const) for (const g of grips(r.song, h)) { const p = g.map(n => n.pitch); assert.ok(p.length <= 3); assert.ok(Math.max(...p) - Math.min(...p) <= 12); }
    if (r.asked <= 3) assert.ok(grips(r.song, 'R').every(g => g.length <= 2));
  }
});

test('a chord made smaller keeps its kind', () => {
  // A minor triad under the tune, doubled in octaves: its third must be among what is left of it.
  const s = fb.emptySong(); s.tempos = [{ tick: 0, bpm: 120 }]; for (let i = 0; i < 16; i++) { fb.writeLine(s, 'R', 'a5:1/2 b5 c6 b5', { start: i * 960 }); fb.writeLine(s, 'L', 'a2:1 c4+e4+a4', { start: i * 960 }); } s.notes.sort(fb.byTime); s.endTick = 16 * 960;
  const r = fb.arrange(fb.study(s), () => 4).song; for (let i = 1; i < 15; i++) { const l = hands(r).filter(n => n.hand === 'L' && n.start >= i * 960 && n.start < (i + 1) * 960).map(n => n.pitch % 12); assert.ok(l.includes(9), 'the bass'); assert.ok(l.includes(0), 'the minor third'); }
});

test('the tune is found under its accompaniment', () => {
  const s = fb.emptySong(); s.tempos = [{ tick: 0, bpm: 90 }]; const tune = 'e4:2 f4 g4 a4 g4 f4 e4 d4';
  fb.writeLine(s, 'R', tune); fb.writeLine(s, 'R', 'r:1/2 c5 e5 g5 r:1/2 c5 f5 a5 r:1/2 c5 e5 g5 r:1/2 c5 f5 a5 r:1/2 c5 e5 g5 r:1/2 c5 f5 a5 r:1/2 c5 e5 g5 r:1/2 b4 d5 g5'); fb.writeLine(s, 'L', 'c3:4 f3 c3 g3'); s.notes.sort(fb.byTime);
  const long = new Set(s.notes.filter(n => n.hand === 'R' && n.dur > 900).map(n => n.id)), t = fb.findTune(s); assert.ok(t.filter(n => long.has(n.id)).length >= 6, t.map(n => n.pitch).join());
});

test('easy songs are left alone, and a version knows its song', () => {
  assert.deepEqual(fb.easierTargets(9), [7, 5, 3]); assert.deepEqual(fb.easierTargets(2.4), []);
  assert.deepEqual(versionOf(versionId('fur-elise', 3)), { of: 'fur-elise', level: 3 }); assert.deepEqual(versionOf(versionId('my-abc', 5)), { of: 'my-abc', level: 5 }); assert.equal(versionOf('my-abc'), null);
});
