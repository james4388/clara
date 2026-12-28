/**
 * Follows a player through a score. It hears one key after the other and works out which notes they belong to and how fast
 * the player is going, whatever the player does with time. It does not judge timing.
 *
 * Every step of the score (the notes written for one moment) carries a likelihood that the player is there now. Each key
 * moves these along: mostly to the next step, sometimes past one or two, rarely further. So one wrong key changes little,
 * a skipped note is found by the next key, and a jump to another bar wins as soon as enough keys agree with it.
 */
export interface FollowStep { /** Written time in seconds. */ sec: number; pitches: number[] }
export type Heard =
  /** A note that was asked for, struck for the first time. */
  | 'hit'
  /** Part of a trill or another ornament, or the same key again. No mistake, no progress. */
  | 'extra'
  /** Next to a right note. The start of an ornament, or a slip: the following key tells. */
  | 'near'
  | 'wrong';
export interface FollowResult { heard: Heard; /** The step the key belongs to, or where the player is. */ step: number; /** The player moved to a step that is not one of the next few. */ jumped: boolean }

/** Chances for moving on by 1, 2, 3 ... steps with one key. */
const AHEAD = [0, 0.62, 0.03, 0.006, 0.0016, 0.0008, 0.0005, 0.0004, 0.0003];
const BACK = 0.00003, ANYWHERE = 1e-13;
const WRONG = 0.002, ORNAMENT = 0.03, AGAIN = 0.12, LATE = 0.45, TRILL = 1, OCTAVE = 0.02;
/** Moving on while notes of a step are still missing. */
const LEFT = [1, 0.5, 0.25, 0.15];
/** Keys in a row that have to agree with a place before the player is taken to have jumped there. */
const SURE = 7;

export class Follower {
  readonly steps: FollowStep[];
  /** Where the player is: the last step they reached, -1 before the first. */
  at = -1;
  /** Written seconds per real second. */
  speed = 1;
  /** When that step was reached (real ms), and its written time. */
  since = 0;
  private p: Float64Array;
  private q: Float64Array;
  /** Per step, the pitches already struck, as bits, for the likeliest way of being there; and what the step before still owed. */
  private got: Int32Array; private got2: Int32Array;
  private owed: Int32Array; private owed2: Int32Array;
  /** Per step: how many of the last keys fitted, on the way there. */
  private run: Float64Array; private run2: Float64Array;
  private lastKey = 0;
  /** When each pitch was last struck, to know a trill by its back and forth. */
  private struck = new Float64Array(128).fill(-1e9);
  /** Keys in a row that made no sense near the player's place. */
  private astray = 0;
  private recent: { sec: number; t: number }[] = [];

  constructor(steps: FollowStep[], speed = 1) {
    this.steps = steps;
    const n = steps.length + 1; // index 0 stands for "before the first step"
    this.p = new Float64Array(n); this.q = new Float64Array(n);
    this.got = new Int32Array(n); this.got2 = new Int32Array(n); this.owed = new Int32Array(n); this.owed2 = new Int32Array(n); this.run = new Float64Array(n); this.run2 = new Float64Array(n);
    this.reset(-1, speed);
  }

  /** The player will start with step `next`, or somewhere near. */
  reset(at: number, speed = this.speed): void {
    this.p.fill(0); this.p[at + 1] = 1; this.got.fill(0); this.owed.fill(0); this.run.fill(0);
    if (at >= 0) this.got[at + 1] = -1;
    this.at = at; this.speed = speed; this.recent = []; this.lastKey = -1e9; this.struck.fill(-1e9); this.astray = 0;
  }

