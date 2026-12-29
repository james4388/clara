/** The moving hand: it plays the notes of a movement over and over, with words for each moment, slower if wanted, and from any side. */
import type { MoveName } from '../../engine/src/index.ts';
import { sound, voice } from './app.ts';
import { h, icon } from './dom.ts';
import type { HandView, Side } from './hand3d.ts';
import { motion } from './motion.ts';
import type { Motion } from './motion.ts';
import { MOVES } from './moves.ts';

const SPEEDS: [number, string][] = [[1, 'Normal'], [0.5, 'Slow'], [0.25, 'Very slow']], VIEWS: Side[] = ['side', 'player', 'above', 'front'], ROUNDS = 3;
let pace = 1, loud = true;

export function handMovie(v: HandView, names: MoveName[]): HTMLElement {
  let name = names[0], hand: 'R' | 'L' = 'R', m: Motion, at = 0, last = 0, playing = false, rounds = 0, turned = -1, spoken = '';
  const marks = h('div.marks'), box = h('div.handbox', v.canvas, marks), said = h('p.saying'), tabs = h('div.poses', { role: 'group', 'aria-label': 'Movements' });
  const go = h('button.go', { type: 'button', onclick: () => { sound.unlock(); if (playing) stop(); else { if (at >= m.length) at = 0; start(); } } }), speed = h('button', { type: 'button', onclick: () => { sound.unlock(); pace = SPEEDS[(SPEEDS.findIndex(s => s[0] === pace) + 1) % SPEEDS.length][0]; voice.quiet(); paint(); if (!playing) start(); } });
  const side = h('button', { type: 'button', 'aria-label': 'See it from another side', title: 'See it from another side', onclick: () => { turned = (turned + 1) % VIEWS.length; if (VIEWS[turned] === MOVES[name].side) turned = (turned + 1) % VIEWS.length; v.from(VIEWS[turned]); number(); } }, icon('turn', 20)), which = h('button', { type: 'button', onclick: () => { hand = hand === 'R' ? 'L' : 'R'; load(); start(); } }), hush = h('button', { type: 'button', onclick: () => { sound.unlock(); loud = !loud; if (!loud) voice.quiet(); paint(); } });
  const card = h('div.handcard.movie', tabs, box, said, h('div.moviebar', go, speed, which, hush, side));
  const paint = () => {
    go.replaceChildren(icon(playing ? 'pause' : 'play', 22)); go.setAttribute('aria-label', playing ? 'Pause' : 'Play'); speed.textContent = SPEEDS.find(s => s[0] === pace)![1]; speed.setAttribute('aria-label', `Speed: ${speed.textContent}`);
    which.textContent = hand === 'R' ? 'Right hand' : 'Left hand'; which.setAttribute('aria-label', `${which.textContent}. Tap for the other one.`); hush.textContent = loud ? 'Sound on' : 'Sound off'; hush.setAttribute('aria-pressed', String(loud));
    tabs.querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-pressed', String(names[i] === name)); });
  };
  /** The number of each finger that is down, on its nail. */
  const number = () => { const p = v.posed; if (!p) return; const on = new Set(m.notes.filter(n => at > n.on - 0.03 && at < n.off).map(n => n.finger)); marks.replaceChildren(...[...on].map(i => { const [x, y] = v.spot(p.tips[i].map((q, k) => q * 0.35 + p.last[i][k] * 0.65)); return h('span', { style: `left:${x * 100}%;top:${y * 100}%` }, String(i + 1)); })); };
  const show = () => {
    v.move(m.frame(at), hand, m.base, m.count, m.held(at), m.eye(at)); number();
    const beat = (at - m.lead) * MOVES[name].bpm / 60, line = MOVES[name].says.filter(s => s[0] <= beat).at(-1)?.[1] ?? ''; if (line !== spoken) said.textContent = spoken = line;
  };
  const load = () => {
    const d = MOVES[name]; voice.quiet(); m = motion(d[hand]!, hand, d.bpm, d.style, d.lead, d.tail, d.vel); at = 0; rounds = 0; turned = -1; v.drawn = () => {}; v.from(d.side); show();
    v.canvas.setAttribute('role', 'img'); v.canvas.setAttribute('aria-label', `${d.title}, ${hand === 'R' ? 'right' : 'left'} hand. ${d.says.map(s => s[1]).join(' ')}`); paint();
  };
  const step = (now: number) => {
    if (!playing) return; if (!box.contains(v.canvas) || !v.canvas.isConnected || document.hidden) { stop(); return; }
    const was = at; at += Math.min(0.1, (now - last) / 1000) * pace; last = now;
    if (loud) for (const n of m.notes) if (n.on > was && n.on <= at) voice.play(n.pitch, n.vel, now, (n.off - n.on) * 1000 / pace);
    if (at >= m.length) { if (++rounds >= ROUNDS) { at = m.length; show(); at = 0; rounds = 0; stop(); return; } at = 0; }
    show(); requestAnimationFrame(step);
  };
  const start = () => { if (playing) return; playing = true; last = performance.now(); paint(); requestAnimationFrame(step); }, stop = () => { playing = false; voice.quiet(); paint(); };
  if (names.length > 4) tabs.classList.add('many');
  if (names.length > 1) for (const n of names) tabs.append(h('button', { type: 'button', onclick: (e: Event) => { sound.unlock(); name = n; load(); start(); (e.currentTarget as HTMLElement).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } }, MOVES[n].title)); else tabs.remove();
  requestAnimationFrame(() => { load(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) start(); });
  new ResizeObserver(() => { if (v.canvas.isConnected && box.contains(v.canvas)) { v.draw(); number(); } }).observe(box);
  return card;
}
