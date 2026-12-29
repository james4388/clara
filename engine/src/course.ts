/** Where a player stands in a course: what is done, what comes next, what is due again, and the check that finds their level. Plain JSON, ready to store. */
import type { Course, LessonData, Strand } from './lesson.ts';
import { STRANDS } from './lesson.ts';

export interface LessonMark { /** When it was passed, 0 while it is under way. */ done: number; best: number; /** The step they were at. */ step: number; /** How well it has settled: each success waits longer until the next look. */ box: number; due: number }
export interface CourseState { /** Level per strand, once known. */ levels: Partial<Record<Strand, number>>; lessons: Record<string, LessonMark>; /** Notes read from the staff: tries, right at once, and the usual time in ms. */ names: Record<number, { n: number; ok: number; ms: number }>; /** When their level was checked. */ checked: number }
export const newCourseState = (): CourseState => ({ levels: {}, lessons: {}, names: {}, checked: 0 });

const DAY = 86400000, WAIT = [1, 3, 7, 16, 35, 80];
const mark = (s: CourseState, id: string): LessonMark => (s.lessons[id] ??= { done: 0, best: 0, step: 0, box: 0, due: 0 });

export function atStep(s: CourseState, id: string, step: number): void { mark(s, id).step = step; }
export function finishLesson(s: CourseState, l: LessonData, score: number, now: number): void {
  const m = mark(s, l.id); m.best = Math.max(m.best, score); m.step = 0;
  if (!m.done) { m.done = now; m.box = 0; m.due = now + WAIT[0] * DAY; }
  if ((s.levels[l.strand] ?? 0) < l.level) s.levels[l.strand] = l.level;
}
/** A look back at an older lesson: it moves further away when it still works, and comes back tomorrow when it does not. */
export function reviewed(s: CourseState, id: string, ok: boolean, now: number): void { const m = mark(s, id); m.box = ok ? Math.min(WAIT.length - 1, m.box + 1) : 0; m.due = now + WAIT[m.box] * DAY; }

/** Lessons due for another look, the longest overdue first, never two of one strand in a row where that can be helped. */
export function dueLessons(c: Course, s: CourseState, now: number, max = 3): LessonData[] {
  const due = c.lessons.filter(l => { const m = s.lessons[l.id]; return m?.done && m.due <= now; }).sort((a, b) => s.lessons[a.id].due - s.lessons[b.id].due), out: LessonData[] = [];
  while (due.length && out.length < max) { const i = Math.max(0, due.findIndex(l => l.strand !== out.at(-1)?.strand)); out.push(due.splice(i, 1)[0]); }
  return out;
}

/** The next lesson of one strand: the first not done from the level they are at, or else one they passed over. */
export function nextOf(c: Course, s: CourseState, strand: Strand): LessonData | null {
  const open = c.lessons.filter(l => l.strand === strand && !s.lessons[l.id]?.done), from = s.levels[strand] ?? 1;
  return open.filter(l => l.level >= from).sort((a, b) => a.level - b.level || c.lessons.indexOf(a) - c.lessons.indexOf(b))[0] ?? null;
}
/** What to do next: at most two lessons. The first carries on where they are, the second is for the strand that lags. */
export function upNext(c: Course, s: CourseState): LessonData[] {
  const all = STRANDS.map(x => nextOf(c, s, x)).filter((l): l is LessonData => !!l); if (!all.length) return [];
  const open = all.find(l => s.lessons[l.id]?.step), low = [...all].sort((a, b) => a.level - b.level || c.lessons.indexOf(a) - c.lessons.indexOf(b))[0];
  if (open) return low !== open && low.level < open.level - 1 ? [open, low] : [open];
  const lead = nextOf(c, s, 'play') ?? low;
  // A beginner has one path. Two only show once a strand has fallen behind.
  return low.level < lead.level - 1 ? [lead, low] : [low];
}
export const doneOn = (c: Course, s: CourseState, level: number) => { const l = c.lessons.filter(x => x.level === level); return { done: l.filter(x => s.lessons[x.id]?.done).length, of: l.length }; };

/** Climbs or steps down through the levels until it knows the highest one that works. At most five tries. */
export class Ladder {
  at: number; private best = 0; private fail = 10; tries = 0;
  constructor(start: number) { this.at = Math.max(1, Math.min(9, start)); }
  /** The result, once `done`. 0 = not even the first. */
  get level() { return this.best; }
  get done() { return this.best + 1 >= this.fail || this.tries >= 5 || this.best === 9; }
  answer(ok: boolean): void {
    this.tries++; if (ok) this.best = Math.max(this.best, this.at); else this.fail = Math.min(this.fail, this.at);
    if (this.done) return;
    this.at = this.fail === 10 ? Math.min(9, this.at + (this.tries === 1 ? 1 : 2)) : Math.max(1, Math.ceil((this.best + this.fail) / 2));
    if (this.at >= this.fail) this.at = this.fail - 1; if (this.at <= this.best) this.at = this.best + 1;
  }
}

/** Which note to ask for next: those that are new, slow or often wrong come up more. */
export function pickNote(s: CourseState, notes: number[], last: number, rnd: () => number): number {
  const w = notes.map(p => { const x = s.names[p]; return p === last ? 0 : !x ? 3 : 0.5 + (1 - x.ok / x.n) * 5 + Math.min(2.5, x.ms / 2000); }), sum = w.reduce((a, b) => a + b, 0); let r = rnd() * sum;
  for (let i = 0; i < notes.length; i++) if ((r -= w[i]) <= 0 && w[i]) return notes[i]; return notes.find(p => p !== last) ?? notes[0];
}
export function readNote(s: CourseState, p: number, ok: boolean, ms: number): void { const x = (s.names[p] ??= { n: 0, ok: 0, ms: 0 }); if (x.n >= 20) { x.n /= 2; x.ok /= 2; } x.ms = x.n ? x.ms * 0.7 + Math.min(8000, ms) * 0.3 : Math.min(8000, ms); x.n++; if (ok) x.ok++; }