  key(pitch: number, now: number): FollowResult {
    const S = this.steps, n = S.length + 1, { p, q, got, got2, owed, owed2, run, run2 } = this;
    const gap = now - this.lastKey; this.lastKey = now;
    // Keys struck together mostly belong to the same moment.
    const beside = [1, 2, -1, -2].some(d => now - this.struck[pitch + d] < 320), trill = beside && now - this.struck[pitch] < 600;
    this.struck[pitch] = now;
    const close = gap < 45 ? 0.6 : gap < 110 ? 0.35 : gap < 220 ? 0.2 : 0.12;
    const real = Math.max(gap, 15) / 1000 * this.speed;
    // How likely it is that the player was a little further on, kept as a running sum.
    let back = 0; for (let d = 1; d <= 24 && d < n; d++) back += p[d];
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const s = j ? S[j - 1] : null, k = s ? s.pitches.indexOf(pitch) : -1, bit = k >= 0 ? 1 << k : 0;
      const oct = s !== null && k < 0 && octave(s, pitch);
      // Still at this step. Back and forth is a trill only while the score does not write it out.
      const t = trill && !(j < S.length && S[j].pitches.includes(pitch)), stay = t ? Math.max(close, 0.6) : close;
      let best = p[j] * stay, e: number, g = got[j], o = owed[j], u = run[j];
      if (k >= 0) { e = g & bit ? (t ? TRILL : AGAIN) : 1; g |= bit; }
      else {
        const b = j > 1 ? S[j - 2].pitches.indexOf(pitch) : -1;
        if (b >= 0 && o & (1 << b)) { e = LATE; o &= ~(1 << b); }
        else e = beside || this.ornament(j - 1, pitch) ? (t ? TRILL : ORNAMENT) : oct ? OCTAVE : WRONG;
      }
      u = e >= AGAIN ? u + 1 : e >= ORNAMENT ? u : Math.max(0, u - 2);
      best *= e; let total = best;
      // Just arrived at it.
      if (j) {
        const hit = k >= 0 ? 1 : oct ? OCTAVE : WRONG;
        let from = -1, top = 0;
        for (let d = 1; d < AHEAD.length && j - d >= 0; d++) { const w = p[j - d]; const x = w * AHEAD[d] * (d < j ? (w < 1e-7 ? 0.3 : inTime(real, S[j - 1].sec - S[j - d - 1].sec, gap, this.speed) * (d === 1 ? LEFT[Math.min(3, bits(allOf(S[j - 2]) & ~got[j - 1]))] : 1)) : 1); total += x * hit; if (x > top) { top = x; from = j - d; } }
        back = Math.max(0, back - p[j] + (j + 24 < n ? p[j + 24] : 0));
        total += (back * BACK + ANYWHERE) * hit;
        if (top * hit > best) { u = k >= 0 ? run[from] + 1 : Math.max(0, run[from] - 2); g = bit; o = j > 1 ? (from === j - 1 ? allOf(S[j - 2]) & ~got[j - 1] : allOf(S[j - 2])) : 0; }
        else if ((back * BACK + ANYWHERE) * hit > best) { u = k >= 0 ? 1 : 0; g = bit; o = 0; }
      }
      q[j] = total; got2[j] = g; owed2[j] = o; run2[j] = u; sum += total;
    }
    for (let j = 0; j < n; j++) q[j] /= sum;
    this.p = q; this.q = p; this.got = got2; this.got2 = got; this.owed = owed2; this.owed2 = owed; this.run = run2; this.run2 = run;
    return this.decide(pitch, now, trill, beside);
  }

  private decide(pitch: number, now: number, trill: boolean, beside: boolean): FollowResult {
    const { p, steps: S, at } = this;
    // The likeliest place among those close by, and how likely the player is to be close by at all.
    const lo = Math.max(0, at - 24), hi = Math.min(p.length - 1, at + 1 + 10);
    let b = lo, home = 0, all = 0; for (let j = lo; j <= hi; j++) { home += p[j]; if (p[j] > p[b]) b = j; }
    b--;
    this.astray = home < 0.02 ? this.astray + 1 : 0;
    const mass = (i: number) => { let m = 0; for (let j = Math.max(lo, i - 1); j <= Math.min(hi, i + 4); j++) m += p[j]; return m / home; };
    let move = b === at + 1 || (b > at ? mass(b) > 0.6 : b < at && mass(b) > 0.95 && this.run[b + 1] >= (b === at - 1 ? 3 : 7));
    if (this.astray >= 3) {
      // Music repeats itself, so several places can fit about as well. The closest is meant.
      for (let j = 1; j < p.length; j++) if (p[j] > all) all = p[j];
      let d = Infinity; move = false;
      for (let j = 1; j < p.length; j++) if (p[j] > all * 0.2 && this.run[j] >= SURE && Math.abs(j - 1 - at) < d) { d = Math.abs(j - 1 - at); b = j - 1; move = true; }
    }
    // Only a right key takes the music on. After a wrong one it stays and lets the next key tell.
    if (move && b > at && b <= at + 11) { while (b > at && !S[b].pitches.includes(pitch)) b--; move = b > at; }
    let jumped = false;
    if (move) { jumped = b < at || b > at + 3; this.astray = 0; this.arrive(b, now, jumped); }
    const here = this.at, has = (i: number) => i >= 0 && i < S.length && S[i].pitches.includes(pitch);
    // Which note was it?
    if (has(here)) return { heard: 'hit', step: here, jumped };
    for (const i of [here - 1, here - 2]) if (has(i)) return { heard: 'hit', step: i, jumped };
    return { heard: trill ? 'extra' : beside || this.ornament(here, pitch) ? 'near' : 'wrong', step: here, jumped };
  }

  private arrive(i: number, now: number, jumped: boolean) {
    const s = this.steps[i];
    if (jumped || !this.recent.length) this.recent = [];
    else {
      const l = this.recent[this.recent.length - 1], ds = s.sec - l.sec, dt = (now - l.t) / 1000;
      if (ds > 0) {
        // A long wait is a pause, not a slow tempo. A bunch of keys at once is not a fast one.
        const seen = Math.max(this.speed / 1.7, Math.min(this.speed * 1.7, ds / Math.max(dt, 0.02)));
        const w = 1 - Math.exp(-ds / this.speed / 0.7);
        this.speed = Math.max(0.12, Math.min(5, this.speed * (seen / this.speed) ** w));
      }
    }
    this.recent.push({ sec: s.sec, t: now }); if (this.recent.length > 8) this.recent.shift();
    this.at = i; this.since = now;
  }

  /** Next to a note of this step or the next one: what trills, turns and grace notes are made of. */
  private ornament(i: number, pitch: number): boolean {
    for (const k of [i, i + 1]) { const s = this.steps[k]; if (s) for (const p of s.pitches) if (Math.abs(p - pitch) <= 2) return true; }
    return false;
  }
}
const octave = (s: FollowStep, p: number) => { for (const x of s.pitches) if ((x - p) % 12 === 0) return true; return false; };
/** How well the time since the last key fits a written distance. Players are free with time, so this only tips the scales. */
function inTime(real: number, written: number, gap: number, speed: number): number {
  // Keys struck together do not span two moments that are written well apart.
  if (gap < 45 && written / speed > 0.13) return 0.03;
  const r = Math.log(real / Math.max(written, 0.015)); return 0.2 + 0.8 * Math.exp(-r * r * 2);
}
function bits(x: number): number { let n = 0; while (x) { x &= x - 1; n++; } return n; }
const allOf = (s: FollowStep) => (s.pitches.length > 30 ? -1 : (1 << s.pitches.length) - 1);

/**
 * The player's own speed through a piece: for each stretch of written time (a bar, say) written seconds per real second, or null
 * where they did not play. `trace` comes from a session in perform mode.
 */
export function speedCurve(trace: { sec: number; t: number }[], stretches: { from: number; to: number }[]): (number | null)[] {
  return stretches.map(({ from, to }) => {
    let written = 0, real = 0;
    for (let i = 1; i < trace.length; i++) {
      const a = trace[i - 1], b = trace[i];
      if (a.sec < 0 || b.sec <= a.sec || a.sec >= to || b.sec <= from) continue;
      const part = Math.min(b.sec, to) - Math.max(a.sec, from);
      written += part; real += ((b.t - a.t) / 1000) * (part / (b.sec - a.sec));
    }
    return real > 0 && written > (to - from) * 0.3 ? written / real : null;
  });
}
