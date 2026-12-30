/** Notes, sheet and keyboard for a lesson, with everything between the keys and the session. The song player has its own. */
import { PracticeSession, Take, emptySong, keyAt, songKeys } from '../../engine/src/index.ts';
import type { KeyEvent, PracticeEvent, PracticeSettings, See, Song, Source } from '../../engine/src/index.ts';
import { hearing, input, mic, midi, nameKey, onDevices, onTheme, palette, probe, settings, sound, voice } from './app.ts';
import { h, shape } from './dom.ts';
import { FallView } from './fall.ts';
import type { FallOptions } from './fall.ts';
import { native } from './platform.ts';
import { SheetView } from './sheet.ts';
import { addPractice } from './store.ts';

export interface Look { see: See; /** Names on the notes. */ names: boolean; fingers: boolean; /** Right and wrong show only at the end. */ quiet: boolean }
/** Where the keys come from at this moment. */
export const source = (touched = false): Source => (midi.names.length ? 'midi' : touched || mic.state !== 'on' ? 'touch' : 'mic');

export class Stage {
  readonly el: HTMLElement;
  readonly fall: FallView;
  private readonly sheet = new SheetView();
  session: PracticeSession;
  take: Take;
  private keys: KeyEvent[] = [];
  private look: Look = { see: 'notes', names: true, fingers: true, quiet: false };
  private alive = true;
  private live = h('div.live');
  private readonly offs: (() => void)[] = [];
  private unwire: () => void = () => {};
  private startedAt = 0;
  private touched = false;
  private began = 0;
  /** A key was struck while nothing runs. */
  onKey: (pitch: number, at: number) => void = () => {};
  /** The piece, or its loop, came to its end. */
  onEnd: () => void = () => {};
  /** Pitches to listen for while nothing runs. */
  listen: number[] = [];

  constructor() {
    this.fall = new FallView(this.options(), palette());
    this.el = h('div.stage', this.sheet.el, h('div.fallbox', this.fall.canvas), this.live);
    const blank = emptySong(); this.session = new PracticeSession(blank); this.take = new Take(this.session);
    this.fall.setSong(blank, this.session);
    input.to = { on: (p, v, t) => this.down(p, v, t), off: (p, t) => this.up(p, t), pedal: (d, t) => { this.take.pedal(d, t); this.fall.foot = { down: d, at: performance.now() }; } };
    this.touch(); probe.session = () => this.session; probe.listen = () => this.listen;
    const ro = new ResizeObserver(() => { this.fall.resize(); this.sheet.layout(); }); ro.observe(this.el);
    const hide = () => { if (document.hidden && this.session.playing) this.stop(); }; document.addEventListener('visibilitychange', hide);
    this.offs.push(onTheme(() => this.paint()), onDevices(() => { this.take.source = source(this.touched); }), () => ro.disconnect(), () => document.removeEventListener('visibilitychange', hide));
    this.frame();
  }

  private options(): FallOptions {
    const l = this.look, base = settings.labels === 'off' ? 'letters' : settings.labels;
    return { labels: l.names ? base : 'off', keyLabels: l.names || settings.keyLabels, fingers: l.fingers ? 'auto' : 'off', pedal: true, range: 'fit', zoom: settings.zoom, fifths: t => nameKey(() => keyAt(this.keys, t)), blind: l.see === 'nothing' || l.see === 'sheet' };
  }
  private paint() { const o = this.fall.opts; this.fall.opts = { ...this.options(), reach: o.reach, keysOnly: o.keysOnly }; this.fall.pal = palette(); this.fall.layout(); this.sheet.ink = palette().ink; if (this.look.see !== 'notes' && this.keys.length) this.sheet.layout(true); }

  /** Only the keyboard, for finding keys and reading single notes. */
  keyboard(reach: [number, number], names: boolean, hints: [number, string][] = []): void {
    this.stop(); this.look = { see: 'notes', names, fingers: false, quiet: false }; this.fall.held.clear(); this.live.textContent = '';
    this.fall.opts = { ...this.options(), keyLabels: names, keysOnly: true, reach }; this.fall.hints.clear(); for (const [p, t] of hints) this.fall.hints.set(p, t);
    this.el.dataset.view = 'keys'; this.fall.pal = palette(); this.fall.layout(); requestAnimationFrame(() => this.fall.resize());
  }

  load(song: Song, st: Partial<PracticeSettings>, look: Look): void {
    this.stop(); this.unwire(); this.take.stop(); this.listen = [];
    this.look = look; this.keys = songKeys(song); this.session = new PracticeSession(song, { windowMs: settings.windowMs, playBacking: false, ...st }); this.touched = false;
    this.take = new Take(this.session, source()); this.unwire = this.session.on(e => this.event(e));
    this.fall.hints.clear(); this.fall.held.clear(); this.fall.sounding.clear(); this.fall.opts = this.options(); this.fall.pal = palette();
    this.fall.setSong(song, this.session);
    this.el.dataset.view = look.see === 'nothing' ? 'fall' : look.see === 'notes' ? 'fall' : look.see === 'both' ? 'both' : 'sheetkeys';
    this.sheet.ink = palette().ink; this.sheet.fingers = look.fingers ? 'auto' : 'off'; this.sheet.pedal = true;
    this.sheet.scale = shape() === 'wide' ? 1.05 : shape() === 'narrow' ? 0.85 : 0.72;
    this.live.textContent = '';
    if (look.see === 'both' || look.see === 'sheet') { this.sheet.setSong(song, this.session); requestAnimationFrame(() => { this.fall.resize(); this.sheet.layout(true); this.sheet.update(0, false); }); } else requestAnimationFrame(() => this.fall.resize());
  }

