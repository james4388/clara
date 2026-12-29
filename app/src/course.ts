/** The path of lessons, the check that finds where to start on it, and the part of the first screen that leads there. */
import { COURSE } from '../../lessons/index.ts';
import { LEVEL_CHECK, STARTS } from '../../lessons/check.ts';
import { Ladder, STRANDS, buildTune, doneOn, dueLessons, makeReading, songTimes, upNext } from '../../engine/src/index.ts';
import type { LessonData, MoveName, Song } from '../../engine/src/index.ts';
import { mic, midi } from './app.ts';
import { h, icon, sheetPanel } from './dom.ts';
import { moveCard } from './handcard.ts';
import { MOVES } from './moves.ts';
import { connectPanel, levelOf } from './library.ts';
import { BUILT_INS } from './songs.ts';
import { Stage } from './stage.ts';
import { listSongs, loadCourse, loadProgress, saveCourse } from './store.ts';
import { STRAND, minutes } from './words.ts';

export interface CourseDoor { back(): void; lesson(l: LessonData, only?: boolean): void; check(): void }
export const lessonById = (id: string) => COURSE.lessons.find(l => l.id === id);
export const nextLesson = (): LessonData | null => upNext(COURSE, loadCourse())[0] ?? null;
export const nextReview = (): LessonData | null => dueLessons(COURSE, loadCourse(), Date.now(), 1)[0] ?? null;
const started = () => { const s = loadCourse(); return s.checked > 0 || Object.keys(s.lessons).length > 0; };
const stageOf = (level: number) => COURSE.stages.find(s => s.levels.includes(level))!.name;

function lead(l: LessonData, open: () => void, text: string): HTMLElement {
  return h('button.lead', { type: 'button', onclick: open }, h('span.num', String(l.level)), h('span.what', h('small', text), h('strong', l.title), h('span', `${l.goal}. ${minutes(l)}.`)), icon('next', 24));
}
/** On the first screen: where they are, and one tap to go on. */
export function learnStrip(door: CourseDoor, all: () => void): HTMLElement {
  const s = loadCourse(), box = h('section.learn');
  if (!started()) { box.append(h('div.learnhead', h('h2', 'Lessons'), h('button.ghost', { type: 'button', onclick: all }, 'See all')), h('div.lead.first', h('span.what', h('strong', 'From your first note to concert pieces'), h('span', 'Nine levels, in short lessons. Start at the beginning, or let Clara find your level.')), h('div.two', h('button.ghost', { type: 'button', onclick: () => door.lesson(COURSE.lessons[0]) }, 'Start at the beginning'), h('button.primary', { type: 'button', onclick: door.check }, 'Find my level')))); return box; }
  const next = upNext(COURSE, s), due = dueLessons(COURSE, s, Date.now(), 3), now = s.lessons[next[0]?.id ?? '']?.step;
  box.append(h('div.learnhead', h('h2', 'Lessons'), h('button.ghost', { type: 'button', onclick: all }, 'See all')),
    h('div.leads', ...next.map((l, i) => lead(l, () => door.lesson(l), i === 0 ? (now ? 'Carry on' : `Next, ${STRAND[l.strand].toLowerCase()}`) : `To catch up, ${STRAND[l.strand].toLowerCase()}`)),
      ...(due.length ? [h('button.lead.again', { type: 'button', onclick: () => door.lesson(due[0], true) }, h('span.num', icon('turn', 22)), h('span.what', h('small', 'Quick look back'), h('strong', due[0].title), h('span', due.length > 1 ? `One of ${due.length} to see if they stuck.` : 'To see if it stuck.')), icon('next', 24))] : [])));
  if (!next.length) box.append(h('p.note', 'You have been through every lesson. The quick looks back keep them fresh.'));
  return box;
}

