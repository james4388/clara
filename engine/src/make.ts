import type { Hand, Note, Song } from './types.ts';
import { byTime } from './types.ts';

/** An empty song, for tests, recordings and lessons made in code. */
export function emptySong(title = 'Untitled', ppq = 480): Song {
  return {
    title, composer: '', ppq, notes: [],
    parts: [
      { index: 0, track: 1, channel: 0, name: 'Right hand', program: 0, drums: false, noteCount: 0, meanPitch: 72, role: 'R' },
      { index: 1, track: 2, channel: 1, name: 'Left hand', program: 0, drums: false, noteCount: 0, meanPitch: 48, role: 'L' },
    ],
    tempos: [{ tick: 0, bpm: 100 }], meters: [{ tick: 0, num: 4, den: 4 }], keys: [], pedals: [], markers: [], endTick: 0, handSource: 'file',
  };
}

export function addNote(song: Song, n: { pitch: number; start: number; dur: number; hand: Hand; vel?: number; finger?: number }): Note {
  const id = song.notes.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const note: Note = { id, pitch: n.pitch, start: n.start, dur: n.dur, vel: n.vel ?? 80, hand: n.hand, finger: n.finger ?? 0, fingerSource: n.finger ? 'file' : 'none', part: n.hand === 'R' ? 0 : 1 };
  song.notes.push(note);
  song.endTick = Math.max(song.endTick, note.start + note.dur);
  return note;
}

const NAMES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "c4" = 60, "f#3", "bb5". */
export function parsePitch(s: string): number {
  const m = /^([a-g])(##|bb|#|b)?(-?\d)$/i.exec(s);
  if (!m) throw new Error(`Bad pitch: ${s}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : m[2] === '##' ? 2 : m[2] === 'bb' ? -2 : 0;
  return NAMES[m[1].toLowerCase()] + acc + (Number(m[3]) + 1) * 12;
}

/**
 * Small text notation for writing songs in code: `pitch[/finger]:length`, chords joined
 * with +, r for a rest, length in quarter notes (kept until changed), | ignored.
 * Example: "e4/3:1 e4 f4/4 g4/5 | c4/1+e4/3:2"
 */
export function writeLine(song: Song, hand: Hand, text: string, opts: { start?: number; vel?: number; gate?: number } = {}): number {
  let t = opts.start ?? 0, len = 1;
  for (const tok of text.split(/\s+/).filter(x => x && x !== '|')) {
    const [body, l] = tok.split(':');
    if (l) len = l.includes('/') ? Number(l.split('/')[0]) / Number(l.split('/')[1]) : Number(l);
    // Counted without rounding, so that sevenths and ninths still fill their beat.
    const start = Math.round(t), dur = Math.round(t + len * song.ppq) - start;
    if (body !== 'r') for (const part of body.split('+')) {
      const [p, f] = part.split('/');
      addNote(song, { pitch: parsePitch(p), start, dur: Math.max(1, Math.round(dur * (opts.gate ?? 1))), hand, vel: opts.vel, finger: f ? Number(f) : 0 });
    }
    t += len * song.ppq;
  }
  song.notes.sort(byTime);
  return Math.round(t);
}

/** A stretch of a song as a song of its own, from one place to another. Notes that began earlier stay out. */
export function cutSong(song: Song, from: number, to: number): Song {
  const keep = <T extends { tick: number }>(l: T[]): T[] => { const before = l.filter(x => x.tick <= from).at(-1); return [...(before ? [{ ...before, tick: 0 }] : []), ...l.filter(x => x.tick > from && x.tick < to).map(x => ({ ...x, tick: x.tick - from }))]; };
  const down = song.pedals.filter(p => p.tick <= from).at(-1)?.down;
  return {
    ...song, notes: song.notes.filter(n => n.start >= from && n.start < to).map(n => ({ ...n, start: n.start - from, dur: Math.min(n.dur, to - n.start) })),
    tempos: keep(song.tempos), meters: keep(song.meters), keys: keep(song.keys), markers: [], feet: undefined, endTick: to - from,
    pedals: [...(down ? [{ tick: 0, down: true, part: 0 }] : []), ...song.pedals.filter(p => p.tick > from && p.tick < to).map(p => ({ ...p, tick: p.tick - from }))],
  };
}
