import { LessonRunner, PracticeSession, ScoreKeeper, autoFinger, assignParts, autoPedal, chordName, keyAt, loopHere, loopStops, nudgeLoop, planSong, songKeys, speedCurve, suggest, trouble, transpose, writeMidi } from '../../engine/src/index.ts';
import type { HandChoice, Loop, LoopStep, Mode, Note, PartRole, PracticeEvent, Song, Suggestion } from '../../engine/src/index.ts';
import { hearing, input, keepSettings, mic, midi, onDevices, onTheme, palette, settings, sound, themeChanged, voice } from './app.ts';
import { curveView } from './curve.ts';
import { h, icon, onShape, segmented, shape, sheetPanel, toast, toggleRow } from './dom.ts';
import { FallView } from './fall.ts';
import type { FallOptions } from './fall.ts';
import { SheetView } from './sheet.ts';
import { connectPanel, soundChoice } from './library.ts';
import type { OpenSong } from './library.ts';
import { loopBar, partRange, partsPanel, restChoice } from './loopbar.ts';
import { DEVICE, native, saveFile } from './platform.ts';
import { addPractice, carryParts, loadProgress, putSong, saveProgress } from './store.ts';

const SPEEDS = [0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

export function playerView(open: OpenSong, goBack: () => void, goEdit: (s: OpenSong, tick: number) => void, credits?: HTMLElement): { el: HTMLElement; leave(): void } {
  let song = open.song;
  const prog = loadProgress(open.id);
  let session = new PracticeSession(song, { mode: 'watch', windowMs: settings.windowMs, ...prog.settings, suggestedPedal: settings.pedal === 'auto', loop: null });
  let keeper = new ScoreKeeper(session.bars, prog.bars);
  let keys = songKeys(song);
  let lesson: LessonRunner | null = null;
  let shift = 0;

  const showPedal = () => settings.pedal === 'auto' || (settings.pedal === 'file' && song.pedalSource !== 'auto');
  const fallOpts = (): FallOptions => ({ labels: settings.labels, keyLabels: settings.keyLabels, fingers: settings.fingers, pedal: showPedal(), range: settings.range, zoom: settings.zoom, fifths: t => keyAt(keys, t) });
  const fall = new FallView(fallOpts(), palette());
  const sheet = new SheetView();
  const live = h('div.live', { 'aria-live': 'off' });
  const showAllBtn = h('button.tog.showall', { type: 'button', hidden: true, onclick: () => fall.showAll() }, 'Show all keys');
  const stage = h('div.stage', sheet.el, h('div.fallbox', fall.canvas, showAllBtn), live);

  // ---- top bar
  const devBtn = h('button.status', { type: 'button', onclick: () => connectPanel() });
  const showDev = () => {
    const on = midi.names.length > 0 || mic.state === 'on';
    devBtn.replaceChildren(icon(midi.names.length ? 'plug' : mic.state === 'on' ? 'mic' : 'plug', 19), h('span', midi.names.length ? midi.names[0] : mic.state === 'on' ? 'Listening' : 'Connect piano'));
    devBtn.classList.toggle('on', on);
    // With the microphone, the app's own playing would be heard as the player's.
    if (mic.state === 'on' && !midi.names.length && !mic.headphones && session.settings.playOther && !toldEcho) { toldEcho = true; session.update({ playOther: false }); toast('The app now stays quiet for the other hand, so it only hears you. Turn it back on in settings if you use headphones.', 6000); }
  };
  let toldEcho = false;
  const viewSeg = segmented('View', [['fall', 'Notes'], ['both', 'Both'], ['sheet', 'Sheet']], settings.view, v => { settings.view = v; keepSettings(); applyView(); });
  const title = h('div.title', h('strong', song.title), h('small', song.composer));
  const edit = () => { stop(); goEdit({ id: open.id, song }, session.tick); };
  const backBtn = h('button.ib', { 'aria-label': 'Back to songs', 'data-back': true, onclick: () => goBack() }, icon('back'));
  const tools = [
    h('button.ib', { 'aria-label': 'Guided practice', title: 'Guided practice', onclick: () => lessonPanel() }, icon('steps')),
    h('button.ib', { 'aria-label': 'Bookmarks', title: 'Bookmarks', onclick: () => marksPanel() }, icon('bookmark')),
    h('button.ib', { 'aria-label': 'Edit notes', title: 'Edit notes', onclick: edit }, icon('edit')),
    h('button.ib', { 'aria-label': 'Settings', onclick: () => settingsPanel() }, icon('gear'))];
  // On a phone lying down everything shares one row, so the view is one button and the rest sits behind "more".
  const NEXT = { fall: 'both', both: 'sheet', sheet: 'fall' } as const, VIEW = { fall: 'Notes', both: 'Both', sheet: 'Sheet' };
  const viewBtn = h('button.tog', { type: 'button', onclick: () => { settings.view = NEXT[settings.view]; keepSettings(); applyView(); } });
  const moreBtn = h('button.ib', { 'aria-label': 'More', onclick: () => {
    const row = (name: string, ic: string, f: () => void) => h('button.ghost.wide', { onclick: () => { close(); f(); } }, icon(ic, 19), name);
    const close = sheetPanel(song.title, [row('Guided practice', 'steps', lessonPanel), row('Bookmarks', 'bookmark', () => marksPanel()), row('Edit notes', 'edit', edit), row('Settings', 'gear', settingsPanel)]);
  } }, icon('more'));
  const top = h('header.bar');

  // ---- timeline
  const map = h('canvas.map', { 'aria-label': 'Song map. Drag to move, or drag the loop handles.' });
  const hA = h('button.grip.a', { type: 'button', 'aria-label': 'Loop start' }), hB = h('button.grip.b', { type: 'button', 'aria-label': 'Loop end' }), pos = h('div.pos');
  const timeline = h('div.timeline', map, hA, hB, pos);

  // ---- transport
  const playBtn = h('button.play', { type: 'button', 'aria-label': 'Play', onclick: () => toggle() }, icon('play', 28));
  const handSeg = segmented<HandChoice>('Hands to practise', [['L', 'Left|L'], ['both', 'Both'], ['R', 'Right|R']], session.settings.hands, v => { set({ hands: v }); });
  const modeSeg = segmented<Mode>('How to practise', [['watch', 'Watch'], ['wait', 'Wait for me|Wait'], ['flow', 'In time'], ['perform', 'Perform']], session.settings.mode, v => { setMode(v); });
  const speedOut = h('button.speed', { type: 'button', 'aria-label': 'Speed, tap for 100%', onclick: () => speed(1) });
  const loopBtn = h('button.tog', { type: 'button', 'aria-label': 'Loop', onclick: () => toggleLoop() }, icon('loop', 20), h('span.lg', 'Loop'));
  const metBtn = h('button.tog', { type: 'button', 'aria-label': 'Click', onclick: () => set({ metronome: !session.settings.metronome }) }, icon('metronome', 20), h('span.lg', 'Click'));
  const restart = h('button.ib.restart', { 'aria-label': 'Back to start', onclick: () => { seek(session.settings.loop?.from ?? 0); } }, icon('restart'));
  const speedGrp = h('div.grp.sp', h('button.ib', { 'aria-label': 'Slower', onclick: () => stepSpeed(-1) }, icon('minus', 20)), speedOut, h('button.ib', { 'aria-label': 'Faster', onclick: () => stepSpeed(1) }, icon('plus', 20)));
  const [slower, , faster] = speedGrp.children;
  const transport = h('footer.transport');
  function arrange() {
    const s = shape(), go = h('div.grp', restart, playBtn), extra = h('div.grp', loopBtn, metBtn);
    if (s === 'short') { top.replaceChildren(backBtn, restart, playBtn, modeSeg, handSeg, speedGrp, viewBtn, loopBtn, metBtn, devBtn, moreBtn); transport.replaceChildren(); }
    else if (s === 'narrow') { top.replaceChildren(backBtn, title, devBtn, ...tools); transport.replaceChildren(go, modeSeg, handSeg, speedGrp, viewSeg, extra); }
    else { top.replaceChildren(backBtn, title, viewSeg, devBtn, ...tools); transport.replaceChildren(go, modeSeg, handSeg, speedGrp, extra); }
  }
  arrange();

  const lessonBar = h('div.lessonbar', { hidden: true });
  const loops = loopBar(settings.loopStep, {
    nudge: (side, dir) => { const l = session.settings.loop, n = l && nudgeLoop(l, side, dir, stops()); if (n) setLoop(n, side); },
    can: (side, dir) => { const l = session.settings.loop; return !!l && !!nudgeLoop(l, side, dir, stops()); },
    // Whoever taps while it plays is a little late for an end.
    here: side => { const l = session.settings.loop; if (l) setLoop(loopHere(l, side, session.tick, stops(), session.playing && settings.loopStep !== 'note' ? session.tempo.toTick(session.sec + 0.25 * session.pace) - session.tick : 0), side); },
    look: side => { stop(); lookAt(side); },
    step: s => { settings.loopStep = s; keepSettings(); showState(); },
    rest: () => { sheetPanel('Between loops', [restChoice(session.settings.loopRest, v => set({ loopRest: v })), h('p.note', 'Clara waits this long before the loop starts again. In "Wait for me" and "Perform" you can start sooner, just by playing.'), h('p.note', session.settings.countInBeats ? `Then it counts ${session.settings.countInBeats} beats, as set in Settings.` : 'For a count-in before each round, turn it on in Settings.')]); },
    marks: () => marksPanel(),
  });
  const el = h('main.player', top, stage, lessonBar, loops.el, timeline, transport);

  // ---- session wiring
  let startedAt = 0, playedMs = 0;
  const wire = () => session.on(onEvent);
  let unwire = wire();
  function onEvent(e: PracticeEvent) {
    switch (e.type) {
      case 'sound':
        // On the piano itself the player's own notes would be struck twice.
        if (voice.onPiano && session.isMine(e.note)) break;
        voice.play(e.note.pitch, e.note.vel, e.at, e.durMs, e.ringMs, session.settings.mode === 'watch');
        setTimeout(() => { if (session.playing) fall.sounding.set(e.note.pitch, { hand: e.note.hand, until: performance.now() + Math.max(90, e.durMs - 25) }); }, Math.max(0, e.at - performance.now()));
        hearing.own(e.note.pitch, Math.max(0, e.at - performance.now()) + 320);
        break;
      case 'click': sound.click(e.at, e.accent); break;
      // While practising, the pedal is the player's. Clara's notes are held for as long as they would ring.
      case 'pedal': if (session.settings.mode === 'watch' && !session.halfPedal) voice.pedal(e.down, e.at); break;
      case 'foot': if (session.settings.mode === 'watch') voice.foot(e.foot, e.value, e.at); break;
      case 'result': {
        keeper.add(e.result);
        const v = e.result.verdict, cls = v === 'missed' ? 'missed' : v === 'good' ? 'hit' : v;
        fall.mark(e.result.note.id, cls); sheet.mark(e.result.note.id, cls);
        showLive(v);
        mapDirty = true;
        break;
      }
      case 'wrong': keeper.addWrong(); if (e.pitch === struck) slipped = true; else if (fall.held.get(e.pitch) === 'free') fall.held.set(e.pitch, 'wrong'); break;
      case 'loop':
        fall.clearMarks(session.settings.loop?.from, session.settings.loop?.to); sheet.clearMarks();
        if (!lesson && session.settings.ramp && session.settings.mode !== 'watch' && !performing()) toast(e.clean ? `Clean. Now ${Math.round(e.speed * 100)}%` : 'Once more at this speed', 1500);
        break;
      case 'speed': showState(); break;
      // Before a wait the last notes may end by themselves. Otherwise nothing sounds across the jump.
      case 'seek': if (e.resting) voice.finish(); else { voice.cut(); pedalNow(); } sheet.update(session.tick, false); break;
      case 'rested': voice.cut(); pedalNow(); break;
      case 'ended': voice.finish(); stopClock(); showState(); if (!lesson && session.settings.mode !== 'watch' && keeper.total) resultsPanel(); break;
    }
  }
  /** Starting in the middle of a held pedal: the piano has to hold it too. */
  function pedalNow() {
    if (!session.playing || session.settings.mode !== 'watch' || session.restLeft) return;
    if (!session.halfPedal && session.pedalAt()) voice.pedal(true, performance.now());
    for (const [foot, value] of session.feetAt()) if (value) voice.foot(foot, value, performance.now());
  }
  const performing = () => session.settings.mode === 'perform';
  function showLive(v: string) {
    if (session.settings.mode !== 'flow') { live.textContent = keeper.streak >= 5 ? `${keeper.streak} in a row` : ''; live.className = 'live'; return; }
    live.textContent = v === 'good' ? (keeper.streak >= 5 ? `${keeper.streak} in a row` : 'Good') : v === 'early' ? 'Early' : v === 'late' ? 'Late' : 'Missed';
    live.className = 'live ' + v;
  }

  // ---- keys from piano, microphone or touch
  let slipped = false, struck = -1;
  const take = (p: number, v: number, at: number, touch = false) => {
    if (touch) { sound.unlock(); voice.play(p, v, performance.now(), 0); }
    slipped = false; struck = p;
    const n = session.noteOn(p, v, at);
    // Trills and extra notes are part of performing, so there only a real slip turns red.
    const judged = performing() ? slipped : session.playing && session.settings.mode !== 'watch' && !session.countingIn && !session.restLeft;
    fall.held.set(p, n ? (n.hand as 'R' | 'L') : judged && !chordAlready(p) ? (mic.state === 'on' && !midi.names.length && !touch ? 'free' : 'wrong') : 'free');
  };
  const chordAlready = (p: number) => { const h = fall.held.get(p); return h === 'R' || h === 'L'; };
  const release = (p: number) => { fall.held.delete(p); };
  input.to = { on: (p, v, t) => take(p, v, t), off: p => release(p), pedal: down => { fall.foot = { down, at: performance.now() }; } };

  // Touch: keys play, one finger on the notes scrubs, two zoom and slide, a tap on a still note edits it.
  interface Touch { /** Began on the keys, so it plays. */ keys: boolean; key: number | null; x: number; y: number; moved: boolean; /** Was part of a two-finger move, so it does nothing more until it is lifted. */ spent: boolean; sec: number; startY: number; at: number; played: boolean }
  const touches = new Map<number, Touch>();
  const c = fall.canvas;
  let two: { a: Touch; b: Touch; dx: number; dy: number; mx: number; my: number; zoom: number; zoomX: number; way: '' | 'x' | 'y' } | null = null;
  const free = () => [...touches.values()].filter(t => !t.keys && !t.spent);
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId);
    const r = c.getBoundingClientRect(), k = fall.keyAt(e.clientX - r.left, e.clientY - r.top);
    touches.set(e.pointerId, { keys: k !== null, key: k, x: e.clientX, y: e.clientY, startY: e.clientY, moved: false, spent: false, sec: session.sec, at: performance.now(), played: session.playing });
    if (k !== null) { take(k, 80, performance.now(), true); return; }
    fall.touched = true;
    const [a, b] = free();
    if (!b || two) return;
    // The first finger may have begun to scrub before the second one landed.
    if (a.moved && performance.now() - a.at < 400) { session.seek(session.tempo.toTick(a.sec)); if (a.played && !session.playing) start(); }
    a.moved = b.moved = true;
    two = { a, b, dx: Math.abs(a.x - b.x), dy: Math.abs(a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: settings.zoom, zoomX: fall.zoomX, way: '' };
  });
  /** What the spread of two fingers says, with a little slack so that a plain slide does not zoom. */
  const spread = (was: number, is: number) => { const d = is - was, slack = 16; return Math.abs(d) < slack ? 1 : (Math.max(was, 60) + d - Math.sign(d) * slack) / Math.max(was, 60); };
  c.addEventListener('pointermove', e => {
    const t = touches.get(e.pointerId); if (!t || t.spent) return;
    const r = c.getBoundingClientRect();
    if (t.keys) { const k = fall.keyAt(e.clientX - r.left, e.clientY - r.top); if (k !== t.key) { if (t.key !== null) { release(t.key); voice.off(t.key); } t.key = k; if (k !== null) take(k, 80, performance.now(), true); } return; }
    t.x = e.clientX; t.y = e.clientY;
    if (two) {
      if (t !== two.a && t !== two.b) return;
      const { a, b } = two, dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y), mx = (a.x + b.x) / 2;
      if (!two.way) {
        const side = Math.max(Math.abs(dx - two.dx), Math.abs(mx - two.mx)), tall = Math.max(Math.abs(dy - two.dy), Math.abs((a.y + b.y) / 2 - two.my));
        if (Math.max(side, tall) < 12) return;
        two.way = side >= tall ? 'x' : 'y'; two.mx = mx;
      }
      if (two.way === 'x') { fall.sideways(two.zoomX * spread(two.dx, dx), mx - r.left, mx - two.mx); two.mx = mx; }
      else { settings.zoom = Math.max(0.4, Math.min(3, two.zoom * spread(two.dy, dy))); refreshOpts(); }
      return;
    }
    const dy = e.clientY - t.startY;
    // A moment's grace, in case a second finger is on its way.
    if (!t.moved && (Math.abs(dy) <= 7 || (performance.now() - t.at < 90 && Math.abs(dy) < 40))) return;
    if (!t.moved && session.playing) stop();
    t.moved = true; away = false; session.seek(session.tempo.toTick(Math.max(0, t.sec + dy / fall.pps)));
  });
  const up = (e: PointerEvent) => {
    const t = touches.get(e.pointerId); if (!t) return; touches.delete(e.pointerId);
    fall.touched = [...touches.values()].some(x => !x.keys);
    if (t.keys) { if (t.key !== null) { release(t.key); voice.off(t.key); } return; }
    if (two && (t === two.a || t === two.b)) { two.a.spent = two.b.spent = true; two = null; keepSettings(); return; }
    if (t.moved || t.spent) return;
    const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, edge = fall.edgeAt(x, y);
    if (edge !== null) { fall.slideToKey(edge); return; }
    if (session.playing) { stop(); return; }
    const n = fall.noteAt(x, y);
    if (n) quickEdit(n); else toggle();
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  sheet.onBar = b => { seek(session.bars[b].start); };

  // ---- actions
  function toggle() { sound.unlock(); if (session.playing) stop(); else start(); }
  function start() {
    if (session.settings.mode !== 'watch' && !midi.names.length && mic.state !== 'on' && !toldConnect) { toldConnect = true; toast('Play on the keys below, or connect your piano at the top.', 4500); }
    if (session.tick >= song.endTick - 1 && !session.settings.loop) newRun();
    if (away && session.settings.loop) session.seek(session.settings.loop.from);
    away = false;
    session.play(performance.now()); pedalNow(); startedAt = performance.now(); native('awake', { on: true }); showState();
  }
  let toldConnect = false, toldPerform = false;
  function stopClock() { if (startedAt) { const ms = performance.now() - startedAt; playedMs += ms; addPractice(ms); startedAt = 0; } native('awake', { on: false }); save(); }
  function stop() { session.pause(); voice.quiet(); fall.sounding.clear(); stopClock(); showState(); }
  function seek(t: number) { away = false; voice.quiet(); fall.sounding.clear(); session.seek(t); if (!session.settings.loop && t === 0) newRun(); }
  function newRun() { keeper = new ScoreKeeper(session.bars, prog.bars); fall.clearMarks(); sheet.clearMarks(); live.textContent = ''; }
  function set(p: Parameters<PracticeSession['update']>[0]) { session.update(p); showState(); mapDirty = true; save(); }
  function setMode(m: Mode) {
    newRun(); voice.quiet(); set({ mode: m }); pedalNow();
    if (m === 'perform' && !toldPerform) { toldPerform = true; toast(mic.state === 'on' && !midi.names.length ? 'Play at your own speed and the notes follow you. By sound this works best with clear, calm pieces.' : 'Play at your own speed and the notes follow you. Only the right notes count.', 5000); }
  }
  function speed(v: number) { set({ speed: v }); }
  function stepSpeed(d: number) { const s = session.settings.speed; const next = d > 0 ? SPEEDS.find(x => x > s + 0.001) : [...SPEEDS].reverse().find(x => x < s - 0.001); if (next) speed(next); }
  function toggleLoop() {
    if (session.settings.loop) { session.update({ loop: null }); }
    else { const i = Math.max(0, session.bars.findIndex(b => b.end > session.tick + 1)); session.update({ loop: { from: session.bars[i].start, to: session.bars[Math.min(session.bars.length - 1, i + 3)].end } }); }
    newRun(); sheet.refreshLoop(); showState(); mapDirty = true;
  }
  /** Where the loop's ends can rest, for the step chosen. */
  let known: { song: Song; step: LoopStep; at: number[] } | null = null;
  const stops = () => (known?.song === song && known.step === settings.loopStep ? known : (known = { song, step: settings.loopStep, at: loopStops(song, session.bars, settings.loopStep) })).at;
  /** Standing still at an end just moved, only to look at it: playing begins at the loop's start. */
  let away = false;
  function setLoop(l: Loop, side: 'from' | 'to' | null = null) {
    session.update({ loop: l }); newRun(); sheet.refreshLoop();
    if (side && !session.playing) lookAt(side);
    showState(); mapDirty = true;
  }
  function lookAt(side: 'from' | 'to') {
    const l = session.settings.loop; if (!l) return;
    session.seek(side === 'from' ? l.from : Math.max(l.from, session.tempo.toTick(Math.max(0, session.tempo.toSec(l.to) - 1.4 / Math.max(0.5, settings.zoom)))));
    away = side === 'to';
  }
  function marksPanel() {
    const i = Math.max(0, session.bars.findIndex(b => b.end > session.tick + 1)), few = { from: session.bars[i].start, to: session.bars[Math.min(session.bars.length - 1, i + 3)].end };
    const seekTo = (l: Loop, loop: boolean) => { if (lesson) endLesson(); voice.quiet(); fall.sounding.clear(); session.update({ loop: loop ? l : null }); seek(l.from); newRun(); sheet.refreshLoop(); showState(); mapDirty = true; };
    partsPanel(prog.parts, song, session.bars, { now: () => session.settings.loop ?? few, looping: () => !!session.settings.loop, go: l => seekTo(l, false), loop: l => seekTo(l, true), changed: () => { save(); if (copied) carryParts(open.id, 'my-' + open.id); mapDirty = true; } });
  }
  function practise(s: Suggestion) {
    const mode: Mode = s.reason === 'timing' ? 'flow' : 'wait';
    session.update({ loop: { from: session.bars[s.fromBar].start, to: session.bars[s.toBar].end }, hands: s.hands, speed: s.speed, mode, ramp: true, rampTo: Math.max(1, session.settings.rampTo) });
    session.seek(session.bars[s.fromBar].start); newRun(); sheet.refreshLoop(); showState(); mapDirty = true; start();
  }
  const save = () => { prog.lastTick = session.tick; prog.practised += playedMs; playedMs = 0; const { mode, hands, speed, playOther, playMine, playBacking, metronome, countInBeats, loopRest, ramp, rampTo } = session.settings; prog.settings = { mode, hands, speed, playOther, playMine, playBacking, metronome, countInBeats, loopRest, ramp, rampTo }; saveProgress(open.id, prog); };

  /** When performing, the speed shown is the player's own. */
  function showSpeed() {
    const mine = performing();
    speedOut.textContent = `${Math.round((mine ? session.pace : session.settings.speed) * 100)}%`;
    if (speedGrp.classList.contains('mine') === mine) return;
    speedGrp.classList.toggle('mine', mine); speedOut.setAttribute('aria-label', mine ? 'Your speed' : 'Speed, tap for 100%');
    for (const b of [slower, speedOut, faster, metBtn]) b.toggleAttribute('disabled', mine);
  }
  function showState() {
    const s = session.settings;
    playBtn.replaceChildren(icon(session.playing ? 'pause' : 'play', 28)); playBtn.setAttribute('aria-label', session.playing ? 'Pause' : 'Play');
    showSpeed();
    handSeg.set(s.hands); modeSeg.set(s.mode);
    loopBtn.setAttribute('aria-pressed', String(!!s.loop)); metBtn.setAttribute('aria-pressed', String(s.metronome));
    placeGrips(); loops.show(lesson ? null : s.loop, session.bars, s.loopRest);
  }
  function applyView() { stage.dataset.view = settings.view; viewSeg.set(settings.view); viewBtn.replaceChildren(VIEW[settings.view]); viewBtn.setAttribute('aria-label', `View: ${VIEW[settings.view]}. Tap to change.`);
    const low = shape() === 'short'; sheet.scale = settings.view === 'both' ? (low ? Math.max(0.6, Math.min(0.92, (stage.clientHeight * 0.5) / (showPedal() && song.pedals.length ? 250 : 212))) : 0.92) : low ? 0.95 : shape() === 'narrow' ? 0.95 : 1.12; requestAnimationFrame(() => { fall.resize(); sheet.layout(true); sheet.update(session.tick, false); }); }
  function refreshOpts() { fall.opts = fallOpts(); fall.pal = palette(); fall.layout(); }
  function look() { refreshOpts(); sheet.ink = palette().ink; sheet.fingers = settings.fingers; sheet.pedal = showPedal(); sheet.layout(true); mapDirty = true; }

  function load(s: Song) {
    const { settings: st } = session, tick = session.tick;
    unwire(); known = null; song = s; open.song = s; keys = songKeys(s);
    session = new PracticeSession(s, { ...st, loop: st.loop && st.loop.to <= s.endTick ? st.loop : null }); unwire = wire();
    keeper = new ScoreKeeper(session.bars, prog.bars);
    fall.setSong(s, session); sheet.setSong(s, session); session.seek(tick); look(); showState();
  }

  // ---- timeline drawing and dragging
  let mapDirty = true;
  function drawMap() {
    const r = map.getBoundingClientRect(), d = Math.min(2, devicePixelRatio); if (!r.width) return;
    if (map.width !== Math.round(r.width * d) || map.height !== Math.round(r.height * d)) { map.width = Math.round(r.width * d); map.height = Math.round(r.height * d); }
    const g = map.getContext('2d')!, pal = palette(); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, r.height);
    const W = r.width, H = r.height, end = session.endSecond || 1, X = (t: number) => (session.tempo.toSec(t) / end) * W;
    let lo = 127, hi = 0; for (const n of song.notes) if (n.hand) { lo = Math.min(lo, n.pitch); hi = Math.max(hi, n.pitch); }
    // Bars that need work show as a warm floor under the notes.
    session.bars.forEach(b => { const st = prog.bars[b.index]; const t = Math.max(trouble(st?.L) ?? -1, trouble(st?.R) ?? -1); if (t < 0) return; g.fillStyle = t < 0.12 ? pal.L : t < 0.35 ? pal.good : pal.wrong; g.globalAlpha = 0.8; g.fillRect(X(b.start) + 0.5, H - 4, Math.max(1, X(b.end) - X(b.start) - 1), 4); g.globalAlpha = 1; });
    for (const n of song.notes) if (n.hand) { g.fillStyle = n.hand === 'R' ? pal.R : pal.L; g.fillRect(X(n.start), 3 + (1 - (n.pitch - lo) / Math.max(1, hi - lo)) * (H - 13), Math.max(1.4, X(n.start + n.dur) - X(n.start) - 0.5), 2.2); }
    const l = session.settings.loop; if (l) { g.fillStyle = pal.ground; g.globalAlpha = 0.66; g.fillRect(0, 0, X(l.from), H); g.fillRect(X(l.to), 0, W, H); g.globalAlpha = 1; }
    // Bookmarks are little flags.
    for (const p of prog.parts) { const r = partRange(p, song); if (!r) continue; const x = Math.max(1, X(r.from)); g.fillStyle = pal.good; g.fillRect(x - 1, 0, 1.5, H); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 11, 5); g.lineTo(x, 10); g.fill(); }
    mapDirty = false;
  }
  const mapX = (t: number) => (session.tempo.toSec(t) / (session.endSecond || 1)) * map.clientWidth;
  function placeGrips() { const l = session.settings.loop; hA.hidden = hB.hidden = !l; if (l) { hA.style.transform = `translateX(${mapX(l.from)}px)`; hB.style.transform = `translateX(${mapX(l.to)}px)`; } }
  const tickAtX = (x: number) => { const r = map.getBoundingClientRect(); return session.tempo.toTick(Math.max(0, Math.min(1, (x - r.left) / r.width)) * session.endSecond); };
  let dragging = false;
  map.addEventListener('pointerdown', e => { map.setPointerCapture(e.pointerId); dragging = true; seek(tickAtX(e.clientX)); });
  map.addEventListener('pointermove', e => { if (dragging) session.seek(tickAtX(e.clientX)); });
  map.addEventListener('pointerup', () => { dragging = false; });
  for (const [g, side] of [[hA, 'from'], [hB, 'to']] as const) {
    g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); g.classList.add('drag'); });
    g.addEventListener('pointermove', e => {
      if (!g.classList.contains('drag')) return;
      const l = session.settings.loop!, t = tickAtX(e.clientX);
      // Handles rest where the buttons would put them.
      const near = stops().reduce((m, x) => (Math.abs(x - t) < Math.abs(m - t) ? x : m), 0);
      const n = { ...l, [side]: near }; if (n.to - n.from < 2 || (n.from === l.from && n.to === l.to)) return;
      session.update({ loop: n }); placeGrips(); loops.show(n, session.bars, session.settings.loopRest); mapDirty = true; sheet.refreshLoop();
    });
    const done = () => { if (g.classList.contains('drag')) { g.classList.remove('drag'); newRun(); } };
    g.addEventListener('pointerup', done); g.addEventListener('pointercancel', done);
    g.addEventListener('keydown', e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, l = session.settings.loop, n = d && l && nudgeLoop(l, side, d, stops()); if (n) setLoop(n, side); });
  }

  // ---- panels
  function quickEdit(n: Note) {
    fall.selected = n.id;
    const redo = () => { autoFinger(song); autoPedal(song); session.pedalsChanged(); fall.setSong(song, session); look(); persist(); };
    const hand = segmented('Hand', [['L', 'Left hand'], ['R', 'Right hand']], n.hand as 'L' | 'R', v => { n.hand = v; if (n.fingerSource !== 'user') { n.finger = 0; n.fingerSource = 'auto'; } redo(); });
    const fingers = segmented('Finger', [['0', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], n.fingerSource === 'auto' ? '0' : String(n.finger), v => { n.finger = Number(v); n.fingerSource = n.finger ? 'user' : 'auto'; redo(); });
    sheetPanel('This note', [h('p', 'Hand'), hand, h('p', 'Finger'), fingers, h('button.ghost.wide', { onclick: () => { document.querySelector('.scrim')?.remove(); goEdit({ id: open.id, song }, n.start); } }, icon('edit', 19), 'Open the full editor')], () => { fall.selected = null; });
  }
  let copied = false;
  function persist() { if (!open.id.startsWith('my-')) { copied = true; save(); carryParts(open.id, 'my-' + open.id); } void putSong({ id: open.id.startsWith('my-') ? open.id : 'my-' + open.id, title: song.title, composer: song.composer, data: writeMidi(song), added: Date.now(), seconds: session.endSecond, hasFingers: true }); }

  function resultsPanel() {
    const s = session.settings, own = performing() ? speedCurve(session.trace, session.bars.map(b => ({ from: session.tempo.toSec(b.start), to: session.tempo.toSec(b.end) }))) : [];
    const known = own.filter(v => v !== null).sort((a, b) => a - b), usual = known.length ? known[known.length >> 1] : s.speed, curve = curveView(own);
    const sum = keeper.summary({ speed: performing() ? usual : s.speed, hands: s.hands, mode: s.mode, at: Date.now() });
    prog.runs.push(sum); save();
    const tips = suggest(prog.bars, session.bars, Math.min(1.5, sum.speed));
    const before = prog.runs.slice(0, -1).filter(r => r.hands === sum.hands && r.mode === sum.mode), best = Math.max(0, ...before.map(r => r.accuracy));
    const pct = Math.round(sum.accuracy * 100);
    const why = { missed: 'missed notes', slips: 'wrong keys first', timing: 'timing' };
    const hands = { L: 'left hand', R: 'right hand', both: 'both hands' };
    const close = sheetPanel(sum.stars === 3 ? 'Beautiful' : sum.stars === 2 ? 'Nicely played' : sum.stars === 1 ? 'Getting there' : 'A first pass', [
      h('div.score', h('div.bigstars', ...[1, 2, 3].map(i => { const x = icon('star', 44); if (i > sum.stars) x.classList.add('off'); return x; })), h('b', `${pct}%`), h('span', best && pct > Math.round(best * 100) ? `Your best so far, up from ${Math.round(best * 100)}%` : `${sum.hit} of ${sum.total} notes`)),
      h('dl.facts', ...([['Longest streak', String(sum.bestStreak)], s.mode === 'flow' ? ['Early / late', `${sum.early} / ${sum.late}`] : ['Wrong keys', String(sum.wrong)], s.mode === 'flow' ? ['Average offset', `${Math.round(sum.meanOffMs)} ms`] : [performing() ? 'Your usual speed' : 'Speed', `${Math.round(sum.speed * 100)}%`]] as [string, string][]).flatMap(([a, b]) => [h('dt', a), h('dd', b)])),
      ...(curve ? [curve] : []),
      tips.length ? h('h3', 'Work on these bars') : h('p', performing() ? 'No weak spots left in the notes.' : 'No weak spots left at this speed. Try it a little faster.'),
      ...tips.map(t => h('button.tip', { onclick: () => { close(); practise(t); } }, h('span', h('b', t.fromBar === t.toBar ? `Bar ${t.fromBar + 1}` : `Bars ${t.fromBar + 1} to ${t.toBar + 1}`), h('small', `${why[t.reason]}, ${hands[t.hands]}`)), h('em', `Loop at ${Math.round(t.speed * 100)}%`))),
      h('div.two', h('button.ghost', { onclick: () => { close(); seek(0); } }, 'Close'), h('button.primary', { onclick: () => { close(); seek(0); newRun(); start(); } }, 'Play again')),
    ]);
  }

  function lessonPanel() {
    const plan = planSong(song, session.bars);
    if (prog.lessonStep >= plan.steps.length) prog.lessonStep = 0;
    const close = sheetPanel('Guided practice', [h('p', 'Learn this piece a phrase at a time: watch, each hand, both hands, then in time.'),
      h('button.primary.wide', { onclick: () => { close(); startLesson(prog.lessonStep); } }, prog.lessonStep ? `Carry on at step ${prog.lessonStep + 1}` : 'Start'),
      h('ol.steps', ...plan.steps.map((s, i) => h('li', { class: i < prog.lessonStep ? 'done' : i === prog.lessonStep ? 'here' : '' }, h('button', { onclick: () => { close(); startLesson(i); } }, i < prog.lessonStep ? icon('check', 18) : h('span.n', String(i + 1)), s.title))))]);
  }
  function startLesson(i: number) {
    lesson?.stop(); stop();
    const plan = planSong(song, session.bars);
    const run = (lesson = new LessonRunner(session, plan, e => {
      if (e.type === 'step') { prog.lessonStep = e.index; newRun(); sheet.refreshLoop(); showState(); mapDirty = true; bar(`${e.index + 1} of ${plan.steps.length}`, e.step.title, e.step.goal ? `Goal ${Math.round(e.step.goal.accuracy * 100)}%` : 'Just watch'); save(); }
      else if (e.type === 'passed') { stop(); const next = e.index + 1; toast(plan.steps[e.index].goal ? `${Math.round(e.accuracy * 100)}%, passed` : 'Now you', 1500); setTimeout(() => { if (lesson !== run) return; run.go(next); if (next < plan.steps.length) start(); }, 900); }
      else if (e.type === 'again') toast(`${Math.round(e.accuracy * 100)}%. Once more.`, 1800);
      else { endLesson(); toast('You finished the whole plan.'); }
    }));
    run.start(i); start();
  }
  function bar(n: string, t: string, goal: string) {
    lessonBar.hidden = false;
    lessonBar.replaceChildren(h('span.n', n), h('strong', t), h('span.goal', goal), h('button.ghost', { onclick: () => { stop(); lesson!.go(lesson!.index + 1); if (lesson) start(); } }, 'Skip'), h('button.ib', { 'aria-label': 'Leave guided practice', onclick: () => { stop(); endLesson(); } }, icon('close', 20)));
  }
  function endLesson() { lesson?.stop(); lesson = null; lessonBar.hidden = true; session.update({ loop: null }); sheet.refreshLoop(); showState(); mapDirty = true; }

  const pedalNote = () => song.pedalSource === 'auto' ? 'This song came without pedal marks, so these are a suggestion. Trust your ear over them.' : song.pedals.length ? 'These pedal marks are the song\'s own.' : song.pedalSource === 'user' ? 'You took the pedal marks out of this song.' : 'No pedal here: this piece sounds clearer without it.';
  function settingsPanel() {
    const s = session.settings;
    const choice = <T extends string>(name: string, opts: [T, string][], v: T, f: (v: T) => void) => h('div.row.col', h('span', name), segmented(name, opts, v, f));
    const slide = (name: string, min: number, max: number, step: number, v: number, f: (v: number) => void, fmt: (v: number) => string) => { const o = h('output', fmt(v)), i = h('input', { type: 'range', min, max, step, value: v, 'aria-label': name }); i.addEventListener('input', () => { o.textContent = fmt(Number(i.value)); f(Number(i.value)); }); return h('label.row', h('span', name), i, o); };
    const keep = () => { keepSettings(); look(); };
    const roles: [PartRole, string][] = [['R', 'Right hand'], ['L', 'Left hand'], ['split', 'Split by itself'], ['backing', 'Backing'], ['off', 'Silent']];
    const parts = song.parts.map(p => { const sel = h('select', { 'aria-label': `Role of ${p.name || 'track ' + (p.index + 1)}` }, ...roles.map(([v, t]) => { const o = h('option', { value: v }, t); o.selected = v === p.role; return o; })); sel.addEventListener('change', () => { const r = song.parts.map(x => x.role); r[p.index] = sel.value as PartRole; assignParts(song, r); if (sel.value === 'off') song.notes = song.notes.filter(n => n.part !== p.index); autoFinger(song); autoPedal(song); load(song); persist(); }); return h('label.row', h('span', p.name || `Track ${p.track + 1}`, h('small', `${p.noteCount} notes`)), sel); });
    sheetPanel('Settings', [
      h('h3', 'Falling notes'),
      choice('Note names', [['off', 'Off'], ['letters', 'C D E'], ['octaves', 'C4 D4'], ['solfege', 'Do Re Mi']], settings.labels, v => { settings.labels = v; keep(); }),
      choice('Pedal hints', [['off', 'Off'], ['file', 'From file'], ['auto', 'All']], settings.pedal, v => { settings.pedal = v; session.update({ suggestedPedal: v === 'auto' }); keep(); if (v === 'file' && song.pedalSource === 'auto') toast('This song has no pedal marks of its own.'); }),
      h('p.note', pedalNote()),
      toggleRow('Chord names', settings.chords, v => { settings.chords = v; keep(); }),
      h('h3', 'Keyboard at the bottom'),
      toggleRow('Key names', settings.keyLabels, v => { settings.keyLabels = v; keep(); }),
      choice('Finger hints', [['off', 'Off'], ['file', 'From file'], ['auto', 'All']], settings.fingers, v => { settings.fingers = v; keep(); if (v === 'file' && !song.notes.some(n => n.fingerSource === 'file' || n.fingerSource === 'user')) toast('This file has no fingerings of its own.'); }),
      h('p.note', 'Pinch sideways on the notes to zoom the keys, and slide two fingers to move left and right.'),
      choice('Keys', [['fit', 'Fit the song'], ['full', 'All 88']], settings.range, v => { settings.range = v; keep(); }),
      choice('Look', [['auto', 'Automatic'], ['ivory', 'Ivory'], ['ebony', 'Ebony']], settings.theme, v => { settings.theme = v; keepSettings(); themeChanged(); }),
      h('h3', 'Practice'),
      choice('Count-in', [['0', 'None'], ['4', '4 beats'], ['8', '8 beats']], String(s.countInBeats) as '0' | '4' | '8', v => set({ countInBeats: Number(v) })),
      restChoice(s.loopRest, v => set({ loopRest: v })),
      toggleRow('Speed up after each clean loop', s.ramp, v => set({ ramp: v, rampTo: 1 }), '5% at a time, up to full speed'),
      slide('How exact "In time" must be', 90, 300, 10, settings.windowMs, v => { settings.windowMs = v; keepSettings(); session.update({ windowMs: v }); }, v => `${v} ms`),
      slide('Transpose', -6, 6, 1, shift, v => { const d = v - shift; shift = v; if (d) load(transpose(song, d)); }, v => (v > 0 ? '+' : '') + v),
      h('h3', 'Sound'),
      midi.playable ? soundChoice() : h('i'),
      slide('Volume', 0, 1, 0.05, settings.volume, v => { settings.volume = v; keepSettings(); sound.setVolume(v); }, v => `${Math.round(v * 100)}%`),
      toggleRow('App plays the other hand', s.playOther, v => { toldEcho = true; set({ playOther: v }); }),
      toggleRow('App also plays my notes', s.playMine, v => set({ playMine: v }), midi.playable ? `Only when songs play on this ${DEVICE}` : ''),
      song.notes.some(n => !n.hand) ? toggleRow('Backing instruments', s.playBacking, v => set({ playBacking: v })) : h('i'),
      h('h3', 'This song'), ...parts,
      h('button.ghost.wide', { onclick: async () => { const ok = await saveFile(`${song.title.replace(/[^\p{L}\p{N} _-]+/gu, '')}.mid`, writeMidi(song)); if (!ok) toast('Saving a file is not possible here.'); } }, icon('save', 19), 'Save as MIDI, with hands and fingers'),
      h('p.credits', 'Piano sound: Salamander Grand Piano by Alexander Holm, CC BY 3.0. Sheet music drawn with VexFlow (MIT) and the Bravura font (OFL). The songs included are in the public domain.'), credits ?? h('i'),
    ]);
  }

  // ---- frame loop
  let raf = 0, alive = true, resting = false, lastChord = 0, lastSpeed = 0;
  const frame = () => {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    session.advance(now);
    const left = session.restLeft; if (left || resting) { resting = left > 0; live.className = 'live'; live.textContent = left ? `Again in ${Math.ceil(left)}` : ''; }
    if (performing() && now - lastSpeed > 300) { lastSpeed = now; showSpeed(); }
    if (mic.state === 'on') hearing.expect(session.playing && session.settings.mode !== 'watch' ? session.expectedSoon(session.settings.mode === 'wait' || performing() ? 0 : 0.1 + settings.windowMs / 1000).map(n => n.pitch) : []);
    if (settings.view !== 'sheet') {
      if (settings.chords && now - lastChord > 90) { lastChord = now; const t = session.tick + 1, k = keyAt(keys, t); fall.chord = chordName(song.notes.filter(n => n.hand && n.start <= t && n.start + n.dur > t).map(n => n.pitch), k.fifths, k.minor); } else if (!settings.chords) fall.chord = '';
      fall.draw(now);
      if (showAllBtn.hidden !== (fall.zoomX === 1)) showAllBtn.hidden = !showAllBtn.hidden;
    }
    if (settings.view !== 'fall') { sheet.update(session.tick, session.playing); const t = session.tick; sheet.light(session.waiting ? session.expected().map(n => n.id) : song.notes.filter(n => n.hand && n.start <= t + 2 && n.start + n.dur > t + 2).map(n => n.id)); }
    pos.style.transform = `translateX(${mapX(session.tick)}px)`;
    if (mapDirty) drawMap();
  };
  const onKey = (e: KeyboardEvent) => { if ((e.target as Element).closest('input,select,.panel,.grip')) return; if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowLeft') seek(session.bars[Math.max(0, session.bars.findIndex(b => b.end > session.tick) - 1)]?.start ?? 0); };
  addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => { fall.resize(); sheet.layout(); mapDirty = true; placeGrips(); });
  const offs = [onDevices(showDev), onTheme(look), onShape(() => { arrange(); applyView(); })];
  // Coming back to a piece that ran on alone helps nobody.
  const hide = () => { if (document.hidden && session.playing) stop(); };
  document.addEventListener('visibilitychange', hide);

  fall.setSong(song, session); sheet.setSong(song, session); look();
  if (prog.lastTick > 0 && prog.lastTick < song.endTick * 0.97) session.seek(prog.lastTick);
  sound.setVolume(settings.volume);
  showDev(); showState();
  requestAnimationFrame(() => { applyView(); ro.observe(stage); ro.observe(map); frame(); if (open.play) { open.play = false; session.seek(0); start(); } });
  return { el, leave() { stop(); alive = false; cancelAnimationFrame(raf); lesson?.stop(); unwire(); ro.disconnect(); offs.forEach(f => f()); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', hide); input.to = null; } };
}