export function courseView(door: CourseDoor): { el: HTMLElement; leave(): void } {
  const s = loadCourse(), next = upNext(COURSE, s), here = next[0]?.level ?? 1, known = STRANDS.filter(x => s.levels[x]);
  const list = h('div.levels', ...COURSE.stages.flatMap(st => [h('h2', st.name), ...st.levels.map(n => {
    const v = COURSE.levels.find(x => x.level === n)!, d = doneOn(COURSE, s, n), body = h('div.lessons', ...COURSE.lessons.filter(l => l.level === n).map(l => {
      const m = s.lessons[l.id]; return h('button.lrow', { type: 'button', onclick: () => door.lesson(l), class: m?.done ? 'done' : next.some(x => x.id === l.id) ? 'here' : '' }, h('span.tick', m?.done ? icon('check', 18) : null), h('span.what', h('strong', l.title), h('span', l.goal)), h('small', STRAND[l.strand]), h('small.min', minutes(l)));
    }));
    const box = h('details.level', { open: n === here || next.some(l => l.level === n) }, h('summary', h('span.num', String(n)), h('strong', v.title), h('span.count', d.done === d.of ? 'Done' : d.done ? `${d.done} of ${d.of}` : `${d.of} lessons`)), body);
    return box;
  })]));
  const el = h('main.library.course',
    h('header.lib', h('div.chead', h('button.ib', { 'aria-label': 'Back to songs', 'data-back': true, onclick: () => door.back() }, icon('back')), h('h1', 'Lessons'))),
    h('div.libacts', h('button.primary', { type: 'button', onclick: door.check }, s.checked ? 'Check my level again' : 'Find my level'), h('button.ghost', { type: 'button', onclick: () => { sheetPanel('Watch the hand', [moveCard(Object.keys(MOVES) as MoveName[])]); } }, 'Watch the hand')),
    known.length ? h('dl.facts.where', ...known.flatMap(x => [h('dt', STRAND[x]), h('dd', `Level ${s.levels[x]}`)])) : null,
    list, h('p.note', 'Nothing is locked, so open whatever you like. Clara cannot see your hands. For posture and tension, a teacher is still the best judge.'));
  return { el, leave() {} };
}

/** The highest level of a song they have played well at something like full speed. */
async function levelFromSongs(): Promise<{ level: number; title: string } | null> {
  let best: { level: number; title: string } | null = null;
  const see = (id: string, title: string) => { const p = loadProgress(id); if (!p.runs.some(r => (r.mode === 'flow' || r.mode === 'perform') && r.hands === 'both' && r.accuracy >= 0.88 && r.speed >= 0.75 && r.total >= 40)) return; const l = Math.round(levelOf(id)?.level ?? 0); if (l && (!best || l > best.level)) best = { level: l, title }; };
  for (const b of BUILT_INS) see(b.id, b.title); for (const s of await listSongs()) see(s.id, s.title);
  return best;
}

