import { autoFinger, autoPedal, readMidi, readMusicXmlFile, songTimes, writeMidi, Recorder } from '../../engine/src/index.ts';
import type { Song } from '../../engine/src/index.ts';
import { DATA, voice, hearing, input, keepSettings, midi, mic, onDevices, settings, sound, startMic } from './app.ts';
import { h, icon, segmented, sheetPanel, toast } from './dom.ts';
import type { ScanPart } from './extras.ts';
import { DEVICE, can, fromB64 } from './platform.ts';
import { BUILT_INS } from './songs.ts';
import { dayKey, dropSong, listSongs, loadProgress, practiceDays, putSong } from './store.ts';
import type { StoredSong } from './store.ts';

export interface OpenSong { id: string; song: Song }
type Go = (s: OpenSong) => void;

/** Reads any song file into the library. */
export async function importFile(name: string, data: Uint8Array): Promise<StoredSong> {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const xml = /\.(mxl|musicxml|xml)$/i.test(name) || data[0] === 0x50 || data[0] === 0x3c;
  let song: Song;
  if (xml) { song = await readMusicXmlFile(data); if (song.title === 'Untitled') song.title = base; }
  else song = readMidi(data, { title: base });
  if (!song.notes.some(n => n.hand)) throw new Error('No piano notes were found in this file.');
  const { tempo } = songTimes(song);
  const st: StoredSong = { id: 'my-' + Date.now().toString(36), title: song.title, composer: song.composer, data: xml ? writeMidi(song, { fingering: song.notes.some(n => n.fingerSource === 'file') }) : data, added: Date.now(), seconds: tempo.toSec(song.endTick), hasFingers: song.notes.some(n => n.fingerSource === 'file') };
  await putSong(st);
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
  autoFinger(song); autoPedal(song);
  return song;
}

const LEVEL = ['', 'First steps', 'Easy', 'Middling', 'Hard'];

export function libraryView(go: Go, scan: ScanPart | null = null, open?: { view(v: { el: HTMLElement; leave(): void }): void; back(): void; check: Go }): { el: HTMLElement; leave(): void } {
  const list = h('div.songs'), mine = h('div.songs');
  const mineHead = h('h2', 'Your songs');
  const pick = h('input', { type: 'file', multiple: true, accept: '.mid,.midi,.kar,.rmi,.mxl,.musicxml,.xml,audio/midi,audio/x-midi,application/octet-stream', class: 'hide', 'aria-label': 'Choose song files' });
  pick.addEventListener('change', async () => {
    let last: StoredSong | null = null;
    for (const f of [...(pick.files ?? [])]) {
      try { last = await importFile(f.name, new Uint8Array(await f.arrayBuffer())); } catch (e) { toast(`${f.name}: ${(e as Error).message}`, 5000); }
    }
    const many = (pick.files?.length ?? 0) > 1;
    pick.value = '';
    if (last && !many) go({ id: last.id, song: loadStored(last) }); else void refresh();
  });

  const card = (id: string, title: string, who: string, note: string, open: () => void, more?: () => void) => {
    const p = loadProgress(id);
    const best = p.runs.filter(r => r.mode !== 'watch').reduce((m, r) => Math.max(m, r.stars), 0);
    const last = p.runs.at(-1);
    const c = h('button.song', { type: 'button', onclick: () => { sound.unlock(); open(); } },
      h('span.st', title), h('span.sw', who),
      h('span.sf', h('span.stars', { 'aria-label': `${best} of 3 stars` }, ...[1, 2, 3].map(i => { const s = icon('star', 15); if (i > best) s.classList.add('off'); return s; })), last ? h('span', `last ${Math.round(last.accuracy * 100)}%`) : h('span', note)));
    return more ? h('div.songwrap', c, h('button.ib.more', { 'aria-label': `More for ${title}`, onclick: more }, icon('more'))) : c;
  };

  async function refresh() {
    const all = await listSongs();
    mineHead.hidden = !all.length;
    mine.replaceChildren(...all.map(s => card(s.id, s.title, s.composer || time(s.seconds), s.hasFingers ? 'has fingerings' : time(s.seconds), () => go({ id: s.id, song: loadStored(s) }), () => {
      const close = sheetPanel(s.title, [h('button.wide.danger', { onclick: async () => { await dropSong(s.id); scan?.forget(s.id); close(); void refresh(); } }, icon('trash'), `Remove from this ${DEVICE}`)]);
    })));
  }
  list.append(...BUILT_INS.map(b => card(b.id, b.title, b.composer, LEVEL[b.level], () => go({ id: b.id, song: loadBuiltIn(b.id) }))));
  void refresh();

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

  // Free play and recording.
  let rec: Recorder | null = null;
  const recBtn = h('button.ghost', { type: 'button', onclick: () => {
    sound.unlock();
    if (!rec) { rec = new Recorder(); recBtn.classList.add('recording'); recBtn.replaceChildren(icon('stop', 18), 'Stop and save'); toast(midi.names.length || mic.state === 'on' ? 'Recording. Play when you are ready.' : 'Recording. Connect a piano to be heard.'); return; }
    const r = rec; rec = null; recBtn.classList.remove('recording'); recBtn.replaceChildren(icon('record', 18), 'Record yourself');
    if (!r.count) { toast('Nothing was played.'); return; }
    const d = new Date(), s = r.finish(performance.now(), { title: `Recording, ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` });
    const st: StoredSong = { id: 'my-' + Date.now().toString(36), title: s.title, composer: 'You', data: writeMidi(s, { fingering: false }), added: Date.now(), seconds: songTimes(s).tempo.toSec(s.endTick), hasFingers: false };
    void putSong(st).then(refresh); toast('Saved to your songs.');
  } }, icon('record', 18), 'Record yourself');
  input.to = { on: (p, v, t) => rec?.noteOn(p, v, t), off: (p, t) => rec?.noteOff(p, t), pedal: () => {} };

  const el = h('main.library',
    h('header.lib', h('div', h('h1', 'Clara'), h('p', streak > 1 ? `${streak} days in a row` : total >= 1 ? `${Math.round(total)} minutes in two weeks` : 'Pick a song, or bring your own MIDI file')), week, status),
    h('div.libacts', h('button.primary', { type: 'button', onclick: () => pick.click() }, icon('open', 20), 'Open MIDI or MusicXML'), scan && open ? scan.button(open.view, open.back, open.check) : null, recBtn, pick),
    mineHead, mine, h('h2', 'Songs to start with'), list);
  return { el, leave: () => { offDev(); input.to = null; } };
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
        h('p', mic.state === 'on' ? 'Listening. Play a few notes and watch the meter.' : mic.state === 'denied' ? 'The microphone is not on yet. If you just allowed it, tap again.' + (can('mic') ? ` Otherwise allow it for Clara in your ${DEVICE}'s settings.` : ' If you opened this page inside the Claude app, open it in your browser instead.') : mic.state === 'failed' ? 'No microphone could be opened.' : `For any piano. Put the ${DEVICE} ${DEVICE === 'computer' ? 'near the piano' : 'on the music stand'}. Works best one hand at a time.`),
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
