/**
 * Recording someone who performs a piece. What they really played is kept, slips and hesitations included, and also what is
 * known because the piece is at hand: which hand each key belongs to, and where the player went back and tried again.
 *
 *   const run = new Run();
 *   run.key(pitch, vel, now, note, session.sec);  run.up(pitch, now);  run.foot(64, 127, now);
 *   run.pause(now);              // the time until the next key is left out
 *   run.finish(now, { title })   // a song, at any moment and as often as wanted
 */
import { Recorder } from './record.ts';
import type { Hand, Note, Song } from './types.ts';
import type { HandChoice } from './practice.ts';

/** A part of a recording, in seconds from its first note. */
export type Stretch = [from: number, to: number];
/** After the player paused, this much of the silence stays. */
const BREATH = 1000;

export class Run {
  readonly rec = new Recorder();
  private readonly hands: HandChoice;
  /** Where each pedal is right now. It outlives a run, because a foot may stay down between two of them. */
  private readonly feet: Map<number, number>;
  /** Where in the piece each key was struck, in seconds at written tempo. */
  private readonly where: number[] = [];
  private skip = 0;
  private still: number | null = null;
  private floor = -Infinity;
  private readonly held = new Set<number>();

  constructor(hands: HandChoice = 'both', feet: Map<number, number> = new Map()) { this.hands = hands; this.feet = feet; }

  get count() { return this.rec.count; }
  /** Nothing sounds any more: no key and no pedal is down. */
  get silent() { return !this.held.size && (this.feet.get(64) ?? 0) < 64; }

  /** `note`: what the key was taken for, if anything. `sec`: where the piece is, after the key was heard. */
  key(pitch: number, vel: number, at: number, note: Note | null, sec: number): void {
    const from = this.still;
    if (from !== null) { this.skip += Math.max(0, at - this.skip - from - BREATH); this.still = null; this.floor = from; }
    const t = this.time(at);
    if (from !== null || !this.count) for (const [foot, value] of this.feet) this.rec.foot(foot, value, t);
    const n = this.rec.noteOn(pitch, vel, t), hand = note?.hand ?? (this.hands === 'both' ? null : this.hands);
    if (hand) n.sure = hand as Hand;
    this.where.push(sec); this.held.add(pitch);
  }
  up(pitch: number, at: number): void { this.held.delete(pitch); if (this.still === null) this.rec.noteOff(pitch, this.time(at)); }
  foot(foot: number, value: number, at: number): void { this.feet.set(foot, value); if (this.still === null && this.count) this.rec.foot(foot, value, this.time(at)); }
  /** The music stands still, and what is played meanwhile does not belong to the piece. */
  pause(at: number): void {
    if (this.still !== null || !this.count) return;
    const t = this.time(at);
    for (const p of this.held) this.rec.noteOff(p, t);
    this.held.clear(); this.still = t;
  }
  /** Keys heard by microphone are reported a moment late, but never from before the pause. */
  private time(at: number) { return Math.max(this.floor, at - this.skip); }

  /** The recording so far. */
  finish(at: number, opts: { title?: string; dry?: boolean } = {}): Song { return this.rec.finish(this.still ?? this.time(at), opts); }

  /**
   * The stretches that lead through the piece once, or null when that is all of it. Whoever goes back a few bars, or plays a loop,
   * plays some places twice: the longest go counts, and before and after it whatever reaches further.
   */
  once(): Stretch[] | null {
    const w = this.where, goes: { a: number; b: number }[] = [];
    w.forEach((s, i) => { if (!i || s < w[i - 1] - 0.05) goes.push({ a: i, b: i }); else goes[goes.length - 1].b = i; });
    if (goes.length < 2) return null;
    const picked: { a: number; b: number }[] = [];
    const pick = (lo: number, hi: number, from: number, to: number) => {
      // Of goes that reach about as far, the later one.
      let best: { k: number; a: number; b: number } | null = null, most = 0;
      for (let k = lo; k <= hi; k++) {
        let { a, b } = goes[k]; while (a <= b && w[a] <= from) a++; while (b >= a && w[b] >= to) b--;
        if (b - a < 3) continue;
        const far = w[b] - w[a]; if (far >= most * 0.95) { best = { k, a, b }; most = Math.max(most, far); }
      }
      if (!best) return;
      pick(lo, best.k - 1, from, w[best.a]); picked.push(best); pick(best.k + 1, hi, w[best.b], to);
    };
    pick(0, goes.length - 1, -Infinity, Infinity);
    if (!picked.length) return null;
    const n = this.rec.notes, t0 = n.reduce((m, x) => Math.min(m, x.at), Infinity), at = (i: number) => (n[i].at - t0) / 1000;
    // Halfway to the neighbours that are left out.
    return picked.map(({ a, b }) => [a ? (at(a - 1) + at(a)) / 2 : 0, b < n.length - 1 ? (at(b) + at(b + 1)) / 2 : at(b) + 1]);
  }
}
