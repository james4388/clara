/** Taking and choosing photos, checking each one at once, and reading them into a song. */
import { DEVICE, native } from '../../app/src/platform.ts';
import { h, icon, sheetPanel, toast } from '../../app/src/dom.ts';
import type { View } from '../../app/src/dom.ts';
import { loadStored } from '../../app/src/library.ts';
import type { OpenSong } from '../../app/src/library.ts';
import { putSong } from '../../app/src/store.ts';
import type { StoredSong } from '../../app/src/store.ts';
import { readMusicXml, songTimes, writeMidi } from '../../engine/src/index.ts';
import type { Note } from '../../engine/src/index.ts';
import { MEGABYTES } from '../src/files.ts';
import { SOFT, writeScore } from '../src/index.ts';
import type { Look, PageRead } from '../src/index.ts';
import { keep } from './keep.ts';
import type { Kept } from './keep.ts';
import { get, look, read, ready, stop } from './reader.ts';
import type { Seen } from './reader.ts';

const LONGEST = 3400; // more points than this bring no better reading
interface Shot { photo: HTMLCanvasElement; seen: Seen | null; from: 'camera' | 'files'; page?: PageRead }

const WORDS: Record<Look['notes'][number]['what'], [string, string]> = {
  none: ['No staff lines were found', 'Is the page the right way up, in focus and close enough?'],
  blur: ['The picture is blurry', 'Hold still and give the camera a moment to focus.'],
  far: ['The music is small in the picture', 'Move closer. Half a page at a time is fine.'],
  tilt: ['The page is at an angle', 'Clara straightens it, but a photo from right above reads better.'],
  bend: ['The page bends', 'Press it flat, or take each half by itself.'],
  dark: ['The picture is dark', 'More light on the page helps, without your shadow.'],
  small: ['The picture has few details', 'A photo from the camera reads better than a small copy.'],
};

/** Asks before anything is fetched, and says how much it is. */
export function askForReader(then: () => void): void {
  let halt: (() => void) | null = null;
  const bar = h('i'), text = h('p', ''), body = h('div.scanask');
  const close = sheetPanel('Scan sheet music', [body], () => halt?.());
  const ask = (failed = '') => body.replaceChildren(
    ...(failed ? [h('p.warn', failed)] : []),
    h('p', `Clara needs a sheet reader for this. It is a one-time download of ${MEGABYTES} MB, best on Wi-Fi.`),
    h('p.note', `It comes from the website of homr, the free sheet reader Clara uses. After that, scanning works without internet, and your photos never leave this ${DEVICE}.`),
    h('div.acts', h('button.ghost', { onclick: () => close() }, 'Not now'), h('button.primary', { onclick: go }, failed ? 'Try again' : `Download ${MEGABYTES} MB`)));
  const go = () => {
    bar.style.width = '0'; text.textContent = 'Starting';
    body.replaceChildren(text, h('div.meter', bar), h('div.acts', h('button.ghost', { onclick: () => { halt?.(); halt = null; ask(); } }, 'Stop')));
    halt = get(got => { bar.style.width = `${Math.min(100, (got / 1e4) / MEGABYTES)}%`; text.textContent = `${Math.min(MEGABYTES, Math.round(got / 1e6))} of ${MEGABYTES} MB`; }, error => { halt = null; if (error) ask(error); else { close(); then(); } });
  };
  ask();
}

