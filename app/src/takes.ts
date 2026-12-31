/** Takes: what is played in Perform, kept among the recordings. Nothing of the screen in here. */
import { Run, songTimes, writeMidi } from '../../engine/src/index.ts';
import type { HandChoice, Note, Stretch } from '../../engine/src/index.ts';
import type { StoredSong } from './store.ts';

/** What is known of a take because its piece was open, for the coach. */
export interface TakeInfo { /** The piece's id, '' when it was a recording itself. */ of: string; hands: HandChoice; /** Half steps the piece was moved by. */ shift: number; once?: Stretch[] }
/** What the player has open. */
export interface Playing { of: string; title: string; hands: HandChoice; shift: number; /** The piano has a pedal. */ pedal: boolean }

export const stamp = (d: Date) => `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
/** What a piece's name adds to the front of its takes' names. */
const front = (piece: string) => `${piece.slice(0, 56).trim()}, `;
/** A take's name where its piece is on show anyway. */
export const shortName = (title: string, piece: string) => (title.startsWith(front(piece)) && title.length > front(piece).length ? title.slice(front(piece).length) : title);
/** Puts takes and other recordings with their piece. `home` says which one, by id. One whose piece is gone stands by itself, so that nothing is ever out of reach. */
export function sortTakes<T extends { id: string }>(songs: T[], known: string[], home: Record<string, string>): { songs: T[]; takes: Map<string, T[]> } {
  const here = new Set([...known, ...songs.map(s => s.id)]), takes = new Map<string, T[]>(), rest: T[] = [];
  for (const s of songs) { const of = home[s.id]; if (of && of !== s.id && here.has(of) && !home[of]) (takes.get(of) ?? takes.set(of, []).get(of)!).push(s); else rest.push(s); }
  return { songs: rest, takes };
}
/** Names given already: two takes can begin within the same minute. */
const names = new Map<string, number>();
/** Fewer keys than this before starting over is a false start. */
export const FEW = 8;

/**
 * One take goes from the first key to the end of the piece, or to where the player jumps elsewhere. It is always listened to,
 * so that a good one can still be kept afterwards. While `on`, every take is kept by itself, and written down again and again
 * as it grows, so that closing the app in the middle costs nothing.
 */
export class Takes {
  on = false;
  /** The take on the player's songs, once it is there. */
  stored: StoredSong | null = null;
  private run: Run;
  private info: Playing | null = null;
  private over = false;
  private begun = 0;
  private written = 0;
  private readonly feet = new Map<number, number>();
  private readonly playing: () => Playing;
  private readonly keep: (s: StoredSong, i: TakeInfo) => void;
  private readonly newId: () => string;

  constructor(playing: () => Playing, keep: (s: StoredSong, i: TakeInfo) => void, newId: () => string) { this.playing = playing; this.keep = keep; this.newId = newId; this.run = new Run('both', this.feet); }

  get count() { return this.run.count; }
  /** The piece was played to its end. */
  get done() { return this.over && this.count > 0; }

  key(pitch: number, vel: number, at: number, note: Note | null, sec: number): void {
    if (this.over) this.clear();
    if (!this.info) { this.info = this.playing(); this.begun = Date.now(); this.written = at; this.run = new Run(this.info.hands, this.feet); }
    this.run.key(pitch, vel, at, note, sec);
  }
  /** After the end the last keys may still be down, so the end is written once more when they come up. */
  up(pitch: number, at: number): void { this.run.up(pitch, at); this.rung(at); }
  foot(foot: number, value: number, at: number): void { this.run.foot(foot, value, at); this.rung(at); }
  private ringing = false;
  private rung(at: number) { if (this.ringing && this.run.silent) { this.ringing = false; if (this.stored) this.write(at); this.run.pause(at); } }

  /** Now and then, while the music goes on. */
  tick(now: number): void { if (this.on && !this.over && this.count >= FEW && now - this.written > 30000) this.write(now); }
  pause(now: number): void { if (this.over) return; this.run.pause(now); if (this.on && this.count >= FEW) this.write(now); }
  /** The piece is through. */
  end(now: number): void { if (!this.count || this.over) return; this.over = true; if (this.on) this.write(now); this.ringing = !this.run.silent; if (!this.ringing) this.run.pause(now); }
  /** The next key begins a new take. Tells what became of this one, unless there is nothing new to tell. */
  cut(now: number, leaving = false): 'kept' | 'few' | null {
    if (!this.count) return null;
    const told = this.over, few = !leaving && !told && this.count < FEW;
    if (this.on && !few && (!this.over || this.ringing)) this.write(now);
    this.clear();
    return !this.on || told ? null : few ? 'few' : 'kept';
  }
  /** Keeps the take there is, whether or not takes are being kept. */
  save(now: number): StoredSong | null { if (this.count && !this.stored) this.write(now); return this.stored; }
  clear(): void { this.run = new Run('both', this.feet); this.info = null; this.stored = null; this.over = this.ringing = false; }

  private write(now: number): void {
    const { of, title, hands, shift, pedal } = this.info!, song = this.run.finish(now, { dry: pedal }), once = this.run.once();
    this.written = now;
    // The same one each time: its name may have been changed meanwhile.
    if (!this.stored) {
      const name = front(title) + stamp(new Date(this.begun)), n = (names.get(name) ?? 0) + 1; names.set(name, n);
      this.stored = { recorded: true, id: this.newId(), title: n > 1 ? `${name}, take ${n}` : name, composer: 'You', data: new Uint8Array(), added: this.begun, seconds: 0, hasFingers: false };
    }
    song.title = this.stored.title;
    Object.assign(this.stored, { data: writeMidi(song, { fingering: false }), seconds: songTimes(song).tempo.toSec(song.endTick) });
    this.keep(this.stored, { of, hands, shift, ...(once ? { once } : {}) });
  }
}
