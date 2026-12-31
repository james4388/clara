import { LessonRunner, PracticeSession, ScoreKeeper, Take, around, autoFinger, assignParts, autoPedal, chordName, diagnose, drill, keyAt, loopHere, loopStops, nudgeLoop, planSong, songKeys, speedCurve, trouble, transpose, writeMidi } from '../../engine/src/index.ts';
import type { Diagnosis, DrillStep, HandChoice, Lesson, Loop, LoopStep, Mode, Note, PartRole, PracticeEvent, PracticeSettings, Song, Spot, Whole } from '../../engine/src/index.ts';
import { hearing, input, keepSettings, mic, midi, nameKey, onDevices, onTheme, palette, probe, settings, sound, themeChanged, voice } from './app.ts';
import { curveView } from './curve.ts';
import { h, icon, onShape, segmented, shape, sheetPanel, toast, toggleRow } from './dom.ts';
import type { View } from './dom.ts';
import { FallView } from './fall.ts';
import type { FallOptions } from './fall.ts';
import { SheetView } from './sheet.ts';
import { connectPanel, estimate, forgetLevel, levelChoice, levelOf, loadStored, nameField, newSongId, soundChoice } from './library.ts';
import type { OpenSong } from './library.ts';
import { loopBar, partRange, partsPanel, restChoice } from './loopbar.ts';
import { atSpeed, canEase, versionsPanel } from './easier.ts';
import { DEVICE, native, saveFile } from './platform.ts';
import { reviewPanel } from './review.ts';
import { source } from './stage.ts';
import type { StoredSong } from './store.ts';
import { addPractice, allEasier, carryParts, allTakes, dropSong, homes, isRecording, listSongs, loadProgress, putSong, putTake, saveProgress, versionEdited, versionOf } from './store.ts';
import { takesPanel, takesText } from './takelist.ts';
import { Takes } from './takes.ts';
import { bars as barName, drillTitle, firstPraise, heardBy, spotText, spotTitle, wholeText } from './words.ts';

