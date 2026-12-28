/**
 * Hears piano notes in microphone sound. Every 20 ms it asks a small network, key by key,
 * whether that key was just struck. Keys the player is expected to press need less proof
 * than others, which is what makes chords workable in practice.
 */
import { Spectrum } from './spectrum.ts';
import { History, PATCH, StrikeNet } from './patch.ts';
import { WEIGHTS } from './weights.ts';

export interface HeardNote { pitch: number; /** 0 to 1. */ strength: number; /** How long ago the key was struck, about. */ agoMs: number; expected: boolean }

const FIRST = 21, KEYS = 88;
/** A strike is recognised about this long after it happens. */
export const TYPICAL_DELAY_MS = 70;

function loadNet(): StrikeNet {
  const s = atob(WEIGHTS), b = new Uint8Array(s.length);
  for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  const v = new DataView(b.buffer);
  // Each layer block: float32 scale, then int16 values.
  const out: number[] = [];
  for (let o = 0; o < b.length;) {
    const n = v.getUint32(o, true), scale = v.getFloat32(o + 4, true);
    o += 8;
    for (let i = 0; i < n; i++, o += 2) out.push(v.getInt16(o, true) * scale);
  }
  return new StrikeNet(Float32Array.from(out));
}
let net: StrikeNet | null = null;

export class Listener {
  private readonly spec: Spectrum;
  private readonly hist = new History();
  private readonly buf = new Float32Array(PATCH);
  private readonly armed = new Uint8Array(KEYS).fill(1);
  private readonly since = new Int32Array(KEYS).fill(999);
  private readonly run = new Uint8Array(KEYS);
  readonly scores = new Float32Array(KEYS);
  private readonly want = new Uint8Array(KEYS);
  private readonly own = new Int32Array(KEYS);
  private quietFrames = 99;
  private lastRms = 0;
  private frames = 0;
  private readonly heard: (n: HeardNote) => void;
  /** 0 = strict, 1 = eager. */
  sensitivity = 0.5;
  /** Quietest input treated as playing. */
  gate = 0.0012;
  /** Input loudness, for a level meter. */
  level = 0;

  constructor(sampleRate: number, heard: (n: HeardNote) => void) {
    net ??= loadNet();
    this.spec = new Spectrum(sampleRate);
    this.heard = heard;
  }

  /** The pitches the player should press next. */
  expect(pitches: Iterable<number>): void { this.want.fill(0); for (const p of pitches) if (p >= FIRST && p < FIRST + KEYS) this.want[p - FIRST] = 1; }
  /** The app is sounding this key itself: do not take it for the player for a while. */
  ownSound(pitch: number, ms = 350): void { const k = pitch - FIRST; if (k >= 0 && k < KEYS) this.own[k] = this.frames + Math.round(ms / 20); }

  push(samples: Float32Array): void { this.spec.push(samples, v => this.frame(v)); }

  private frame(v: Float32Array): void {
    this.frames++;
    this.hist.push(v);
    const rms = this.spec.rms;
    this.level = Math.max(rms, this.level * 0.9);
    // Nothing new can start while the sound only fades.
    if (rms > this.gate && rms > this.lastRms * 1.04) this.quietFrames = 0; else this.quietFrames++;
    this.lastRms = this.lastRms * 0.6 + rms * 0.4;
    const awake = this.quietFrames < 9;
    const easy = 0.52 - this.sensitivity * 0.4, hard = 0.96 - this.sensitivity * 0.12;
    for (let k = 0; k < KEYS; k++) {
      if (this.since[k] < 9999) this.since[k]++;
      if (!awake) { this.scores[k] = 0; this.armed[k] = 1; this.run[k] = 0; continue; }
      const c = Math.round((k + FIRST - 20) * 3), f0 = this.hist.frame(0), f4 = this.hist.frame(5);
      // Cheap look first: did this key's own pitch, or its octave, grow at all?
      if (!this.want[k] && f0[c] - f4[c] < 0.03 && f0[c + 36] - f4[c + 36] < 0.03) { this.scores[k] = 0; this.armed[k] = 1; this.run[k] = 0; continue; }
      this.hist.patch(k + FIRST, this.buf);
      this.scores[k] = net!.run(this.buf);
    }
    for (let k = 0; k < KEYS; k++) {
      const s = this.scores[k], want = this.want[k] === 1, th = want ? easy : hard;
      if (s < th * 0.6) this.armed[k] = 1;
      this.run[k] = s >= th ? this.run[k] + 1 : 0;
      if (!this.armed[k] || this.since[k] < 5 || this.run[k] < (want ? 1 : 2)) continue;
      if (this.own[k] > this.frames && !want) continue;
      if (!want && this.shadow(k, s)) continue;
      this.armed[k] = 0; this.since[k] = 0;
      this.heard({ pitch: k + FIRST, strength: s, agoMs: TYPICAL_DELAY_MS, expected: want });
    }
  }
  /** An overtone or neighbour of something stronger, not a key of its own. */
  private shadow(k: number, s: number): boolean {
    for (const d of [12, 19, 24, -12, 1, -1, 7, 28, 31]) {
      const j = k - d;
      if (j >= 0 && j < KEYS && (this.scores[j] > s * (d > 0 ? 0.8 : 1) || (this.since[j] < 8 && d !== -12))) return true;
    }
    return false;
  }
}
