import { assignParts, autoFinger, autoPedal, readMidi, readMusicXmlFile, songLevel, songTimes, writeMidi } from '../../engine/src/index.ts';
import type { Song, Spot } from '../../engine/src/index.ts';
import { DATA, voice, hearing, keepSettings, midi, mic, onDevices, settings, sound, startMic } from './app.ts';
import { sameFile } from './arrive.ts';
import { h, icon, segmented, sheetPanel, toast } from './dom.ts';
import type { ScanPart } from './extras.ts';
import { dropVersions, sortVersions, versionsPanel } from './easier.ts';
import { DEVICE, can, fromB64, onNative, shell } from './platform.ts';
import { SongIndex } from './search.ts';
import { BUILT_INS } from './songs.ts';
import type { BuiltIn } from './songs.ts';
import { allEasier, allTakes, dayKey, dropSong, homes, isRecording, listSongs, loadLevels, loadProgress, practiceDays, putSong, saveLevels, saveProgress, takeInfo, versionOf } from './store.ts';
import type { StoredSong } from './store.ts';
import { takesPanel, takesText } from './takelist.ts';
import { sortTakes } from './takes.ts';

export interface OpenSong { id: string; song: Song; /** Start playing at once. */ play?: boolean; /** Start with practice for this place. */ fix?: Spot; /** Start with the coach. */ coach?: boolean; /** Where Back leads, when not to the songs. */ back?: OpenSong; /** Half steps the song was moved by since it was read. */ shift?: number; /** Where in the song to be. */ at?: number }
type Go = (s: OpenSong) => void;

let lastId = 0;
/** The time, or the next free number after it: small files opened together come in within the same millisecond. */
export const newSongId = () => 'my-' + (lastId = Math.max(lastId + 1, Date.now())).toString(36);
/** Reads any song file into the library. A file that is there already gives the song it became, with its name and progress. */
export async function importFile(name: string, data: Uint8Array, have?: StoredSong[]): Promise<StoredSong> {
  const base = name.normalize().replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const xml = /\.(mxl|musicxml|xml)$/i.test(name) || data[0] === 0x50 || data[0] === 0x3c;
  let song: Song;
  if (xml) { song = await readMusicXmlFile(data); if (song.title === 'Untitled') song.title = base; }
  else song = readMidi(data, { title: base });
  if (!song.notes.some(n => n.hand)) throw new Error('No piano notes were found in this file.');
  const { tempo } = songTimes(song);
  const kept = xml ? writeMidi(song, { fingering: song.notes.some(n => n.fingerSource === 'file') }) : data;
  have ??= await listSongs();
  const old = sameFile(have, kept);
  if (old) return old;
  const st: StoredSong = { id: newSongId(), title: song.title, composer: song.composer, data: kept, added: Date.now(), seconds: tempo.toSec(song.endTick), hasFingers: song.notes.some(n => n.fingerSource === 'file') };
  await putSong(st);
  have.push(st);
  return st;
}

export function loadBuiltIn(id: string): Song {
  const b = BUILT_INS.find(x => x.id === id)!;
  const s = b.load();
  const song = typeof s === 'string' ? readMidi(fromB64(DATA.songs[s]), { title: b.title }) : s;
  song.title = b.title; song.composer = b.composer;
  autoFinger(song); autoPedal(song);
  return song;
}
export function loadStored(s: StoredSong): Song {
  const song = readMidi(s.data, { title: s.title });
  song.composer = s.composer;
  // A take of one hand alone is not to be split into two.
  const one = takeInfo(s.id)?.hands;
  if (one && one !== 'both' && song.parts.length === 1) assignParts(song, [one]);
  autoFinger(song); autoPedal(song);
  return song;
}