const SPEEDS = [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

export function playerView(open: OpenSong, goBack: () => void, goEdit: (s: OpenSong, tick: number) => void, goTo: (s: OpenSong) => void, credits?: HTMLElement): View {
  let song = open.song;
  const prog = loadProgress(open.id);
  let session = new PracticeSession(song, { mode: 'watch', windowMs: settings.windowMs, ...prog.settings, suggestedPedal: settings.pedal === 'auto', loop: null }); probe.session = () => session;
  let keeper = new ScoreKeeper(session.bars, prog.bars);
  /** What was played since the last fresh start, for the coach. */
  let log = new Take(session, source());
  let byTouch = false;
  /** What is played in Perform, for keeping. */
  const takes = new Takes(() => ({ of: isRecording({ id: open.id, composer: song.composer }) ? '' : copied ? 'my-' + open.id : open.id, title: song.title, hands: session.settings.hands, shift, pedal: midi.names.length > 0 && midi.hasPedal }), (s, i) => { putTake(s, i); void findTakes(); }, newSongId);
  let keys = songKeys(song);
  let lesson: LessonRunner | null = null;
  let shift = open.shift ?? 0;

  const showPedal = () => settings.pedal === 'auto' || (settings.pedal === 'file' && song.pedalSource !== 'auto');
  /** During practice: the notes are hidden, or those that fall together are tied. */
  let veil = false, ties = false;
  const fallOpts = (): FallOptions => ({ labels: settings.labels, keyLabels: settings.keyLabels, fingers: settings.fingers, pedal: showPedal(), range: settings.range, zoom: settings.zoom, fifths: t => nameKey(() => keyAt(keys, t)), blind: veil, anchors: ties });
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
  // The level says how hard this is, and leads to easier versions of the same song.
  estimate(open.id, song); const version = versionOf(open.id), levelName = () => `Level ${version?.level ?? Math.round(levelOf(open.id)?.level ?? 1)}`;
  const easeBtn = h('button.tog.ease', { type: 'button', hidden: !canEase(open.id, song.composer), 'aria-label': `${levelName()}${atSpeed(allEasier()[open.id])}. Easier versions`, title: 'Easier versions', onclick: () => ease() }, icon('steps', 20), h('span', levelName()));
  /** Another version opens at the same place, and moved by as many half steps. */
  function ease() { if (session.playing) stop(); void versionsPanel(version?.of ?? open.id, open.id, (id, s) => goTo({ id, song: shift ? transpose(s, shift) : s, shift, at: session.tick, back: open.back })); }
  const edit = () => { stop(); goEdit({ id: open.id, song }, session.tick); };
  const backBtn = h('button.ib', { 'aria-label': open.back ? `Back to ${open.back.song.title}` : 'Back to songs', 'data-back': true, onclick: () => goBack() }, icon('back'));
  const tools = [
    h('button.ib', { 'aria-label': 'Coach', title: 'Coach', onclick: () => coachPanel() }, icon('coach')),
    h('button.ib', { 'aria-label': 'Bookmarks', title: 'Bookmarks', onclick: () => marksPanel() }, icon('bookmark')),
    h('button.ib', { 'aria-label': 'Edit notes', title: 'Edit notes', onclick: edit }, icon('edit')),
    h('button.ib', { 'aria-label': 'Settings', onclick: () => settingsPanel() }, icon('gear'))];
  // The takes of this piece, once there are any.
  const takesBtn = h('button.ib.count', { type: 'button', hidden: true, onclick: () => { void takesList(); } }, icon('takes'), h('b'));
  let mine: StoredSong[] = [];
  async function findTakes() {
    const home = homes(), ids = [open.id, ...(copied ? ['my-' + open.id] : [])]; if (home[open.id]) return;
    mine = (await listSongs()).filter(s => ids.includes(home[s.id] ?? ''));
    takesBtn.hidden = !mine.length; takesBtn.lastChild!.textContent = String(mine.length); takesBtn.setAttribute('aria-label', `Your ${takesText(mine.length)}`); takesBtn.title = 'Your takes';
  }
  /** Opens a take, and Back leads here again. */
  const openTake = (s: StoredSong, how: Partial<OpenSong>) => goTo({ id: s.id, song: loadStored(s), back: { id: open.id, song: open.song, shift }, ...how });
  async function takesList() { if (session.playing) stop(); await findTakes(); if (!mine.length) return; const all = allTakes(); takesPanel(song.title, mine, id => all[id] ?? null, { listen: s => openTake(s, { play: true }), coach: s => openTake(s, { coach: true }), changed: () => void findTakes() }); }
  // On a phone lying down everything shares one row, so the view is one button and the rest sits behind "more".
  const NEXT = { fall: 'both', both: 'sheet', sheet: 'fall' } as const, VIEW = { fall: 'Notes', both: 'Both', sheet: 'Sheet' };
  const viewBtn = h('button.tog', { type: 'button', onclick: () => { settings.view = NEXT[settings.view]; keepSettings(); applyView(); } });
  const moreBtn = h('button.ib', { 'aria-label': 'More', onclick: () => {
    const row = (name: string, ic: string, f: () => void) => h('button.ghost.wide', { onclick: () => { close(); f(); } }, icon(ic, 19), name);
    const close = sheetPanel(song.title, [...(easeBtn.hidden ? [] : [row(`${levelName()}: easier versions`, 'steps', ease)]), ...(mine.length ? [row(`Your ${takesText(mine.length)}`, 'takes', () => { void takesList(); })] : []), row('Coach', 'coach', coachPanel), row('Bookmarks', 'bookmark', () => marksPanel()), row('Edit notes', 'edit', edit), row('Settings', 'gear', settingsPanel)]);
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
  const recBtn = h('button.tog.rec', { type: 'button', hidden: true, onclick: () => record() }, icon('record', 20), h('span.lg'));
  const restart = h('button.ib.restart', { 'aria-label': 'Back to start', onclick: () => { seek(session.settings.loop?.from ?? 0); } }, icon('restart'));
  const speedGrp = h('div.grp.sp', h('button.ib', { 'aria-label': 'Slower', onclick: () => stepSpeed(-1) }, icon('minus', 20)), speedOut, h('button.ib', { 'aria-label': 'Faster', onclick: () => stepSpeed(1) }, icon('plus', 20)));
  const [slower, , faster] = speedGrp.children;
  const transport = h('footer.transport');
  function arrange() {
    const s = shape(), go = h('div.grp', restart, playBtn), extra = h('div.grp', loopBtn, metBtn, recBtn);
    if (s === 'short') { top.replaceChildren(backBtn, restart, playBtn, modeSeg, handSeg, speedGrp, viewBtn, loopBtn, metBtn, recBtn, devBtn, moreBtn); transport.replaceChildren(); }
    else if (s === 'narrow') { top.replaceChildren(backBtn, title, devBtn, ...tools); extra.append(easeBtn, takesBtn); transport.replaceChildren(go, modeSeg, handSeg, speedGrp, viewSeg, extra); }
    else { top.replaceChildren(backBtn, title, easeBtn, viewSeg, devBtn, takesBtn, ...tools); transport.replaceChildren(go, modeSeg, handSeg, speedGrp, extra); }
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
      case 'seek': if (!e.looped) cutTake(); if (e.resting) voice.finish(); else { voice.cut(); pedalNow(); } sheet.update(session.tick, false); break;
      case 'rested': voice.cut(); pedalNow(); break;
      case 'ended': takes.end(performance.now()); voice.finish(); stopClock(); showState(); if (!lesson && session.settings.mode !== 'watch' && keeper.total) resultsPanel(); break;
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
    if (touch) { byTouch = true; sound.unlock(); voice.play(p, v, performance.now(), 0); }
    slipped = false; struck = p; log.source = source(touch);
    const n = log.noteOn(p, v, at);
    if (performing() && session.playing && !session.restLeft && !lesson) takes.key(p, v, at, n, session.sec);
    // Trills and extra notes are part of performing, so there only a real slip turns red.
    const judged = performing() ? slipped : session.playing && session.settings.mode !== 'watch' && !session.countingIn && !session.restLeft;
    fall.held.set(p, n ? (n.hand as 'R' | 'L') : judged && !chordAlready(p) ? (mic.state === 'on' && !midi.names.length && !touch ? 'free' : 'wrong') : 'free');
  };
  const chordAlready = (p: number) => { const h = fall.held.get(p); return h === 'R' || h === 'L'; };
  const release = (p: number, at = performance.now()) => { log.noteOff(p, at); takes.up(p, at); fall.held.delete(p); };
  input.to = { on: (p, v, t) => take(p, v, t), off: (p, t) => release(p, t), pedal: (down, t) => { log.pedal(down, t); fall.foot = { down, at: performance.now() }; }, foot: (f, v, t) => takes.foot(f, v, t) };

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
  function stop() { session.pause(); takes.pause(performance.now()); voice.quiet(); fall.sounding.clear(); stopClock(); showState(); }
  function seek(t: number) { away = false; voice.quiet(); fall.sounding.clear(); session.seek(t); if (!session.settings.loop && t === 0) newRun(); }
  function newRun() { log.clear(); keeper = new ScoreKeeper(session.bars, prog.bars); fall.clearMarks(); sheet.clearMarks(); live.textContent = ''; }
  function set(p: Parameters<PracticeSession['update']>[0]) { if (p.hands && p.hands !== session.settings.hands) cutTake(); session.update(p); showState(); mapDirty = true; save(); }
  function setMode(m: Mode) {
    cutTake(); if (m !== 'perform') takes.on = false; newRun(); voice.quiet(); set({ mode: m }); pedalNow();
    if (m === 'perform' && !toldPerform) { toldPerform = true; toast(mic.state === 'on' && !midi.names.length ? 'Play at your own speed and the notes follow you. By sound this works best with clear, calm pieces.' : 'Play at your own speed and the notes follow you. Only the right notes count.', 5000); }
  }
  function speed(v: number) { set({ speed: v }); }
  function stepSpeed(d: number) { const s = session.settings.speed; const next = d > 0 ? SPEEDS.find(x => x > s + 0.001) : [...SPEEDS].reverse().find(x => x < s - 0.001); if (next) speed(next); }
  // ---- keeping what is performed
  let toldRecord = false;
  /** On: every time through the piece is kept. Tapped again: the one so far is kept, and that is it. */
  function record() {
    if (!takes.on) {
      const heard = session.playing && takes.count; if (!heard) takes.clear();
      takes.on = true;
      if (!session.playing) start(); else showState();
      if (heard) toast('Recording, with what you just played in it.', 3500);
      else if (!toldRecord) toast(isRecording({ id: open.id, composer: song.composer }) ? 'Recording. Every take is kept until you tap Record again.' : 'Recording. Every take is kept with this piece until you tap Record again.', 5000);
      toldRecord = true; return;
    }
    stop(); const s = takes.save(performance.now());
    if (s) { const name = takeCard(s, () => close()), close = sheetPanel('Your take is kept', [name.el], name.save); } else toast('Recording is off.');
    takes.cut(performance.now(), true); takes.on = false; showState();
  }
  /** The player goes elsewhere, so the next key begins a new take. */
  function cutTake() { const was = takes.cut(performance.now()); if (was) toast(was === 'kept' ? 'That take is kept.' : 'That was a false start, so it is not kept.', 2500); }
  /** A take just kept: its name, and what to do with it. */
  function takeCard(s: StoredSong, close: () => void): { el: HTMLElement; save(): void } {
    const name = nameField(s), to = (how: Partial<OpenSong>) => { name.save(); close(); openTake(s, how); };
    const el = h('section.take', h('p', allTakes()[s.id]?.of ? 'Kept with this piece as' : 'In your songs as'), name.el,
      h('div.two', h('button.ghost', { type: 'button', onclick: () => to({ play: true }) }, icon('play', 18), 'Listen'), h('button.ghost', { type: 'button', onclick: () => to({ coach: true }) }, icon('coach', 19), 'Ask the coach')),
      h('button.wide.quiet', { type: 'button', onclick: () => { name.drop(); void dropSong(s.id).then(findTakes); if (takes.stored === s) takes.clear(); el.replaceChildren(h('p', 'This take is gone.')); } }, 'Do not keep it'));
    return { el, save: () => name.save() };
  }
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
  const save = () => { prog.lastTick = session.tick; prog.practised += playedMs; playedMs = 0; if (lesson) { saveProgress(open.id, prog); return; } const { mode, hands, speed, playOther, playMine, playBacking, metronome, countInBeats, loopRest, ramp, rampTo } = session.settings; prog.settings = { mode, hands, speed, playOther, playMine, playBacking, metronome, countInBeats, loopRest, ramp, rampTo }; saveProgress(open.id, prog); };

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
    metBtn.hidden = performing() && !lesson; recBtn.hidden = !metBtn.hidden; recBtn.setAttribute('aria-pressed', String(takes.on)); recBtn.setAttribute('aria-label', takes.on ? 'Stop recording' : 'Record this piece'); recBtn.lastChild!.textContent = takes.on ? 'Recording' : 'Record';
    loopBtn.setAttribute('aria-pressed', String(!!s.loop)); metBtn.setAttribute('aria-pressed', String(s.metronome));
    placeGrips(); loops.show(lesson ? null : s.loop, session.bars, s.loopRest);
  }
  function applyView() { stage.dataset.view = settings.view; viewSeg.set(settings.view); viewBtn.replaceChildren(VIEW[settings.view]); viewBtn.setAttribute('aria-label', `View: ${VIEW[settings.view]}. Tap to change.`);
    const low = shape() === 'short'; sheet.scale = settings.view === 'both' ? (low ? Math.max(0.6, Math.min(0.92, (stage.clientHeight * 0.5) / (showPedal() && song.pedals.length ? 250 : 212))) : 0.92) : low ? 0.95 : shape() === 'narrow' ? 0.95 : 1.12; requestAnimationFrame(() => { fall.resize(); sheet.layout(true); sheet.update(session.tick, false); }); }
  function refreshOpts() { fall.opts = fallOpts(); fall.pal = palette(); fall.layout(); }
  function look() { refreshOpts(); sheet.ink = palette().ink; sheet.fingers = settings.fingers; sheet.pedal = showPedal(); sheet.layout(true); mapDirty = true; }

  function load(s: Song) {
    const { settings: st } = session, tick = session.tick;
    cutTake(); unwire(); log.stop(); known = null; song = s; open.song = s; keys = songKeys(s);
    session = new PracticeSession(s, { ...st, loop: st.loop && st.loop.to <= s.endTick ? st.loop : null }); log = new Take(session, source(byTouch)); unwire = wire();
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
  /** A song of their own is changed in place, one that came with Clara becomes a copy. */
  function persist() { const own = open.id.startsWith('my-'), id = own ? open.id : 'my-' + open.id; forgetLevel(id); versionEdited(id); if (!own) { copied = true; save(); carryParts(open.id, id); } void putSong({ id, title: song.title, composer: song.composer, data: writeMidi(song), added: Date.now(), seconds: session.endSecond, hasFingers: true }); }

  function resultsPanel() {
    const s = session.settings, own = performing() ? speedCurve(session.trace, session.bars.map(b => ({ from: session.tempo.toSec(b.start), to: session.tempo.toSec(b.end) }))) : [];
    const known = own.filter(v => v !== null).sort((a, b) => a - b), usual = known.length ? known[known.length >> 1] : s.speed, curve = curveView(own);
    const sum = keeper.summary({ speed: performing() ? usual : s.speed, hands: s.hands, mode: s.mode, at: Date.now() });
    prog.runs.push(sum); save();
    const d = listen(), good = firstPraise(d);
    const before = prog.runs.slice(0, -1).filter(r => r.hands === sum.hands && r.mode === sum.mode), best = Math.max(0, ...before.map(r => r.accuracy));
    const pct = Math.round(sum.accuracy * 100);
    // A good one can still be kept when nobody thought of recording it.
    const take = h('div.taken'); let name: { save(): void } | null = null;
    const card = (st: StoredSong | null) => { if (!st) return; const c = takeCard(st, () => close()); name = c; take.replaceChildren(c.el); };
    if (performing()) { if (takes.stored) card(takes.stored); else if (takes.done) take.append(h('button.ghost.wide', { type: 'button', onclick: () => card(takes.save(performance.now())) }, icon('record', 18), 'Keep this take')); }
    const close = sheetPanel(sum.stars === 3 ? 'Beautiful' : sum.stars === 2 ? 'Nicely played' : sum.stars === 1 ? 'Getting there' : 'A first pass', [
      h('div.score', h('div.bigstars', ...[1, 2, 3].map(i => { const x = icon('star', 44); if (i > sum.stars) x.classList.add('off'); return x; })), h('b', `${pct}%`), h('span', best && pct > Math.round(best * 100) ? `Your best so far, up from ${Math.round(best * 100)}%` : `${sum.hit} of ${sum.total} notes`)),
      h('dl.facts', ...([['Longest streak', String(sum.bestStreak)], s.mode === 'flow' ? ['Early / late', `${sum.early} / ${sum.late}`] : ['Wrong keys', String(sum.wrong)], s.mode === 'flow' ? ['Average offset', `${Math.round(sum.meanOffMs)} ms`] : [performing() ? 'Your usual speed' : 'Speed', `${Math.round(sum.speed * 100)}%`]] as [string, string][]).flatMap(([a, b]) => [h('dt', a), h('dd', b)])),
      ...(curve ? [curve] : []), take,
      good ? h('p.praise', good) : h('i'),
      ...advice(d, () => close(), performing() ? 'No weak spots left in the notes.' : 'No weak spots at this speed. Try it a little faster.'),
      h('div.two', h('button.ghost', { onclick: () => { close(); seek(0); } }, 'Close'), h('button.primary', { onclick: () => { close(); seek(0); newRun(); start(); } }, 'Play again')),
    ], () => name?.save());
  }

  // ---- the coach
  const quarter = (t: number) => t / song.ppq, ticks = (q: number) => Math.round(q * song.ppq);
  /** What the coach made of the playing so far. It also remembers the places that need work, and lets go of those that went well. */
  function listen(): Diagnosis {
    const d = diagnose(log, { known: prog.spots.map(s => ({ from: ticks(s.from), to: ticks(s.to), hands: s.hands })) }), now = Date.now();
    for (const p of d.praise) if (p.kind === 'fixed') { const a = session.bars[p.from!].start, b = session.bars[p.to!].end; prog.spots = prog.spots.filter(s => !(ticks(s.from) >= a && ticks(s.to) <= b)); }
    for (const s of d.spots) { const old = prog.spots.find(o => ticks(o.from) <= s.to && ticks(o.to) >= s.from && (o.hands === s.hands || o.hands === 'both' || s.hands === 'both')); if (old) { if (now - old.last > 3600000) old.seen++; old.last = now; old.cause = s.cause; } else prog.spots.push({ from: quarter(s.from), to: quarter(s.to), hands: s.hands, cause: s.cause, seen: 1, last: now }); }
    prog.spots = prog.spots.sort((a, b) => b.last - a.last).slice(0, 12); save();
    return d;
  }
  const tip = (title: string, text: string, how: string, f: () => void, first = false) => h(first ? 'button.tip.first' : 'button.tip', { onclick: f }, h('span', h('b', title), h('small', text)), h('em', how));
  function advice(d: Diagnosis, close: () => void, none: string): Node[] {
    const most = d.whole.filter(w => w.kind === 'tooFast' || d.spots.length < 3).slice(0, 2), out: Node[] = [];
    // Too fast comes before everything: at the right speed half of the rest goes away.
    const fast = most.find(w => w.kind === 'tooFast');
    if (fast) out.push(h('h3', 'First of all'), wholeTip(fast, close));
    if (d.spots.length) out.push(h('h3', fast ? 'Then these places' : d.spots.length > 1 ? 'Work on these, the first one first' : 'Work on this'), ...d.spots.map((s, i) => tip(spotTitle(s), spotText(s, song) + (s.again ? ' It was here before.' : ''), 'Fix it', () => { close(); fix(s); }, i === 0 && !fast)));
    for (const w of most) if (w !== fast) out.push(...(out.length ? [] : [h('h3', 'Work on this')]), wholeTip(w, close));
    if (!out.length) out.push(h('p', d.heard < 4 ? 'I need to hear a little more before I can say anything useful.' : none));
    const by = heardBy[log.source]; if (by && d.heard) out.push(h('p.note', by));
    return out;
  }
  function wholeTip(w: Whole, close: () => void): Node {
    const go = (p: Partial<PracticeSettings>) => () => { close(); if (session.settings.mode === 'watch') p = { mode: 'flow', ...p }; newRun(); set(p); seek(session.settings.loop?.from ?? 0); start(); }, s = session.settings, slow = Math.max(0.4, Math.round(s.speed * 0.8 * 20) / 20);
    switch (w.kind) {
      case 'tooFast': return tip('The whole piece', wholeText(w), `At ${Math.round(w.speed * 100)}%`, go({ speed: w.speed }), true);
      case 'balance': return tip('Sound', wholeText(w), 'Play again', go({}));
      case 'uneven': return tip('Evenness', wholeText(w), `At ${Math.round(slow * 100)}%`, go({ hands: w.hand, speed: slow, mode: 'flow', metronome: true }));
      default: return tip('Tempo', wholeText(w), 'With click', go({ metronome: true, mode: 'flow', speed: slow }));
    }
  }
  const review = () => { void reviewPanel(open, { listen: sec => { set({ mode: 'watch', loop: null }); seek(session.tempo.toTick(sec)); start(); }, practise: (piece, spot) => goTo({ ...piece, fix: spot }) }); };
  function coachPanel() {
    if (session.playing) stop(); if (lesson) endLesson();
    if (isRecording({ id: open.id, composer: song.composer })) { review(); return; }
    const d = log.empty ? null : listen(), rest = prog.spots.filter(o => !d?.spots.some(s => ticks(o.from) <= s.to && ticks(o.to) >= s.from)), plan = planSong(song, session.bars), close = sheetPanel('Coach', [
      ...(d ? [firstPraise(d) ? h('p.praise', firstPraise(d)) : h('i'), ...advice(d, () => close(), 'Nothing stands out. Play on, or try it a little faster.')] : [h('p', rest.length ? 'Play the piece, or a part of it, and open me again. Or start with a place from last time.' : 'Play the piece, or a part of it, in any of the ways below. Then open me again, and I will tell you what to work on.')]),
      ...(rest.length ? [h('h3', 'Still open from before'), ...rest.slice(0, 4).map(o => { const from = ticks(o.from), to = ticks(o.to), a = session.bars.findIndex(b => b.end > from + 1), z = Math.max(a, session.bars.findIndex(b => b.end > to + 1)); return a < 0 ? h('i') : tip(barName(a, z), `${o.hands === 'both' ? 'Both hands' : o.hands === 'L' ? 'Left hand' : 'Right hand'}${o.seen > 1 ? `, on ${o.seen} days` : ''}`, 'Practice', () => { close(); fix({ cause: o.cause, hands: o.hands, from, to, bar: a, lastBar: z, weight: 1, times: 1, of: 1, loop: around(session, { from, to, hands: o.hands }) }); }); })] : []),
      h('h3', 'Learn it from the start'), h('p', 'A few bars at a time: right hand, left hand, then both. Each one starts very slowly.'),
      h('button.ghost.wide', { onclick: () => { close(); lessonPanel(plan); } }, icon('steps', 19), prog.planDone.length ? 'Carry on learning it' : 'See the steps'),
      h('button.wide.quiet', { onclick: () => { close(); review(); } }, 'This is a recording of me'),
    ]);
  }
  /** The whole piece, a few bars at a time. */
  function lessonPanel(plan = planSong(song, session.bars)) {
    const at = Math.min(prog.planAt, plan.steps.length - 1), done = new Set(prog.planDone), parts = plan.parts!, here = parts.findIndex(p => at < p.to), go = (i: number) => { close(); guided(planSong(song, session.bars, { from: settings.slowest }), i); };
    const list = h('div.plan', ...parts.map((p, k) => { const n = p.to - p.from, d = plan.steps.slice(p.from, p.to).filter((_, i) => done.has(p.from + i)).length;
      return h('details', { open: k === here }, h('summary', h('span.tick', d === n ? icon('check', 16) : null), h('strong', p.title), h('small', d ? `${d} of ${n}` : '')), h('ol.steps', ...plan.steps.slice(p.from, p.to).map((s, i) => { const q = p.from + i; return h('li', { class: done.has(q) ? 'done' : q === at ? 'here' : '' }, h('button', { onclick: () => go(q) }, done.has(q) ? icon('check', 18) : h('span.n', String(i + 1)), short(s.title, p.title))); }))); }));
    const close = sheetPanel('Learn it step by step', [h('p', 'Sometimes slow is fast. Take a few bars, first the right hand, then the left, then both. Clara raises the speed whenever a round is right, and hides the notes once to see if your hand has them. You can skip any step.'),
      h('button.primary.wide', { onclick: () => go(at) }, done.size ? `Carry on: ${plan.steps[at].title.toLowerCase()}` : 'Start'),
      h('div.row.col', h('span', 'Start each hand at'), segmented<'0.1' | '0.25' | '0.4' | '0.6'>('Start each hand at', [['0.1', '10%'], ['0.25', '25%'], ['0.4', '40%'], ['0.6', '60%']], String(settings.slowest) as '0.1', v => { settings.slowest = Number(v); keepSettings(); })), list]);
    requestAnimationFrame(() => { const d = list.querySelector('details[open]'); if (here > 3) d?.scrollIntoView({ block: 'center' }); });
  }
  const short = (t: string, part: string) => { const s = t.replace(new RegExp(` to ${part.toLowerCase()}$`), '').replace(`, ${part.toLowerCase()}`, ''); return s; };
  const guided = (plan: Lesson, i: number) => runSteps(plan, i, { at: n => { prog.planAt = n; }, passed: n => { if (!prog.planDone.includes(n)) prog.planDone.push(n); }, end: () => { prog.planAt = 0; toast('You have been through the whole plan.'); } });
  /** Practice for one place, made from what went wrong there. */
  function fix(s: Spot) {
    const own = { mode: session.settings.mode === 'watch' ? 'flow' as Mode : session.settings.mode, hands: session.settings.hands, speed: session.settings.speed }, steps: DrillStep[] = drill(session, s, own.speed, settings.slowest).map(x => ({ ...x, title: drillTitle(x) }));
    runSteps({ title: spotTitle(s), steps }, 0, { at: () => {}, end: () => {
      prog.spots = prog.spots.filter(o => !(ticks(o.from) <= s.to && ticks(o.to) >= s.from)); save();
      const before = session.bars[Math.max(0, s.bar - 2)].start, close = sheetPanel('It holds now', [h('p', `${barName(s.bar, s.lastBar)} came out right, slowly and then in time. The real test is in the piece, so play into it from a little before.`),
        h('div.two', h('button.ghost', { onclick: () => { close(); set(own); seek(before); } }, 'Enough for now'), h('button.primary', { onclick: () => { close(); set({ ...own, countInBeats: own.mode === 'flow' ? 4 : 0 }); newRun(); seek(before); start(); } }, icon('play', 18), 'Play into it'))]);
    } }, own);
  }
  function runSteps(plan: Lesson, i: number, o: { at(n: number): void; passed?(n: number): void; end(): void }, restore?: Partial<PracticeSettings>) {
    const was = { mode: session.settings.mode, hands: session.settings.hands, speed: session.settings.speed, playOther: session.settings.playOther, metronome: session.settings.metronome, countInBeats: session.settings.countInBeats, loop: session.settings.loop, loopRest: session.settings.loopRest, ramp: session.settings.ramp, ...restore };
    lesson?.stop(); stop(); cutTake(); takes.on = false; wasBefore = was;
    const run = (lesson = new LessonRunner(session, plan, e => {
      const need = plan.steps[Math.min(plan.steps.length - 1, Math.max(0, run?.index ?? 0))].rounds ?? 1;
      const pct = (v: number) => `${Math.round(v * 100)}%`, rise = (v: number, to: number) => (v < to - 0.001 ? `${pct(v)}, up to ${pct(to)}` : pct(v));
      if (e.type === 'step') {
        o.at(e.index); newRun(); cover(!!e.step.blind, !!e.step.anchors); sheet.refreshLoop(); showState(); mapDirty = true; save();
        bar(`${e.index + 1} of ${plan.steps.length}`, e.step.title, e.step.climb ? rise(session.settings.speed, e.step.climb.to) : need > 1 ? `0 of ${need} clean` : e.step.goal ? `Goal ${pct(e.step.goal.accuracy)}` : 'Just listen');
        const lp = e.step.settings.loop, meets = lp && song.notes.some(n => n.hand === 'L' && n.start >= lp.from && n.start < lp.to && song.notes.some(m => m.hand === 'R' && Math.abs(m.start - n.start) <= song.ppq / 16));
        if (e.step.anchors && meets) toast('The gold ties are where both hands come down together. Aim for those.', 3500); else if (e.step.blind) toast('Now without the notes. Your hand knows more than you think.', 3000);
      }
      else if (e.type === 'round') { goal(`${e.clean} of ${e.need} clean`); toast(e.need - e.clean === 1 ? 'Right. Once more like that.' : 'Right. Again.', 1200); }
      else if (e.type === 'faster') { showState(); goal(rise(e.speed, plan.steps[e.index].climb!.to)); toast(e.accuracy >= 0.995 ? `Every note. Now ${pct(e.speed)}.` : `Good. Now ${pct(e.speed)}.`, 1300); }
      else if (e.type === 'peek') { cover(!e.on, false); toast(e.on ? 'Look at it once more.' : 'And again without the notes.', 1800); }
      else if (e.type === 'passed') { stop(); o.passed?.(e.index); const next = e.index + 1; toast(plan.steps[e.index].goal ? (need > 1 ? `${need} in a row` : 'That holds') : 'Now you', 1500); setTimeout(() => { if (lesson !== run) return; run.go(next); if (next < plan.steps.length) start(); }, 900); }
      else if (e.type === 'again') { if (need > 1) goal(`0 of ${need} clean`); if (!plan.steps[e.index].blind) toast(`${pct(e.accuracy)}. Once more.`, 1800); }
      else if (e.type === 'slower') { showState(); if (plan.steps[e.index].climb) goal(rise(e.speed, plan.steps[e.index].climb!.to)); toast(`A little slower, at ${pct(e.speed)}.`, 2200); }
      else { endLesson(); o.end(); }
    }));
    run.start(i); start();
  }
  function cover(hide: boolean, tie: boolean) { veil = hide; ties = tie; stage.classList.toggle('veil', hide); refreshOpts(); }
  let wasBefore: Partial<PracticeSettings> | null = null;
  function goal(t: string) { const g = lessonBar.querySelector('.goal'); if (g) g.textContent = t; }
  function bar(n: string, t: string, goal: string) {
    lessonBar.hidden = false;
    lessonBar.replaceChildren(h('span.n', n), h('strong', t), h('span.goal', goal), h('button.ghost', { onclick: () => { stop(); lesson!.go(lesson!.index + 1); if (lesson) start(); } }, 'Skip'), h('button.ib', { 'aria-label': 'Leave these steps', onclick: () => { stop(); endLesson(); } }, icon('close', 20)));
  }
  function endLesson() { lesson?.stop(); lesson = null; lessonBar.hidden = true; cover(false, false); session.update({ loop: null, anyKey: false, ...(wasBefore ?? {}) }); wasBefore = null; newRun(); sheet.refreshLoop(); showState(); mapDirty = true; }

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
      choice('Name notes by', [['keys', 'Piano key'], ['song', 'Sheet music']], settings.names, v => { settings.names = v; keep(); }),
      h('p.note', 'Piano key: every key has one name, so G is always G. Black keys are C♯, E♭, F♯, G♯ and B♭. Sheet music: names follow the key of the song, so the same G can be called F♯♯.'),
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
      h('h3', 'This song'), levelChoice(open.id, () => song), ...parts,
      h('button.ghost.wide', { onclick: async () => { const ok = await saveFile(`${song.title.replace(/[^\p{L}\p{N} _-]+/gu, '')}.mid`, writeMidi(song)); if (!ok) toast('Saving a file is not possible here.'); } }, icon('save', 19), 'Save as MIDI, with hands and fingers'),
      h('p.credits', 'Piano sound: Salamander Grand Piano by Alexander Holm, CC BY 3.0. Sheet music drawn with VexFlow (MIT) and the Bravura font (OFL). The 3D hand is from the WebXR input profiles (MIT, copyright 2019 Amazon). The microphone listener learned from recordings of VCTK (University of Edinburgh) and Speech Commands (Google), both CC BY 4.0, among others. The songs included are in the public domain.'), credits ?? h('i'),
    ]);
  }

  // ---- frame loop
  let raf = 0, alive = true, resting = false, lastChord = 0, lastSpeed = 0;
  const frame = () => {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    session.advance(now);
    const left = session.restLeft; if (left || resting) { resting = left > 0; live.className = 'live'; live.textContent = left ? `${lesson ? 'Ready in' : 'Again in'} ${Math.ceil(left)}` : ''; }
    if (performing() && now - lastSpeed > 300) { lastSpeed = now; showSpeed(); takes.tick(now); }
    if (mic.state === 'on') hearing.expect(session.playing && session.settings.mode !== 'watch' ? session.expectedSoon(session.settings.mode === 'wait' || performing() ? 0 : 0.1 + settings.windowMs / 1000).map(n => n.pitch) : []);
    if (settings.view !== 'sheet') {
      if (settings.chords && now - lastChord > 90) { lastChord = now; const t = session.tick + 1, k = nameKey(() => keyAt(keys, t)); fall.chord = chordName(song.notes.filter(n => n.hand && n.start <= t && n.start + n.dur > t).map(n => n.pitch), k.fifths, k.minor); } else if (!settings.chords) fall.chord = '';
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
  showDev(); showState(); void findTakes();
  requestAnimationFrame(() => { applyView(); ro.observe(stage); ro.observe(map); frame(); if (open.at) { session.seek(open.at); open.at = undefined; } if (open.play) { open.play = false; session.seek(0); start(); } if (open.fix) { const f = open.fix; open.fix = undefined; fix(f); } if (open.coach) { open.coach = false; coachPanel(); } });
  return { el, busy: () => (takes.on && session.playing && takes.count ? 'Your recording goes on.' : ''), leave() { stop(); if (takes.cut(performance.now(), true) === 'kept') toast(isRecording({ id: open.id, composer: song.composer }) ? 'Your take is in your songs.' : `Your take is kept with ${song.title}.`); alive = false; cancelAnimationFrame(raf); lesson?.stop(); log.stop(); unwire(); ro.disconnect(); offs.forEach(f => f()); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', hide); input.to = null; } };
}
