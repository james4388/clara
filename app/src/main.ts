import { scan } from '#scan';
import { COURSE } from '../../lessons/index.ts';
import { applyTheme, midi, probe, settings, sound } from './app.ts';
import { toast } from './dom.ts';
import { checkView, courseView, learnStrip, nextLesson, nextReview } from './course.ts';
import type { CourseDoor } from './course.ts';
import { editorView } from './editor.ts';
import { lessonView } from './lesson.ts';
import { importFile, libraryView, loadStored } from './library.ts';
import type { OpenSong } from './library.ts';
import { fromB64, native, onNative } from './platform.ts';
import { playerView } from './player.ts';
import { recordView } from './record.ts';
import { loadCourse } from './store.ts';
import type { LessonData } from '../../engine/src/index.ts';

const root = document.getElementById('app')!;
let view: { el: HTMLElement; leave(): void } | null = null;
function show(v: { el: HTMLElement; leave(): void }) { root.replaceChildren(v.el); view = v; }
function leave() { view?.leave(); view = null; document.querySelectorAll('.scrim').forEach(e => e.remove()); }
function library() { leave(); show(libraryView(player, scan, { view: v => { leave(); show(v); }, back: library, check: s => { void editor(s, 0); }, record: () => { leave(); show(recordView(library, player)); }, learn: () => learnStrip(doors(library), course) })); }
// Lessons go back to where they were opened from.
const doors = (back: () => void): CourseDoor => ({ back, lesson: (l, only) => lesson(l, back, only), check: () => { leave(); sound.unlock(); show(checkView({ ...doors(course), lesson: l => lesson(l, course) })); } });
function course() { leave(); show(courseView({ ...doors(course), back: library })); }
function lesson(l: LessonData, back: () => void, only = false) { leave(); sound.unlock(); show(lessonView(l, loadCourse(), { back, next: n => lesson(n, back, only), songs: library }, only ? nextReview : nextLesson, only)); }
function player(s: OpenSong) { leave(); show(playerView(s, library, editor, player, scan?.credits())); }
async function editor(s: OpenSong, tick: number) { const guide = await scan?.guide(s.id).catch(() => null); leave(); show(editorView(s, tick, player, guide ?? null)); }

applyTheme();
library();
addEventListener('pointerdown', () => sound.unlock(), { once: true });
document.addEventListener('gesturestart', e => e.preventDefault());
// Files dropped on the page or sent to the app from Files or Mail.
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) await openFile(f.name, new Uint8Array(await f.arrayBuffer())); });
onNative(m => {
  if (m.type === 'open') void openFile(m.name, fromB64(m.data));
  else if (m.type === 'back') {
    // The innermost thing first: a panel, then the screen, then the app.
    const panel = [...document.querySelectorAll('.scrim')].pop(), back = document.querySelector<HTMLElement>('[data-back]');
    if (panel) panel.dispatchEvent(new Event('closepanel')); else if (back) back.click(); else native('leave');
  }
});
async function openFile(name: string, data: Uint8Array) { try { const s = await importFile(name, data); player({ id: s.id, song: loadStored(s) }); } catch (e) { toast((e as Error).message, 5000); } }
native('hello');
// For the automated screen checks.
(window as unknown as { __fb: unknown }).__fb = { player, library, editor, settings, midi, probe, course, lesson, lessons: COURSE.lessons, loadCourse, check: () => doors(course).check() };
