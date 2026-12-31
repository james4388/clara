/** Note editor: time runs left to right, pitch goes up. */
import { Editor, PracticeSession, autoFinger, buildBars, noteLabel, pedalSpans, songKeys, keyAt, writeMidi } from '../../engine/src/index.ts';
import type { Hand, Note, Song } from '../../engine/src/index.ts';
import { input, nameKey, onTheme, palette, sound, voice } from './app.ts';
import { h, icon, segmented, toast } from './dom.ts';
import type { View } from './dom.ts';
import { FONT, isBlack } from './fall.ts';
import type { EditorGuide } from './extras.ts';
import type { OpenSong } from './library.ts';
import { carryParts, putSong, versionEdited } from './store.ts';
import { songTimes } from '../../engine/src/index.ts';

type Tool = 'pan' | 'select' | 'add';

export function editorView(open: OpenSong, startTick: number, done: (s: OpenSong) => void, guide: EditorGuide | null = null): View {
  const song: Song = structuredClone(open.song);
  const ed = new Editor(song);
  const { ppq } = song;
  let keys = songKeys(song), bars = buildBars(song.meters, ppq, song.endTick);
  let tool: Tool = 'select', grid = ppq / 4, addHand: Hand = 'R', addLen = ppq;
  const sel = new Set<number>();
  let x0 = 0, y0 = 0, sx = 0.13, sy = 15; // scroll in px, px per tick, px per semitone
  let W = 0, H = 0;
  let session: PracticeSession | null = null;
  const KEYW = 46, RULER = 26, LANE = guide ? 0 : 38; // beside a guide the notes need the room
  /** Pedal stretch being looked at, by its place in the list. */
  let ped = -1, pedGhost: { i: number; from: number; to: number } | null = null, spans = pedalSpans(song);

  const canvas = h('canvas.roll'), g = canvas.getContext('2d')!;
  const X = (t: number) => KEYW + t * sx - x0, T = (x: number) => (x - KEYW + x0) / sx;
  const Y = (p: number) => RULER + (108 - p) * sy - y0, P = (y: number) => 108 - Math.floor((y - RULER + y0) / sy);

  const actions = h('div.edacts');
  const toolSeg = segmented<Tool>('Tool', [['pan', 'Move around|Move'], ['select', 'Select'], ['add', 'Add notes|Add']], tool, v => { tool = v; showActs(); });
  const undo = h('button.ib', { 'aria-label': 'Undo', onclick: () => { ed.undo(); changed(); } }, icon('undo')), redo = h('button.ib', { 'aria-label': 'Redo', onclick: () => { ed.redo(); changed(); } }, icon('redo'));
  const playBtn = h('button.ib', { 'aria-label': 'Play from here', onclick: () => play() }, icon('play'));
  const saveBtn = h('button.primary', { onclick: () => { void save(); } }, 'Save');
  const el = h('main.editor',
    h('header.bar', h('button.ib', { 'aria-label': 'Back without saving', 'data-back': true, onclick: () => leaveAsk() }, icon('back')), h('div.title', h('strong', song.title), h('small', guide?.title ?? 'Editing')), toolSeg, playBtn, undo, redo, saveBtn),
    guide?.el ?? null, canvas, actions);

  let asked = false;
  function leaveAsk() { if (ed.dirty && !asked) { asked = true; toast('Your changes are not saved. Tap back again to drop them.', 4000); setTimeout(() => { asked = false; }, 4000); return; } done(open); }
  async function save() {
    const id = open.id.startsWith('my-') ? open.id : 'my-' + open.id;
    await putSong({ id, title: song.title, composer: song.composer, data: writeMidi(song), added: Date.now(), seconds: songTimes(song).tempo.toSec(song.endTick), hasFingers: true });
    carryParts(open.id, id); versionEdited(id);
    toast(id === open.id ? 'Saved.' : 'Saved as your own copy. The original is unchanged.');
    done({ id, song });
  }
  function changed() { for (const id of [...sel]) if (!song.notes.some(n => n.id === id)) sel.delete(id); keys = songKeys(song); bars = buildBars(song.meters, ppq, song.endTick); spans = pedalSpans(song); if (ped >= spans.length) ped = -1; showActs(); draw(); }
  const tell = () => guide?.changed([...sel]);

  const b = (label: string, f: () => void, ic?: string, cls = '') => h('button.act', { type: 'button', class: cls, onclick: () => { f(); changed(); }, 'aria-label': label }, ic ? icon(ic, 19) : null, ic ? null : label);
  const grids: [string, string][] = [[String(ppq), '1/4'], [String(ppq / 2), '1/8'], [String(ppq / 4), '1/16'], [String(ppq / 3), 'triplet']];
  function showActs() {
    tell();
    undo.toggleAttribute('disabled', !ed.canUndo); redo.toggleAttribute('disabled', !ed.canRedo);
    const snap = h('div.grp', h('small', 'Grid'), segmented('Grid', grids, String(grid), v => { grid = Number(v); draw(); }));
    if (tool === 'add') {
      actions.replaceChildren(h('div.grp', h('small', 'New notes for'), segmented<Hand>('Hand', [['L', 'Left'], ['R', 'Right']], addHand, v => { addHand = v; })),
        h('div.grp', h('small', 'Length'), segmented('Length', [[String(ppq / 4), '1/16'], [String(ppq / 2), '1/8'], [String(ppq), '1/4'], [String(ppq * 2), '1/2'], [String(ppq * 4), '1']], String(addLen), v => { addLen = Number(v); })), snap, h('p.hint', 'Tap an empty place to add a note.'));
      return;
    }
    if (ped >= 0) {
      const edge = (d: number) => ed.pedal('Pedal length', l => l.map((s, i) => (i === ped ? { from: s.from, to: Math.max(s.from + ppq / 4, s.to + d) } : s)));
      actions.replaceChildren(h('strong.count', 'Pedal'), h('p.hint', 'Drag either end, or the middle to move it.'),
        h('div.grp', h('small', 'Length'), b('Shorter', () => edge(-grid)), b('Longer', () => edge(grid))),
        h('div.grp', b('Delete', () => { const i = ped; ped = -1; ed.pedal('Delete pedal', l => l.filter((_, k) => k !== i)); }, 'trash', 'danger'), b('Remove all', () => { ped = -1; ed.pedal('No pedal', () => []); }), b('Done', () => { ped = -1; })), snap);
      return;
    }
    if (!sel.size) {
      actions.replaceChildren(h('p.hint', tool === 'select' ? 'Tap a note, or drag a box around several.' : 'Drag to move, pinch to zoom.'),
        h('div.grp', b('Select all', () => song.notes.forEach(n => n.hand && sel.add(n.id))), b('Left hand', () => song.notes.forEach(n => n.hand === 'L' && sel.add(n.id))), b('Right hand', () => song.notes.forEach(n => n.hand === 'R' && sel.add(n.id)))), snap);
      return;
    }
    const list = song.notes.filter(n => sel.has(n.id)), one = list.length === 1 ? list[0] : null, k = nameKey(() => keyAt(keys, list[0].start));
    const same = <T,>(f: (n: Note) => T) => (list.every(n => f(n) === f(list[0])) ? f(list[0]) : null);
    const hand = same(n => n.hand), fin = same(n => (n.fingerSource === 'auto' ? 0 : n.finger));
    actions.replaceChildren(
      h('strong.count', one ? noteLabel(one.pitch, 'octaves', k.fifths, k.minor) : `${list.length} notes`),
      h('div.grp', h('small', 'Hand'), segmented('Hand', [['L', 'Left'], ['R', 'Right']], hand as string, v => { ed.setHand(sel, v as Hand); changed(); })),
      h('div.grp', h('small', 'Finger'), segmented('Finger', [['0', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], String(fin), v => { ed.setFinger(sel, Number(v)); changed(); })),
      h('div.grp', h('small', 'Pitch'), b('Down', () => ed.move(sel, 0, -1)), b('Up', () => { ed.move(sel, 0, 1); hear(list[0]); })),
      h('div.grp', h('small', 'Time'), b('Earlier', () => ed.move(sel, -grid, 0)), b('Later', () => ed.move(sel, grid, 0))),
      h('div.grp', h('small', 'Length'), b('Shorter', () => ed.resize(sel, -grid, ppq / 16)), b('Longer', () => ed.resize(sel, grid))),
      h('div.grp', b('Snap to grid', () => ed.quantize(sel, grid)), b('Delete', () => { ed.remove(sel); sel.clear(); }, 'trash', 'danger'), b('Done', () => sel.clear())), snap);
  }
  const hear = (n: { pitch: number; vel?: number }) => { sound.unlock(); voice.play(n.pitch, n.vel ?? 80, performance.now(), 350); };

  // ---- drawing
  let box: { x: number; y: number; x2: number; y2: number } | null = null, ghost: { dt: number; dp: number } | null = null;
  function draw() {
    const r = canvas.getBoundingClientRect(), d = Math.min(2.5, devicePixelRatio || 1);
    if (!r.width) return;
    W = r.width; H = r.height - LANE;
    if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(r.height * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(r.height * d); }
    y0 = Math.max(0, Math.min(y0, 88 * sy - (H - RULER))); x0 = Math.max(0, Math.min(x0, Math.max(0, song.endTick * sx - W * 0.4)));
    const pal = palette(); g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = pal.ground; g.fillRect(0, 0, W, H + LANE);
    g.fillStyle = pal.ground2; for (let p = 21; p <= 108; p++) if (isBlack(p)) g.fillRect(KEYW, Y(p), W, sy);
    g.fillStyle = pal.line; for (let p = 21; p <= 108; p++) if (p % 12 === 0 || p % 12 === 5) g.fillRect(KEYW, Y(p) + sy - 1, W, 1);
    for (const br of bars) {
      if (X(br.end) < KEYW || X(br.start) > W) continue;
      if (grid * sx > 9) { g.fillStyle = pal.line; for (let t = br.start; t < br.end; t += grid) g.fillRect(X(t), RULER, 1, H); }
      g.fillStyle = pal.bar; g.fillRect(X(br.start), 0, 1.5, H); g.fillStyle = pal.dim; g.font = `600 12px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(String(br.index + 1), X(br.start) + 5, RULER / 2);
    }
    g.save(); g.beginPath(); g.rect(KEYW, RULER, W, H); g.clip();
    for (const n of song.notes) {
      const s = sel.has(n.id), dt = s && ghost ? ghost.dt : 0, dp = s && ghost ? ghost.dp : 0;
      const x = X(n.start + dt), w = Math.max(4, n.dur * sx - 1), y = Y(n.pitch + dp);
      if (x + w < KEYW || x > W || y + sy < RULER || y > H) continue;
      g.beginPath(); g.roundRect(x, y + 1, w, sy - 2, Math.min(4, w / 2)); g.fillStyle = n.hand === 'R' ? pal.R : n.hand === 'L' ? pal.L : pal.dim; g.globalAlpha = n.hand ? 1 : 0.35; g.fill(); g.globalAlpha = 1;
      if (s) { g.lineWidth = 2.5; g.strokeStyle = pal.ink; g.stroke(); }
      if (n.finger && w > 9 && sy >= 11) { g.font = `800 ${Math.min(13, sy - 3)}px ${FONT}`; g.fillStyle = pal.onNote; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(String(n.finger), x + 4, y + sy / 2 + 0.5); }
    }
    if (box) { g.fillStyle = pal.ink; g.globalAlpha = 0.1; g.fillRect(box.x, box.y, box.x2 - box.x, box.y2 - box.y); g.globalAlpha = 0.7; g.strokeStyle = pal.ink; g.lineWidth = 1; g.strokeRect(box.x, box.y, box.x2 - box.x, box.y2 - box.y); g.globalAlpha = 1; }
    if (session) { g.fillStyle = pal.felt; g.fillRect(X(session.tick), RULER, 2, H); }
    g.restore();
    g.fillStyle = pal.white; g.fillRect(0, RULER, KEYW - 1, H);
    for (let p = 21; p <= 108; p++) { const y = Y(p); if (y + sy < RULER || y > H) continue; if (isBlack(p)) { g.fillStyle = pal.black; g.fillRect(0, y, KEYW * 0.6, sy); } else { g.fillStyle = pal.whiteEdge; if (p % 12 === 0 || p % 12 === 5) g.fillRect(0, y + sy - 0.5, KEYW, 0.8); if (p % 12 === 0) { g.fillStyle = pal.keyInk; g.font = `600 11px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText('C' + (p / 12 - 1), KEYW - 6, y + sy / 2); } } }
    g.fillStyle = pal.ground; g.fillRect(0, 0, KEYW, RULER);
    if (LANE) drawLane(pal);
  }

  /** The pedal under the notes: one block for each time it is held. */
  function drawLane(pal: ReturnType<typeof palette>) {
    g.fillStyle = pal.ground2; g.fillRect(0, H, W, LANE); g.fillStyle = pal.bar; g.fillRect(0, H, W, 1);
    const own = song.pedalSource !== 'auto';
    g.save(); g.beginPath(); g.rect(KEYW, H, W, LANE); g.clip();
    for (const br of bars) if (X(br.start) > KEYW && X(br.start) < W) { g.fillStyle = pal.bar; g.fillRect(X(br.start), H, 1.5, LANE); }
    [...spans, ...(pedGhost && pedGhost.i < 0 ? [pedGhost] : [])].forEach((s, i) => {
      const q = pedGhost && pedGhost.i === i ? pedGhost : s, x = X(q.from) + 1, w = Math.max(5, X(q.to) - X(q.from) - 2);
      if (x + w < KEYW || x > W) return;
      g.beginPath(); g.roundRect(x, H + 9, w, LANE - 18, 5); g.fillStyle = pal.good; g.globalAlpha = own ? 0.9 : 0.24; g.fill(); g.globalAlpha = 1;
      g.lineWidth = i === ped ? 3 : 1.5; g.strokeStyle = i === ped ? pal.ink : pal.good; g.stroke();
    });
    if (session) { g.fillStyle = pal.felt; g.fillRect(X(session.tick), H, 2, LANE); }
    g.restore();
    g.fillStyle = pal.ground2; g.fillRect(0, H + 1, KEYW, LANE); g.fillStyle = pal.dim; g.font = `600 12px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Pedal', KEYW / 2, H + LANE / 2 + 1);
  }

  // ---- touch
  const snapTo = (t: number) => Math.max(0, Math.round(t / grid) * grid);
  let pedPart: 'from' | 'to' | 'all' | 'new' = 'all';
  function pedDown(x: number) {
    const i = spans.findIndex(s => x >= X(s.from) - 7 && x <= X(s.to) + 7);
    sel.clear(); ped = i; mode = 'pedal';
    if (i < 0) pedPart = 'new';
    else { const s = spans[i], a = x - X(s.from), z = X(s.to) - x, near = Math.min(18, (X(s.to) - X(s.from)) / 3); pedPart = a < near ? 'from' : z < near ? 'to' : 'all'; }
    showActs(); draw();
  }
  function pedMove(dx: number) {
    if (pedPart === 'new') { const a = snapTo(T(Math.min(from.x, from.x + dx))), z = snapTo(T(Math.max(from.x, from.x + dx))); pedGhost = z > a ? { i: -1, from: a, to: z } : null; return; }
    const s = spans[ped], d = dx / sx;
    pedGhost = pedPart === 'from' ? { i: ped, from: Math.min(snapTo(s.from + d), s.to - grid / 2), to: s.to } : pedPart === 'to' ? { i: ped, from: s.from, to: Math.max(snapTo(s.to + d), s.from + grid / 2) } : { i: ped, from: Math.max(0, s.from + Math.round(d / grid) * grid), to: Math.max(0, s.from + Math.round(d / grid) * grid) + s.to - s.from };
  }
  function pedUp() {
    let q = pedGhost; pedGhost = null;
    if (!q && pedPart === 'new' && !moved) {
      // A tap in an empty place holds the pedal to the end of that bar, or to the next press.
      const t = Math.max(0, Math.floor(T(from.x) / grid) * grid), br = bars.find(x => x.end > t); if (!br) return;
      const beat = br.start + Math.floor((t - br.start) / br.beat) * br.beat; q = { i: -1, from: beat, to: Math.min(br.end, spans.find(s => s.from > beat)?.from ?? Infinity) };
    }
    if (!q) return;
    const n = q; ed.pedal(n.i < 0 ? 'Add pedal' : 'Move pedal', l => [...l.filter((_, k) => k !== n.i).flatMap(s => s.to <= n.from || s.from >= n.to ? [s] : s.from < n.from ? [{ from: s.from, to: n.from }] : s.to > n.to ? [{ from: n.to, to: s.to }] : []), { from: n.from, to: n.to }]);
    spans = pedalSpans(song); ped = spans.findIndex(s => s.from >= n.from - 1 && s.from < n.from + ppq / 2); changed();
  }
  const at = (x: number, y: number) => { let best: Note | null = null; for (const n of song.notes) { const a = X(n.start), z = Math.max(a + 14, X(n.start + n.dur)); if (n.hand && x >= a - 5 && x <= z + 3 && y >= Y(n.pitch) - 4 && y <= Y(n.pitch) + sy + 4 && (!best || Math.abs(Y(n.pitch) + sy / 2 - y) < Math.abs(Y(best.pitch) + sy / 2 - y))) best = n; } return best; };
  const pts = new Map<number, { x: number; y: number }>();
  let mode: 'none' | 'pedal' | 'pan' | 'box' | 'drag' | 'zoom' | 'key' = 'none', from = { x: 0, y: 0, x0: 0, y0: 0 }, hitNote: Note | null = null, moved = false, zoom = { dx: 1, dy: 1, sx, sy, t: 0, p: 0 };
  const xy = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); const p = xy(e); pts.set(e.pointerId, p);
    if (pts.size === 2) { const [a, b2] = [...pts.values()]; mode = 'zoom'; box = null; ghost = null; const cx = (a.x + b2.x) / 2, cy = (a.y + b2.y) / 2; zoom = { dx: Math.max(30, Math.abs(a.x - b2.x)), dy: Math.max(30, Math.abs(a.y - b2.y)), sx, sy, t: T(cx), p: (cy - RULER + y0) / sy }; return; }
    from = { ...p, x0, y0 }; moved = false; hitNote = at(p.x, p.y);
    if (p.y >= H && p.x >= KEYW) { pedDown(p.x); return; }
    if (ped >= 0) { ped = -1; showActs(); }
    if (p.x < KEYW) { mode = 'key'; hear({ pitch: P(p.y) }); return; }
    if (tool === 'select' && hitNote) { if (!sel.has(hitNote.id)) { if (!e.shiftKey) sel.clear(); sel.add(hitNote.id); hear(hitNote); showActs(); } mode = 'drag'; }
    else mode = tool === 'select' ? 'box' : 'pan';
    draw();
  });
  canvas.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const p = xy(e); pts.set(e.pointerId, p);
    if (mode === 'zoom' && pts.size === 2) {
      const [a, b2] = [...pts.values()], cx = (a.x + b2.x) / 2, cy = (a.y + b2.y) / 2, dx = Math.abs(a.x - b2.x), dy = Math.abs(a.y - b2.y);
      if (zoom.dx > 60) sx = Math.max(0.02, Math.min(1.2, zoom.sx * (Math.max(30, dx) / zoom.dx))); if (zoom.dy > 60) sy = Math.max(8, Math.min(34, zoom.sy * (Math.max(30, dy) / zoom.dy)));
      x0 = zoom.t * sx - (cx - KEYW); y0 = zoom.p * sy - (cy - RULER); draw(); return;
    }
    const dx = p.x - from.x, dy = p.y - from.y; if (Math.hypot(dx, dy) > 6) moved = true; if (!moved) return;
    if (mode === 'pedal') pedMove(dx);
    else if (mode === 'pan') { x0 = from.x0 - dx; y0 = from.y0 - dy; }
    else if (mode === 'box') box = { x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), x2: Math.max(from.x, p.x), y2: Math.max(from.y, p.y) };
    else if (mode === 'drag') ghost = { dt: Math.round(dx / sx / grid) * grid, dp: -Math.round(dy / sy) };
    draw();
  });
  const end = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return; if (mode === 'zoom') { if (!pts.size) mode = 'none'; return; }
    if (mode === 'pedal') pedUp();
    else if (mode === 'box') { if (box) { const [t1, t2, p1, p2] = [T(box.x), T(box.x2), P(box.y2), P(box.y)]; if (!e.shiftKey) sel.clear(); for (const n of song.notes) if (n.hand && n.start < t2 && n.start + n.dur > t1 && n.pitch >= p1 && n.pitch <= p2) sel.add(n.id); } else sel.clear(); box = null; showActs(); }
    else if (mode === 'drag' && ghost) { const q = ghost; ghost = null; ed.move(sel, q.dt, q.dp); if (q.dp) { const n = song.notes.find(n2 => sel.has(n2.id)); if (n) hear(n); } changed(); }
    else if (mode === 'pan' && !moved && tool === 'add') { if (hitNote) { sel.clear(); sel.add(hitNote.id); tool = 'select'; toolSeg.set('select'); showActs(); } else { const t = Math.max(0, Math.floor(T(from.x) / grid) * grid), p = P(from.y); if (p >= 21 && p <= 108) { ed.add({ pitch: p, start: t, dur: addLen, hand: addHand }); hear({ pitch: p }); changed(); } } }
    mode = 'none'; draw();
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey) { const t = T(e.offsetX); sx = Math.max(0.02, Math.min(1.2, sx * Math.exp(-e.deltaY / 200))); x0 = t * sx - (e.offsetX - KEYW); } else { x0 += e.deltaX || (e.shiftKey ? e.deltaY : 0); if (!e.shiftKey) y0 += e.deltaY; } draw(); }, { passive: false });

  // ---- listening back
  let raf = 0, until = Infinity;
  function play(from?: number, to = Infinity) {
    sound.unlock();
    if (session) { stopPlay(); if (from === undefined) return; }
    until = to;
    session = new PracticeSession(song, { mode: 'watch' }); const first = from ?? (sel.size ? Math.min(...song.notes.filter(n => sel.has(n.id)).map(n => n.start)) : Math.max(0, T(KEYW + 4))); session.seek(first);
    session.on(e => { if (e.type === 'sound') voice.play(e.note.pitch, e.note.vel, e.at, e.durMs, e.ringMs); else if (e.type === 'ended') stopPlay(); });
    session.play(performance.now()); playBtn.replaceChildren(icon('pause'));
    const step = () => { if (!session) return; session.advance(performance.now()); if (session && session.tick >= until) stopPlay(); if (!session) return; const x = X(session.tick); if (x > W * 0.8) x0 += (x - W * 0.3); draw(); raf = requestAnimationFrame(step); }; step();
  }
  function stopPlay() { session = null; cancelAnimationFrame(raf); voice.quiet(); playBtn.replaceChildren(icon('play')); draw(); }

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as Element).closest('input,select')) return; const mod = e.metaKey || e.ctrlKey; let used = true;
    if (mod && e.key.toLowerCase() === 'z') { if (e.shiftKey) ed.redo(); else ed.undo(); } else if (e.key === 'Backspace' || e.key === 'Delete') { if (ped >= 0) { const i = ped; ped = -1; ed.pedal('Delete pedal', l => l.filter((_, k) => k !== i)); } else { ed.remove(sel); sel.clear(); } }
    else if (e.key === 'ArrowUp') ed.move(sel, 0, 1); else if (e.key === 'ArrowDown') ed.move(sel, 0, -1); else if (e.key === 'ArrowLeft') ed.move(sel, -grid, 0); else if (e.key === 'ArrowRight') ed.move(sel, grid, 0);
    else if (/^[1-5]$/.test(e.key)) ed.setFinger(sel, Number(e.key)); else if (e.key === 'l') ed.setHand(sel, 'L'); else if (e.key === 'r' && !mod) ed.setHand(sel, 'R'); else used = false;
    if (used) { e.preventDefault(); changed(); }
  };
  addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => draw()); ro.observe(canvas);
  const off = onTheme(draw);
  // Keys on the piano sound there already, so nothing answers them here.
  input.to = { on: () => {}, off: () => {}, pedal: () => {} };
  if (!song.notes.some(n => n.finger)) autoFinger(song);
  { const near = song.notes.filter(n => n.hand && n.start >= startTick - ppq * 2 && n.start < startTick + ppq * 12), mid = near.length ? near.reduce((a, n) => a + n.pitch, 0) / near.length : 60; x0 = Math.max(0, startTick * sx - 60); requestAnimationFrame(() => { const r = canvas.getBoundingClientRect(); y0 = (108 - mid) * sy - r.height / 2; draw(); }); }
  guide?.start({
    song, play: (a, z) => play(a, z),
    pick(ids) { sel.clear(); ped = -1; tool = 'select'; toolSeg.set('select'); for (const i of ids) sel.add(i); const n = song.notes.find(q => q.id === ids[0]); if (n) { hear(n); const y = Y(n.pitch), x = X(n.start); if (y < RULER + sy || y > H - 2 * sy) y0 += y - H / 2; if (x < KEYW || x > W - 40) x0 += x - W * 0.3; } showActs(); draw(); },
    goTo(t) { x0 = Math.max(0, t * sx - 24); const near = song.notes.filter(n => n.hand && n.start >= t && n.start < t + ppq * 4); if (near.length) y0 = (108 - near.reduce((a, n) => a + n.pitch, 0) / near.length) * sy - (H - RULER) / 2; draw(); },
  });
  showActs();
  return { el, busy: () => (ed.dirty ? 'Save your changes here first, then open it from there.' : ''), leave() { guide?.leave(); stopPlay(); ro.disconnect(); off(); removeEventListener('keydown', onKey); input.to = null; } };
}
