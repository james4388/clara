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
import { pedalSpans } from './pedal.ts';
import type { Bar } from './time.ts';

export type Mode =
  /** The app plays, nothing is judged. */
  | 'watch'
  /** The music stops at each note until the player has it. */
  | 'wait'
  /** The music keeps going and timing counts. */
  | 'flow';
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
  /** Raise the speed after each clean loop until `rampTo`. */
  ramp: boolean;
  rampStep: number;
  rampTo: number;
  /** Timing window for flow mode, each side, in ms of real time. */
  windowMs: number;
  /** Let notes ring with a pedal that was suggested, not only with one the song came with. */
  suggestedPedal: boolean;
}

export const defaultSettings: PracticeSettings = {
  mode: 'watch', hands: 'both', speed: 1, loop: null, playOther: true, playMine: false, playBacking: true,
  metronome: false, countInBeats: 0, ramp: false, rampStep: 0.05, rampTo: 1, windowMs: 180, suggestedPedal: true,
};

export type Verdict = 'good' | 'early' | 'late' | 'missed';
export interface NoteResult { note: Note; verdict: Verdict; /** Real ms, negative = early. 0 in wait mode. */ deltaMs: number; /** Wrong keys tried before this note in wait mode. */ slips: number }

export type PracticeEvent =
  /** Make a sound at wall time `at` (may be a little ahead). The key stays down for `durMs`; with the pedal the string rings for `ringMs`. */
  | { type: 'sound'; note: Note; at: number; durMs: number; ringMs: number }
  | { type: 'click'; at: number; accent: boolean; countIn: boolean }
  | { type: 'pedal'; at: number; down: boolean }
  | { type: 'result'; result: NoteResult }
  | { type: 'wrong'; pitch: number; tick: number }
  | { type: 'waiting'; notes: Note[] }
  | { type: 'resumed' }
  | { type: 'loop'; pass: number; clean: boolean; speed: number }
  | { type: 'speed'; speed: number }
  | { type: 'seek'; tick: number }
  | { type: 'ended' };

