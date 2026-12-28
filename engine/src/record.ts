/** Collects live playing into a song that can be practised, edited or saved. */
import type { Song } from './types.ts';
import { emptySong, addNote } from './make.ts';
import { byTime } from './types.ts';
import { splitHands } from './hands.ts';

export class Recorder {
  private open = new Map<number, { at: number; vel: number }>();
  private notes: { pitch: number; at: number; end: number; vel: number }[] = [];
  noteOn(pitch: number, vel: number, at: number) { this.noteOff(pitch, at); this.open.set(pitch, { at, vel }); }
  noteOff(pitch: number, at: number) { const o = this.open.get(pitch); if (o) { this.open.delete(pitch); this.notes.push({ pitch, at: o.at, end: Math.max(at, o.at + 30), vel: o.vel }); } }
  get count() { return this.notes.length + this.open.size; }

  finish(at: number, opts: { title?: string; bpm?: number } = {}): Song {
    for (const p of [...this.open.keys()]) this.noteOff(p, at);
    const song = emptySong(opts.title ?? 'My recording');
    const bpm = opts.bpm ?? 100;
    song.tempos = [{ tick: 0, bpm }];
    const t0 = Math.min(...this.notes.map(n => n.at), Infinity);
    const tk = (ms: number) => Math.round((ms / 60000) * bpm * song.ppq);
    for (const n of this.notes) addNote(song, { pitch: n.pitch, start: tk(n.at - t0), dur: Math.max(1, tk(n.end - n.at)), hand: 'R', vel: n.vel });
    song.notes.sort(byTime);
    const hands = splitHands(song.notes, t => (t * 60) / (bpm * song.ppq));
    song.notes.forEach((n, i) => { n.hand = hands[i]; n.part = hands[i] === 'R' ? 0 : 1; });
    song.handSource = 'auto';
    return song;
  }
}
