/** The takes of one piece, in one place. */
import { h, icon, sheetPanel } from './dom.ts';
import { nameField } from './library.ts';
import { DEVICE } from './platform.ts';
import { dropSong } from './store.ts';
import type { StoredSong } from './store.ts';
import { shortName, stamp } from './takes.ts';
import type { TakeInfo } from './takes.ts';
import { HAND, clock } from './words.ts';

export const takesText = (n: number) => (n === 1 ? '1 take' : `${n} takes`);
/** `takes`: the newest first. `changed`: one has another name or is gone. */
export function takesPanel(piece: string, takes: StoredSong[], info: (id: string) => TakeInfo | null, act: { listen(s: StoredSong): void; coach(s: StoredSong): void; changed(): void }): void {
  const list = h('div.parts'), close = sheetPanel(`Your takes of ${piece}`, [list]);
  function row(s: StoredSong): HTMLElement {
    const name = shortName(s.title, piece), when = stamp(new Date(s.added)), i = info(s.id), notes = [name.startsWith(when) ? '' : when, clock(s.seconds), i && i.hands !== 'both' ? HAND[i.hands] : ''].filter(Boolean).join(', ');
    return h('div.part', h('button.go', { type: 'button', 'aria-label': `Listen to ${name}`, onclick: () => { close(); act.listen(s); } }, icon('play', 19), h('span', h('b', name), h('small', notes))),
      h('button.tog', { type: 'button', 'aria-label': `Coach on ${name}`, onclick: () => { close(); act.coach(s); } }, icon('coach', 19), 'Coach'),
      h('button.ib', { type: 'button', 'aria-label': `Rename or remove ${name}`, onclick: () => change(s) }, icon('more')));
  }
  function change(s: StoredSong) {
    const name = nameField(s, () => { act.changed(); show(); });
    const shut = sheetPanel('This take', [h('p', 'Name'), name.el, h('button.wide.danger', { type: 'button', onclick: () => { name.drop(); takes = takes.filter(t => t !== s); void dropSong(s.id).then(act.changed); shut(); if (takes.length) show(); else close(); } }, icon('trash'), `Remove from this ${DEVICE}`)], () => name.save());
  }
  function show() { list.replaceChildren(...takes.map(row)); }
  show();
}
