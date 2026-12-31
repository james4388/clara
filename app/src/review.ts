/** The coach on a recording: what went well, up to three things to work on, and one tap to hear or practise each. */
import { findPiece, review, transpose } from '../../engine/src/index.ts';
import type { Found, Review, Song, Spot } from '../../engine/src/index.ts';
import { h, sheetPanel } from './dom.ts';
import { loadBuiltIn, loadStored } from './library.ts';
import type { OpenSong } from './library.ts';
import { BUILT_INS } from './songs.ts';
import { isRecording, linkedPiece, linkPiece, listSongs, takeInfo, versionOf } from './store.ts';
import { bars, clock, foundText, foundTitle, reviewPraise } from './words.ts';

interface Choice { id: string; title: string; load(): Song }
const breathe = () => new Promise(ok => setTimeout(ok, 20));

export async function reviewPanel(open: OpenSong, door: { listen(sec: number): void; practise(piece: OpenSong, spot: Spot): void }): Promise<void> {
  let gone = false; const body = h('div.review', h('p', 'Listening to your recording…')), close = sheetPanel('Coach', [body], () => { gone = true; });
  await breathe();
  const songs: Choice[] = [...(await listSongs()).filter(s => s.id !== open.id && !isRecording(s)).map(s => ({ id: s.id, title: s.title, load: () => loadStored(s) })), ...BUILT_INS.map(b => ({ id: b.id, title: b.title, load: () => loadBuiltIn(b.id) }))];
  let known = linkedPiece(open.id), piece: Choice | null = songs.find(s => s.id === known) ?? null;
  if (known === null) { const all: { song: Song; ref: Choice }[] = []; for (const s of songs) { if (versionOf(s.id)) continue; try { all.push({ song: s.load(), ref: s }); } catch { /* not readable any more */ } await breathe(); if (gone) return; } piece = findPiece(open.song, all); linkPiece(open.id, piece?.id ?? ''); known = piece?.id ?? ''; }

  const show = async () => {
    body.replaceChildren(h('p', 'Listening to your recording…')); await breathe(); if (gone) return;
    // A take from Perform says which hand was played, and where the player went back.
    const own = takeInfo(open.id), take = own && piece && own.of === piece.id ? own : null;
    let song = piece?.load() ?? null; if (song && take?.shift) song = transpose(song, take.shift);
    const hands = take?.hands ?? 'both', r: Review = review(open.song, song && hands !== 'both' ? { ...song, notes: song.notes.filter(n => n.hand === hands) } : song, { once: take?.once });
    if (hands !== 'both') for (const f of r.found) if (f.spot) f.spot.hands = hands;
    // Compared with something else altogether, every note would look wrong.
    const off = r.share !== null && (r.share < 0.45 || (r.right ?? 1) < 0.5);
    const pick = h('select', { 'aria-label': 'The piece you played' }, h('option', { value: '' }, 'No piece, just listen'), ...songs.map(s => { const o = h('option', { value: s.id }, s.title); o.selected = s.id === piece?.id; return o; })); pick.addEventListener('change', () => { piece = songs.find(s => s.id === pick.value) ?? null; linkPiece(open.id, piece?.id ?? ''); void show(); });
    const item = (f: Found, i: number) => h('div.find', { class: i ? '' : 'first' }, h('b', foundTitle(f)), h('p', foundText(f, song ?? open.song)),
      h('div.finds', ...f.at.slice(0, 6).map(t => h('button.ghost', { type: 'button', 'aria-label': `Listen at ${clock(t)}`, onclick: () => { close(); door.listen(Math.max(0, t - 1.5)); } }, clock(t))), piece && song && f.spot ? h('button.primary', { type: 'button', onclick: () => { close(); door.practise({ id: piece!.id, song, shift: take?.shift }, f.spot!); } }, `Practice ${bars(f.spot.bar, f.spot.lastBar).toLowerCase()}`) : null));
    body.replaceChildren(
      ...(off ? [h('p', `This does not sound like ${piece!.title}. Pick the piece below, and I will compare again.`)] : [h('p.praise', reviewPraise(r)), ...(r.found.length ? [h('h3', r.found.length > 1 ? 'Work on these, the first one first' : 'Work on this'), ...r.found.map(item)] : [h('p', piece ? 'I found nothing that asks for work.' : 'Pick the piece below, and I can compare your notes with it.')])]),
      ...(r.slow && !off ? [h('p.note', `From ${clock(r.slow.from)} you played at about ${Math.round(r.slow.speed * 20) * 5}% of your speed before. That is a good way to learn it.`)] : []),
      h('div.row', h('span', 'Compared with'), pick), ...(piece && !own?.of ? [h('p.note', `In your song list, this recording is now with ${piece.title}.`)] : []), ...(songs.length ? [] : [h('p.note', 'Open the MIDI file of the piece in Clara, and it can be compared.')]));
  };
  await show();
}