/** Finds a level for playing and another for reading, in a few short rounds. */
export function checkView(door: CourseDoor): { el: HTMLElement; leave(): void } {
  const stage = new Stage(), card = h('section.lcard'), acts = h('footer.lacts'), s = loadCourse(); let gone = false;
  const el = h('main.lesson', { 'data-step': 'words' }, h('header.bar', h('button.ib', { 'aria-label': 'Leave the check', 'data-back': true, onclick: () => door.back() }, icon('back')), h('div.title', h('strong', 'Find my level'), h('small', 'A few minutes'))), card, stage.el, acts);
  const say = (title: string, text: string[], extra: Node[] = []) => card.replaceChildren(h('h2', title), ...text.map(t => h('p', t)), ...extra), put = (...b: Node[]) => acts.replaceChildren(...b);
  const btn = (kind: 'primary' | 'ghost', text: string, f: () => void) => h(`button.${kind}`, { type: 'button', onclick: f }, text);
  let play = 0, read = 0, timing = 1;

  function ask() {
    el.dataset.step = 'words'; say('What do you play now?', ['Pick the closest. The next few minutes will show the rest.'], [h('div.starts', ...STARTS.map(x => btn('ghost', x.text, () => { if (!x.level) { begin(); return; } ready(x.level); })))]); put();
  }
  function begin() { s.levels = { play: 1, read: 1, rhythm: 1, sound: 1 }; s.checked = Date.now(); saveCourse(s); door.lesson(COURSE.lessons[0]); }
  function ready(from: number) {
    if (!midi.names.length && mic.state !== 'on') { say('First, your piano', ['The check needs to hear you. Connect your piano by Bluetooth or cable, or let Clara listen with the microphone. You can also play on the screen, but it will place you too low.']); put(btn('ghost', 'Use the screen', () => playing(new Ladder(from))), btn('primary', 'Connect', () => { connectPanel(); put(btn('ghost', 'Use the screen', () => playing(new Ladder(from))), btn('primary', 'Go on', () => playing(new Ladder(from)))); })); }
    else playing(new Ladder(from));
  }
  /** One thing to play. `ok` decides whether it worked. */
  function round(song: Song, title: string, text: string[], sheet: boolean, done: (ok: boolean) => void) {
    el.dataset.step = 'play'; const bar = songTimes(song).bars[0], beats = Math.max(2, Math.round((bar.end - bar.start) / bar.beat)); let again = !sheet;
    const load = (watch: boolean) => stage.load(song, watch ? { mode: 'watch' } : { mode: sheet ? 'perform' : 'flow', hands: 'both', speed: 1, metronome: !sheet, countInBeats: beats }, { see: sheet ? 'sheet' : 'notes', names: !sheet, fingers: !sheet, quiet: sheet });
    const go = () => { stage.onKey = () => {}; stage.again(); stage.start(); put(btn('ghost', 'This is too hard', () => { stage.stop(); done(false); })); };
    const intro = () => { load(false); say(title, text); stage.onKey = sheet ? () => go() : () => {}; put(btn('ghost', 'This is too hard', () => done(false)), ...(sheet ? [] : [btn('ghost', 'Listen first', () => { load(true); stage.onEnd = () => { stage.onEnd = judge; intro(); }; stage.start(); put(btn('primary', 'I am ready', () => { stage.stop(); stage.onEnd = judge; intro(); })); })]), btn('primary', 'Start', go)); };
    const judge = () => {
      const g = stage.take.grade(), hits = stage.take.tries.filter(t => t.at !== null), first = hits[0], last = hits.at(-1), T = stage.session.tempo, took = first && last ? (last.at! - first.at!) / 1000 : 0, want = first && last ? T.toSec(last.note.start) - T.toSec(first.note.start) : 0;
      // Reading at a crawl is not reading yet at that level.
      const ok = g.score >= (sheet ? 0.8 : 0.7) && (!sheet || took <= want * 2.6); if (!sheet && g.hit) timing = Math.min(1, 1 - (g.early + g.late) / g.hit);
      if (!ok && again && g.score > 0.4) { again = false; intro(); say('Once more?', ['The second try counts just as much.']); return; }
      done(ok);
    };
    stage.onEnd = judge; intro();
  }
  function playing(l: Ladder) {
    const c = LEVEL_CHECK.find(x => x.level === l.at)!, song = buildTune(lessonById(c.lesson)!.tunes![c.tune]);
    round(song, l.tries ? (l.tries % 2 ? 'And this one' : 'One more') : 'Part one: playing', l.tries ? ['Listen first if you like, then play along.'] : ['A few short things to play in time. They get harder or easier, depending on how it goes.', 'Nobody is meant to manage all of them.'], false, ok => { l.answer(ok); if (l.done) { play = l.level; reading(new Ladder(Math.max(1, Math.min(3, play))), true); } else playing(l); });
  }
  function reading(l: Ladder, first = false) {
    const go = () => round(makeReading(l.at, Date.now() % 1e9), first ? 'Part two: reading' : 'Read this one', ['It was made up just now, so you cannot know it. Look at it for a moment, then play it at your own speed.'], true, ok => { l.answer(ok); if (l.done) { read = l.level; void result(); } else reading(l); });
    if (first) { el.dataset.step = 'words'; stage.stop(); say('Part two: reading', ['Now from the staff, with no falling notes. If you have never read music, that is fine. Say so, and Clara starts you there.']); put(btn('ghost', 'I cannot read music yet', () => { read = 0; void result(); }), btn('primary', 'Go on', go)); } else go();
  }
  async function result() {
    stage.stop(); const song = await levelFromSongs(); if (gone) return; const own = song && song.level > play ? song : null, p = Math.max(1, play, own?.level ?? 0), r = Math.max(1, read);
    s.levels = { play: p, read: r, rhythm: timing >= 0.6 ? p : Math.max(1, p - 2), sound: Math.max(1, p - 2) }; s.checked = Date.now(); saveCourse(s);
    const next = upNext(COURSE, s); el.dataset.step = 'words';
    say(`${stageOf(p)}, level ${p}`, [own ? `The short rounds put you at level ${Math.max(1, play)}, but you play ${own.title} well, and that is a level ${own.level}.` : 'That is where your playing is now.', r < p - 1 ? `Your reading is at level ${r}. Falling notes do not train it, so it gets lessons of its own beside the rest.` : `Your reading is at level ${r}, so the two go hand in hand.`], [h('dl.facts.where', ...STRANDS.flatMap(x => [h('dt', STRAND[x]), h('dd', `Level ${s.levels[x]}`)]))]);
    put(btn('ghost', 'See all lessons', () => door.back()), ...(next[0] ? [btn('primary', `Start with ${next[0].title}`, () => door.lesson(next[0]))] : []));
  }
  ask();
  return { el, leave() { gone = true; stage.leave(); } };
}