export function scanView(back: () => void, check: (s: OpenSong) => void): View {
  const shots: Shot[] = []; let at = -1, busy = false, gone = false, replace = -1;
  const name = h('input.name', { type: 'text', maxlength: 60, placeholder: 'Name of the piece', 'aria-label': 'Name of the piece', autocomplete: 'off', enterkeyhint: 'done' }); name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });
  const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hide', 'aria-label': 'Take a photo' }), files = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hide', 'aria-label': 'Choose pictures' });
  const go = h('button.primary', { onclick: () => { void readAll(); } }, 'Read'), body = h('div.scanbody');
  const el = h('main.scan', h('header.bar', h('button.ib', { 'aria-label': 'Back', 'data-back': true, onclick: () => leaveAsk() }, icon('back')), h('div.title', h('strong', 'Scan sheet music'), h('small', '')), go), body, camera, files);
  let asked = false;
  function leaveAsk() { if ((busy || shots.length) && !asked) { asked = true; toast(busy ? 'Clara is still reading. Tap back again to stop.' : 'Tap back again to drop these photos.', 4000); setTimeout(() => { asked = false; }, 4000); return; } back(); }

  const take = (i: HTMLInputElement, from: Shot['from']) => i.addEventListener('change', async () => {
    const list = [...(i.files ?? [])]; i.value = '';
    for (const f of list) {
      const photo = await decode(f).catch(() => null); if (gone) return;
      if (!photo) { toast(`${f.name || 'That picture'} could not be opened.`, 4500); continue; }
      const s: Shot = { photo, seen: null, from };
      if (replace >= 0 && shots[replace]) { shots[replace] = s; at = replace; } else { shots.push(s); at = shots.length - 1; }
      replace = -1; draw(); await judge(s);
    }
  });
  take(camera, 'camera'); take(files, 'files');
  async function judge(s: Shot) {
    s.seen = null; draw();
    const p = s.photo.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, s.photo.width, s.photo.height);
    try { s.seen = await look(p); } catch (e) { if ((e as Error).message) toast((e as Error).message, 5000); return; }
    if (!gone && shots.includes(s)) draw();
  }
  const good = (s: Shot) => s.seen && !s.seen.look.notes.length, bad = (s: Shot) => s.seen?.look.notes.some(n => n.bad);

  function draw() {
    if (busy) return;
    go.hidden = !shots.length; go.toggleAttribute('disabled', !shots.length || shots.some(s => !s.seen || !s.seen.look.staves)); go.textContent = shots.length > 1 ? `Read ${shots.length} pages` : 'Read this page';
    const desk = DEVICE === 'computer', cam = (text: string, cls: string) => h(`button.${cls}` as 'button', { onclick: () => camera.click() }, icon('camera', 20), text), pick = (text: string, cls = 'ghost') => h(`button.${cls}` as 'button', { onclick: () => { replace = -1; files.click(); } }, icon('open', 20), text);
    if (!shots.length) {
      body.replaceChildren(h('div.scanstart', h('h2', 'Turn a printed page into a song'),
        h('ul', h('li', 'Lay the page flat, in good light and without your shadow.'), h('li', 'Take the photo from right above, and fill the picture with the page.'), h('li', 'One photo for each page. Printed piano music works best, handwriting does not.')),
        h('div.acts', desk ? null : cam('Take a photo', 'primary'), pick('Choose pictures', desk ? 'primary' : 'ghost'))));
      return;
    }
    const s = shots[at = Math.max(0, Math.min(at, shots.length - 1))], see = s.seen, notes = see?.look.notes ?? [];
    const soft = see ? see.look.sharp.filter(v => v < SOFT).length : 0, words = (n: Look['notes'][number]) => (n.what === 'blur' && soft && soft < see!.look.staves * 0.7 ? ['Part of the picture is blurry', 'The lines marked in red are too soft to read well. Hold still and give the camera a moment.'] : WORDS[n.what]);
    const say = !see ? h('div.verdict', h('strong', 'Checking the photo')) : !notes.length ? h('div.verdict.good', h('strong', 'This photo looks good'), h('span', staves(see.look.staves))) : h('div.verdict', { class: bad(s) ? 'bad' : 'soso' }, h('strong', words(notes[0])[0]), h('span', words(notes[0])[1]), notes[1] ? h('span', words(notes[1]).join('. ')) : null);
    const again = () => { replace = at; (s.from === 'camera' ? camera : files).click(); };
    const acts = h('div.acts', see && notes.length ? h('button.primary', { onclick: again }, icon(s.from === 'camera' ? 'camera' : 'open', 20), s.from === 'camera' ? 'Take it again' : 'Choose another') : null,
      h('button.ghost', { onclick: () => { s.photo = turn(s.photo); void judge(s); } }, icon('turn', 20), 'Turn'),
      shots.length > 1 || !notes.length ? h('button.ghost', { onclick: () => { shots.splice(at, 1); draw(); } }, icon('trash', 20), 'Remove') : null);
    const strip = h('div.strip', ...shots.map((x, i) => h('button.thumb', { 'aria-label': `Page ${i + 1}`, 'aria-pressed': String(i === at), class: bad(x) ? 'bad' : good(x) ? 'good' : '', onclick: () => { at = i; draw(); } }, small(x.photo), h('b', String(i + 1)))),
      desk ? null : cam('Next page', 'ghost'), pick(desk ? 'Add pages' : 'Add pictures'));
    body.replaceChildren(h('div.shot', preview(s)), h('div.side', say, acts, name, h('h3', shots.length > 1 ? `${shots.length} pages` : 'More pages?'), strip));
  }
  const staves = (n: number) => `${n} ${n === 1 ? 'staff' : 'staves'} found, marked on the picture.`;

  async function readAll() {
    if (busy || !shots.length) return;
    if (!(await ready())) { askForReader(() => { void readAll(); }); return; }
    busy = true; go.hidden = true; native('awake', { on: true });
    const bar = h('i'), text = h('strong', ''), pic = h('div.shot');
    body.replaceChildren(pic, h('div.side', h('div.verdict', text, h('span', 'You can leave this open and come back. The screen stays on.')), h('div.meter', bar), h('div.acts', h('button.ghost', { onclick: () => { stop(); } }, 'Stop'))));
    try {
      for (const [i, s] of shots.entries()) {
        text.textContent = shots.length > 1 ? `Reading page ${i + 1} of ${shots.length}` : 'Reading the page'; pic.replaceChildren(preview(s));
        if (!s.page) { const c = s.photo; s.page = await read(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), d => { bar.style.width = `${((i + d) / shots.length) * 100}%`; }); }
        bar.style.width = `${((i + 1) / shots.length) * 100}%`;
      }
      if (gone) return;
      const { song, kept } = await toSong(shots, name.value.trim());
      const left = shots.reduce((n, s) => n + (s.page?.left ?? 0), 0);
      busy = false; stop(); await putSong(song); await keep(kept);
      if (gone) return;
      check({ id: song.id, song: loadStored(song) });
      const odd = kept.bars.filter(b => b.odd).length;
      if (left || !odd) toast(left ? 'Other staves on the page, like a singer\'s line, were left out.' : `Read ${kept.bars.length} bars, and their lengths all add up.`, 5000);
    } catch (e) { busy = false; if (gone) return; stop(); if ((e as Error).message) toast((e as Error).message, 6000); draw(); } finally { native('awake', { on: false }); }
  }
  draw();
  void ready();
  return { el, busy: () => (busy || shots.length ? 'Finish this scan first, then open it from there.' : ''), leave() { gone = true; stop(); } };
}

