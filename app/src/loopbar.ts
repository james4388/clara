/** The row that sets a loop, and the bookmarks of a song. */
import { placeOf } from '../../engine/src/index.ts';
import type { Bar, Loop, LoopStep, Song } from '../../engine/src/index.ts';
import { h, icon, segmented, sheetPanel } from './dom.ts';
import type { Part } from './store.ts';

const PARTS: Record<string, string> = { '0': '', '25': '¼', '33': '⅓', '5': '½', '50': '½', '67': '⅔', '75': '¾' };
const beat = (n: number) => { const [whole, part = '0'] = String(n).split('.'); return part in PARTS ? whole + PARTS[part] : n.toFixed(1); };
/** "Bars 5 to 8", or with beats when an end lies inside a bar. */
export function rangeName(bars: Bar[], l: Loop): string {
  const a = placeOf(bars, l.from), b = placeOf(bars, l.to, true), from = a.beat === 1 ? '' : `, beat ${beat(a.beat)}`, to = b.beat ? `, beat ${beat(b.beat)}` : '';
  if (!from && !to) return a.bar === b.bar ? `Bar ${a.bar}` : `Bars ${a.bar} to ${b.bar}`;
  return a.bar === b.bar ? `Bar ${a.bar}, beat ${beat(a.beat)} to ${b.beat ? beat(b.beat) : 'its end'}` : `Bar ${a.bar}${from} to bar ${b.bar}${to}`;
}
export const restName = (s: number) => (s ? `${s} s` : 'No wait');

/** A tap does it once, holding goes on and on. */
function repeat(b: HTMLButtonElement, f: () => void): HTMLButtonElement {
  let wait = 0, went = false;
  const end = () => clearTimeout(wait);
  const go = () => { if (b.disabled) return; went = true; f(); wait = window.setTimeout(go, 110); };
  b.addEventListener('pointerdown', () => { end(); went = false; wait = window.setTimeout(go, 420); });
  for (const e of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(e, end);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (!went || !e.detail) f(); went = false; });
  return b;
}

export interface LoopActions {
  nudge(side: 'from' | 'to', dir: 1 | -1): void;
  /** Can this end go that way? */
  can(side: 'from' | 'to', dir: 1 | -1): boolean;
  here(side: 'from' | 'to'): void;
  look(side: 'from' | 'to'): void;
  step(s: LoopStep): void;
  rest(): void;
  marks(): void;
}
export function loopBar(step: LoopStep, act: LoopActions): { el: HTMLElement; show(loop: Loop | null, bars: Bar[], rest: number): void } {
  const edge = (side: 'from' | 'to', name: string) => {
    const big = h('strong'), small = h('small'), word = name.toLowerCase();
    const less = repeat(h('button.ib', { type: 'button', 'aria-label': `${name} earlier` }, icon('minus', 20)), () => act.nudge(side, -1)), more = repeat(h('button.ib', { type: 'button', 'aria-label': `${name} later` }, icon('plus', 20)), () => act.nudge(side, 1));
    const el = h('div.edge', { role: 'group', 'aria-label': `Loop ${word}` }, less, h('button.place', { type: 'button', title: `Go to the loop's ${word}`, onclick: () => act.look(side) }, small, big), more,
      h('button.here', { type: 'button', 'aria-label': `${name} the loop here`, onclick: () => act.here(side) }, h('span.lg', `${name} here`), h('span.sm', 'Here')));
    return { el, less, more, big, small, set(bars: Bar[], t: number) {
      const p = placeOf(bars, t, side === 'to');
      small.textContent = name; big.textContent = `Bar ${p.bar}`;
      if (side === 'from' ? p.beat !== 1 : p.beat) big.append(h('i', `beat ${beat(p.beat)}`));
      less.toggleAttribute('disabled', !act.can(side, -1)); more.toggleAttribute('disabled', !act.can(side, 1));
    } };
  };
  const a = edge('from', 'Start'), b = edge('to', 'End');
  const restText = h('span'), restBtn = h('button.tog.rest', { type: 'button', onclick: () => act.rest() }, icon('timer', 19), restText);
  const el = h('div.loopbar', { hidden: true, role: 'group', 'aria-label': 'Loop controls' }, a.el,
    h('div.grp.by', h('small', 'Move by'), segmented<LoopStep>('Move by', [['bar', 'Bar'], ['beat', 'Beat'], ['note', 'Note']], step, v => act.step(v))), b.el,
    h('div.grp', restBtn, h('button.tog.keep', { type: 'button', 'aria-label': 'Bookmark this loop', onclick: () => act.marks() }, icon('bookmark', 19), h('span.lg', 'Bookmark'))));
  return { el, show(loop, bars, rest) {
    el.hidden = !loop; if (!loop) return;
    a.set(bars, loop.from); b.set(bars, loop.to);
    restText.textContent = restName(rest); restBtn.setAttribute('aria-label', rest ? `Wait ${rest} seconds between loops` : 'No wait between loops'); restBtn.classList.toggle('on', rest > 0);
  } };
}