interface Step { tick: number; sec: number; notes: Note[]; got: Map<number, number>; slips: number; done: boolean }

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
  get countingIn() { return this.countIn > 0; }
  /** Seconds left in the count-in, at written tempo. */
  get countInLeft() { return this.countIn; }

  isMine(n: Note) { return n.hand !== null && this.settings.mode !== 'watch' && (this.settings.hands === 'both' || n.hand === this.settings.hands); }

  /** Notes the player owes next: what a listener should expect. */
  expected(): Note[] {
    const s = this.steps[this.stepAt];
    return s ? s.notes.filter(n => !s.got.has(n.id)) : [];
  }
  /** Expected notes within the timing window or the next step, for the microphone. */
  expectedSoon(aheadSec = 0.6): Note[] {
    const out: Note[] = [];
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
    if (l !== before.loop && l) {
      this.pass = 1; this.passMiss = this.passTotal = 0;
      const t = this.tick;
      if (t < l.from || t >= l.to) this.seek(l.from);
      else this.rebuild();
    } else if (l !== before.loop) this.rebuild();
  }

  play(now: number): void {
    if (this.playing) return;
    if (this.tick >= this.song.endTick - 1) this.seek(this.settings.loop?.from ?? 0);
    this.playing = true;
    this.last = now;
    if (this.settings.countInBeats > 0) this.startCountIn(now);
  }
  pause(): void { this.playing = false; this.countIn = 0; }

  private startCountIn(now: number) {
    const bar = this.bars.find(b => b.end > this.tick) ?? this.bars[0];
    const beatSec = this.tempo.toSec(bar.start + bar.beat) - this.tempo.toSec(bar.start);
    const n = this.settings.countInBeats;
    this.countIn = beatSec * n;
    const per = Math.max(1, Math.round((bar.end - bar.start) / bar.beat));
    for (let i = 0; i < n; i++) this.emit({ type: 'click', at: now + (i * beatSec * 1000) / this.settings.speed, accent: i % per === 0, countIn: true });
  }

  seek(tick: number): void {
    this.pos = this.tempo.toSec(Math.max(0, Math.min(tick, this.song.endTick)));
    this.waiting = false;
    this.countIn = 0;
    this.rebuild();
    this.emit({ type: 'seek', tick: this.tick });
  }

  private rebuild() {
    const from = this.pos - 0.005;
    const loopEnd = this.settings.loop ? this.settings.loop.to : Infinity;
    this.steps = [];
    let cur: Step | null = null;
    const notes = this.song.notes;
    this.cursor = notes.length;
    for (let i = notes.length - 1; i >= 0; i--) { if (this.startSec[i] >= from) this.cursor = i; else break; }
    this.sounded = from;
    for (let i = this.cursor; i < notes.length; i++) {
      const n = notes[i];
      if (n.start >= loopEnd) break;
      if (!this.isMine(n)) continue;
      const sec = this.startSec[i];
      if (cur && sec - cur.sec < 0.035) cur.notes.push(n);
      else this.steps.push((cur = { tick: n.start, sec, notes: [n], got: new Map(), slips: 0, done: false }));
    }
    this.stepAt = 0;
  }

  advance(now: number): void {
    if (!this.playing) { this.last = now; return; }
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
    if (this.pos >= stop - 1e-9) {
      this.pos = stop;
      this.sendSounds(now, stop - 1e-6);
      if (mode === 'flow') while (this.stepAt < this.steps.length) this.closeStep(this.steps[this.stepAt]);
      if (loop) {
        const clean = this.passTotal === 0 || this.passMiss / this.passTotal <= 0.05;
        this.pass++;
        if (this.settings.ramp && mode !== 'watch' && clean && this.passTotal && speed < this.settings.rampTo) this.update({ speed: Math.min(this.settings.rampTo, Math.round((speed + this.settings.rampStep) * 100) / 100) });
        this.passMiss = this.passTotal = 0;
        this.seek(loop.from);
        this.emit({ type: 'loop', pass: this.pass, clean, speed: this.settings.speed });
        // A listener may have moved on (the lesson runner does).
        if (this.playing && this.settings.loop === loop && this.settings.countInBeats > 0) this.startCountIn(now);
      } else { this.playing = false; this.emit({ type: 'ended' }); }
      return;
    }
    const barrier = mode === 'wait' && this.steps[this.stepAt] ? this.steps[this.stepAt].sec : Infinity;
    this.sendSounds(now, Math.min(stop - 1e-6, barrier, this.pos + (this.lookaheadMs / 1000) * speed));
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
    const { speed, playOther, playMine, playBacking, mode } = this.settings;
    const at = (sec: number) => now + ((sec - this.pos) * 1000) / speed;
    const notes = this.song.notes;
    while (this.cursor < notes.length && this.startSec[this.cursor] <= upTo + 1e-9) {
      const i = this.cursor++, n = notes[i];
      const on = mode === 'watch' ? (n.hand ? true : playBacking) : !n.hand ? playBacking : this.isMine(n) ? playMine : playOther;
      if (!on) continue;
      const end = this.endSec[i], held = this.pedalAt(end - 0.01);
      this.emit({ type: 'sound', note: n, at: at(this.startSec[i]), durMs: ((end - this.startSec[i]) * 1000) / speed, ringMs: ((Math.max(end, held ? held.to : 0) - this.startSec[i]) * 1000) / speed });
    }
    if (upTo > this.sounded) {
      if (this.settings.metronome) for (const c of this.clicks) if (c.sec > this.sounded && c.sec <= upTo) this.emit({ type: 'click', at: at(c.sec), accent: c.accent, countIn: false });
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
    if (!this.playing || mode === 'watch' || this.countIn > 0) return null;
    const sec = this.pos - ((this.last - at) / 1000) * speed;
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
    if (!best) { this.emit({ type: 'wrong', pitch, tick: this.tempo.toTick(sec) }); return null; }
    best.s.got.set(best.n.id, at);
    const d = ((sec - best.s.sec) * 1000) / speed;
    const tight = this.settings.windowMs * 0.45;
    this.result({ note: best.n, verdict: d < -tight ? 'early' : d > tight ? 'late' : 'good', deltaMs: d, slips: 0 });
    while (this.stepAt < this.steps.length && this.steps[this.stepAt].got.size === this.steps[this.stepAt].notes.length) { this.steps[this.stepAt].done = true; this.stepAt++; }
    return best.n;
  }

  /** Was this pitch part of the step just finished? Then a double strike is not a mistake. */
  private justPlayed(pitch: number) {
    const s = this.steps[this.stepAt - 1];
    return !!s && s.notes.some(n => n.pitch === pitch) && this.pos - s.sec < 0.25;
  }
}
