/**
 * What a lesson is made of. Lessons are data: they live outside the engine, and any app can bring its own. The engine turns
 * their tunes into songs, opens up the short form `learn`, and checks that a course holds together.
 */
import type { HandChoice, Mode } from './practice.ts';
import type { TuneData } from './patterns.ts';
import type { SoundGoal } from './touch.ts';
import type { Song } from './types.ts';
import { emptySong, parsePitch, writeLine } from './make.ts';
import { autoFinger } from './fingering.ts';
import { buildBars } from './time.ts';

/** The threads that run through all levels. A player can be far along on one and new to another. */
export type Strand = 'play' | 'read' | 'rhythm' | 'sound';
export const STRANDS: Strand[] = ['play', 'read', 'rhythm', 'sound'];
/** What is on screen while playing: falling notes, both, only the sheet, or nothing at all. */
export type See = 'notes' | 'both' | 'sheet' | 'nothing';
/** Movements that an app can show with a moving hand. */
export type MoveName = 'sit' | 'press' | 'five' | 'smooth' | 'short' | 'loud' | 'under' | 'over' | 'shift' | 'chord' | 'rock' | 'hold' | 'arp' | 'chromatic' | 'octave' | 'bounce' | 'trill' | 'repeat' | 'tremolo' | 'jump' | 'top' | 'thirds';
export interface Picture {
  /** Keys to point at, by name, with a finger if wanted: "c4/1". */
  keys?: string[];
  /** Notes on the staff, each in the notation of `writeLine`: "c4", "c4:1/2", "c4+e4". */
  staff?: string[];
  /** The number of each finger. */
  fingers?: boolean; /** The hand on the keys: its good shape and the common slips, or one of them. */ hand?: 'shapes' | 'good' | 'flat' | 'caved' | 'low' | 'high';
  /** The hand in motion, one or more movements to choose from. */
  moves?: MoveName[];
}
export type Step =
  | { do: 'tell'; title?: string; text: string; picture?: Picture }
  /** For what no app can hear: the player looks for themselves. */
  | { do: 'check'; title?: string; text?: string; items: string[] }
  /** Find keys: "c" is any C, "c4" just that one. */
  | { do: 'find'; ask: string[] }
  /** A note on the staff, to be played. */
  | { do: 'name'; notes: string[]; count?: number; key?: number }
  /** Heard, then played back. Nothing shows. */
  | { do: 'echo'; lines: string[]; hand?: 'R' | 'L' }
  /** The rhythm alone, on any key. */
  | { do: 'tap'; tune: string; speed?: number }
  | { do: 'watch'; tune: string; see?: See; text?: string }
  | { do: 'play'; tune: string; hands?: HandChoice; how?: Mode; see?: See; /** Note names on the falling notes. */ names?: boolean; speed?: number; /** Share that has to be right. */ pass?: number; sound?: SoundGoal; text?: string; click?: boolean }
  /** Something new each time, at a reading level. */
  | { do: 'sight'; level: number; count?: number; speed?: number }
  /** A song from the library, or a part of one. Bars count from 1. */
  | { do: 'song'; song: string; bars?: [number, number]; hands?: HandChoice; how?: Mode; speed?: number; see?: See; pass?: number; sound?: SoundGoal; text?: string }
  /** The player's own choice from their songs. */
  | { do: 'yours'; text: string }
  /** The whole way from hearing a tune to playing it alone: watch, each hand, both, in time, then with less on screen. */
  | { do: 'learn'; tune: string; last?: See; speed?: number; pass?: number; sound?: SoundGoal; /** Skip the hands apart. */ quick?: boolean };

export interface LessonData { id: string; level: number; strand: Strand; title: string; /** What they can do afterwards. */ goal: string; minutes: number; tunes?: Record<string, TuneData>; steps: Step[] }
export interface Stage { name: string; levels: number[] }
export interface Course { stages: Stage[]; levels: { level: number; title: string }[]; lessons: LessonData[] }

export function buildTune(d: TuneData): Song {
  const s = emptySong(d.title ?? ''), [num, den] = d.meter ?? [4, 4];
  s.composer = d.by ?? '';
  s.tempos = [{ tick: 0, bpm: d.bpm }]; s.meters = [{ tick: 0, num, den }]; s.keys = [{ tick: 0, fifths: d.key ?? 0, minor: !!d.minor }];
  const end = Math.max(d.right ? writeLine(s, 'R', d.right, { vel: 82 }) : 0, d.left ? writeLine(s, 'L', d.left, { vel: 64 }) : 0);
  s.endTick = end;
  for (const [a, b] of d.pedal ?? []) s.pedals.push({ tick: Math.round(a * s.ppq), down: true, part: 0 }, { tick: Math.round(b * s.ppq), down: false, part: 0 });
  s.pedalSource = d.pedal ? 'file' : 'user';
  autoFinger(s);
  return s;
}

