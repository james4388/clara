/** Collects results into bar-by-bar statistics that outlive one run. Plain JSON, ready to store. */
import type { Bar } from './time.ts';
import { barAt } from './time.ts';
import type { NoteResult } from './practice.ts';
import type { Hand } from './types.ts';

export interface HandStats { tries: number; hits: number; slips: number; /** Sum of |delta| for timed hits. */ offMs: number; timed: number }
export interface BarStats { L: HandStats; R: HandStats }
export interface RunSummary {
  at: number;
  total: number;
  hit: number;
  accuracy: number;
  early: number;
  late: number;
  meanOffMs: number;
  wrong: number;
  bestStreak: number;
  speed: number;
  hands: string;
  mode: string;
  /** 0 to 3. */
  stars: number;
}

const none = (): HandStats => ({ tries: 0, hits: 0, slips: 0, offMs: 0, timed: 0 });

export class ScoreKeeper {
  readonly bars: Record<number, BarStats>;
  private readonly layout: Bar[];
  total = 0; hit = 0; wrong = 0; early = 0; late = 0; streak = 0; bestStreak = 0;
  private off = 0; private timed = 0; private slipped = 0;
  constructor(layout: Bar[], stored: Record<number, BarStats> = {}) { this.layout = layout; this.bars = stored; }

  add(r: NoteResult): void {
    const h = r.note.hand as Hand;
    const b = (this.bars[barAt(this.layout, r.note.start).index] ??= { L: none(), R: none() })[h];
    // Older tries fade, so a bar that is now secure stops looking red.
    if (b.tries > 60) { b.tries *= 0.5; b.hits *= 0.5; b.slips *= 0.5; b.offMs *= 0.5; b.timed *= 0.5; }
    b.tries++; this.total++;
    if (r.verdict === 'missed') { this.streak = 0; return; }
    b.hits++; this.hit++;
    if (r.slips) { b.slips++; this.slipped++; this.streak = 0; } else this.bestStreak = Math.max(this.bestStreak, ++this.streak);
    if (r.deltaMs) { b.offMs += Math.abs(r.deltaMs); b.timed++; this.off += Math.abs(r.deltaMs); this.timed++; }
    if (r.verdict === 'early') this.early++;
    if (r.verdict === 'late') this.late++;
  }
  addWrong(): void { this.wrong++; }

  summary(info: { speed: number; hands: string; mode: string; at: number }): RunSummary {
    const clean = this.hit - this.slipped;
    const accuracy = this.total ? clean / this.total : 0;
    const strict = this.total ? Math.max(0, accuracy - Math.min(0.1, (this.wrong / this.total) * 0.25)) : 0;
    return {
      ...info, total: this.total, hit: this.hit, accuracy, early: this.early, late: this.late, wrong: this.wrong, bestStreak: this.bestStreak,
      meanOffMs: this.timed ? this.off / this.timed : 0,
      stars: strict >= 0.97 ? 3 : strict >= 0.88 ? 2 : strict >= 0.7 ? 1 : 0,
    };
  }
}

/** 0 = no trouble, 1 = always missed. null = never tried. */
export function trouble(s: HandStats | undefined): number | null {
  if (!s || s.tries < 1) return null;
  const miss = 1 - s.hits / s.tries;
  const slip = s.slips / s.tries;
  const off = s.timed ? Math.min(1, s.offMs / s.timed / 180) : 0;
  return Math.min(1, miss + slip * 0.7 + off * 0.25);
}