  get running() { return this.session.playing; }
  start(): void { sound.unlock(); if (this.session.playing) return; this.began = performance.now(); this.session.play(this.began); this.pedal(); this.startedAt = this.began; native('awake', { on: true }); }
  stop(): void { if (this.startedAt) { addPractice(performance.now() - this.startedAt); this.startedAt = 0; native('awake', { on: false }); } this.session.pause(); voice.quiet(); this.fall.sounding.clear(); }
  /** Back to the beginning with a clean slate. */
  again(): void { this.stop(); this.session.seek(this.session.settings.loop?.from ?? 0); this.take.clear(); this.fall.clearMarks(); this.sheet.clearMarks(); this.fall.held.clear(); this.live.textContent = ''; }
  /** Shows what went right and wrong, after a round without colours. */
  reveal(): void { for (const t of this.take.tries) { const c = t.verdict === 'missed' || t.slips ? 'missed' : t.verdict === 'good' ? 'hit' : t.verdict; this.sheet.mark(t.note.id, c); } }

  private pedal() { if (this.session.settings.mode === 'watch' && this.session.pedalAt()) voice.pedal(true, performance.now()); }
  private event(e: PracticeEvent) {
    const s = this.session, watch = s.settings.mode === 'watch';
    if (e.type === 'sound') {
      if (voice.onPiano && s.isMine(e.note)) return;
      voice.play(e.note.pitch, e.note.vel, e.at, e.durMs, e.ringMs, watch);
      const wait = Math.max(0, e.at - performance.now());
      setTimeout(() => { if (s.playing && s === this.session) this.fall.sounding.set(e.note.pitch, { hand: e.note.hand, until: performance.now() + Math.max(90, e.durMs - 25) }); }, wait);
      hearing.own(e.note.pitch, wait + 320);
    } else if (e.type === 'click') sound.click(e.at, e.accent);
    else if (e.type === 'pedal') { if (watch) voice.pedal(e.down, e.at); }
    else if (e.type === 'result' && !this.look.quiet) { const v = e.result.verdict, c = v === 'missed' ? 'missed' : v === 'good' ? 'hit' : v; this.fall.mark(e.result.note.id, c); this.sheet.mark(e.result.note.id, c); if (s.settings.mode === 'flow') { this.live.textContent = v === 'good' ? '' : v === 'early' ? 'Early' : v === 'late' ? 'Late' : 'Missed'; this.live.className = 'live ' + v; } }
    else if (e.type === 'ended') { voice.finish(); this.live.textContent = ''; const s0 = this.session; setTimeout(() => { if (this.session === s0 && this.alive) { this.stop(); this.onEnd(); } }, 250); }
  }

  private down(p: number, v: number, at: number, touch = false): void {
    if (touch) { sound.unlock(); this.touched = true; voice.play(p, v, performance.now(), 0); this.take.source = source(true); }
    const s = this.session;
    if (!s.playing) { this.fall.held.set(p, 'free'); this.onKey(p, at); return; }
    // The key that started the music is not its first note as well.
    if (at < this.began + 30) { this.fall.held.set(p, 'free'); return; }
    const n = this.take.noteOn(p, v, at), judged = s.settings.mode === 'wait' && !s.countingIn && !this.look.quiet && !s.settings.anyKey;
    this.fall.held.set(p, n && !this.look.quiet ? (s.settings.anyKey ? 'free' : (n.hand as 'R' | 'L')) : judged && !n && source(touch) !== 'mic' ? 'wrong' : 'free');
  }
  private up(p: number, at: number): void { this.take.noteOff(p, at); this.fall.held.delete(p); }

  private touch(): void {
    const c = this.fall.canvas, on = new Map<number, number | null>(), key = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return this.fall.keyAt(e.clientX - r.left, e.clientY - r.top); };
    const lift = (id: number) => { const k = on.get(id); if (k !== null && k !== undefined) { voice.off(k); this.up(k, performance.now()); } };
    const press = (id: number, k: number | null) => { on.set(id, k); if (k !== null) this.down(k, 80, performance.now(), true); };
    c.addEventListener('pointerdown', e => { const k = key(e); if (k === null) return; c.setPointerCapture(e.pointerId); press(e.pointerId, k); });
    c.addEventListener('pointermove', e => { if (!on.has(e.pointerId)) return; const k = key(e); if (k !== on.get(e.pointerId)) { lift(e.pointerId); press(e.pointerId, k); } });
    const end = (e: PointerEvent) => { lift(e.pointerId); on.delete(e.pointerId); };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }

  private frame = (): void => {
    if (!this.alive) return; requestAnimationFrame(this.frame);
    const now = performance.now(), s = this.session; s.advance(now);
    if (mic.state === 'on') hearing.expect(s.playing ? (s.settings.mode === 'watch' ? [] : s.expectedSoon(s.settings.mode === 'flow' ? 0.1 + s.settings.windowMs / 1000 : 0).map(n => n.pitch)) : this.listen);
    this.fall.draw(now);
    if (this.look.see === 'both' || this.look.see === 'sheet') if (this.el.dataset.view !== 'keys') { this.sheet.update(s.tick, s.playing); this.sheet.light(this.look.quiet ? [] : s.waiting ? s.expected().map(n => n.id) : []); }
  };
  leave(): void { this.stop(); this.alive = false; this.unwire(); this.take.stop(); this.offs.forEach(f => f()); input.to = null; if (mic.state === 'on') hearing.expect([]); }
}
