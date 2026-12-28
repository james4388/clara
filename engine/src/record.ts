/** Collects live playing into a song that can be practised, edited or saved. */
import type { FootEvent, Song } from './types.ts';
import { emptySong, addNote } from './make.ts';
import { byTime } from './types.ts';
import { splitHands } from './hands.ts';

export interface PlayedNote { pitch: number; vel: number; at: number; /** null while the key is down. */ end: number | null }
export interface FootMove { foot: number; value: number; at: number }
/** From here on the sustain pedal holds the notes. */
const DOWN = 64;

export class Recorder {
  /** Everything played so far, in order. Times are the ones handed in, in ms. */
  readonly notes: PlayedNote[] = [];
  readonly feet: FootMove[] = [];
  private open = new Map<number, PlayedNote>();

  noteOn(pitch: number, vel: number, at: number): PlayedNote { this.noteOff(pitch, at); const n: PlayedNote = { pitch, vel, at, end: null }; this.notes.push(n); this.open.set(pitch, n); return n; }
  noteOff(pitch: number, at: number): void { const o = this.open.get(pitch); if (o) { this.open.delete(pitch); o.end = Math.max(at, o.at + 30); } }
  /** A pedal moved: 64 sustain, 66 middle, 67 soft. Pianos without half pedal send 0 and 127 only. */
  foot(foot: number, value: number, at: number): void {
    const last = this.feet.findLast(f => f.foot === foot);
    if ((last?.value ?? 0) === value) return;
    // A sliding pedal can send a hundred steps a second. Every fiftieth of a second is plenty, but ends and crossings stay exact.
    if (last && at - last.at < 20 && last.value > 0 && last.value < 127 && value > 0 && value < 127 && last.value >= DOWN === value >= DOWN) { last.value = value; return; }
    this.feet.push({ foot, value, at });
  }
  get count() { return this.notes.length; }
  get pedalDown() { return (this.feet.findLast(f => f.foot === 64)?.value ?? 0) >= DOWN; }

  /** `dry`: the piano has a pedal and it was not used, so none should be suggested. */
  finish(at: number, opts: { title?: string; bpm?: number; dry?: boolean } = {}): Song {
    for (const p of [...this.open.keys()]) this.noteOff(p, at);
    const song = emptySong(opts.title ?? 'My recording');
    const bpm = opts.bpm ?? 100;
    song.tempos = [{ tick: 0, bpm }];
    const t0 = this.notes.reduce((m, n) => Math.min(m, n.at), Infinity);
    const tk = (ms: number) => Math.round((ms / 60000) * bpm * song.ppq);
    for (const n of this.notes) addNote(song, { pitch: n.pitch, start: tk(n.at - t0), dur: Math.max(1, tk(n.end! - n.at)), hand: 'R', vel: n.vel });
    song.notes.sort(byTime);
    const hands = splitHands(song.notes, t => (t * 60) / (bpm * song.ppq));
    song.notes.forEach((n, i) => { n.hand = hands[i]; n.part = hands[i] === 'R' ? 0 : 1; });
    song.handSource = 'auto';
    if (song.notes.length) this.pedals(song, at, t0, tk, opts.dry ?? false);
    return song;
  }

  private pedals(song: Song, at: number, t0: number, tk: (ms: number) => number, dry: boolean) {
    const part = song.notes[0].part, fine: FootEvent[] = [];
    // A foot left on the pedal when the recording stops: the last notes ring, but not for minutes.
    const stop = Math.min(at, this.notes.reduce((m, n) => Math.max(m, n.end!), 0) + 6000);
    for (const foot of [64, 66, 67]) {
      const evs: FootEvent[] = []; let value = 0;
      for (const f of this.feet) if (f.foot === foot && f.at <= stop) {
        const tick = Math.max(0, tk(f.at - t0)), last = evs.at(-1);
        // What the foot did before the first note counts as where it was then.
        if (last && last.tick === tick) last.value = f.value; else evs.push({ tick, foot, value: f.value, part });
        value = f.value;
      }
      if (value) evs.push({ tick: Math.max(tk(stop - t0), (evs.at(-1)?.tick ?? 0) + 1), foot, value: 0, part });
      while (evs.length && evs[0].value === 0) evs.shift();
      if (foot === 64) {
        let down = false;
        for (const e of evs) if (e.value >= DOWN !== down) { down = !down; song.pedals.push({ tick: e.tick, down, part }); }
        if (evs.some(e => e.value > 0 && e.value < 127)) fine.push(...evs);
      } else fine.push(...evs);
    }
    if (fine.length) song.feet = fine.sort((x, y) => x.tick - y.tick);
    if (song.pedals.length) { song.pedalSource = 'file'; song.endTick = Math.max(song.endTick, song.pedals.at(-1)!.tick); } else if (dry) song.pedalSource = 'user';
  }
}
