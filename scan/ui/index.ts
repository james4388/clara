/** Scanning as the app sees it. Leave out the `scan` folder and the app builds without it. */
import { DEVICE } from '../../app/src/platform.ts';
import { h, icon, sheetPanel, toast } from '../../app/src/dom.ts';
import type { ScanPart } from '../../app/src/extras.ts';
import { drop, kept } from './keep.ts';
import { photoGuide } from './guide.ts';
import { possible, ready, remove } from './reader.ts';
import { scanView } from './view.ts';

export const scan: ScanPart | null = {
  button: (open, back, check) => h('button.ghost', { type: 'button', onclick: () => {
    if (possible) { open(scanView(back, check)); return; }
    sheetPanel('Scan sheet music', [h('p', 'Clara can turn a photo of printed piano music into a song you can practise.'), h('p.note', 'This works in the installed app, for iPad and Android. A page in the browser cannot hold the sheet reader.')]);
  } }, icon('camera', 20), 'Scan sheet music'),
  async guide(id) { const k = await kept(id); return k ? photoGuide(k) : null; },
  forget: id => void drop(id),
  credits() {
    const box = h('div'), link = (t: string, u: string) => h('a', { href: u, target: '_blank', rel: 'noopener' }, t);
    box.append(h('p.credits', 'Scanning: Uses homr (', link('https://github.com/liebharc/homr', 'https://github.com/liebharc/homr'), '), licensed under AGPL-3.0. Sheet reader: homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under CC BY-SA 4.0. It runs with ONNX Runtime (MIT).'));
    if (possible) void ready().then(r => { if (r && !/^localhost/.test(location.host)) box.append(h('button.ghost.wide', { onclick: (e: Event) => { remove(); (e.currentTarget as HTMLElement).remove(); toast('The sheet reader is removed. Clara asks again before fetching it.'); } }, icon('trash', 19), `Remove the sheet reader from this ${DEVICE}`)); });
    return box;
  },
};