/** The pages as one song, with the way back to the photos. */
async function toSong(shots: Shot[], name: string): Promise<{ song: StoredSong; kept: Kept }> {
  const d = new Date(), title = name || `Scan, ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  const score = writeScore(shots.map(s => s.page!), title), id = 'my-' + Date.now().toString(36), notes: [Note, number][] = [], bars: Kept['bars'] = [];
  const song = readMusicXml(score.xml, { title, trace: { note: (n, note) => notes.push([note, Number(n.slice(1))]), bar: (i, tick, len) => { const b = score.bars[i]; if (b) bars.push({ tick, len, page: b.page, corners: b.corners, odd: b.odd }); } } });
  const data = writeMidi(song, { fingering: false }), photos: Blob[] = [];
  for (const s of shots) photos.push(await shrink(s.photo));
  return { song: { id, title, composer: '', data, added: Date.now(), seconds: songTimes(song).tempo.toSec(song.endTick), hasFingers: false },
    kept: { id, photos, bars, notes: notes.map(([n, i]) => { const p = score.notes[i]; return [n.start, n.pitch, p.page, p.at[0], p.at[1]]; }) } };
}

// ---- pictures
async function decode(f: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(f), img = new Image(); img.src = url;
  try {
    await img.decode(); const k = Math.min(1, LONGEST / Math.max(img.naturalWidth, img.naturalHeight)), c = h('canvas'); if (!img.naturalWidth) throw new Error();
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
function turn(c: HTMLCanvasElement): HTMLCanvasElement {
  const o = h('canvas'); o.width = c.height; o.height = c.width;
  const g = o.getContext('2d', { willReadFrequently: true })!; g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); return o;
}
function small(c: HTMLCanvasElement): HTMLCanvasElement { const o = h('canvas'); o.height = 120; o.width = Math.round((120 * c.width) / c.height); const g = o.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; }
const shrink = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => { const k = Math.min(1, 2600 / Math.max(c.width, c.height)), o = h('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); const g = o.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); o.toBlob(b => (b ? ok(b) : no(new Error('This photo could not be kept.'))), 'image/jpeg', 0.82); });
/** The photo with the staves that were found marked on it. */
function preview(s: Shot): HTMLCanvasElement {
  const o = h('canvas'), k = Math.min(1, 1400 / Math.max(s.photo.width, s.photo.height)), g = o.getContext('2d')!; o.width = Math.round(s.photo.width * k); o.height = Math.round(s.photo.height * k);
  g.imageSmoothingQuality = 'high'; g.drawImage(s.photo, 0, 0, o.width, o.height);
  s.seen?.staves.forEach((line, i) => {
    const r = s.seen!.reach[i]; g.beginPath(); line.forEach(([x, y], n) => g[n ? 'lineTo' : 'moveTo'](x * o.width, (y - r) * o.height)); [...line].reverse().forEach(([x, y]) => g.lineTo(x * o.width, (y + r) * o.height)); g.closePath();
    const bad = s.seen!.look.sharp[i] < SOFT; g.fillStyle = bad ? 'rgba(220,40,75,.3)' : 'rgba(47,163,184,.26)'; g.fill(); g.lineWidth = bad ? 3 : 2; g.strokeStyle = bad ? '#d4244c' : 'rgba(27,127,147,.9)'; g.stroke();
  });
  return o;
}
