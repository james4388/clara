/** The photo beside the note editor: one bar as printed, the same bar as Clara wrote it, and the bars that need a look. */
import { onTheme, palette } from '../../app/src/app.ts';
import { h, icon } from '../../app/src/dom.ts';
import type { EditorGuide, GuidedEditor } from '../../app/src/extras.ts';
import { SheetView } from '../../app/src/sheet.ts';
import { PracticeSession, keyAt, songKeys } from '../../engine/src/index.ts';
import type { Note, Song } from '../../engine/src/index.ts';
import { keep } from './keep.ts';
import type { Kept } from './keep.ts';

export function photoGuide(k: Kept): EditorGuide {
  let ed: GuidedEditor | null = null, bar = 0, picked: number[] = [], gone = false;
  const photo = h('canvas.scanphoto', { 'aria-label': 'This bar on your photo' }), sheet = new SheetView(), where = h('strong'), next = h('button.ghost', { onclick: () => hop() }), fine = h('button.ghost', { onclick: () => { k.bars[bar].ok = !k.bars[bar].ok; void keep(k); hop(true); } });
  const prev = h('button.ib', { 'aria-label': 'Bar before', onclick: () => show(bar - 1) }, icon('back')), after = h('button.ib.flip', { 'aria-label': 'Bar after', onclick: () => show(bar + 1) }, icon('back'));
  const el = h('section.guide', h('div.panes', h('figure', photo, h('figcaption', 'Your photo')), h('figure', sheet.el, h('figcaption', 'What Clara read'))),
    h('div.guidebar', prev, where, after, h('button.ghost', { onclick: () => { const b = k.bars[bar]; ed?.play(b.tick, b.tick + b.len); } }, icon('play', 18), 'Play bar'), fine, next));
  sheet.fingers = 'off';
  sheet.el.addEventListener('click', e => { const id = sheet.noteAt(e.clientX, e.clientY); if (id !== undefined) ed?.pick([id]); });

  const open = (b: Kept['bars'][number]) => b.odd && !b.ok;
  function hop(stay = false) { // to the next bar that looks odd
    const n = k.bars.length; let to = -1;
    for (let i = 1; i <= n && to < 0; i++) if (open(k.bars[(bar + i) % n])) to = (bar + i) % n;
    if (to >= 0) show(to); else if (stay) show(bar);
  }
  function show(i: number, move = true) {
    bar = Math.max(0, Math.min(k.bars.length - 1, i)); const b = k.bars[bar], left = k.bars.filter(open).length;
    where.textContent = `Bar ${bar + 1} of ${k.bars.length}`; where.classList.toggle('odd', open(b));
    prev.toggleAttribute('disabled', bar === 0); after.toggleAttribute('disabled', bar === k.bars.length - 1);
    fine.hidden = !b.odd; fine.textContent = b.ok ? 'Check again' : 'It is right'; next.hidden = !left; next.textContent = left === 1 ? '1 bar to check' : `${left} bars to check`;
    if (move) ed?.goTo(b.tick); drawPhoto(); drawBar();
  }

  // ---- the bar as Clara has it now
  let ids: number[] = [];
  function drawBar() {
    if (!ed) return; const b = k.bars[bar], s = ed.song, end = b.tick + b.len, key = keyAt(songKeys(s), b.tick), m = s.meters.findLast(x => x.tick <= b.tick) ?? { num: 4, den: 4 };
    const notes: Note[] = s.notes.filter(n => n.hand && n.start < end - 1 && n.start + n.dur > b.tick + 1).map(n => { const from = Math.max(n.start, b.tick); return { ...n, start: from - b.tick, dur: Math.min(end, n.start + n.dur) - from }; });
    const one: Song = { ...s, notes, keys: [{ ...key, tick: 0 }], meters: [{ ...m, tick: 0 }], tempos: [{ tick: 0, bpm: 100 }], pedals: [], markers: [], pedalSource: 'none', endTick: b.len };
    ids = notes.map(n => n.id); sheet.ink = palette().ink; const box = sheet.el.clientHeight; sheet.scale = Math.max(0.5, Math.min(1.15, (box - 4) / 252)); sheet.setSong(one, new PracticeSession(one)); sheet.layout(true); lightUp();
  }
  function lightUp() { sheet.update(-1, false); sheet.light(picked.filter(i => ids.includes(i))); }

  // ---- the bar on the photo
  const pictures = new Map<number, HTMLImageElement>(); let way = { ang: 0, s: 1, cx: 0, cy: 0, w: 1, h: 1 };
  function picture(page: number): HTMLImageElement | null {
    let p = pictures.get(page); if (!p) { p = new Image(); pictures.set(page, p); p.onload = () => { if (!gone) drawPhoto(); }; p.src = URL.createObjectURL(k.photos[page]); } return p.complete && p.naturalWidth ? p : null;
  }
  function drawPhoto() {
    const r = photo.getBoundingClientRect(), d = Math.min(2.5, devicePixelRatio || 1), b = k.bars[bar], img = picture(b.page); if (!r.width) return;
    photo.width = Math.round(r.width * d); photo.height = Math.round(r.height * d); const g = photo.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = palette().ground2; g.fillRect(0, 0, r.width, r.height); if (!img) return;
    const W = img.naturalWidth, H = img.naturalHeight, c = b.corners.map(([x, y]) => [x * W, y * H]), ang = Math.atan2(c[1][1] - c[0][1] + c[2][1] - c[3][1], c[1][0] - c[0][0] + c[2][0] - c[3][0]);
    const wide = (Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[3][0], c[2][1] - c[3][1])) / 2, high = (Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1])) / 2;
    const s = Math.min(r.width / (wide * 1.16), r.height / (high * 1.02)), cx = c.reduce((a, p) => a + p[0], 0) / 4, cy = c.reduce((a, p) => a + p[1], 0) / 4; way = { ang, s, cx, cy, w: W, h: H };
    g.save(); g.translate(r.width / 2, r.height / 2); g.rotate(-ang); g.scale(s, s); g.translate(-cx, -cy); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0);
    g.beginPath(); g.rect(-W, -H, 3 * W, 3 * H); c.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); g.fillStyle = palette().ground2; g.globalAlpha = 0.55; g.fill('evenodd'); g.globalAlpha = 1;
    if (ed) for (const id of picked) { const n = ed.song.notes.find(q => q.id === id), p = n && place(n); if (p) { g.beginPath(); g.arc(p[3] * W, p[4] * H, 17 / s, 0, 7); g.lineWidth = 3.5 / s; g.strokeStyle = '#c43357'; g.stroke(); } }
    g.restore();
  }
  /** Where a note was read, if it still stands where the reader put it, or the nearest one at its time. */
  function place(n: Note) { const b = k.bars[bar], own = k.notes.filter(p => p[2] === b.page && Math.abs(p[0] - n.start) < 3); return own.find(p => p[1] === n.pitch) ?? own.sort((p, q) => Math.abs(p[1] - n.pitch) - Math.abs(q[1] - n.pitch))[0]; }
  photo.addEventListener('click', e => {
    const r = photo.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / way.s, y = (e.clientY - r.top - r.height / 2) / way.s, px = way.cx + x * Math.cos(way.ang) - y * Math.sin(way.ang), py = way.cy + x * Math.sin(way.ang) + y * Math.cos(way.ang), b = k.bars[bar];
    let best: Kept['notes'][number] | null = null, far = 34 / way.s;
    for (const p of k.notes) if (p[2] === b.page) { const d = Math.hypot(p[3] * way.w - px, p[4] * way.h - py); if (d < far) { far = d; best = p; } }
    if (!best || !ed) return; const q = best, n = ed.song.notes.filter(o => Math.abs(o.start - q[0]) < 3).sort((a, c) => Math.abs(a.pitch - q[1]) - Math.abs(c.pitch - q[1]))[0];
    if (n) ed.pick([n.id]);
  });

  const ro = new ResizeObserver(() => { drawPhoto(); drawBar(); }), off = onTheme(() => { drawPhoto(); drawBar(); });
  return {
    el, title: 'Compare with your photo',
    start(e) { ed = e; ro.observe(el); const first = k.bars.findIndex(open); show(Math.max(0, first)); requestAnimationFrame(() => { if (!gone) show(bar); }); },
    changed(p) {
      picked = p; if (!ed) return; const n = p.length ? ed.song.notes.find(q => q.id === p[0]) : null, i = n ? k.bars.findIndex(b => n.start >= b.tick && n.start < b.tick + b.len) : -1;
      if (i >= 0 && i !== bar) { show(i, false); return; } drawPhoto(); drawBar();
    },
    leave() { gone = true; ro.disconnect(); off(); for (const p of pictures.values()) URL.revokeObjectURL(p.src); },
  };
}
