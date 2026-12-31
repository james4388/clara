/** Easier versions of a song: making them, keeping them with their song, and choosing one. */
import { easierTargets, easierVersions, writeMidi } from '../../engine/src/index.ts';
import type { Change, Song } from '../../engine/src/index.ts';
import { h, icon, sheetPanel, toast } from './dom.ts';
import { levelOf, loadBuiltIn, loadStored, setLevel } from './library.ts';
import { BUILT_INS } from './songs.ts';
import { allEasier, carryParts, dropSong, easierDone, isRecording, listSongs, loadProgress, putEasier, putSong, saveProgress, versionId, versionOf } from './store.ts';
import type { EasierInfo, StoredSong } from './store.ts';

const WORDS: Record<Change, string> = { left: 'a calmer left hand', runs: 'thinner runs', octaves: 'single notes for octaves', chords: 'smaller chords', leaps: 'shorter jumps', rhythm: 'fewer notes between the beats', ornaments: 'no trills', hands: 'the tune in the right hand' };
/** What went, most of all first, in a few words. */
export function leftOut(c: EasierInfo['changes']): string {
  const top = (Object.entries(c) as [Change, number][]).filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]), most = top[0]?.[1] ?? 0, t = top.filter(([, n]) => n > most * 0.12).slice(0, 3).map(([k]) => WORDS[k]).join(', ');
  return t ? t[0].toUpperCase() + t.slice(1) : 'A few notes less';
}
export const atSpeed = (i?: EasierInfo | null) => (i && i.speed < 1 ? ` at ${Math.round(i.speed * 100)}% speed` : '');
/** Songs without their versions, and the versions by song. One whose song is gone stands by itself. */
export function sortVersions<T extends { id: string }>(songs: T[], known: string[]): { songs: T[]; versions: Map<string, T[]> } {
  const here = new Set([...known, ...songs.map(s => s.id)]), versions = new Map<string, T[]>(), rest: T[] = [];
  for (const s of songs) { const v = versionOf(s.id); if (v && here.has(v.of)) (versions.get(v.of) ?? versions.set(v.of, []).get(v.of)!).push(s); else rest.push(s); }
  for (const l of versions.values()) l.sort((a, b) => versionOf(b.id)!.level - versionOf(a.id)!.level); return { songs: rest, versions };
}
/** Is there anything to make easier here? Not in a beginner's song, and not in a recording of somebody playing. */
export const canEase = (id: string, composer: string) => !!versionOf(id) || (!isRecording({ id, composer }) && easierTargets(levelOf(id)?.level ?? 0).length > 0);

async function original(id: string): Promise<{ title: string; load(): Song } | null> {
  const b = BUILT_INS.find(x => x.id === id); if (b) return { title: b.title, load: () => loadBuiltIn(id) };
  const s = (await listSongs()).find(x => x.id === id); return s ? { title: s.title, load: () => loadStored(s) } : null;
}
const breathe = () => new Promise<void>(ok => setTimeout(ok, 0));

/** Makes the versions a song has room for, or only those of some levels. Those changed by hand stay. `each` hears of every one as soon as it is there. */
export async function makeVersions(of: string, targets: number[], each: (s: StoredSong) => void, on: () => boolean): Promise<void> {
  const o = await original(of); if (!o) return; const song = o.load(), have = await listSongs(); easierDone(of, false);
  // Twelve levels of notes are weighed against each other, so the screen gets its turn in between.
  let stop = false; await easierVersions(song, { targets, pause: async () => { await breathe(); if (!on()) { stop = true; throw new Error('closed'); } }, each: r => {
    const id = versionId(of, r.asked), old = have.find(s => s.id === id);
    if (old && allEasier()[id]?.edited) { each(old); return; }
    const st: StoredSong = { id, title: `${o.title}, level ${r.asked}`, composer: song.composer, data: writeMidi(r.song, { fingering: false }), added: Date.now(), seconds: old?.seconds ?? have.find(s => s.id === of)?.seconds ?? 0, hasFingers: false };
    putEasier(id, { speed: r.speed, changes: r.changes }); setLevel(id, r.level); carryParts(of, id);
    const p = loadProgress(id); if (!p.runs.length && !p.settings) saveProgress(id, { ...p, settings: { speed: r.speed } });
    void putSong(st); each(st);
  } }).catch(e => { if (!stop) throw e; }); if (!stop) easierDone(of, true);
}
/** A song goes, and its versions with it. */
export async function dropVersions(of: string): Promise<void> { easierDone(of, false); for (const s of await listSongs()) if (versionOf(s.id)?.of === of) { putEasier(s.id, null); await dropSong(s.id); } }

/** The song and its easier versions, to choose from. `now` is the one on the screen, if one is. */
export async function versionsPanel(of: string, now: string | null, go: (id: string, song: Song) => void, changed: () => void = () => {}): Promise<void> {
  let open = true; const o = await original(of); if (!o) { toast('The song this was made from is no longer here.'); return; }
  const list = h('div.parts'), status = h('p.note', { role: 'status' }), again = h('button.ghost', { type: 'button', hidden: true, onclick: () => { void make(true); } }, 'Make them again'), close = sheetPanel('Easier versions', [h("p", "The same song with fewer notes. The tune and the bass are the last to go."), list, status, h('p.note', 'Clara makes these from the notes alone. Where one sounds wrong to you, change it with the pencil.'), again], () => { open = false; });
  const row = (id: string, name: string, note: string, load: () => Song) => h('div.part', h('button.go', { type: 'button', 'aria-current': id === now, onclick: () => { close(); if (id !== now) go(id, load()); } }, icon(id === now ? 'check' : 'play', 19), h('span', h('b', name), h('small', note))));
  let rows: StoredSong[] = [];
  const show = () => { const info = allEasier(); list.replaceChildren(row(of, `Level ${Math.round(levelOf(of)?.level ?? 1)}`, 'The song as it is', o.load), ...rows.map(s => row(s.id, `Level ${versionOf(s.id)!.level}${atSpeed(info[s.id])}`, info[s.id]?.edited ? 'Changed by you' : leftOut(info[s.id]?.changes ?? {}), () => loadStored(s)))); };
  const say = () => { const want = easierTargets(levelOf(of)?.level ?? 0), gone = want.filter(t => !rows.some(s => versionOf(s.id)!.level === t)), slow = rows.some(s => (allEasier()[s.id]?.speed ?? 1) < 1);
    status.textContent = [!rows.length ? 'I found no easier version that still sounds like this song.' : gone.length ? `At level ${gone.join(' and ')} too little of the song would be left, so I leave that out.` : '', slow ? 'A speed beside a level means that the version is that easy when it is played that slowly. It opens at that speed, and you can raise it.' : ''].filter(Boolean).join(' '); status.hidden = !status.textContent; again.hidden = false; };
  async function make(all: boolean) {
    const kept = rows, want = easierTargets(levelOf(of)?.level ?? 0); again.hidden = true; status.hidden = false; status.textContent = 'Making easier versions…'; if (all) rows = []; show();
    try { await makeVersions(of, want.filter(t => !rows.some(s => versionOf(s.id)!.level === t)), s => { rows = [...rows.filter(x => x.id !== s.id), s].sort((a, b) => versionOf(b.id)!.level - versionOf(a.id)!.level); show(); }, () => open); } catch { rows = kept; show(); toast('This song could not be made easier.'); }
    if (!open) { changed(); return; } say(); changed();
  }
  rows = sortVersions(await listSongs(), [of]).versions.get(of) ?? []; show(); if (easierDone(of)) say(); else await make(false);
}
