/** A line of the player's own speed, bar by bar, after a performance. 100% is the written tempo. */
import { h } from './dom.ts';

const svg = (tag: string, a: Record<string, string | number>, text = '') => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, String(a[k])); e.textContent = text; return e; };

export function curveView(speeds: (number | null)[]): HTMLElement | null {
  const known = speeds.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== null);
  if (known.length < 4) return null;
  // A pause can make one bar very slow. It should not flatten everything else.
  const sorted = known.map(x => x.v).sort((a, b) => a - b), q = (p: number) => sorted[Math.round((sorted.length - 1) * p)];
  const lo = Math.max(sorted[0], q(0.05) * 0.8), hi = Math.min(sorted[sorted.length - 1], q(0.95) * 1.2), pad = Math.max(0.03, (hi - lo) * 0.12), from = lo - pad, to = hi + pad;
  const W = Math.min(520, innerWidth - 64), H = 130, L = 46, B = 22, x = (i: number) => L + ((i + 0.5) / speeds.length) * (W - L), y = (v: number) => (1 - (Math.min(to, Math.max(from, v)) - from) / (to - from)) * (H - B - 6) + 6;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Your speed per bar, from ${pct(sorted[0])} to ${pct(sorted[sorted.length - 1])} of the written tempo` });
  for (const v of [lo, hi]) el.append(svg('line', { x1: L, x2: W, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, pct(v)));
  if (1 > lo + (hi - lo) * 0.2 && 1 < hi - (hi - lo) * 0.2) el.append(svg('line', { x1: L, x2: W, y1: y(1), y2: y(1), class: 'grid tempo' }), svg('text', { x: L - 8, y: y(1) + 4, 'text-anchor': 'end' }, '100%'));
  let d = '', last = -2;
  for (const { v, i } of known) { d += `${i === last + 1 ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; last = i; }
  el.append(svg('path', { d, class: 'line' }));
  const step = [1, 2, 4, 5, 8, 10, 16, 20, 25, 50, 100].find(s => speeds.length / s <= W / 60) ?? 200;
  for (let i = 0; i < speeds.length; i += step) el.append(svg('text', { x: x(i), y: H - 4, 'text-anchor': 'middle' }, String(i + 1)));
  const dot = svg('circle', { r: 5, class: 'dot', visibility: 'hidden' }), said = h('output', 'Touch to read a bar');
  el.append(dot);
  const read = (e: PointerEvent) => {
    const r = el.getBoundingClientRect(), at = ((e.clientX - r.left) / r.width) * W, k = known.reduce((m, c) => (Math.abs(x(c.i) - at) < Math.abs(x(m.i) - at) ? c : m));
    dot.setAttribute('cx', String(x(k.i))); dot.setAttribute('cy', String(y(k.v))); dot.setAttribute('visibility', 'visible');
    said.textContent = `Bar ${k.i + 1}: ${pct(k.v)}`;
  };
  el.addEventListener('pointerdown', read as EventListener); el.addEventListener('pointermove', read as EventListener);
  return h('figure.curve', h('figcaption', h('span', 'Your speed by bar'), said), el);
}
