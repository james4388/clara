/** The hand in a lesson: how to hold it beside what often goes wrong, or its fingers with their numbers. */
import { h } from './dom.ts';
import type { MoveName } from '../../engine/src/index.ts';
import { HandView } from './hand3d.ts';
import { handMovie } from './handmovie.ts';
import { MOVES } from './moves.ts';
import { GOOD, POSES } from './poses.ts';

let view: HandView | null = null;
/** One view for the whole app, since a page may only have a few of them. Null where the device cannot draw it. */
const get = (): HandView | null => { try { view ??= new HandView(); } catch { return null; } return view.works ? view : null; };

/** The hand in motion. Where it cannot be drawn, the words that go with it. */
export function moveCard(names: MoveName[]): HTMLElement {
  const v = get(); return v ? handMovie(v, names) : h('div.handcard', ...names.map(n => h('p', h('b', MOVES[n].title), ' ', MOVES[n].says.map(s => s[1]).join(' '))));
}

export function handCard(kind: 'shapes' | 'numbers' | keyof typeof POSES): HTMLElement | null {
  const v = get(); if (!v) return kind === 'numbers' ? null : h('div.handcard', ...(kind === 'shapes' ? Object.values(POSES) : [POSES[kind]]).map(p => h('p', h('b', p.title), ' ', p.text)));
  const marks = h('div.marks'), box = h('div.handbox', v.canvas, marks), tabs = h('div.poses', { role: 'group' }), said = h('p'), card = h('div.handcard', box, tabs, said); v.canvas.setAttribute('role', 'img'); v.drawn = () => {};
  const tab = (label: string, on: () => void) => { const b = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { tabs.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); on(); } }, label); tabs.append(b); return b; };
  let first: () => void;
  if (kind === 'numbers') {
    const number = () => { const p = v.posed; if (!p) return; marks.replaceChildren(...p.tips.map((t, i) => { const [x, y] = v.spot(i === 0 ? t.map((q, k) => q * 0.7 + p.last[0][k] * 0.3) : t.map((q, k) => q * 0.5 + p.last[i][k] * 0.5)); return h('span', { style: `left:${x * 100}%;top:${y * 100}%` }, String(i + 1)); })); };
    const show = (hand: 'R' | 'L') => () => { v.set({ ...GOOD, down: [], bend: 34, nail: 16 }, hand); v.drawn = number; v.from('above'); v.canvas.setAttribute('aria-label', `The ${hand === 'R' ? 'right' : 'left'} hand from above. The thumb is 1 and the little finger is 5.`); };
    const r = show('R'); tab('Left hand', show('L')); const b = tab('Right hand', r); b.setAttribute('aria-pressed', 'true'); first = r; said.remove();
  } else {
    const list = kind === 'shapes' ? (Object.keys(POSES) as (keyof typeof POSES)[]) : [kind], show = (k: keyof typeof POSES) => () => { const p = POSES[k]; v.set(p.pose); v.from(p.side); said.textContent = p.text; v.canvas.setAttribute('aria-label', `${p.title}. ${p.text}`); };
    if (list.length > 1) for (const k of list) tab(POSES[k].title, show(k)).classList.toggle('good', k === 'good'); else tabs.remove();
    tabs.querySelector('button')?.setAttribute('aria-pressed', 'true'); first = show(list[0]);
  }
  requestAnimationFrame(first); new ResizeObserver(() => { if (v.canvas.isConnected && box.contains(v.canvas)) v.draw(); }).observe(box);
  return card;
}
