/** Editing with undo. Every change goes through Editor.run so it can be taken back. */
import { byTime } from './types.ts';
import type { Hand, Note, PedalEvent, Song } from './types.ts';
import { autoFinger } from './fingering.ts';
import { autoPedal, pedalSpans, setPedals } from './pedal.ts';

interface Pedalling { pedals: PedalEvent[]; source: Song['pedalSource'] }
interface Entry { label: string; before: Map<number, Note | null>; after: Map<number, Note | null>; pedals: [Pedalling, Pedalling] | null }

export class Editor {
  readonly song: Song;
  private undoStack: Entry[] = [];
  private redoStack: Entry[] = [];
  /** Keep automatic fingers fitting after each change. */
  refinger = true;
  constructor(song: Song) { this.song = song; }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  get lastLabel() { return this.undoStack.at(-1)?.label ?? ''; }
  get dirty() { return this.canUndo; }

  private run(label: string, change: () => void): void {
    const before = new Map(this.song.notes.map(n => [n.id, { ...n }])), foot = this.foot();
    change();
    this.song.notes.sort(byTime);
    if (this.refinger && this.song.notes.some(n => n.fingerSource === 'auto')) autoFinger(this.song);
    const e: Entry = { label, before: new Map(), after: new Map(), pedals: null };
    const seen = new Set<number>();
    for (const n of this.song.notes) {
      seen.add(n.id);
      const o = before.get(n.id);
      if (!o || (Object.keys(n) as (keyof Note)[]).some(k => o[k] !== n[k])) { e.before.set(n.id, o ?? null); e.after.set(n.id, { ...n }); }
    }
    for (const [id, o] of before) if (!seen.has(id)) { e.before.set(id, o); e.after.set(id, null); }
    if (e.before.size && this.song.pedalSource === 'auto') autoPedal(this.song);
    { const now = this.foot(); if (now.source !== foot.source || JSON.stringify(now.pedals) !== JSON.stringify(foot.pedals)) e.pedals = [foot, now]; }
    if (!e.before.size && !e.pedals) return;
    this.undoStack.push(e);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.fixEnd();
  }
  private foot(): Pedalling { return { pedals: this.song.pedals, source: this.song.pedalSource }; }
  private put(m: Map<number, Note | null>, p?: Pedalling) {
    if (p) { this.song.pedals = p.pedals; this.song.pedalSource = p.source; }
    const keep = this.song.notes.filter(n => !m.has(n.id));
    for (const n of m.values()) if (n) keep.push({ ...n });
    this.song.notes.splice(0, this.song.notes.length, ...keep.sort(byTime));
    this.fixEnd();
  }
  private fixEnd() { this.song.endTick = this.song.notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0); }
  undo(): boolean { const e = this.undoStack.pop(); if (!e) return false; this.put(e.before, e.pedals?.[0]); this.redoStack.push(e); return true; }
  redo(): boolean { const e = this.redoStack.pop(); if (!e) return false; this.put(e.after, e.pedals?.[1]); this.undoStack.push(e); return true; }

  private pick(ids: Iterable<number>): Note[] { const s = new Set(ids); return this.song.notes.filter(n => s.has(n.id)); }

  setHand(ids: Iterable<number>, hand: Hand | null): void {
    this.run(hand ? (hand === 'R' ? 'Right hand' : 'Left hand') : 'Backing', () => {
      for (const n of this.pick(ids)) if (n.hand !== hand) { n.hand = hand; if (n.fingerSource !== 'none') { n.finger = 0; n.fingerSource = hand ? 'auto' : 'none'; } }
    });
  }
  /** finger 0 hands the choice back to the automatic fingering. */
  setFinger(ids: Iterable<number>, finger: number): void {
    this.run(finger ? `Finger ${finger}` : 'Auto finger', () => { for (const n of this.pick(ids)) if (n.hand) { n.finger = finger; n.fingerSource = finger ? 'user' : 'auto'; } });
  }
  move(ids: Iterable<number>, ticks: number, semis: number): void {
    const list = this.pick(ids);
    if (!list.length) return;
    const dt = Math.max(ticks, -Math.min(...list.map(n => n.start)));
    if (list.some(n => n.pitch + semis < 21 || n.pitch + semis > 108)) semis = 0;
    if (!dt && !semis) return;
    this.run('Move', () => { for (const n of list) { n.start += dt; n.pitch += semis; } });
  }
  resize(ids: Iterable<number>, ticks: number, min = 1): void { this.run('Length', () => { for (const n of this.pick(ids)) n.dur = Math.max(min, n.dur + ticks); }); }
  setVelocity(ids: Iterable<number>, vel: number): void { this.run('Loudness', () => { for (const n of this.pick(ids)) n.vel = Math.max(1, Math.min(127, vel)); }); }
  remove(ids: Iterable<number>): void { const s = new Set(ids); this.run('Delete', () => { const k = this.song.notes.filter(n => !s.has(n.id)); this.song.notes.splice(0, this.song.notes.length, ...k); }); }
  add(n: { pitch: number; start: number; dur: number; hand: Hand; vel?: number }): number {
    const id = this.song.notes.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    const auto = this.song.notes.some(x => x.fingerSource === 'auto');
    const part = this.song.notes.find(x => x.hand === n.hand)?.part ?? 0;
    this.run('Add note', () => { this.song.notes.push({ id, vel: 80, finger: 0, fingerSource: auto ? 'auto' : 'none', part, ...n }); });
    return id;
  }
  /** Changes the pedal: `f` gets the held stretches and returns the new ones. They count as the player's own from then on. */
  pedal(label: string, f: (spans: { from: number; to: number }[]) => { from: number; to: number }[]): void {
    this.run(label, () => setPedals(this.song, f(pedalSpans(this.song).map(({ from, to }) => ({ from, to }))).map(s => ({ from: Math.max(0, s.from), to: s.to })), 'user'));
  }
  /** Snap starts (and keep lengths) to a grid in ticks. */
  quantize(ids: Iterable<number>, grid: number): void {
    this.run('Snap to grid', () => { for (const n of this.pick(ids)) { n.start = Math.round(n.start / grid) * grid; n.dur = Math.max(grid / 2, Math.round(n.dur / (grid / 2)) * (grid / 2)); } });
  }
  /** In a time range, everything below `pitch` goes to the left hand, the rest to the right. */
  splitAt(pitch: number, from: number, to: number): void {
    this.run('Split hands', () => {
      for (const n of this.song.notes) if (n.hand && n.start >= from && n.start < to) { const h: Hand = n.pitch < pitch ? 'L' : 'R'; if (h !== n.hand) { n.hand = h; if (n.fingerSource !== 'none') { n.finger = 0; n.fingerSource = 'auto'; } } }
    });
  }
}

/** A copy of the song moved up or down. Fingers from the file no longer fit the black keys, so they are worked out again. */
export function transpose(song: Song, semis: number): Song {
  const s: Song = structuredClone(song);
  for (const n of s.notes) if (!s.parts[n.part]?.drums) { n.pitch = Math.max(0, Math.min(127, n.pitch + semis)); if (n.finger) { n.finger = 0; n.fingerSource = 'auto'; } }
  for (const k of s.keys) { let f = k.fifths + semis * 7; f = ((f % 12) + 12) % 12; k.fifths = f > 6 ? f - 12 : f; }
  autoFinger(s);
  return s;
}
