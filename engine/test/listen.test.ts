import test from 'node:test';
import assert from 'node:assert/strict';
import { Listener } from '../src/index.ts';
import type { HeardNote } from '../src/index.ts';

const RATE = 22050;
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
/** Something like a piano string: stretched overtones that fade, the high ones first, and a knock at the start. */
function strike(x: Float32Array, pitch: number, sec: number, loud = 0.12) {
  const f = 440 * 2 ** ((pitch - 69) / 12), from = Math.round(sec * RATE), B = 0.0004;
  for (let h = 1; h <= 12; h++) {
    const fh = f * h * Math.sqrt(1 + B * h * h); if (fh > 9000) break;
    const a = loud * 0.75 ** (h - 1) * (h % 7 ? 1 : 0.3), decay = 1.2 * (60 / pitch) / (1 + h * 0.35), ph = rnd() * 6.28;
    for (let i = 0; i < RATE * 2 && from + i < x.length; i++) { const t = i / RATE; x[from + i] += a * Math.min(1, t / 0.002) * Math.exp(-t / decay) * Math.sin(2 * Math.PI * fh * t + ph); }
  }
  for (let i = 0; i < 400 && from + i < x.length; i++) x[from + i] += (rnd() - 0.5) * loud * 0.3 * Math.exp(-i / 80);
}
function hear(x: Float32Array, set: (l: Listener) => void = () => {}, rate = RATE, fast = true): (HeardNote & { at: number })[] {
  const out: (HeardNote & { at: number })[] = []; let t = 0;
  const l = new Listener(rate, n => out.push({ ...n, at: t - n.agoMs / 1000 }), fast); set(l);
  for (let i = 0; i < x.length; i += 512) { t = Math.min(x.length, i + 512) / rate; l.push(x.subarray(i, i + 512)); }
  return out;
}
const hiss = (sec: number) => Float32Array.from({ length: Math.round(sec * RATE) }, () => (rnd() - 0.5) * 0.0008);

test('hears single keys, and when they were struck', () => {
  const x = hiss(6), keys = [48, 60, 64, 67, 72, 76]; keys.forEach((p, i) => strike(x, p, 0.6 + i * 0.8));
  const got = hear(x);
  keys.forEach((p, i) => assert.ok(got.some(n => n.pitch === p && Math.abs(n.at - (0.6 + i * 0.8)) < 0.05), `${p} was struck`));
  // These strings are a rough imitation, so one overtone may pass for a key.
  assert.ok(got.length <= keys.length + 1, got.map(n => n.pitch).join(' '));
});

test('hears every key of a chord that is due, and no key that is due but silent', () => {
  const x = hiss(3), chord = [43, 55, 59, 62, 67]; for (const p of chord) strike(x, p, 1);
  const right = hear(x, l => l.expect(chord)).filter(n => n.expected).map(n => n.pitch).sort((a, b) => a - b);
  assert.deepEqual(right, chord);
  const wrong = hear(x, l => l.expect([43, 55, 60, 62, 67]));
  assert.ok(!wrong.some(n => n.pitch === 60), 'C was not played');
  assert.ok(wrong.some(n => n.pitch === 59 && !n.expected), 'B was');
});

test('stays quiet when nobody plays', () => {
  assert.equal(hear(hiss(4)).length, 0);
  // A voice-like tone: a buzz that glides, with a few strong overtones, coming and going.
  const x = hiss(6); let ph = 0;
  for (let i = 0; i < x.length; i++) { const t = i / RATE, f = 130 + 25 * Math.sin(t * 4.1) + 12 * Math.sin(t * 9.7), a = 0.1 * Math.max(0, Math.sin(t * 7)) ** 0.5; ph += (2 * Math.PI * f) / RATE; for (let h = 1; h < 14; h++) x[i] += (a / h) * (Math.abs(h - 5) < 2 ? 2 : 1) * Math.sin(ph * h); }
  assert.ok(hear(x).length <= 1);
});

test('gives the same answers with and without WebAssembly, and at other sample rates', () => {
  const x = hiss(2.5); for (const p of [50, 57, 62, 66]) strike(x, p, 0.7); strike(x, 69, 1.5);
  const a = hear(x), b = hear(x, () => {}, RATE, false);
  assert.deepEqual(a.map(n => [n.pitch, n.at.toFixed(3)]), b.map(n => [n.pitch, n.at.toFixed(3)]));
  const up = new Float32Array(x.length * 2); for (let i = 0; i < x.length; i++) { up[i * 2] = x[i]; up[i * 2 + 1] = (x[i] + (x[i + 1] ?? 0)) / 2; }
  assert.deepEqual(hear(up, () => {}, RATE * 2).map(n => n.pitch).sort(), a.map(n => n.pitch).sort());
});

test('leaves out what the app itself sounds', () => {
  const x = hiss(2); strike(x, 64, 0.8);
  assert.equal(hear(x, l => l.ownSound(64, 1500)).length, 0);
});
