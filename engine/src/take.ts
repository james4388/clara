/**
 * What a player did, kept in enough detail to coach from: every key with its time, loudness and release, what became of every
 * note, and the pedal. Put it between the keys and the session:
 *
 *   const take = new Take(session, 'midi');
 *   take.noteOn(pitch, vel, now); take.noteOff(pitch, now); take.pedal(true, now);   // instead of session.noteOn
 *   diagnose(take)                                                                    // see diagnose.ts
 */
import type { PracticeSession, Verdict } from './practice.ts';
import type { Hand, Note } from './types.ts';

/** Where the keys come from. Only MIDI says how hard and how long a key was held. */
export type Source = 'midi' | 'mic' | 'touch';
export interface Struck { pitch: number; vel: number; at: number; up: number | null; /** The note it was taken for. */ note: Note | null; round: number }
/** One try at one note. */
export interface Try { note: Note; verdict: Verdict; deltaMs: number; slips: number; /** When it was struck, null for a missed one. */ at: number | null; round: number }
/** A key that belonged to no note. */
export interface Stray { pitch: number; vel: number; tick: number; at: number; /** Notes that were due then, in the mode that waits. */ due: number[]; round: number }

const MOST = 6000;

export class Take {
  readonly session: PracticeSession;
  source: Source;
  keys: Struck[] = [];
  tries: Try[] = [];
  strays: Stray[] = [];
  feet: { at: number; down: boolean }[] = [];
  /** Goes up at every loop and every jump. What lies in different rounds did not follow on from each other. */
  round = 0;
  private clock = 0;
  private force = 0;
  private readonly held = new Map<number, Struck>();
  private readonly off: () => void;

  constructor(session: PracticeSession, source: Source = 'midi') {
    this.session = session; this.source = source;
    this.off = session.on(e => {
      if (e.type === 'result') this.push(this.tries, { note: e.result.note, verdict: e.result.verdict, deltaMs: e.result.deltaMs, slips: e.result.slips, at: e.result.verdict === 'missed' ? null : this.clock, round: this.round });
      else if (e.type === 'wrong') this.push(this.strays, { pitch: e.pitch, vel: this.force, tick: e.tick, at: this.clock, due: session.settings.mode === 'wait' ? session.expected().map(n => n.id) : [], round: this.round });
      else if (e.type === 'loop' || e.type === 'seek') this.round++;
    });
  }
  private push<T>(list: T[], x: T) { list.push(x); if (list.length > MOST) list.splice(0, MOST / 4); }

  noteOn(pitch: number, vel: number, at: number): Note | null {
    this.clock = at; this.force = vel;
    const note = this.session.noteOn(pitch, vel, at), k: Struck = { pitch, vel, at, up: null, note, round: this.round };
    if (this.session.playing) { this.push(this.keys, k); this.held.set(pitch, k); }
    return note;
  }
  noteOff(pitch: number, at: number): void { const k = this.held.get(pitch); if (k) { k.up = at; this.held.delete(pitch); } }
  pedal(down: boolean, at: number): void { if (this.feet.at(-1)?.down !== down) this.push(this.feet, { at, down }); }
  clear(): void { this.keys = []; this.tries = []; this.strays = []; this.feet = []; this.round = 0; this.held.clear(); }
  stop(): void { this.off(); }

  get empty() { return !this.tries.some(t => t.verdict !== 'missed'); }
  /** The matched keys of one hand in the order they were struck. */
  line(hand: Hand | null = null): (Struck & { note: Note })[] { return this.keys.filter((k): k is Struck & { note: Note } => !!k.note && (!hand || k.note.hand === hand)); }

  /** Stray keys, without the very soft touches of a finger that brushed its neighbour. Only a piano that reports loudness can tell. */
  get slips(): Stray[] { if (this.source !== 'midi' || !this.strays.length) return this.strays; const v = this.keys.filter(k => k.note).map(k => k.vel).sort((a, b) => a - b), soft = v.length >= 8 ? Math.min(22, v[v.length >> 1] * 0.4) : 0; return this.strays.filter(s => s.vel > soft); }

  /** How much came out right, 0 to 1: first-time-right notes, less something for stray keys. */
  grade(): { score: number; total: number; hit: number; clean: number; early: number; late: number; missed: number; stray: number } {
    let hit = 0, clean = 0, early = 0, late = 0;
    for (const t of this.tries) { if (t.verdict === 'missed') continue; hit++; if (!t.slips) clean++; if (t.verdict === 'early') early++; if (t.verdict === 'late') late++; }
    const total = this.tries.length, stray = this.session.settings.mode === 'wait' ? 0 : this.slips.length;
    // In time, a note at the edge of the window is worth half.
    const good = clean - (early + late) * 0.5;
    return { score: total ? Math.max(0, good - stray * 0.5) / total : 0, total, hit, clean, early, late, missed: total - hit, stray };
  }
}
