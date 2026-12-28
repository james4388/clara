/** Where a loop may begin and end, and how its ends move. Knows nothing of the screen. */
import { TempoMap } from './time.ts';
import type { Bar } from './time.ts';
import type { Song } from './types.ts';

/** What the ends of a loop step by. `note` goes from one written note to the next, whichever hand plays it. */
export type LoopStep = 'bar' | 'beat' | 'note';
export interface LoopRange { from: number; to: number }

/** Every place an end can rest on, first to last. The last one is the end of the song's last bar. */
export function loopStops(song: Song, bars: Bar[], step: LoopStep): number[] {
  const end = bars[bars.length - 1].end;
  if (step === 'bar') return [...bars.map(b => b.start), end];
  const out: number[] = [];
  if (step === 'beat') for (const b of bars) for (let t = b.start; t < b.end - 1; t += b.beat) out.push(Math.round(t));
  else {
    // Notes of a chord are rarely struck at one instant: the first of them stands for all.
    const tempo = new TempoMap(song.tempos, song.ppq); let was = -1;
    if (song.notes.length && song.notes[0].start > 1) out.push(0);
    for (const n of song.notes) { if (!n.hand) continue; const s = tempo.toSec(n.start); if (was < 0 || s - was >= 0.035) { out.push(n.start); was = s; } }
  }
  if (!out.length || out[out.length - 1] < end - 1) out.push(end);
  return out;
}

/** One step for one end. Null when there is nowhere to go. */
export function nudgeLoop(loop: LoopRange, side: 'from' | 'to', dir: 1 | -1, stops: number[]): LoopRange | null {
  const at = loop[side], t = dir > 0 ? stops.find(x => x > at + 1) : stops.findLast(x => x < at - 1);
  if (t === undefined) return null;
  const next = { ...loop, [side]: t };
  return next.to - next.from > 1 ? next : null;
}

/**
 * Puts one end where the song is now. What sounds at that moment is inside the loop: a start goes back to the stop before, an
 * end on to the stop after. `slack` forgives a tap that came a little late for an end, or a little early for a start.
 * An end that would pass the other one takes it along, and the loop keeps its length.
 */
export function loopHere(loop: LoopRange, side: 'from' | 'to', tick: number, stops: number[], slack = 0): LoopRange {
  const first = stops[0], last = stops[stops.length - 1], long = loop.to - loop.from;
  if (side === 'from') {
    const from = Math.min(stops.findLast(x => x <= tick + 1 + slack) ?? first, stops[stops.length - 2] ?? first);
    return { from, to: loop.to > from + 1 ? loop.to : stops.find(x => x >= from + long - 1 && x > from + 1) ?? last };
  }
  const to = Math.max(stops.find(x => x >= tick - 1 - slack) ?? last, stops[1] ?? last);
  return { from: loop.from < to - 1 ? loop.from : stops.findLast(x => x <= to - long + 1 && x < to - 1) ?? first, to };
}

/** The bar and beat of a place, both counted from 1. As an end, a bar line belongs to the bar before it, and `beat` is 0. */
export function placeOf(bars: Bar[], tick: number, asEnd = false): { bar: number; beat: number } {
  const i = asEnd ? bars.findIndex(b => b.end >= tick - 1) : bars.findIndex(b => b.end > tick + 1), b = bars[i < 0 ? bars.length - 1 : i];
  if (asEnd && tick >= b.end - 1) return { bar: b.index + 1, beat: 0 };
  return { bar: b.index + 1, beat: Math.round(((tick - b.start) / b.beat + 1) * 100) / 100 };
}
