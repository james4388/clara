import { scan } from '#scan';
import { COURSE } from '../../lessons/index.ts';
import { applyTheme, midi, probe, settings, sound } from './app.ts';
import { Arrivals } from './arrive.ts';
import type { Arrival } from './arrive.ts';
import { toast } from './dom.ts';
import type { View } from './dom.ts';
import { checkView, courseView, learnStrip, nextLesson, nextReview } from './course.ts';
import type { CourseDoor } from './course.ts';
import { editorView } from './editor.ts';
import { lessonView } from './lesson.ts';
import { importFile, libraryView, loadStored } from './library.ts';
import type { OpenSong } from './library.ts';
import { fromB64, native, onNative } from './platform.ts';
import { playerView } from './player.ts';
import { recordView } from './record.ts';
import { listSongs, loadCourse } from './store.ts';
import type { StoredSong } from './store.ts';
import type { LessonData } from '../../engine/src/index.ts';

const root = document.getElementById('app')!;
let view: View | null = null, playing = '';
function show(v: View) { root.replaceChildren(v.el); view = v; }
function leave() { view?.leave(); view = null; playing = ''; document.querySelectorAll('.scrim').forEach(e => e.remove()); }
function library() { leave(); show(libraryView(player, scan, { view: v => { leave(); show(v); }, back: library, check: s => { void editor(s, 0); }, record: () => { leave(); show(recordView(library, player)); }, learn: () => learnStrip(doors(library), course) })); }
// Lessons go back to where they were opened from.
const doors = (back: () => void): CourseDoor => ({ back, lesson: (l, only) => lesson(l, back, only), check: () => { leave(); sound.unlock(); show(checkView({ ...doors(course), lesson: l => lesson(l, course) })); } });
function course() { leave(); show(courseView({ ...doors(course), back: library })); }
function lesson(l: LessonData, back: () => void, only = false) { leave(); sound.unlock(); show(lessonView(l, loadCourse(), { back, next: n => lesson(n, back, only), songs: library }, only ? nextReview : nextLesson, only)); }
function player(s: OpenSong) { leave(); show(playerView(s, () => (s.back ? player(s.back) : library()), editor, player, scan?.credits())); playing = s.id; }
async function editor(s: OpenSong, tick: number) { const guide = await scan?.guide(s.id).catch(() => null); leave(); show(editorView(s, tick, player, guide ?? null)); }

applyTheme();
library();
addEventListener('pointerdown', () => sound.unlock(), { once: true });
document.addEventListener('gesturestart', e => e.preventDefault());
// Files dropped on the page or sent to the app from Files or Mail.
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); const files = [...(e.dataTransfer?.files ?? [])]; if (files.length) await openFiles(await Promise.all(files.map(async f => ({ name: f.name, data: await f.arrayBuffer().then(b => new Uint8Array(b), () => null) })))); });
const arrivals = new Arrivals(openFiles);
onNative(m => {
  if (m.type === 'open') arrivals.add(m, fromB64);
  else if (m.type === 'back') {
    // The innermost thing first: a panel, then the screen, then the app.
    const panel = [...document.querySelectorAll('.scrim')].pop(), back = document.querySelector<HTMLElement>('[data-back]');
    if (panel) panel.dispatchEvent(new Event('closepanel')); else if (back) back.click(); else native('leave');
  }
});
/** One file opens as a song, several go into the list. Work that would be lost stays on the screen, and the songs wait in the list. */
async function openFiles(files: Arrival[]) {
  const have = await listSongs(), songs: StoredSong[] = [], sorry: string[] = [];
  for (const f of files) try { if (!f.data) throw new Error('This file could not be opened.'); songs.push(await importFile(f.name, f.data, have)); } catch (e) { sorry.push(`${f.name}: ${(e as Error).message}`); }
  const failed = !sorry.length ? '' : files.length === 1 ? sorry[0] : sorry.length === 1 ? `Not opened: ${sorry[0]}` : `${sorry.length} of ${files.length} files could not be opened.`;
  if (!songs.length) { toast(failed, 6000); return; }
  const one = files.length === 1 ? songs[0] : null, there = one ? `“${one.title}” is in your songs` : `${songs.length === 1 ? '1 song is' : `${songs.length} songs are`} in your list`;
  const busy = view?.busy?.();
  if (busy) { toast(`${there}. ${busy}${failed && ` ${failed}`}`, 6000); return; }
  if (one && playing === one.id) return; // on the screen already, at the place they were
  // Panels first, so that a name typed there is kept.
  document.querySelectorAll('.scrim').forEach(p => p.dispatchEvent(new Event('closepanel')));
  if (one) player({ id: one.id, song: loadStored(one) }); else { library(); toast(`${there}.${failed && ` ${failed}`}`, 6000); }
}
native('hello');
// For the automated screen checks.
(window as unknown as { __fb: unknown }).__fb = { player, library, editor, settings, midi, probe, course, lesson, lessons: COURSE.lessons, loadCourse, check: () => doors(course).check() };