/** A song's name, ready to be changed. Keeps it when the field is left. */
export function nameField(s: StoredSong, changed: () => void = () => {}): { el: HTMLInputElement; save(): void; drop(): void } {
  let gone = false;
  const el = h('input.namefield', { type: 'text', value: s.title, maxlength: 80, 'aria-label': 'Name', enterkeyhint: 'done', autocomplete: 'off' });
  const save = () => { const t = el.value.replace(/\s+/g, ' ').trim(); if (gone || !t || t === s.title) return; s.title = t; void putSong(s).then(changed); };
  el.addEventListener('change', save); el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') el.blur(); });
  return { el, save, drop() { gone = true; } };
}

// ---- how hard a song is
const levels = loadLevels();
/** Clara's estimate, worked out once per song. */
export function estimate(id: string, song: Song): number { if (levels[id] === undefined) { const v = versionOf(id) ? allEasier()[id]?.speed ?? 1 : 1; setLevel(id, songLevel(v === 1 ? song : { ...song, tempos: song.tempos.map(t => ({ ...t, bpm: t.bpm * v })) })); } return levels[id]; }
export function setLevel(id: string, level: number): void { levels[id] = Math.round(level * 10) / 10; saveLevels(levels); }
/** Its notes changed, so it has to be judged anew. */
export function forgetLevel(id: string): void { delete levels[id]; saveLevels(levels); }
/** What to show: the player's own word first, then the estimate if there is one yet. */
export function levelOf(id: string): { level: number; own: boolean } | null { const own = loadProgress(id).level; return own ? { level: own, own: true } : levels[id] !== undefined ? { level: levels[id], own: false } : null; }
export const levelText = (id: string) => { const l = levelOf(id); return l ? `Level ${Math.round(l.level)}` : ''; };
/** The player can say it better. */
export function levelChoice(id: string, song: () => Song, changed: () => void = () => {}): HTMLElement {
  const box = h('div.row.col'), draw = () => {
    const est = Math.round(estimate(id, song())), own = loadProgress(id).level;
    box.replaceChildren(h('span', 'Level'), segmented('Level', Array.from({ length: 9 }, (_, i) => [String(i + 1), String(i + 1)] as [string, string]), String(own ?? est), v => { const p = loadProgress(id); p.level = Number(v) === est ? undefined : Number(v); saveProgress(id, p); draw(); changed(); }), h('small', own ? `Your own choice. Clara's estimate from the notes is ${est}.` : 'Clara\'s estimate from the notes. Tap another number if it feels harder or easier.'));
  };
  draw(); return box;
}

/** How many of the player's songs are drawn at first, and how many more each time the end of the list comes near. */
const PAGE = 60;
/** A search is still there after a look at one of the songs it found. */
let kept = '';

