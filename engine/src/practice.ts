/**
 * The practice session: a clock over the song plus judging of what is played.
 * It knows nothing about screens, sound or input devices. Drive it like this:
 *
 *   session.on(e => ...)                 // sounds to make, hits, misses, waiting ...
 *   session.noteOn(60, 90, nowMs)        // from MIDI, microphone or touch
 *   session.advance(nowMs)               // every frame
 */
import type { Hand, Note, Song } from './types.ts';
import { TempoMap, buildBars } from './time.ts';
import { hasHalfPedal, pedalSpans } from './pedal.ts';
import type { Bar } from './time.ts';
import { Follower } from './follow.ts';

export type Mode =
  /** The app plays, nothing is judged. */
  | 'watch'
  /** The music stops at each note until the player has it. */
  | 'wait'
  /** The music keeps going and timing counts. */
  | 'flow'
  /** The music follows the player, at whatever speed they take. Only the notes count. */
  | 'perform';
export type HandChoice = 'both' | Hand;
export interface Loop { from: number; to: number }

export interface PracticeSettings {
  mode: Mode;
  hands: HandChoice;
  /** 1 = written tempo. */
  speed: number;
  loop: Loop | null;
  /** App plays the hand the player is not playing. */
  playOther: boolean;
  /** App also sounds the player's own notes. Off by default: their piano does that. */
  playMine: boolean;
  playBacking: boolean;
  metronome: boolean;
  /** Beats counted before the music starts, 0 for none. */
  countInBeats: number;
  /** Seconds of quiet between one round of a loop and the next, 0 for none. The count-in comes after it. */
  loopRest: number;
  /** Seconds of quiet before the music starts, when there is no count-in. */
  leadIn: number;
  /** Raise the speed after each clean loop until `rampTo`. */
  ramp: boolean;
  rampStep: number;
  rampTo: number;
  /** Timing window for flow mode, each side, in ms of real time. */
  windowMs: number;
  /** Let notes ring with a pedal that was suggested, not only with one the song came with. */
  suggestedPedal: boolean;
  /** Any key counts for the note that is due: for tapping a rhythm. */
  anyKey: boolean;
}

export const defaultSettings: PracticeSettings = {
  mode: 'watch', hands: 'both', speed: 1, loop: null, playOther: true, playMine: false, playBacking: true,
  metronome: false, countInBeats: 0, loopRest: 0, leadIn: 0, ramp: false, rampStep: 0.05, rampTo: 1, windowMs: 180, suggestedPedal: true, anyKey: false,
};

export type Verdict = 'good' | 'early' | 'late' | 'missed';
export interface NoteResult { note: Note; verdict: Verdict; /** Real ms, negative = early. 0 in wait mode. */ deltaMs: number; /** Wrong keys tried before this note in wait mode. */ slips: number }

export type PracticeEvent =
  /** Make a sound at wall time `at` (may be a little ahead). The key stays down for `durMs`; with the pedal the string rings for `ringMs`. */
  | { type: 'sound'; note: Note; at: number; durMs: number; ringMs: number }
  | { type: 'click'; at: number; accent: boolean; countIn: boolean }
  | { type: 'pedal'; at: number; down: boolean }
  /** The finer movements of the pedals, for songs that have them. 64 sustain, 66 middle, 67 soft; 0 up to 127 down. */
  | { type: 'foot'; at: number; foot: number; value: number }
  | { type: 'result'; result: NoteResult }
  | { type: 'wrong'; pitch: number; tick: number }
  | { type: 'waiting'; notes: Note[] }
  | { type: 'resumed' }
  | { type: 'loop'; pass: number; clean: boolean; speed: number }
  | { type: 'speed'; speed: number }
  /** `looped`: a loop went back to its start by itself. `resting`: it waits there, so the last notes may ring out. */
  | { type: 'seek'; tick: number; resting?: boolean; looped?: boolean }
  /** The wait between two rounds of a loop begins, and is over. */
  | { type: 'rest'; seconds: number }
  | { type: 'rested' }
  | { type: 'ended' };

