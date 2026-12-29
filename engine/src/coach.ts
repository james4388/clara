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
  /** Rounds of the loop in a row that must reach the goal. One when absent. */
  rounds?: number;
  /** In time, from very slow upward: every round that works makes the next one faster, two in a row that don't make it slower. */
  climb?: { from: number; to: number };
  /** The notes stay hidden, to show that the hand has them. After a round that failed they come back once. */
  blind?: boolean;
  /** Point out the notes that both hands strike together. */
  anchors?: boolean;
}
/** `parts` are the groups of bars a song was cut into, by the numbers of their first step and of the one after their last. */
export interface Lesson { title: string; steps: LessonStep[]; parts?: { title: string; from: number; to: number; first: number; last: number }[] }

/** What goes with a speed: at a tenth of it a click helps nobody, a count-in takes all day, and the eye is less exact about time. */
export function pacing(session: PracticeSession, tick: number, speed: number, windowMs: number): Partial<PracticeSettings> {
  const b = session.bars.find(x => x.end > tick + 1) ?? session.bars[0], beat = (session.tempo.toSec(b.start + b.beat) - session.tempo.toSec(b.start)) / speed, per = Math.max(2, Math.round((b.end - b.start) / b.beat)), count = beat * per <= 3.2 ? per : beat * 2 <= 3.2 ? 2 : 0;
  return { speed, windowMs: Math.round(windowMs * Math.min(2, 1 / Math.sqrt(Math.min(1, speed)))), metronome: beat < 1.5, countInBeats: count, leadIn: count ? 0 : 2, loopRest: count ? 0 : 1.5 };
}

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

/** How many bars to learn at once: fewer where the hands have more to do. */
export function groupSize(song: Song, layout: Bar[]): number { const n = song.notes.filter(x => x.hand), used = new Set(n.map(x => layout.findIndex(b => b.end > x.start))).size || 1, hands = new Set(n.map(x => x.hand)).size || 1, busy = n.length / used / hands; return busy > 14 ? 1 : busy > 2.5 ? 2 : 4; }

/**
 * Makes a lesson from any song, a few bars at a time: hear it, the right hand from very slow up to speed, then without the notes,
 * the left hand in the same way, then both, slowly again, with the notes that fall together as anchors. After that it is joined to
 * what came before.
 */
export function planSong(song: Song, layout: Bar[], o: { from?: number; to?: number; size?: number } = {}): Lesson {
  const steps: LessonStep[] = [], parts: NonNullable<Lesson['parts']> = [], low = o.from ?? 0.1, top = o.to ?? 1;
  const ph = phrases(song, layout, o.size ?? groupSize(song, layout));
  const range = (a: number, b: number) => ({ from: layout[a].start, to: layout[b - 1].end });
  const bars = (a: number, b: number) => (b - a === 1 ? `bar ${a + 1}` : `bars ${a + 1} to ${b}`), cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  ph.forEach((p, i) => {
    const loop = range(p.from, p.to), where = bars(p.from, p.to), first = steps.length;
    const has = (h: Hand) => song.notes.some(n => n.hand === h && n.start >= loop.from && n.start < loop.to);
    steps.push({ title: `Listen to ${where}`, settings: { mode: 'watch', hands: 'both', speed: 1, loop } });
    for (const h of ['R', 'L'] as const) if (has(h)) {
      const name = h === 'R' ? 'Right hand' : 'Left hand';
      steps.push({ title: `${name}, ${where}, slow and then faster`, settings: { mode: 'flow', hands: h, loop, playOther: false }, climb: { from: low, to: top }, goal: { accuracy: 0.9 } });
      steps.push({ title: `${name}, ${where}, without the notes`, settings: { mode: 'flow', hands: h, speed: Math.max(low, top * 0.7), loop, playOther: false, metronome: true, countInBeats: 4 }, blind: true, goal: { accuracy: 0.85 } });
    }
    if (has('R') && has('L')) steps.push({ title: `Both hands, ${where}, slow and then faster`, settings: { mode: 'flow', hands: 'both', loop }, climb: { from: low, to: top }, anchors: true, goal: { accuracy: 0.88 } });
    if (i > 0) steps.push({ title: `Join it on, ${bars(ph[i - 1].from, p.to)}`, settings: { mode: 'flow', hands: 'both', loop: range(ph[i - 1].from, p.to) }, climb: { from: Math.max(low, top * 0.6), to: top }, goal: { accuracy: 0.85 } });
    parts.push({ title: cap(where), from: first, to: steps.length, first: p.from, last: p.to - 1 });
  });
  const first = steps.length;
  for (const f of [0.75, 1]) steps.push({ title: `The whole piece at ${Math.round(top * f * 100)}%`, settings: { mode: 'flow', hands: 'both', speed: Math.round(top * f * 20) / 20, loop: null, countInBeats: 4 }, goal: { accuracy: 0.8 } });
  parts.push({ title: 'The whole piece', from: first, to: steps.length, first: 0, last: layout.length - 1 });
  return { title: song.title, steps, parts };
}

