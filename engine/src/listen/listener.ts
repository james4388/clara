/**
 * Hears piano notes in microphone sound. Every 20 ms a small network (net.ts) says of each key how likely it is that it was just
 * struck. Keys the player is expected to press need less proof than others, and any other key has to convince it twice:
 * people talking, a door or a television are in most rooms with a piano.
 */
import { Spectrum } from './spectrum.ts';
import { FRAME, KEYS, KeyNet } from './net.ts';
import { SHAPE, WEIGHTS } from './weights.ts';

export interface HeardNote { pitch: number; /** 0 to 1. */ strength: number; /** How long ago the key was struck, about. */ agoMs: number; expected: boolean }

const FIRST = 21;
/** An expected key is recognised about this long after it is struck. Others take about twice as long. */
export const TYPICAL_DELAY_MS = 80;

/**
 * How sure each answer of the network has to be. The first comes 50 ms after the strike and the last 170 ms after it.
 * `due`: an expected key. `along`: an expected key when another one was struck together with it. `under`: the same, and that other
 * one has this key among its overtones, which hides most of it. `open`: nobody said what to expect. `other`: something else is.
 */
export interface Proof { due: number[]; along: number[]; under: number[]; open: number[]; other: number[] }
const PROOF: Proof = { due: [0.35, 0.08, 0.06], along: [0.3, 0.04, 0.03], under: [0.25, 0.02, 0.012], open: [2, 0.45, 0.4], other: [2, 0.7, 0.5] };
const OVERTONES = [12, 19, 24, 28, 31, 36];
/** Keys of one chord come within this time, in seconds. */
const TOGETHER = 0.08;
/** Two strikes of one key are at least this far apart, in seconds. */
const AGAIN = 0.07;

let weights: Float32Array | null = null;
/** Each block of weights: how many, a scale, then whole numbers. */
function loadWeights(): Float32Array {
  const s = atob(WEIGHTS), b = new Uint8Array(s.length);
  for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  const v = new DataView(b.buffer), out: number[] = [];
  for (let o = 0; o < b.length;) {
    const n = v.getUint32(o, true), scale = v.getFloat32(o + 4, true);
    o += 8;
    for (let i = 0; i < n; i++, o += 2) out.push(v.getInt16(o, true) * scale);
  }
  return Float32Array.from(out);
}

export class Listener {
  private readonly spec: Spectrum;
  private readonly net: KeyNet;
  private readonly before: Float32Array[];
  private readonly want = new Uint8Array(KEYS);
  private asked = false;
  /** When each key was last struck, and until when the app itself sounds it, in seconds. */
  private readonly struck = new Float64Array(KEYS).fill(-9);
  /** When each key was last struck while it was expected. */
  private readonly met = new Float64Array(KEYS).fill(-9);
  private readonly own = new Float64Array(KEYS).fill(-9);
  private now = 0;
  private quiet = 0;
  private readonly heard: (n: HeardNote) => void;
  proof: Proof = PROOF;
  /** 0 = strict, 1 = eager. */
  sensitivity = 0.5;
  /** Quietest input treated as playing. */
  gate = 0.0012;
  /** Input loudness, for a level meter. */
  level = 0;

  constructor(sampleRate: number, heard: (n: HeardNote) => void, fast = true) {
    this.net = new KeyNet(SHAPE, (weights ??= loadWeights()), fast);
    this.spec = new Spectrum(sampleRate);
    this.heard = heard;
    this.before = [0, 1].map(() => new Float32Array(this.net.out.length));
  }

  /** The pitches the player should press next. None: anything may come. */
  expect(pitches: Iterable<number>): void {
    this.want.fill(0); this.asked = false;
    for (const p of pitches) if (p >= FIRST && p < FIRST + KEYS) { this.want[p - FIRST] = 1; this.asked = true; }
  }
  /** The app is sounding this key itself: do not take it for the player for a while. */
  ownSound(pitch: number, ms = 350): void { const k = pitch - FIRST; if (k >= 0 && k < KEYS) this.own[k] = this.now + ms / 1000; }

  push(samples: Float32Array): void { this.spec.push(samples, v => this.frame(v)); }

  private frame(v: Float32Array): void {
    this.now += FRAME;
    const rms = this.spec.rms;
    this.level = Math.max(rms, this.level * 0.9);
    // A silent room needs no thought.
    this.quiet = rms > this.gate ? 0 : this.quiet + 1;
    if (this.quiet > 50) return;
    const p = this.net.step(v), [a, b] = this.before, { delay } = this.net.shape;
    // The slider moves all demands together.
    const bend = Math.exp((0.5 - this.sensitivity) * 3), need = (th: number) => (th >= 1 ? th : th * bend / (1 - th + th * bend));
    for (let k = 0; k < KEYS; k++) {
      const due = this.want[k] === 1;
      if (this.own[k] > this.now && !due) continue;
            for (let i = 0; i < delay.length; i++) {
        const at = i * KEYS + k, x = p[at], y = a[at], z = b[at];
        // Nearly every answer is a plain no.
        if (y < 0.008 && x < 0.2) continue;
        const th = need((due ? this.company(k, this.now - FRAME - delay[i]) : this.asked ? this.proof.other : this.proof.open)[i]);
        // A peak one frame ago; or, for an expected key, simply enough.
        let when = -1, s = 0;
        if (y >= th && y > z && y >= x) { when = this.now - FRAME - delay[i] + (0.5 * FRAME * (x - z)) / Math.max(1e-3, 2 * y - x - z); s = y; }
        else if (due && i === 0 && x >= th && x > y) { when = this.now - delay[i] + FRAME / 2; s = x; }
        if (when < 0 || when - this.struck[k] < AGAIN) continue;
        this.struck[k] = when; if (due) this.met[k] = when;
        this.heard({ pitch: k + FIRST, strength: s, agoMs: Math.max(0, (this.now - when) * 1000), expected: due });
        break;
      }
    }
    b.set(p); this.before.reverse();
  }
  /** What an expected key has to show, given the expected keys that came at the same time. */
  private company(k: number, when: number): number[] {
    const near = (j: number) => j >= 0 && Math.abs(this.met[j] - when) < TOGETHER;
    if (OVERTONES.some(d => near(k - d))) return this.proof.under;
    for (let j = 0; j < KEYS; j++) if (j !== k && near(j)) return this.proof.along;
    return this.proof.due;
  }
}