interface Step { tick: number; sec: number; notes: Note[]; got: Map<number, number>; slips: number; done: boolean; /** Perform: results are out. */ closed?: boolean }

export class PracticeSession {
  readonly song: Song;
  readonly tempo: TempoMap;
  readonly bars: Bar[];
  settings: PracticeSettings;
  playing = false;
  waiting = false;
  pass = 1;

  private pos = 0;            // seconds at written tempo
  private last = -1;          // wall ms of the previous advance
  private countIn = 0;        // seconds (written tempo) still to count
  private rest = 0;           // seconds (real) still to wait before the next round of a loop
  private steps: Step[] = [];
  private stepAt = 0;
  private cursor = 0;         // next note index for sound
  private sounded = 0;        // sec up to which sounds went out
  private clicks: { sec: number; accent: boolean }[] = [];
  private listeners = new Set<(e: PracticeEvent) => void>();
  private passMiss = 0;
  private passTotal = 0;
  private readonly startSec: Float64Array;
  private readonly endSec: Float64Array;
  // Perform: who follows, where the glide started (written seconds, wall ms), and every arrival, for the speed curve.
  private follower: Follower | null = null;
  private anchor = { sec: 0, t: 0 };
  private begun = false;
  /** Keys that fitted nowhere yet. The next key may show that they were right after all. */
  private loose: { pitch: number; at: number }[] = [];
  /** Keys beside a right note. They count as wrong unless the keys right after turn them into an ornament, or into a note struck a little early. */
  private near: { pitch: number; at: number; tick: number; back: number }[] = [];
  private lastPitch = -1;
  /** Arrivals in the order they came. `sec` -1 marks a break. */
  trace: { sec: number; t: number }[] = [];
  /** How far ahead sounds are announced, real ms. */
  lookaheadMs = 60;

  constructor(song: Song, settings: Partial<PracticeSettings> = {}) {
    this.song = song;
    this.tempo = new TempoMap(song.tempos, song.ppq);
    this.bars = buildBars(song.meters, song.ppq, song.endTick);
    this.settings = { ...defaultSettings, ...settings };
    this.startSec = Float64Array.from(song.notes, n => this.tempo.toSec(n.start));
    this.endSec = Float64Array.from(song.notes, n => this.tempo.toSec(n.start + n.dur));
    for (const b of this.bars) {
      const beat = b.beat;
      for (let t = b.start, i = 0; t < b.end - 1; t += beat, i++) this.clicks.push({ sec: this.tempo.toSec(t), accent: i === 0 });
    }
    if (this.settings.loop) this.pos = this.tempo.toSec(this.settings.loop.from);
    this.rebuild();
  }

