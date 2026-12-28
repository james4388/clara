/**
 * Coaching on top of the practice session. Two parts:
 *  - suggest(): reads bar statistics and says what to practise next
 *  - LessonRunner: walks a player through a list of steps with goals
 * A lesson app can build its own steps, or ask planSong() for a set made from any song.
 */
import type { PracticeSession, PracticeSettings, HandChoice } from './practice.ts';
import type { Bar } from './time.ts';
import { trouble } from './score.ts';
import type { BarStats } from './score.ts';
import type { Hand, Song } from './types.ts';

export interface Suggestion { fromBar: number; toBar: number; hands: HandChoice; speed: number; /** Why, for wording on screen. */ reason: 'missed' | 'slips' | 'timing'; weight: number }

/** The stretches that most need work, worst first. */
export function suggest(bars: Record<number, BarStats>, layout: Bar[], speed = 1, max = 3): Suggestion[] {
  const rate = (i: number, h: Hand) => trouble(bars[i]?.[h]) ?? 0;
  const spots: Suggestion[] = [];
  for (let i = 0; i < layout.length; i++) {
    const l = rate(i, 'L'), r = rate(i, 'R');
    const w = Math.max(l, r);
    if (w < 0.12) continue;
    const hands: HandChoice = l > 0.1 && r > 0.1 && Math.min(l, r) > w * 0.6 ? 'both' : l > r ? 'L' : 'R';
    const s = bars[i][l > r ? 'L' : 'R'];
    const miss = 1 - s.hits / s.tries, slip = s.slips / s.tries;
    const reason = miss >= slip && miss > 0.05 ? 'missed' : slip > 0.05 ? 'slips' : 'timing';
    const last = spots[spots.length - 1];
    if (last && last.toBar === i - 1 && i - last.fromBar < 4 && (last.hands === hands || last.hands === 'both')) { last.toBar = i; last.weight = Math.max(last.weight, w); if (last.hands !== hands) last.hands = 'both'; }
    else spots.push({ fromBar: i, toBar: i, hands, speed: 1, reason, weight: w });
  }
  spots.sort((a, b) => b.weight - a.weight || a.fromBar - b.fromBar);
  for (const s of spots) {
    s.speed = Math.max(0.4, Math.round(Math.min(1.1, speed) * (s.weight > 0.4 ? 0.6 : 0.75) * 20) / 20);
    // Start a bar early: the join is usually part of the problem.
    if (s.fromBar > 0 && s.toBar - s.fromBar < 3) s.fromBar--;
  }
  return spots.slice(0, max);
}

export interface LessonStep {
  title: string;
  settings: Partial<PracticeSettings>;
  /** Passed when one run of the range reaches this accuracy (0 to 1), or on finishing when absent. */
  goal?: { accuracy: number };
}
export interface Lesson { title: string; steps: LessonStep[] }

/** Splits a song into phrases of about four bars, preferring to break where the music breathes. */
export function phrases(song: Song, layout: Bar[], size = 4): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const last = layout.length;
  const pickup = layout[0] && layout[1] && layout[0].end - layout[0].start < (layout[1].end - layout[1].start) * 0.9 ? 1 : 0;
  for (let i = 0; i < last;) {
    let end = Math.min(last, i + size + (i === 0 ? pickup : 0));
    if (last - end < 2) end = last;
    out.push({ from: i, to: end });
    i = end;
  }
  // Skip empty stretches.
  return out.filter(p => song.notes.some(n => n.hand && n.start >= layout[p.from].start && n.start < layout[p.to - 1].end));
}

/** Makes a lesson from any song: each phrase hands apart, then together, then joined to the last one, then up to speed. */
export function planSong(song: Song, layout: Bar[]): Lesson {
  const steps: LessonStep[] = [];
  const ph = phrases(song, layout);
  const range = (a: number, b: number) => ({ from: layout[a].start, to: layout[b - 1].end });
  const bars = (a: number, b: number) => (b - a === 1 ? `bar ${a + 1}` : `bars ${a + 1} to ${b}`);
  ph.forEach((p, i) => {
    const loop = range(p.from, p.to);
    const has = (h: Hand) => song.notes.some(n => n.hand === h && n.start >= loop.from && n.start < loop.to);
    const where = bars(p.from, p.to);
    steps.push({ title: `Watch ${where}`, settings: { mode: 'watch', hands: 'both', speed: 0.8, loop } });
    if (has('R')) steps.push({ title: `Right hand, ${where}`, settings: { mode: 'wait', hands: 'R', speed: 0.7, loop, playOther: false }, goal: { accuracy: 0.85 } });
    if (has('L')) steps.push({ title: `Left hand, ${where}`, settings: { mode: 'wait', hands: 'L', speed: 0.7, loop, playOther: false }, goal: { accuracy: 0.85 } });
    if (has('R') && has('L')) steps.push({ title: `Both hands, ${where}`, settings: { mode: 'wait', hands: 'both', speed: 0.7, loop }, goal: { accuracy: 0.85 } });
    steps.push({ title: `In time, ${where}`, settings: { mode: 'flow', hands: 'both', speed: 0.7, loop, metronome: true, countInBeats: 4 }, goal: { accuracy: 0.8 } });
    if (i > 0) steps.push({ title: `Join ${bars(ph[i - 1].from, p.to)}`, settings: { mode: 'flow', hands: 'both', speed: 0.7, loop: range(ph[i - 1].from, p.to), metronome: true, countInBeats: 4 }, goal: { accuracy: 0.8 } });
  });
  for (const speed of [0.75, 0.9, 1]) steps.push({ title: `Whole piece at ${Math.round(speed * 100)}%`, settings: { mode: 'flow', hands: 'both', speed, loop: null, metronome: false, countInBeats: 4 }, goal: { accuracy: 0.8 } });
  return { title: song.title, steps };
}

export type LessonEvent = { type: 'step'; index: number; step: LessonStep } | { type: 'passed'; index: number; accuracy: number } | { type: 'again'; index: number; accuracy: number } | { type: 'finished' };

/** Runs a lesson on a session. The app keeps calling session.advance() as usual. */
export class LessonRunner {
  readonly session: PracticeSession;
  readonly lesson: Lesson;
  index = -1;
  private total = 0;
  private clean = 0;
  private off: () => void;
  private readonly emit: (e: LessonEvent) => void;

  constructor(session: PracticeSession, lesson: Lesson, emit: (e: LessonEvent) => void) {
    this.session = session; this.lesson = lesson; this.emit = emit;
    this.off = session.on(e => {
      if (this.index < 0) return;
      if (e.type === 'result') { this.total++; if (e.result.verdict !== 'missed' && !e.result.slips) this.clean++; }
      else if (e.type === 'loop' || e.type === 'ended') this.judge();
    });
  }
  start(at = 0) { this.go(at); }
  stop() { this.off(); }

  go(i: number) {
    if (i >= this.lesson.steps.length) { this.emit({ type: 'finished' }); return; }
    this.index = i;
    this.total = this.clean = 0;
    const step = this.lesson.steps[i];
    this.session.pause();
    this.session.update({ metronome: false, countInBeats: 0, playOther: true, ...step.settings });
    this.session.seek(step.settings.loop?.from ?? 0);
    this.emit({ type: 'step', index: i, step });
  }

  private judge() {
    const acc = this.total ? this.clean / this.total : 1;
    this.total = this.clean = 0;
    const goal = this.lesson.steps[this.index].goal?.accuracy ?? 0;
    this.emit({ type: acc >= goal ? 'passed' : 'again', index: this.index, accuracy: acc });
  }
}
