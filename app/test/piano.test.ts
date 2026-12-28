import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PianoOut } from '../src/piano.ts';

/** A piano that keeps the books: which keys are down, and when each message came. */
function rig() {
  let now = 1000; const log: { t: number; b: number[] }[] = [], keys = new Map<number, number>(); let foot = false, strikesOnHeldKey = 0;
  const jobs: { at: number; f: () => void; id: number }[] = []; let id = 0;
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  globalThis.setTimeout = ((f: () => void, ms = 0) => { jobs.push({ at: now + ms, f, id: ++id }); return id; }) as never;
  globalThis.clearTimeout = ((i: number) => { const k = jobs.findIndex(j => j.id === i); if (k >= 0) jobs.splice(k, 1); }) as never;
  const out = new PianoOut(b => {
    assert.equal(b.length % 3, 0); assert.ok(b.length <= 90);
    for (let i = 0; i < b.length; i += 3) {
      const m = b.slice(i, i + 3); log.push({ t: now, b: m });
      if (m[0] === 0x90) { if (keys.has(m[1])) strikesOnHeldKey++; keys.set(m[1], now); } else if (m[0] === 0x80) keys.delete(m[1]);
      else if (m[1] === 64) foot = m[2] >= 64; else if (m[1] === 123) keys.clear();
    }
  }, () => now);
  const go = (ms: number) => { const end = now + ms; for (;;) { jobs.sort((a, b) => a.at - b.at || a.id - b.id); if (!jobs.length || jobs[0].at > end) break; const j = jobs.shift()!; now = Math.max(now, j.at); j.f(); } now = end; };
  return { out, log, keys, go, get now() { return now; }, get foot() { return foot; }, get strikes() { return strikesOnHeldKey; }, done: () => { globalThis.setTimeout = real.set; globalThis.clearTimeout = real.clear; } };
}
const each = (name: string, f: (r: ReturnType<typeof rig>) => void) => test(name, () => { const r = rig(); try { f(r); } finally { r.done(); } });
const ons = (r: ReturnType<typeof rig>) => r.log.filter(x => x.b[0] === 0x90).length;

each('a note starts and ends on time, and a chord goes out together', r => {
  for (const p of [60, 64, 67]) r.out.play(p, 80, r.now + 50, 400);
  r.go(49); assert.equal(r.log.length, 0);
  r.go(2); assert.deepEqual([...r.keys.keys()], [60, 64, 67]); assert.ok(r.log.every(x => x.t === r.log[0].t));
  r.go(395); assert.equal(r.keys.size, 3); r.go(10); assert.equal(r.keys.size, 0);
});
each('nothing that was planned comes after a stop', r => {
  r.out.play(60, 80, r.now, 5000); r.out.pedal(true, r.now); r.go(10); r.out.play(62, 80, r.now + 40, 500);
  r.out.stop(); assert.equal(r.keys.size, 0); assert.equal(r.foot, false);
  const n = r.log.length; r.go(10000); assert.equal(r.log.length, n);
});
each('a stop says nothing to a piano that was not played', r => { r.out.stop(); r.out.cut(); r.out.finish(); r.go(1000); assert.equal(r.log.length, 0); });
each('a repeated key comes up before it is struck again, and the old end does not cut the new note', r => {
  r.out.play(60, 80, r.now, 500); r.go(5); r.out.play(60, 80, r.now + 495, 500);
  r.go(520); assert.equal(r.strikes, 0); assert.equal(ons(r), 2); assert.ok(r.keys.has(60)); r.go(450); assert.ok(r.keys.has(60)); r.go(100); assert.equal(r.keys.size, 0);
});
each('a long note is ended early when the same key is needed', r => {
  r.out.play(60, 80, r.now, 5000); r.go(1000); r.out.play(60, 80, r.now, 200);
  r.go(100); assert.equal(ons(r), 2); assert.equal(r.strikes, 0); assert.ok(r.keys.has(60)); r.go(200); assert.equal(r.keys.size, 0); r.go(6000); assert.equal(r.log.length, 4);
});
each('both hands on one key strike it once and keep the longer length', r => {
  r.out.play(60, 80, r.now + 20, 200); r.out.play(60, 70, r.now + 20, 600); r.go(300); assert.equal(ons(r), 1); assert.ok(r.keys.has(60)); r.go(400); assert.equal(r.keys.size, 0);
});
each('a touched key sounds until it is let go', r => { r.out.play(60, 80, r.now, 0); r.go(3000); assert.ok(r.keys.has(60)); r.out.off(60); assert.equal(r.keys.size, 0); r.out.off(61); assert.equal(r.log.length, 2); });
each('the pedal comes up after the last note of a song', r => {
  r.out.play(60, 80, r.now, 900); r.out.pedal(true, r.now); r.go(100); r.out.finish(); r.go(700); assert.ok(r.foot); r.go(400); assert.equal(r.foot, false); assert.equal(r.keys.size, 0);
});
each('what the piano sends back is told apart from the player', r => {
  r.out.play(60, 80, r.now, 400); r.out.pedal(true, r.now); r.go(30);
  assert.equal(r.out.isEcho(0x90, 60, 71), false); assert.equal(r.out.isEcho(0x90, 61, 80), false);
  assert.equal(r.out.isEcho(0x90, 60, 80), true); assert.equal(r.out.isEcho(0x90, 60, 80), false);
  assert.equal(r.out.isEcho(0xb0, 64, 127), true); assert.equal(r.out.isEcho(0xb0, 64, 127), false);
  r.go(400); assert.equal(r.out.isEcho(0x80, 60, 0), true); assert.equal(r.out.isEcho(0x80, 60, 0), false);
  r.out.play(62, 80, r.now, 400); r.go(400); assert.equal(r.out.isEcho(0x90, 62, 80), false);
});
each('a random storm of notes, jumps and stops never leaves a key down', r => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4000; i++) {
    const x = rnd();
    if (x < 0.8) r.out.play(55 + Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 126), r.now + rnd() * 60, 1 + rnd() * 900); else if (x < 0.9) r.out.pedal(rnd() < 0.5, r.now + rnd() * 60); else if (x < 0.95) { r.out.cut(); assert.equal(r.keys.size, 0); assert.equal(r.foot, false); } else if (x < 0.97) r.out.stop();
    r.go(rnd() * 40);
  }
  r.out.finish(); r.go(5000); assert.equal(r.keys.size, 0); assert.equal(r.foot, false); assert.equal(r.strikes, 0);
});

test('half, soft and middle pedals go through as they are, and none stays down', () => {
  const r = rig(); try {
    const sent = () => r.log.filter(x => x.b[0] === 0xb0 && x.b[1] !== 123).map(x => x.b.slice(1).join('='));
    [[67, 127], [64, 40], [64, 100], [66, 127], [64, 100], [64, 50]].forEach(([f, v], i) => r.out.foot(f, v, r.now + i * 10)); r.go(200);
    assert.deepEqual(sent(), ['67=127', '64=40', '64=100', '66=127', '64=50']);
    assert.ok(r.out.isEcho(0xb0, 64, 40) && r.out.isEcho(0xb0, 67, 127) && !r.out.isEcho(0xb0, 67, 60));
    r.out.cut(); r.go(20); assert.deepEqual(sent().slice(5).sort(), ['64=0', '66=0', '67=0']);
    r.out.foot(67, 90, r.now); r.out.finish(); r.go(1000); assert.equal(sent().at(-1), '67=0');
    r.out.foot(66, 90, r.now + 500); r.out.stop(); r.go(1000); assert.notEqual(sent().at(-1), '66=90');
  } finally { r.done(); }
});