  on(fn: (e: PracticeEvent) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit(e: PracticeEvent) { for (const f of this.listeners) f(e); }

  get tick() { return this.tempo.toTick(this.pos); }
  get sec() { return this.pos; }
  get endSecond() { return this.tempo.toSec(this.song.endTick); }
  /** The speed the music has right now: the player's own when performing. */
  get pace() { return this.settings.mode === 'perform' && this.follower ? this.follower.speed : this.settings.speed; }
  get countingIn() { return this.countIn > 0; }
  /** Seconds left in the count-in, at written tempo. */
  get countInLeft() { return this.countIn; }

  /** Seconds left of the wait between two rounds of a loop. */
  get restLeft() { return this.rest; }

  isMine(n: Note) { return n.hand !== null && this.settings.mode !== 'watch' && (this.settings.hands === 'both' || n.hand === this.settings.hands); }

  /** Notes the player owes next: what a listener should expect. */
  expected(): Note[] {
    if (this.follower) return this.steps[this.follower.at + 1]?.notes ?? [];
    const s = this.steps[this.stepAt];
    return s ? s.notes.filter(n => !s.got.has(n.id)) : [];
  }
  /** Expected notes within the timing window or the next step, for the microphone. */
  expectedSoon(aheadSec = 0.6): Note[] {
    const out: Note[] = [];
    if (this.follower) {
      const f = this.follower, to = this.pos + aheadSec * f.speed;
      for (let i = Math.max(0, f.at); i < this.steps.length && (i <= f.at + 1 || this.steps[i].sec <= to); i++) for (const n of this.steps[i].notes) if (!this.steps[i].got.has(n.id)) out.push(n);
      return out;
    }
    for (let i = this.stepAt; i < this.steps.length && (i === this.stepAt || this.steps[i].sec <= this.pos + aheadSec); i++)
      for (const n of this.steps[i].notes) if (!this.steps[i].got.has(n.id)) out.push(n);
    return out;
  }

  /** Change settings at any moment. Position is kept. */
  update(p: Partial<PracticeSettings>): void {
    const before = this.settings;
    this.settings = { ...before, ...p };
    this.settings.speed = Math.min(3, Math.max(0.1, this.settings.speed));
    if (this.settings.mode !== before.mode || this.settings.hands !== before.hands) { this.rebuild(); if (this.waiting) { this.waiting = false; this.emit({ type: 'resumed' }); } }
    if (this.settings.speed !== before.speed) this.emit({ type: 'speed', speed: this.settings.speed });
    const l = this.settings.loop;
    if (l !== before.loop) {
      this.pass = 1; this.passMiss = this.passTotal = 0; this.endRest();
      const t = this.tick, sent = this.sounded;
      if (l && (t < l.from || t >= l.to)) this.seek(l.from);
      else {
        this.rebuild();
        // What went out already does not go out again.
        if (this.playing && !this.follower && sent > this.pos) { this.moveCursor(sent + 1e-6); this.sounded = sent; }
      }
    }
  }

  play(now: number): void {
    if (this.playing) return;
    if (this.tick >= this.song.endTick - 1) this.seek(this.settings.loop?.from ?? 0);
    this.playing = true;
    this.last = now;
    this.anchor = { sec: this.pos, t: now };
    if (this.trace.length) this.trace.push({ sec: -1, t: now });
    if (this.settings.countInBeats > 0 && this.settings.mode !== 'perform') this.startCountIn(now);
    else if (this.settings.leadIn > 0 && this.settings.mode === 'flow') { this.rest = this.settings.leadIn; this.emit({ type: 'rest', seconds: this.rest }); }
  }
  pause(): void { this.playing = false; this.countIn = this.rest = 0; }

  private startCountIn(now: number) {
    const tick = this.tick, bar = this.bars.find(b => b.end > tick + 1) ?? this.bars[0];
    const beatSec = this.tempo.toSec(bar.start + bar.beat) - this.tempo.toSec(bar.start);
    const n = this.settings.countInBeats, per = Math.max(1, Math.round((bar.end - bar.start) / bar.beat));
    // The count stays on the beats of the bar, also when the music comes in between two of them.
    const into = Math.max(0, (tick - bar.start) / bar.beat), whole = Math.floor(into + 0.02), part = Math.max(0, into - whole), off = part > 0.02;
    this.countIn = beatSec * (off ? n - 1 + part : n);
    const first = whole - (off ? n - 1 : n);
    for (let i = 0; i < n; i++) this.emit({ type: 'click', at: now + (i * beatSec * 1000) / this.settings.speed, accent: (((first + i) % per) + per) % per === 0, countIn: true });
  }

  seek(tick: number): void { this.jump(tick, false); }
  private jump(tick: number, resting: boolean, looped = false) {
    this.pos = this.tempo.toSec(Math.max(0, Math.min(tick, this.song.endTick)));
    this.waiting = false;
    this.countIn = this.rest = 0;
    this.rebuild();
    this.emit({ type: 'seek', tick: this.tick, resting, looped });
  }
  private endRest() { if (this.rest > 0) { this.rest = 0; this.emit({ type: 'rested' }); } }
  /** A right first note ends the wait early. What Clara would have played before it is left out. */
  private comeIn(pitch: number): boolean {
    const s = this.steps[this.follower ? this.follower.at + 1 : this.stepAt];
    if (this.settings.mode === 'flow' || !s?.notes.some(n => n.pitch === pitch)) return false;
    this.endRest();
    this.pos = s.sec; this.moveCursor(s.sec - 0.005); this.anchor = { sec: s.sec, t: this.last };
    return true;
  }

  private rebuild() {
    const from = this.pos - 0.005;
    const loopEnd = this.settings.loop ? this.settings.loop.to : Infinity, perform = this.settings.mode === 'perform';
    // Someone who performs may go back, so the steps before this place are needed too.
    const first = perform ? this.settings.loop?.from ?? 0 : -1;
    this.steps = [];
    let cur: Step | null = null;
    const notes = this.song.notes;
    this.cursor = notes.length;
    for (let i = notes.length - 1; i >= 0; i--) { if (this.startSec[i] >= from) this.cursor = i; else break; }
    this.sounded = from;
    for (let i = perform ? 0 : this.cursor; i < notes.length; i++) {
      const n = notes[i];
      if (n.start >= loopEnd) break;
      if (n.start < first) continue;
      if (!this.isMine(n)) continue;
      const sec = this.startSec[i];
      if (cur && sec - cur.sec < 0.035) cur.notes.push(n);
      else this.steps.push((cur = { tick: n.start, sec, notes: [n], got: new Map(), slips: 0, done: false }));
    }
    this.stepAt = 0;
    if (perform) {
      const speed = this.follower?.speed ?? this.settings.speed, next = this.steps.findIndex(s => s.sec >= from);
      this.follower = new Follower(this.steps.map(s => ({ sec: s.sec, pitches: [...new Set(s.notes.map(n => n.pitch))] })), speed);
      this.follower.reset((next < 0 ? this.steps.length : next) - 1);
      for (let i = 0; i <= this.follower.at; i++) this.steps[i].closed = true;
      this.anchor = { sec: this.pos, t: Math.max(this.last, 0) }; this.begun = false; this.trace = []; this.loose = []; this.near = []; this.lastPitch = -1;
    } else this.follower = null;
  }

  advance(now: number): void {
    if (!this.playing) { this.last = now; return; }
    if (this.rest > 0) {
      const left = this.rest - Math.max(0, Math.min(1000, now - this.last)) / 1000;
      this.last = now;
      if (left > 0) { this.rest = left; return; }
      this.endRest();
      this.anchor = { sec: this.pos, t: now };
      if (this.settings.countInBeats > 0 && !this.follower) this.startCountIn(now);
      return;
    }
    if (this.follower) { this.glide(now); return; }
    let dt = Math.max(0, Math.min(250, now - this.last)) / 1000;
    this.last = now;
    const { speed, mode } = this.settings;
    let move = dt * speed;
    if (this.countIn > 0) {
      const c = Math.min(this.countIn, move);
      this.countIn -= c; move -= c;
      if (this.countIn > 1e-6) return;
      this.countIn = 0;
    }
    const loop = this.settings.loop;
    const stop = loop ? Math.min(this.tempo.toSec(loop.to), this.endSecond) : this.endSecond;

    if (mode === 'wait') {
      const s = this.steps[this.stepAt];
      if (s && this.pos + move >= s.sec) {
        this.pos = Math.max(this.pos, s.sec);
        this.sendSounds(now, s.sec);
        if (!this.waiting) { this.waiting = true; this.emit({ type: 'waiting', notes: this.expected() }); }
        return;
      }
    } else if (mode === 'flow') {
      const w = (this.settings.windowMs / 1000) * speed;
      while (this.stepAt < this.steps.length && this.pos + move > this.steps[this.stepAt].sec + w) this.closeStep(this.steps[this.stepAt]);
    }
    this.pos += move;
    if (this.pos >= stop - 1e-9) { this.reachEnd(now, stop); return; }
    const barrier = mode === 'wait' && this.steps[this.stepAt] ? this.steps[this.stepAt].sec : Infinity;
    this.sendSounds(now, Math.min(stop - 1e-6, barrier, this.pos + (this.lookaheadMs / 1000) * speed));
  }

  private reachEnd(now: number, stop: number) {
    const { mode, speed, loop } = this.settings;
    this.pos = stop;
    this.sendSounds(now, stop - 1e-6);
    this.slips(Infinity);
    if (this.follower) this.closeUpTo(this.follower.at);
    if (mode === 'flow') while (this.stepAt < this.steps.length) this.closeStep(this.steps[this.stepAt]);
    if (loop) {
      const clean = this.passTotal === 0 || this.passMiss / this.passTotal <= 0.05;
      this.pass++;
      if (this.settings.ramp && mode !== 'watch' && mode !== 'perform' && clean && this.passTotal && speed < this.settings.rampTo) this.update({ speed: Math.min(this.settings.rampTo, Math.round((speed + this.settings.rampStep) * 100) / 100) });
      this.passMiss = this.passTotal = 0;
      const rest = this.settings.loopRest;
      this.jump(loop.from, rest > 0, true);
      this.emit({ type: 'loop', pass: this.pass, clean, speed: this.settings.speed });
      // A listener may have moved on (the lesson runner does).
      if (!this.playing || this.settings.loop !== loop) return;
      if (rest > 0) { this.rest = rest; this.emit({ type: 'rest', seconds: rest }); }
      else if (this.settings.countInBeats > 0 && mode !== 'perform') this.startCountIn(now);
    } else { this.playing = false; this.emit({ type: 'ended' }); }
  }

  // ---- Perform

  /**
   * Moves along at the player's own speed, settles just before the next note if they hold back, and catches up softly when they
   * are ahead. Nothing here is judged by the clock.
   */
  private glide(now: number) {
    const f = this.follower!, dt = Math.max(0, Math.min(250, now - this.last)) / 1000, v = f.speed, stop = this.stopSec;
    this.last = now; this.slips(now);
    const next = this.steps[f.at + 1], limit = next ? Math.max(this.anchor.sec, next.sec) : stop, way = limit - this.anchor.sec, gone = ((now - this.anchor.t) / 1000) * v;
    // The last stretch before a note slows down instead of running into it.
    const soft = next ? Math.min(way * 0.25, 0.2 * v) : 0, free = way - soft;
    const aim = this.anchor.sec + (gone <= free || !soft ? Math.min(gone, way) : free + soft * (1 - Math.exp(-(gone - free) / soft)));
    if (aim > this.pos) this.pos = Math.min(aim, this.pos + v * dt + (aim - this.pos) * (1 - Math.exp(-dt / 0.05)));
    if (!next && this.pos >= stop - 1e-6) { this.reachEnd(now, stop); return; }
    const waiting = !!next && limit - this.pos < 0.02 * v;
    if (waiting !== this.waiting) { this.waiting = waiting; this.emit(waiting ? { type: 'waiting', notes: this.expected() } : { type: 'resumed' }); }
    this.sendSounds(now, Math.min(stop - 1e-6, next ? limit - 1e-6 : Infinity, this.pos + (this.lookaheadMs / 1000) * v));
  }
  private get stopSec() { const l = this.settings.loop; return l ? Math.min(this.tempo.toSec(l.to), this.endSecond) : this.endSecond; }

  private follow(pitch: number, at: number): Note | null {
    let f = this.follower!;
    // Straight from the last note of a loop into its first one.
    const loop = this.settings.loop;
    if (loop && f.at === this.steps.length - 1 && this.steps[0]?.notes.some(n => n.pitch === pitch) && !this.steps[f.at].notes.some(n => n.pitch === pitch && !this.steps[f.at].got.has(n.id))) {
      this.reachEnd(at, this.stopSec);
      if (!this.follower || this.settings.loop !== loop) return null;
      if (this.rest > 0) this.comeIn(pitch);
      f = this.follower;
    }
    const was = f.at, r = f.key(pitch, at);
    if (f.at !== was) {
      const s = this.steps[f.at];
      this.begun = true;
      if (r.jumped) {
        this.closeUpTo(was);
        for (let i = 0; i < this.steps.length; i++) { const x = this.steps[i]; if (i >= f.at) { x.closed = false; x.got.clear(); x.slips = 0; } else x.closed = true; }
        this.trace.push({ sec: -1, t: at });
        this.pos = s.sec; this.moveCursor(s.sec - 0.005);
      } else if (f.at > was) {
        for (let i = Math.max(0, was); i <= f.at; i++) for (const n of this.steps[i].notes) if (!this.steps[i].got.has(n.id)) { const k = this.loose.findIndex(x => x.pitch === n.pitch && at - x.at < 700); if (k >= 0) { this.loose.splice(k, 1); this.credit(i, n.pitch, at); } }
        this.closeUpTo(f.at - 3);
      }
      this.trace.push({ sec: s.sec, t: at });
      this.anchor = { sec: s.sec, t: at };
      this.stepAt = f.at;
      if (this.waiting) { this.waiting = false; this.emit({ type: 'resumed' }); }
      // What the app plays together with this note, or was still about to play before it.
      this.sendSounds(this.last, Math.min(s.sec + 1e-4, this.stopSec - 1e-6));
    }
    // Main note, neighbour, main note again: an ornament.
    this.near = this.near.filter(x => !(x.back === pitch && at - x.at < 600));
    const back = this.lastPitch; this.lastPitch = pitch;
    if (r.heard === 'hit') {
      // Written in both hands, it is still one key.
      if (!this.credit(r.step, pitch, at)) this.loose.push({ pitch, at });
      return this.steps[r.step].notes.find(x => x.pitch === pitch) ?? null;
    }
    this.loose.push({ pitch, at }); if (this.loose.length > 8) this.loose.shift();
    // Trying a few keys before starting is not a mistake.
    if (r.heard === 'wrong' && this.begun) this.emit({ type: 'wrong', pitch, tick: this.tick });
    if (r.heard === 'near' && this.begun) this.near.push({ pitch, at, tick: this.tick, back });
    return null;
  }
  private slips(now: number) {
    while (this.near.length && now - this.near[0].at > 600) { const x = this.near.shift()!; if (!this.taken(x.pitch, x.at)) this.emit({ type: 'wrong', pitch: x.pitch, tick: x.tick }); }
  }
  /** Did a key that fitted nowhere find its note after all? */
  private taken(pitch: number, at: number) { return !this.loose.some(x => x.pitch === pitch && x.at === at); }
  /** False when the note was already there. */
  private credit(step: number, pitch: number, at: number): boolean {
    const s = this.steps[step]; let any = false;
    if (!s.closed) for (const n of s.notes) if (n.pitch === pitch && !s.got.has(n.id)) { s.got.set(n.id, at); any = true; this.result({ note: n, verdict: 'good', deltaMs: 0, slips: 0 }); }
    return any;
  }
  private closeUpTo(last: number) {
    for (let i = Math.min(last, this.steps.length - 1); i >= 0 && !this.steps[i].closed; i--) {
      const s = this.steps[i];
      s.closed = true;
      if (this.begun) for (const n of s.notes) if (!s.got.has(n.id)) this.result({ note: n, verdict: 'missed', deltaMs: 0, slips: 0 });
    }
  }
  private moveCursor(sec: number) {
    let lo = 0, hi = this.startSec.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.startSec[m] < sec) lo = m + 1; else hi = m; }
    this.cursor = lo; this.sounded = sec;
  }

  /** The song says how far the sustain pedal is down: `foot` events tell all, and `pedal` events only the outline. */
  get halfPedal(): boolean { return hasHalfPedal(this.song); }
  private feetSec: Float64Array | null = null;
  private get footTimes(): Float64Array { return (this.feetSec ??= Float64Array.from(this.song.feet ?? [], f => this.tempo.toSec(f.tick))); }
  /** Where each pedal is at this moment, by its number. */
  feetAt(sec = this.pos): Map<number, number> {
    const out = new Map<number, number>(), t = this.footTimes, half = this.halfPedal;
    for (let i = 0; i < t.length && t[i] <= sec; i++) { const f = this.song.feet![i]; if (f.foot !== 64 || half) out.set(f.foot, f.value); }
    return out;
  }

  private spans: { from: number; to: number }[] | null = null;
  /** Times the pedal is held, in seconds. Empty when it is only a suggestion and those are off. */
  get pedals(): { from: number; to: number }[] {
    if (this.song.pedalSource === 'auto' && !this.settings.suggestedPedal) return [];
    return (this.spans ??= pedalSpans(this.song).map(s => ({ from: this.tempo.toSec(s.from), to: this.tempo.toSec(s.to) })));
  }
  /** Call after changing song.pedals. */
  pedalsChanged(): void { this.spans = null; }
  /** The span holding the pedal at this moment, if any. */
  pedalAt(sec = this.pos): { from: number; to: number } | null {
    const l = this.pedals; let lo = 0, hi = l.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].to <= sec) lo = m + 1; else hi = m; }
    return l[lo] && l[lo].from <= sec ? l[lo] : null;
  }

  private sendSounds(now: number, upTo: number) {
    const { playOther, playBacking, mode } = this.settings, speed = this.pace, playMine = this.settings.playMine && mode !== 'perform';
    // When performing, whatever belongs to the note just struck sounds with it, even while the picture is still catching up.
    const from = this.follower ? Math.max(this.pos, this.anchor.sec) : this.pos, at = (sec: number) => now + ((sec - from) * 1000) / speed;
    const notes = this.song.notes;
    // Nothing rings from one round of a loop into the next. While the loop waits, the last notes may use that time.
    const loop = this.settings.loop, most = loop ? this.stopSec : Infinity, more = this.settings.loopRest * 1000;
    while (this.cursor < notes.length && this.startSec[this.cursor] <= upTo + 1e-9) {
      const i = this.cursor++, n = notes[i];
      const on = mode === 'watch' ? (n.hand ? true : playBacking) : !n.hand ? playBacking : this.isMine(n) ? playMine : playOther;
      if (!on) continue;
      const end = this.endSec[i], held = this.pedalAt(end - 0.01);
      const long = (to: number) => Math.min(((to - this.startSec[i]) * 1000) / speed, ((most - this.startSec[i]) * 1000) / speed + more);
      this.emit({ type: 'sound', note: n, at: at(this.startSec[i]), durMs: long(end), ringMs: long(Math.max(end, held ? held.to : 0)) });
    }
    if (upTo > this.sounded) {
      const t = this.footTimes;
      if (t.length) {
        let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] <= this.sounded) lo = m + 1; else hi = m; }
        for (const half = this.halfPedal; lo < t.length && t[lo] <= upTo; lo++) { const f = this.song.feet![lo]; if (f.foot !== 64 || half) this.emit({ type: 'foot', at: at(t[lo]), foot: f.foot, value: f.value }); }
      }
      if (this.settings.metronome && mode !== 'perform') for (const c of this.clicks) if (c.sec > this.sounded && c.sec <= upTo) this.emit({ type: 'click', at: at(c.sec), accent: c.accent, countIn: false });
      for (const p of this.pedals) for (const [s, down] of [[p.to, false], [p.from, true]] as const) if (s > this.sounded && s <= upTo) this.emit({ type: 'pedal', at: at(s), down });
      this.sounded = upTo;
    }
  }

  private closeStep(s: Step) {
    for (const n of s.notes) if (!s.got.has(n.id)) this.result({ note: n, verdict: 'missed', deltaMs: 0, slips: s.slips });
    s.done = true;
    this.stepAt++;
  }
  private result(r: NoteResult) {
    this.passTotal++;
    if (r.verdict === 'missed' || r.slips > 0) this.passMiss++;
    this.emit({ type: 'result', result: r });
  }

  /**
   * A key went down. `at` is when it was struck, which may be a little in the past
   * for microphone input. Returns the note it matched, if any.
   */
  noteOn(pitch: number, _vel: number, at: number): Note | null {
    const { mode, speed } = this.settings;
    if (!this.playing || mode === 'watch') return null;
    // In time, the first note may come a little before the count or the wait is over, like any other note.
    const ahead = mode === 'flow' ? (this.countIn > 0 ? this.countIn : this.rest * speed) : 0;
    if (ahead > (this.settings.windowMs / 1000) * speed || (this.countIn > 0 && !ahead)) return null;
    if (!ahead && this.rest > 0 && !this.comeIn(pitch)) return null;
    if (this.follower) return this.follow(pitch, at);
    const sec = this.pos - ahead - ((this.last - at) / 1000) * speed;
    if (this.settings.anyKey) return this.tap(sec, at, ahead);
    if (mode === 'wait') {
      const s = this.steps[this.stepAt];
      if (!s) return null;
      // A quarter second early is fine, so the player can roll into the next chord.
      if (!this.waiting && s.sec - sec > 0.35 * speed) return null;
      const n = s.notes.find(x => x.pitch === pitch && !s.got.has(x.id));
      if (!n) {
        if (!s.notes.some(x => x.pitch === pitch) && !this.justPlayed(pitch)) { s.slips++; this.emit({ type: 'wrong', pitch, tick: s.tick }); }
        return null;
      }
      s.got.set(n.id, at);
      this.result({ note: n, verdict: 'good', deltaMs: 0, slips: s.slips });
      if (s.got.size === s.notes.length) {
        s.done = true;
        this.stepAt++;
        if (this.waiting) { this.waiting = false; this.last = Math.max(this.last, at); this.emit({ type: 'resumed' }); }
      }
      return n;
    }
    // Flow: nearest open note of that pitch inside the window.
    const w = (this.settings.windowMs / 1000) * speed;
    let best: { s: Step; n: Note } | null = null;
    for (let i = this.stepAt; i < this.steps.length && this.steps[i].sec <= sec + w; i++) {
      const s = this.steps[i];
      if (s.sec < sec - w) continue;
      const n = s.notes.find(x => x.pitch === pitch && !s.got.has(x.id));
      if (n && (!best || Math.abs(s.sec - sec) < Math.abs(best.s.sec - sec))) best = { s, n };
    }
    if (!best && ahead) return null;
    if (!best) { this.emit({ type: 'wrong', pitch, tick: this.tempo.toTick(sec) }); return null; }
    best.s.got.set(best.n.id, at);
    const d = ((sec - best.s.sec) * 1000) / speed;
    const tight = this.settings.windowMs * 0.45;
    this.result({ note: best.n, verdict: d < -tight ? 'early' : d > tight ? 'late' : 'good', deltaMs: d, slips: 0 });
    while (this.stepAt < this.steps.length && this.steps[this.stepAt].got.size === this.steps[this.stepAt].notes.length) { this.steps[this.stepAt].done = true; this.stepAt++; }
    return best.n;
  }

  /** A rhythm is tapped: the nearest beat that is due takes the key, whatever its pitch. */
  private tap(sec: number, at: number, ahead = 0): Note | null {
    const { mode, speed, windowMs } = this.settings, w = (windowMs / 1000) * speed;
    let s: Step | undefined;
    if (mode === 'wait') { s = this.steps[this.stepAt]; if (s && !this.waiting && s.sec - sec > 0.35 * speed) s = undefined; }
    else for (let i = this.stepAt; i < this.steps.length && this.steps[i].sec <= sec + w; i++) { const x = this.steps[i]; if (!x.got.size && x.sec >= sec - w && (!s || Math.abs(x.sec - sec) < Math.abs(s.sec - sec))) s = x; }
    if (!s) { if (mode === 'flow' && !ahead) this.emit({ type: 'wrong', pitch: -1, tick: this.tempo.toTick(sec) }); return null; }
    const d = mode === 'flow' ? ((sec - s.sec) * 1000) / speed : 0, tight = windowMs * 0.45;
    for (const n of s.notes) { s.got.set(n.id, at); this.result({ note: n, verdict: d < -tight ? 'early' : d > tight ? 'late' : 'good', deltaMs: d, slips: 0 }); }
    while (this.stepAt < this.steps.length && this.steps[this.stepAt].got.size === this.steps[this.stepAt].notes.length) { this.steps[this.stepAt].done = true; this.stepAt++; }
    if (this.waiting) { this.waiting = false; this.last = Math.max(this.last, at); this.emit({ type: 'resumed' }); }
    return s.notes[0];
  }

  /** Was this pitch part of the step just finished? Then a double strike is not a mistake. */
  private justPlayed(pitch: number) {
    const s = this.steps[this.stepAt - 1];
    return !!s && s.notes.some(n => n.pitch === pitch) && this.pos - s.sec < 0.25;
  }
}