/** Opens up the short form. All other steps stay as they are. */
export function steps(l: LessonData): Step[] {
  return l.steps.flatMap((s): Step[] => {
    if (s.do !== 'learn') return [s];
    const t = l.tunes![s.tune], two = !!t.right && !!t.left, one: HandChoice = t.right ? 'R' : 'L', sp = s.speed ?? 0.8, out: Step[] = [{ do: 'watch', tune: s.tune }];
    if (two && !s.quick) out.push({ do: 'play', tune: s.tune, hands: 'R', how: 'wait', names: true }, { do: 'play', tune: s.tune, hands: 'L', how: 'wait', names: true });
    out.push({ do: 'play', tune: s.tune, hands: two ? 'both' : one, how: 'wait', names: true });
    out.push({ do: 'play', tune: s.tune, hands: two ? 'both' : one, how: 'flow', speed: sp, click: true });
    out.push({ do: 'play', tune: s.tune, hands: two ? 'both' : one, how: 'flow', speed: 1, see: s.last ?? 'sheet', pass: s.pass, sound: s.sound, click: true });
    return out;
  });
}
/** The step that shows whether a lesson stuck: its last one that is played. */
export function finalStep(l: LessonData): Step | null { return steps(l).filter(s => s.do === 'play' || s.do === 'song' || s.do === 'sight' || s.do === 'name' || s.do === 'echo' || s.do === 'find').at(-1) ?? null; }

/** Everything wrong with a course, for its tests. Empty when all is well. */
export function checkCourse(c: Course, songs: string[] = []): string[] {
  const bad: string[] = [], ids = new Set<string>();
  for (const l of c.lessons) {
    const say = (m: string) => bad.push(`${l.id}: ${m}`);
    if (ids.has(l.id)) say('id used twice'); ids.add(l.id);
    if (!c.levels.some(x => x.level === l.level)) say(`no level ${l.level}`);
    if (!finalStep(l) && !l.steps.some(s => s.do === 'yours')) say('nothing to play');
    const used = new Set<string>();
    for (const s of l.steps) {
      if ('tune' in s) { used.add(s.tune); if (!l.tunes?.[s.tune]) { say(`no tune ${s.tune}`); continue; } }
      if (s.do === 'song' && songs.length && !songs.includes(s.song)) say(`no song ${s.song}`);
      try { if (s.do === 'find') s.ask.forEach(k => parsePitch(/\d$/.test(k) ? k : k + '4')); if (s.do === 'name') s.notes.forEach(parsePitch); if (s.do === 'echo') s.lines.forEach(x => writeLine(emptySong(), 'R', x)); if (s.do === 'tell') { s.picture?.keys?.forEach(k => parsePitch(k.split('/')[0])); s.picture?.staff?.forEach(k => writeLine(emptySong(), 'R', k)); }; } catch (e) { say((e as Error).message); }
      if ('sound' in s && s.sound) { const hands = 'hands' in s ? s.hands : 'both'; if (s.sound.kind === 'balance' && hands && hands !== 'both') say('balance needs both hands'); }
    }
    for (const [k, t] of Object.entries(l.tunes ?? {})) {
      if (!used.has(k)) say(`tune ${k} is never used`);
      try {
        const s = buildTune(t), q = s.ppq, bars = buildBars(s.meters, q, s.endTick), ends = (['right', 'left'] as const).filter(h => t[h]).map(h => writeLine(emptySong(), 'R', t[h]!));
        if (new Set(ends).size > 1) say(`${k}: the hands end at ${ends.map(e => e / q).join(' and ')} quarters`);
        if (Math.abs(bars[bars.length - 1].end - s.endTick) > 1) say(`${k}: ${s.endTick / q} quarters do not fill its bars`);
        // Bar lines written in the text have to stand where bars begin.
        for (const h of ['right', 'left'] as const) { const len = bars[0].end, parts = (t[h] ?? '').split('|'); for (let i = 1; i < parts.length; i++) { const at = writeLine(emptySong(), 'R', parts.slice(0, i).join(' ')), off = at % len; if (off > 1 && len - off > 1) { say(`${k}, ${h}: bar ${i} ends at ${at / q} quarters`); break; } } }
        for (const n of s.notes) if (n.pitch < 21 || n.pitch > 108) say(`${k}: ${n.pitch} is off the piano`);
        for (const hand of ['R', 'L'] as const) for (const n of s.notes) if (n.hand === hand) { const mates = s.notes.filter(m => m.hand === hand && m.start === n.start); if (Math.max(...mates.map(m => m.pitch)) - Math.min(...mates.map(m => m.pitch)) > 12) { say(`${k}: a stretch over an octave`); break; } }
      } catch (e) { say(`${k}: ${(e as Error).message}`); }
    }
  }
  return bad;
}