/** Any number of seconds, with the usual ones a tap away. */
export function restChoice(value: number, change: (s: number) => void): HTMLElement {
  const usual = [0, 1, 2, 3, 5, 10], out = h('output');
  let v = value;
  const less = repeat(h('button.ib', { type: 'button', 'aria-label': 'Shorter wait' }, icon('minus', 20)), () => set(v - 1)), more = repeat(h('button.ib', { type: 'button', 'aria-label': 'Longer wait' }, icon('plus', 20)), () => set(v + 1));
  const seg = segmented('Wait between loops', usual.map(s => [String(s), s ? `${s} s` : 'None'] as [string, string]), String(v), x => set(Number(x)));
  function show() { out.textContent = v ? `${v} s` : 'None'; seg.set(String(v)); less.toggleAttribute('disabled', v <= 0); more.toggleAttribute('disabled', v >= 60); }
  function set(n: number) { v = Math.max(0, Math.min(60, n)); show(); change(v); }
  show();
  return h('div.row.col.restpick', h('span', 'Wait between loops'), h('div.grp', less, out, more), seg);
}

export interface PartActions {
  /** What a new bookmark would hold: the loop, or a few bars from where the song is. */
  now(): Loop; looping(): boolean;
  go(l: Loop): void; loop(l: Loop): void;
  changed(): void;
}
const clean = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 60);
const nameInput = (value: string, label: string, done: () => void) => {
  const el = h('input.namefield', { type: 'text', value, maxlength: 60, 'aria-label': label, enterkeyhint: 'done', autocomplete: 'off' });
  el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { el.blur(); done(); } });
  return el;
};
/** Where a bookmark lies in this song, or null when the song no longer reaches it. Kept in quarter notes, so it stays at its bar and beat whatever is edited. */
export function partRange(p: Part, song: Song): Loop | null {
  const end = song.endTick, from = Math.round(p.from * song.ppq);
  return from < end - 1 ? { from, to: Math.max(from + 2, Math.round(p.to * song.ppq)) } : null;
}
export function partsPanel(parts: Part[], song: Song, bars: Bar[], act: PartActions): void {
  const list = h('div.parts'), now = act.now(), suggested = rangeName(bars, now), last = bars[bars.length - 1].end;
  const range = (p: Part) => { const r = partRange(p, song); return r && { from: r.from, to: Math.min(r.to, last) }; };
  const put = () => {
    parts.push({ id: Date.now().toString(36) + parts.length, name: clean(field.value) || suggested, from: now.from / song.ppq, to: now.to / song.ppq });
    parts.sort((a, b) => a.from - b.from || a.to - b.to); act.changed(); fresh.replaceChildren(h('p.kept', icon('check', 18), 'Bookmarked')); show();
  };
  const field = nameInput(suggested, 'Name of the new bookmark', put);
  const fresh = h('div.fresh', h('p', act.looping() ? `Keep this loop: ${suggested.toLowerCase()}` : `Keep this place: ${suggested.toLowerCase()}`), h('div.namerow', field, h('button.primary', { type: 'button', onclick: put }, 'Add')));
  const close = sheetPanel('Bookmarks', [fresh, list]);
  function show() {
    const seen = parts.filter(range);
    list.replaceChildren(...(seen.length ? seen.map(row) : [h('p.note', 'Your bookmarks for this song will be listed here. Tap one to go there, or loop it.')]));
  }
  function row(p: Part): HTMLElement {
    const r = range(p)!, where = rangeName(bars, r);
    return h('div.part', h('button.go', { type: 'button', onclick: () => { close(); act.go(r); } }, icon('bookmark', 19), h('span', h('b', p.name), p.name === where ? null : h('small', where))),
      h('button.tog', { type: 'button', 'aria-label': `Loop ${p.name}`, onclick: () => { close(); act.loop(r); } }, icon('loop', 19), 'Loop'),
      h('button.ib', { type: 'button', 'aria-label': `Change ${p.name}`, onclick: () => change(p) }, icon('more')));
  }
  function change(p: Part) {
    const was = p.name;
    const keep = () => { const t = clean(name.value); if (t && t !== was && parts.includes(p)) { p.name = t; act.changed(); show(); } };
    const name = nameInput(p.name, 'Name', () => shut());
    const here = act.looping() && Math.abs(now.from / song.ppq - p.from) + Math.abs(now.to / song.ppq - p.to) > 0.01 ? h('button.ghost.wide', { type: 'button', onclick: () => { const own = clean(name.value) === rangeName(bars, range(p)!); p.from = now.from / song.ppq; p.to = now.to / song.ppq; if (own) name.value = p.name = suggested; parts.sort((a, b) => a.from - b.from || a.to - b.to); act.changed(); show(); shut(); } }, icon('loop', 19), 'Move it to the loop that is on now') : null;
    const shut = sheetPanel('Change bookmark', [h('p', 'Name'), name, ...(here ? [here] : []), h('button.wide.danger', { type: 'button', onclick: () => { parts.splice(parts.indexOf(p), 1); act.changed(); show(); shut(); } }, icon('trash'), 'Remove this bookmark')], keep);
  }
  show();
}