export function libraryView(go: Go, scan: ScanPart | null = null, open?: { view(v: { el: HTMLElement; leave(): void }): void; back(): void; check: Go; record(): void; learn(): HTMLElement }): { el: HTMLElement; leave(): void } {
  const list = h('div.songs'), mine = h('div.songs');
  const mineHead = h('h2'), listHead = h('h2'), nothing = h('p.nothing', { role: 'status' }), more = h('div.moresongs', { 'aria-hidden': true }), results = h('div.found', nothing, mineHead, mine, more, listHead, list);
  const pick = h('input', { type: 'file', multiple: true, accept: '.mid,.midi,.kar,.rmi,.mxl,.musicxml,.xml,audio/midi,audio/x-midi,application/octet-stream', class: 'hide', 'aria-label': 'Choose song files' });
  pick.addEventListener('change', async () => {
    let last: StoredSong | null = null; const have = await listSongs();
    for (const f of [...(pick.files ?? [])]) {
      try { last = await importFile(f.name, new Uint8Array(await f.arrayBuffer()), have); } catch (e) { toast(`${f.name}: ${(e as Error).message}`, 5000); }
    }
    const many = (pick.files?.length ?? 0) > 1;
    pick.value = '';
    if (last && !many) go({ id: last.id, song: loadStored(last) }); else void refresh();
  });

  const card = (id: string, title: string, who: string, note: string, open: () => void, more?: () => void) => {
    const p = loadProgress(id);
    const best = p.runs.filter(r => r.mode !== 'watch').reduce((m, r) => Math.max(m, r.stars), 0);
    const last = p.runs.at(-1);
    const c = h('button.song', { type: 'button', onclick: () => { sound.unlock(); kept = field.value.trim(); open(); } },
      h('span.st', title), h('span.sw', who),
      h('span.sf', h('span.stars', { 'aria-label': `${best} of 3 stars` }, ...[1, 2, 3].map(i => { const s = icon('star', 15); if (i > best) s.classList.add('off'); return s; })), last ? h('span', `last ${Math.round(last.accuracy * 100)}%`) : note ? h('span', note) : null, h('span.lv', levelText(id))));
    const mine = takes.get(id), info = mine && allTakes(), hear = (s: StoredSong, how: Partial<OpenSong>) => { sound.unlock(); kept = field.value.trim(); go({ id: s.id, song: loadStored(s), ...how }); };
    const easy = versions.get(id), strip = [easy && h('button.takes', { type: 'button', 'aria-label': `Easier versions of ${title}`, onclick: () => { void versionsPanel(id, null, (v, song) => { sound.unlock(); kept = field.value.trim(); go({ id: v, song }); }, () => void refresh()); } }, icon('steps', 17), easy.length === 1 ? '1 easier version' : `${easy.length} easier versions`, icon('next', 16)), mine && h('button.takes', { type: 'button', 'aria-label': `${takesText(mine.length)} of ${title}`, onclick: () => takesPanel(title, mine, id => info![id] ?? null, { listen: s => hear(s, { play: true }), coach: s => hear(s, { coach: true }), changed: () => void refresh() }) }, icon('takes', 17), takesText(mine.length), icon('next', 16))].filter(Boolean) as HTMLElement[], under = strip.length ? h('div.under', ...strip) : null;
    return more || under ? h('div.songwrap', { class: under ? 'has' : '' }, c, more ? h('button.ib.more', { 'aria-label': `Rename or remove ${title}`, onclick: more }, icon('more')) : null, under) : c;
  };

  const builtInLevel = (b: BuiltIn) => levelOf(b.id)?.level ?? b.level;
  let stored: StoredSong[] = [], shown = PAGE;
  /** Takes and recordings whose piece is known. In the list they stand on its card. */
  let takes = new Map<string, StoredSong[]>(), versions = new Map<string, StoredSong[]>(), home: Record<string, string> = {}, takeIndex = new SongIndex<StoredSong>([], s => s);
  let myIndex = new SongIndex<StoredSong>([], s => s), startIndex = new SongIndex<BuiltIn>([], b => b);
  async function refresh() {
    const have = await listSongs(); home = homes(); const all = sortTakes(have, BUILT_INS.map(b => b.id), home); takes = all.takes;
    // An easier version stands on its song's card, and so do the takes of it.
    const sorted = sortVersions(all.songs, BUILT_INS.map(b => b.id)); stored = sorted.songs; versions = sorted.versions;
    for (const [of, list] of versions) for (const v of list) { const t = takes.get(v.id); if (t) { takes.set(of, [...(takes.get(of) ?? []), ...t].sort((a, b) => b.added - a.added)); takes.delete(v.id); } }
    takeIndex = new SongIndex([...takes.values()].flat(), s => ({ title: s.title, composer: s.composer, also: 'recording take', level: null }));
    myIndex = new SongIndex(stored, s => ({ title: s.title, composer: s.composer, also: isRecording(s) ? 'recording' : '' }), s => levelOf(s.id)?.level ?? null);
    startIndex = new SongIndex([...BUILT_INS].sort((a, b) => builtInLevel(a) - builtInLevel(b)), b => b, b => levelOf(b.id)?.level ?? null);
    draw();
  }
  const myCard = (s: StoredSong) => card(s.id, s.title, s.composer || time(s.seconds), s.composer ? time(s.seconds) : '', () => go({ id: s.id, song: loadStored(s) }), () => {
    const name = nameField(s, () => void refresh());
    const close = sheetPanel(s.title, [h('p', 'Name'), name.el, levelChoice(s.id, () => loadStored(s), () => void refresh()), versions.has(s.id) ? h('p.note', 'If you remove it, its easier versions go too.') : h('i'), takes.has(s.id) ? h('p.note', takes.get(s.id)!.length === 1 ? 'If you remove it, your take of it stays in your songs.' : `If you remove it, your ${takesText(takes.get(s.id)!.length)} of it stay in your songs.`) : h('i'), h('button.wide.danger', { onclick: async () => { name.drop(); await dropVersions(s.id); await dropSong(s.id); scan?.forget(s.id); close(); void refresh(); } }, icon('trash'), `Remove from this ${DEVICE}`)], () => name.save());
  });
  let found: StoredSong[] = [];
  function draw() {
    const q = field.value.trim(); let a = myIndex.find(q), b = startIndex.find(q);
    // Near spellings only when neither list has the words as typed.
    if (a.close && b.items.length && !b.close) a = { items: [], close: false }; if (b.close && a.items.length && !a.close) b = { items: [], close: false };
    // A take shows by itself only when it was looked for: its own name fits, and its piece's does not.
    if (q) { const t = takeIndex.find(q), seen = new Set([...a.items, ...b.items].map(s => s.id)); if (!t.close || (!a.items.length && !b.items.length)) { const own = t.items.filter(s => !seen.has(versionOf(home[s.id])?.of ?? home[s.id])); if (own.length) { if (a.close) a = { items: [], close: false }; if (b.close) b = { items: [], close: false }; a = { items: [...a.items, ...own], close: t.close }; } } }
    found = a.items;
    const none = !a.items.length && !b.items.length, close = a.close || b.close, n = a.items.length + b.items.length;
    mineHead.replaceChildren('Your songs', ...(q ? [h('small', String(a.items.length))] : [])); listHead.replaceChildren('Songs to start with', ...(q ? [h('small', String(b.items.length))] : []));
    mineHead.hidden = mine.hidden = !a.items.length; listHead.hidden = list.hidden = !b.items.length;
    nothing.textContent = !q ? '' : none ? `No song has “${q}” in its name, composer or level.` : close ? `Nothing is spelled “${q}”. ${n === 1 ? 'This comes' : 'These come'} close.` : '';
    nothing.hidden = !nothing.textContent;
    mine.replaceChildren(...found.slice(0, shown).map(myCard)); more.hidden = found.length <= shown;
    list.replaceChildren(...b.items.map(b => card(b.id, b.title, b.composer, '', () => go({ id: b.id, song: loadBuiltIn(b.id) }))));
    clear.hidden = !field.value; if (learn) learn.hidden = !!q; results.classList.toggle('on', !!q);
  }
  // A long list grows as it is scrolled, so that opening the library and typing stay quick.
  const grow = new IntersectionObserver(seen => { if (!seen.some(s => s.isIntersecting) || more.hidden) return; mine.append(...found.slice(shown, shown + PAGE).map(myCard)); shown += PAGE; more.hidden = found.length <= shown; grow.unobserve(more); grow.observe(more); }, { rootMargin: '1200px' });
  grow.observe(more);

  // ---- search
  let typed = 0;
  const field = h('input.searchfield', { type: 'text', role: 'searchbox', value: kept, placeholder: 'Search title, composer or level', 'aria-label': 'Search your songs', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  const clear = h('button.ib', { type: 'button', 'aria-label': 'Clear the search', onclick: () => { field.value = ''; look(); field.focus(); } }, icon('close', 20));
  const mark = h('div'), search = h('div.search', h('label', icon('search', 21), field), clear);
  kept = '';
  /** What was typed has changed. The results start right under the field, clear of the keyboard on the screen. */
  function look() { typed = performance.now(); shown = PAGE; draw(); if (field.value.trim()) el.scrollTop = mark.offsetTop - el.offsetTop; }
  field.addEventListener('input', look);
  field.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') field.blur(); else if (e.key === 'Escape') { if (field.value) { field.value = ''; look(); } else field.blur(); } });

  const learn = open?.learn() ?? null;
  // Levels nobody has worked out yet, one song at a time, so that the screen stays free.
  let here = true;
  void refresh().then(async () => {
    const rest: [string, () => Song][] = [...BUILT_INS.map(b => [b.id, () => loadBuiltIn(b.id)] as [string, () => Song]), ...stored.map(s => [s.id, () => loadStored(s)] as [string, () => Song])].filter(([id]) => levels[id] === undefined);
    for (const [id, load] of rest) { do await new Promise(ok => setTimeout(ok, 30)); while (here && performance.now() - typed < 700); if (!here) return; try { estimate(id, load()); } catch { /* not a song after all */ } }
    if (rest.length && here) void refresh();
  });

  // Practice days: a small keyboard, one key a day, filled by minutes.
  const days = practiceDays(), week = h('div.week', { role: 'img' });
  let total = 0, streak = 0;
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const m = (days[dayKey(d)] ?? 0) / 60000; total += m;
    week.append(h('i', { style: `--f:${Math.min(1, m / 30)}`, title: `${d.toLocaleDateString(undefined, { weekday: 'long' })}: ${Math.round(m)} min` }, h('b', d.toLocaleDateString(undefined, { weekday: 'narrow' }))));
  }
  for (let i = 0; ; i++) { const d = new Date(); d.setDate(d.getDate() - i); if ((days[dayKey(d)] ?? 0) >= 60000) streak++; else if (i > 0) break; }
  week.setAttribute('aria-label', `Practice in the last two weeks: ${Math.round(total)} minutes`);

  const status = h('button.status', { type: 'button', onclick: () => connectPanel() });
  const showStatus = () => { status.replaceChildren(icon(midi.names.length ? 'plug' : mic.state === 'on' ? 'mic' : 'plug', 19), h('span', midi.names.length ? midi.names[0] : mic.state === 'on' ? 'Listening' : 'Connect piano')); status.classList.toggle('on', midi.names.length > 0 || mic.state === 'on'); };
  const offDev = onDevices(showStatus); showStatus();

  const recBtn = open ? h('button.ghost', { type: 'button', onclick: () => { sound.unlock(); open.record(); } }, icon('record', 18), 'Record yourself') : null;

  // Which Clara this is, and whether the iPad knows that it opens MIDI files.
  const about = h('p.about'), tell = () => { about.textContent = `Clara ${DATA.version ?? ''}` + (shell.files === undefined ? '' : !shell.files ? '. This install is not offered for MIDI files.' : shell.mid && shell.mid !== 'public.midi-audio' ? `. This ${DEVICE} takes .mid files for ${shell.mid}.` : '. Opens MIDI files from other apps.'); };
  const offHello = onNative(m => { if (m.type === 'hello') tell(); }); tell();

  const el = h('main.library',
    h('header.lib', h('div', h('h1', 'Clara'), h('p', streak > 1 ? `${streak} days in a row` : total >= 1 ? `${Math.round(total)} minutes in two weeks` : 'Pick a song, or bring your own MIDI file')), week, status),
    h('div.libacts', h('button.primary', { type: 'button', onclick: () => pick.click() }, icon('open', 20), 'Open MIDI or MusicXML'), scan && open ? scan.button(open.view, open.back, open.check) : null, recBtn, pick),
    mark, search, learn, results, about);
  // Sliding through what was found puts the keyboard on the screen away.
  el.addEventListener('touchmove', () => { if (document.activeElement === field) field.blur(); }, { passive: true });
  return { el, leave: () => { here = false; grow.disconnect(); offDev(); offHello(); } };
}
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Where songs sound, once there is a piano that can play them. */
export function soundChoice(): HTMLElement {
  return h('div.row.col', h('span', 'Songs play on'), segmented<'piano' | 'here'>('Songs play on', [['piano', 'Your piano'], ['here', DEVICE === 'computer' ? 'This computer' : `This ${DEVICE}`]], settings.speakThroughPiano ? 'piano' : 'here', v => { voice.through(v === 'piano'); }),
    h('small', `On your piano, its own volume knob sets how loud. The click stays on this ${DEVICE}.`));
}
/** The first time a piano connects, the choice of where songs sound is put in front of them, once. */
let asking = false;
onDevices(() => {
  if (!midi.playable || settings.pianoAsked || settings.speakThroughPiano || asking) return;
  asking = true; settings.pianoAsked = true; keepSettings();
  if (document.querySelector('.panel[aria-label="Your piano"]')) return; // it is on show there already
  if (document.querySelector('.scrim, .play[aria-label=Pause]')) { toast('Songs can play on your piano too. Tap its name at the top.', 6000); return; }
  connectPanel();
});

/** How the app hears the piano. */
export function connectPanel(): void {
  const body = h('div');
  const draw = () => {
    body.replaceChildren(
      h('section.opt', h('h3', icon('plug'), 'Bluetooth or cable'),
        h('p', midi.names.length ? `Connected: ${midi.names.join(', ')}` : midi.supported ? 'Best for digital pianos: every key is certain, at any speed.' : 'This page cannot reach a MIDI piano. The installed app can.'),
        midi.supported ? h(midi.names.length ? 'button.ghost' : 'button.primary', { onclick: () => { void midi.connect().catch(() => toast('This page cannot reach a MIDI piano. The installed app can.', 4500)); } }, midi.names.length ? 'Connect another' : 'Connect') : null,
        midi.playable ? soundChoice() : null),
      h('section.opt', h('h3', icon('mic'), 'Listen with the microphone'),
        h('p', mic.state === 'on' ? 'Listening. Play a few notes and watch the meter.' : mic.state === 'denied' ? 'The microphone is not on yet. If you just allowed it, tap again.' + (can('mic') ? ` Otherwise allow it for Clara in your ${DEVICE}'s settings.` : ' If you opened this page inside the Claude app, open it in your browser instead.') : mic.state === 'failed' ? 'No microphone could be opened.' : `For any piano. Put the ${DEVICE} ${DEVICE === 'computer' ? 'near the piano' : 'on the music stand'}. The closer to the piano, the better it hears chords.`),
        mic.state === 'on' ? meter() : null,
        mic.state === 'on' ? h('label.row', h('span', 'Sensitivity', h('small', 'Raise it if notes are missed, lower it if wrong notes count')), range(settings.micLevel, v => { settings.micLevel = v; keepSettings(); })) : null,
        h(mic.state === 'on' ? 'button.ghost' : 'button.primary', { onclick: () => { sound.unlock(); if (mic.state === 'on') mic.stop(); else void startMic(); } }, mic.state === 'on' ? 'Stop listening' : mic.state === 'starting' ? 'Starting' : 'Start listening')));
  };
  const off = onDevices(draw); draw();
  sheetPanel('Your piano', [body], off);
}
function range(v: number, f: (v: number) => void) { const i = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: v }); i.addEventListener('input', () => f(Number(i.value))); return i; }
function meter() {
  const bar = h('div.meter', h('i'));
  const t = setInterval(() => {
    if (!bar.isConnected) { clearInterval(t); return; }
    const l = hearing.listener; if (!l) return;
    (bar.firstChild as HTMLElement).style.width = `${Math.min(100, Math.max(0, (Math.log10(l.level + 1e-5) + 4) * 30))}%`;
  }, 60);
  return bar;
}