export type LessonEvent =
  | { type: 'step'; index: number; step: LessonStep }
  | { type: 'passed'; index: number; accuracy: number }
  /** A round reached the goal, and the step asks for more of them in a row. */
  | { type: 'round'; index: number; accuracy: number; clean: number; need: number }
  | { type: 'again'; index: number; accuracy: number }
  /** Rounds in a row fell short, so the step goes on more slowly. */
  | { type: 'slower'; index: number; speed: number }
  /** The round worked, so the next one is faster. */
  | { type: 'faster'; index: number; speed: number; accuracy: number }
  /** The notes of a hidden round are shown once more (on), or are gone again. */
  | { type: 'peek'; index: number; on: boolean }
  | { type: 'finished' };

/** Runs a lesson on a session. The app keeps calling session.advance() as usual. */
export class LessonRunner {
  readonly session: PracticeSession;
  readonly lesson: Lesson;
  index = -1;
  private total = 0;
  private clean = 0;
  private extra = 0;
  private row = 0;
  private short = 0;
  private peek = false;
  private readonly window: number;
  private off: () => void;
  private readonly emit: (e: LessonEvent) => void;

  constructor(session: PracticeSession, lesson: Lesson, emit: (e: LessonEvent) => void) {
    this.session = session; this.lesson = lesson; this.emit = emit; this.window = session.settings.windowMs;
    this.off = session.on(e => {
      if (this.index < 0) return;
      if (e.type === 'result') { this.total++; if (e.result.verdict !== 'missed' && !e.result.slips) this.clean++; }
      else if (e.type === 'wrong') { if (session.settings.mode !== 'wait') this.extra++; }
      else if (e.type === 'loop' || e.type === 'ended') this.judge();
    });
  }
  start(at = 0) { this.go(at); }
  stop() { this.off(); this.session.update({ windowMs: this.window, leadIn: 0 }); }
  private pace(speed: number) { const s = this.session; return pacing(s, s.settings.loop?.from ?? 0, Math.round(speed * 100) / 100, this.window); }

  go(i: number) {
    if (i >= this.lesson.steps.length) { this.emit({ type: 'finished' }); return; }
    this.index = i;
    this.total = this.clean = this.extra = this.row = this.short = 0; this.peek = false;
    const step = this.lesson.steps[i];
    this.session.pause();
    this.session.update({ metronome: false, countInBeats: 0, playOther: true, anyKey: false, ramp: false, leadIn: 0, loopRest: 0, windowMs: this.window, ...step.settings });
    if (step.climb) this.session.update(this.pace(step.climb.from)); else if (step.blind) this.session.update(this.pace(this.session.settings.speed));
    this.session.seek(step.settings.loop?.from ?? 0);
    this.emit({ type: 'step', index: i, step });
  }

  private judge() {
    // Keys that belong nowhere count too, or hammering at everything would pass.
    const acc = this.total ? Math.max(0, this.clean - this.extra * 0.5) / this.total : 1, step = this.lesson.steps[this.index], need = step.rounds ?? 1;
    this.total = this.clean = this.extra = 0;
    if (this.peek) { this.peek = false; this.emit({ type: 'peek', index: this.index, on: false }); return; }
    if (step.climb) {
      const now = this.session.settings.speed, { from, to } = step.climb, go = (v: number) => this.session.update(this.pace(v));
      if (acc < (step.goal?.accuracy ?? 0.9)) { this.emit({ type: 'again', index: this.index, accuracy: acc }); if (++this.short >= 2 && now > Math.min(from, 0.1) + 0.01) { this.short = 0; go(Math.max(0.1, now - 0.1)); this.emit({ type: 'slower', index: this.index, speed: this.session.settings.speed }); } return; }
      this.short = 0; if (now >= to - 0.001) { this.emit({ type: 'passed', index: this.index, accuracy: acc }); return; }
      // A round without a fault may skip a stair.
      go(Math.min(to, now + (acc >= 0.995 ? 0.2 : 0.1))); this.emit({ type: 'faster', index: this.index, speed: this.session.settings.speed, accuracy: acc }); return;
    }
    if (acc < (step.goal?.accuracy ?? 0)) {
      this.row = 0; this.emit({ type: 'again', index: this.index, accuracy: acc });
      if (step.blind) { this.peek = true; this.emit({ type: 'peek', index: this.index, on: true }); return; }
      const s = this.session.settings.speed;
      if (++this.short >= 3 && need > 1 && s > 0.35) { this.short = 0; const speed = Math.max(0.3, Math.round(s * 0.85 * 20) / 20); this.session.update({ speed }); this.emit({ type: 'slower', index: this.index, speed }); }
      return;
    }
    this.short = 0;
    if (++this.row < need) this.emit({ type: 'round', index: this.index, accuracy: acc, clean: this.row, need });
    else { this.row = 0; this.emit({ type: 'passed', index: this.index, accuracy: acc }); }
  }
}
