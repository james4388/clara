/** Recording yourself: the notes rise from the keys as you play, and the pedal is kept too. */
import { PracticeSession, Recorder, emptySong, songTimes, splitHands, writeMidi } from '../../engine/src/index.ts';
import type { Note, PlayedNote } from '../../engine/src/index.ts';
import { input, mic, midi, onDevices, onTheme, palette, settings, sound, voice } from './app.ts';
import { h, icon, onShape, sheetPanel, toast } from './dom.ts';
import type { View } from './dom.ts';
import { FallView } from './fall.ts';
import { connectPanel, loadStored, nameField } from './library.ts';
import type { OpenSong } from './library.ts';
import { native } from './platform.ts';
import { dropSong, putSong } from './store.ts';
import type { StoredSong } from './store.ts';

type Played = PlayedNote & { hand?: 'R' | 'L' };

export function recordView(back: () => void, listen: (s: OpenSong) => void): View {
  let rec = new Recorder(), on = true;
  const blank = emptySong();
  const fall = new FallView({ labels: settings.labels, keyLabels: settings.keyLabels, fingers: 'off', pedal: true, range: settings.range, zoom: settings.zoom, fifths: () => ({ fifths: 0, minor: false }) }, palette());
  const fresh = () => { fall.live = { notes: rec.notes as Played[], feet: rec.feet, reach: [48, 83] }; };
  fresh(); fall.setSong(blank, new PracticeSession(blank));
  const wide = () => { fall.opts.range = settings.range === 'full' || fall.canvas.clientWidth >= 900 ? 'full' : 'fit'; fall.layout(); };

  const devBtn = h('button.status', { type: 'button', onclick: () => connectPanel() }), clock = h('strong.clock', '0:00'), said = h('p.recsaid');
  const byEar = () => mic.state === 'on' && !midi.names.length;
  const showDev = () => {
    const by = midi.names[0] ?? (mic.state === 'on' ? 'Listening' : 'Connect piano');
    devBtn.replaceChildren(icon(midi.names.length ? 'plug' : mic.state === 'on' ? 'mic' : 'plug', 19), h('span', by)); devBtn.classList.toggle('on', midi.names.length > 0 || mic.state === 'on');
    said.textContent = byEar() ? 'The microphone cannot hear the pedal, so Clara suggests one when you listen back.' : rec.count ? '' : midi.names.length ? 'Play when you are ready.' : 'Connect your piano, or play on the keys below.';
  };
  const stopBtn = h('button.primary.stop', { type: 'button', onclick: () => { if (on) stop(); else again(); } });
  const showStop = () => stopBtn.replaceChildren(icon(on ? 'stop' : 'record', 20), on ? 'Stop and save' : 'Record again');
  const stage = h('div.stage', h('div.fallbox', fall.canvas));
  const el = h('main.player.recorder',
    h('header.bar', h('button.ib', { 'aria-label': 'Back to songs', 'data-back': true, onclick: () => { const st = finish(); if (st) toast(`Saved as "${st.title}".`); back(); } }, icon('back')), h('div.title', h('strong', 'Record yourself')), clock, devBtn), stage,
    h('footer.transport', said, stopBtn));

  // ---- playing
  const hold = (n: PlayedNote) => { const r = fall.live!.reach; if (n.pitch < r[0] || n.pitch > r[1]) { r[0] = Math.min(r[0], n.pitch); r[1] = Math.max(r[1], n.pitch); fall.layout(); } };
  const down = (p: number, v: number, at: number) => { if (on) { const first = !rec.count; hold(rec.noteOn(p, v, at)); if (first) showDev(); } fall.held.set(p, 'R'); };
  const up = (p: number, at: number) => { if (on) rec.noteOff(p, at); fall.held.delete(p); };
  input.to = { on: down, off: up, pedal: (d, at) => { fall.foot = { down: d, at }; }, foot: (f, v, at) => { if (on) rec.foot(f, v, at); } };
  const touches = new Map<number, number | null>(), c = fall.canvas;
  const key = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return fall.keyAt(e.clientX - r.left, e.clientY - r.top); };
  const lift = (id: number) => { const k = touches.get(id); if (k !== null && k !== undefined) { voice.off(k); up(k, performance.now()); } };
  const press = (id: number, k: number | null) => { touches.set(id, k); if (k !== null) { sound.unlock(); voice.play(k, 80, performance.now(), 0); down(k, 80, performance.now()); } };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); const k = key(e); if (k !== null) press(e.pointerId, k); });
  c.addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return; const k = key(e); if (k !== touches.get(e.pointerId)) { lift(e.pointerId); press(e.pointerId, k); } });
  const end = (e: PointerEvent) => { lift(e.pointerId); touches.delete(e.pointerId); };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);

  // ---- keeping it
  /** Ends the recording and keeps it, so that nothing played is ever lost. Null when nothing was played. */
  function finish(): StoredSong | null {
    if (!on) return null;
    on = false; native('awake', { on: false }); showStop();
    if (!rec.count) return null;
    const d = new Date(), s = rec.finish(performance.now(), { title: `Recording, ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`, dry: midi.names.length > 0 && midi.hasPedal });
    const st: StoredSong = { recorded: true, id: 'my-' + Date.now().toString(36), title: s.title, composer: 'You', data: writeMidi(s, { fingering: false }), added: Date.now(), seconds: songTimes(s).tempo.toSec(s.endTick), hasFingers: false };
    void putSong(st);
    return st;
  }
  function stop() {
    const st = finish();
    if (!st) { toast('Nothing was played.'); again(); return; }
    const name = nameField(st);
    const close = sheetPanel('Saved to your songs', [h('p', 'You can give it a name.'), name.el,
      h('div.two', h('button.ghost', { onclick: () => { close(); again(); } }, 'Record again'), h('button.primary', { onclick: () => { name.save(); close(); listen({ id: st.id, song: loadStored(st), play: true }); } }, icon('play', 18), 'Listen')),
      h('button.wide.danger', { onclick: () => { name.drop(); void dropSong(st.id); close(); again(); } }, icon('trash'), 'Do not keep it')], () => name.save());
  }
  function again() { rec = new Recorder(); on = true; fresh(); fall.held.clear(); fall.layout(); showStop(); showDev(); native('awake', { on: true }); }

  // ---- drawing
  let alive = true, lastSplit = 0, split = 0;
  const frame = () => {
    if (!alive) return;
    requestAnimationFrame(frame);
    if (!on) return;
    const now = performance.now(), notes = rec.notes as Played[];
    // Which hand it was is a guess that settles within a second or so.
    if (notes.length > split && now - lastSplit > 120) {
      lastSplit = now;
      let from = notes.length; while (from > 0 && notes.length - from < 48 && now - notes[from - 1].at < 8000) from--;
      const some = notes.slice(from), t0 = some[0]?.at ?? 0, order = some.map((n, i) => ({ id: i, pitch: n.pitch, start: n.at - t0, dur: (n.end ?? now) - n.at }) as Note).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      splitHands(order, ms => ms / 1000).forEach((hand, i) => { const n = some[order[i].id]; if (!n.hand || now - n.at < 1200) n.hand = hand; });
      if (notes.length === 0 || now - notes[notes.length - 1].at > 1200) split = notes.length;
    }
    for (const n of notes.slice(-20)) if (n.end === null && n.hand && fall.held.has(n.pitch)) fall.held.set(n.pitch, n.hand);
    const s = notes.length ? Math.floor((now - notes[0].at) / 1000) : 0; clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    fall.draw(now);
  };
  // A screen that goes away may not come back: keep what is there.
  const hide = () => { if (document.hidden && on && rec.count) stop(); };
  document.addEventListener('visibilitychange', hide);
  const offs = [onDevices(showDev), onTheme(() => { fall.pal = palette(); fall.layout(); }), onShape(wide)];
  const ro = new ResizeObserver(() => { fall.resize(); wide(); });
  showDev(); showStop(); native('awake', { on: true });
  requestAnimationFrame(() => { wide(); ro.observe(stage); frame(); });
  return { el, busy: () => (on && rec.count ? 'Your recording goes on.' : ''), leave() { finish(); alive = false; ro.disconnect(); voice.quiet(); offs.forEach(f => f()); document.removeEventListener('visibilitychange', hide); input.to = null; } };
}
