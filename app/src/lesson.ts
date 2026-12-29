/** A lesson on screen: one step at a time, each with a card of words, something to play, and a word about how it went. */
import { autoFinger, buildTune, cutSong, diagnose, emptySong, finishLesson, judgeSound, makeReading, noteLabel, parsePitch, pickNote, readNote, reviewed, songTimes, steps, writeLine, atStep, finalStep } from '../../engine/src/index.ts';
import type { CourseState, HandChoice, LessonData, Mode, PracticeSettings, Song, SoundResult, Step } from '../../engine/src/index.ts';
import { mic, midi, onDevices, settings, sound, voice } from './app.ts';
import { h, icon } from './dom.ts';
import { handCard, moveCard } from './handcard.ts';
import { connectPanel, loadBuiltIn } from './library.ts';
import { staffPicture } from './staff.ts';
import { Stage } from './stage.ts';
import type { Look } from './stage.ts';
import { saveCourse } from './store.ts';
import { STRAND, firstPraise, heardBy, soundText, stepText } from './words.ts';

export interface LessonDoor { back(): void; next(l: LessonData): void; songs(): void }
const label = (p: number) => noteLabel(p, settings.labels === 'solfege' ? 'solfege' : 'letters').replace('♯', ' sharp').replace('♭', ' flat');
const wide = (notes: number[]): [number, number] => { let lo = Math.min(...notes), hi = Math.max(...notes); while (lo % 12) lo--; while (hi % 12 !== 11) hi++; if (hi - lo < 23) { if (lo > 48) lo -= 12; else hi += 12; } return [Math.max(21, lo), Math.min(108, hi)]; };

/** `only`: just the last step of a lesson, to see whether it still works. */
export function lessonView(l: LessonData, course: CourseState, door: LessonDoor, after: () => LessonData | null, only = false): { el: HTMLElement; leave(): void } {
  const all: Step[] = only ? [finalStep(l)!] : steps(l), stage = new Stage(), card = h('section.lcard'), acts = h('footer.lacts'), dots = h('div.ldots', { role: 'img' });
  let at = only ? 0 : Math.min(course.lessons[l.id]?.step ?? 0, all.length - 1), gone = false, score = 1, lastOk = true, timer = 0;
  const devBtn = h('button.status', { type: 'button', onclick: () => connectPanel() });
  const showDev = () => { devBtn.replaceChildren(icon(midi.names.length ? 'plug' : mic.state === 'on' ? 'mic' : 'plug', 19), h('span', midi.names[0] ?? (mic.state === 'on' ? 'Listening' : 'Connect piano'))); devBtn.classList.toggle('on', midi.names.length > 0 || mic.state === 'on'); };
  const offDev = onDevices(showDev); showDev();
  const el = h('main.lesson', h('header.bar', h('button.ib', { 'aria-label': 'Leave the lesson', 'data-back': true, onclick: () => door.back() }, icon('back')), h('div.title', h('strong', l.title), h('small', only ? 'A quick look back' : `Level ${l.level}, ${STRAND[l.strand].toLowerCase()}`)), dots, devBtn), card, stage.el, acts);

  const primary = (text: string, f: () => void, ic = '') => h('button.primary', { type: 'button', onclick: f }, ic ? icon(ic, 20) : null, text);
  const ghost = (text: string, f: () => void) => h('button.ghost', { type: 'button', onclick: f }, text);
  const say = (title: string, text: string | (Node | string | null)[] = '', extra: Node[] = []) => { card.replaceChildren(h('h2', title), ...(typeof text === 'string' ? (text ? [h('p', text)] : []) : text.filter(x => x !== null).map(x => (typeof x === 'string' ? h('p', x) : x))), ...extra); card.scrollTop = 0; };
  const mode = (m: 'words' | 'keys' | 'play') => { el.dataset.step = m; };
  const later = (f: () => void, ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => { if (!gone) f(); }, ms); };
  const next = () => { clearTimeout(timer); stage.stop(); if (at + 1 >= all.length) finish(); else { at++; if (!only) { atStep(course, l.id, at); saveCourse(course); } show(); } };
  const prev = () => { clearTimeout(timer); stage.stop(); if (at) { at--; show(); } };
  const backBtn = () => (at && !only ? ghost('Back', prev) : null);
  const put = (...b: (Node | null)[]) => acts.replaceChildren(...b.filter((x): x is Node => !!x));

  function show(): void {
    const s = all[at]; stage.onKey = () => {}; stage.onEnd = () => {}; stage.listen = []; stage.fall.hints.clear();
    dots.replaceChildren(...all.map((_, i) => h('i', { class: i < at ? 'done' : i === at ? 'here' : '' }))); dots.setAttribute('aria-label', `Step ${at + 1} of ${all.length}`);
    switch (s.do) {
      case 'tell': return tell(s);
      case 'check': { mode('words'); say(s.title ?? 'Check yourself', s.text ?? 'Clara cannot see you, so have a look yourself.', [h('div.checks', ...s.items.map(t => h('label.row', h('span', t), h('input', { type: 'checkbox' }))))]); put(backBtn(), primary('Go on', next)); return; }
      case 'find': return find(s);
      case 'name': return name(s);
      case 'echo': return echo(s);
      case 'sight': return sight(s, 0);
      case 'yours': { mode('words'); say('Your piece', s.text); put(backBtn(), primary('Choose a song', () => { finishLesson(course, l, 1, Date.now()); saveCourse(course); door.songs(); })); return; }
      case 'song': { const song = loadBuiltIn(s.song), b = songTimes(song).bars, part = s.bars ? cutSong(song, b[s.bars[0] - 1].start, b[s.bars[1] - 1].end) : song; return play({ do: 'play', tune: '', hands: s.hands, how: s.how, see: s.see, speed: s.speed, pass: s.pass, sound: s.sound, text: s.text, names: s.how === 'wait' }, part, s.bars ? `${song.title}, bars ${s.bars[0]} to ${s.bars[1]}` : song.title); }
      case 'learn': return next();
      default: { const song = buildTune(l.tunes![s.tune]); if (s.do === 'play') play(s, song); else play({ do: 'play', tune: s.tune, how: s.do === 'watch' ? 'watch' : 'flow', speed: s.do === 'tap' ? s.speed : undefined, see: s.do === 'tap' ? 'both' : s.see, text: s.do === 'watch' ? s.text : undefined, names: s.do === 'watch', click: s.do === 'tap' }, song, '', s.do === 'tap'); }
    }
  }

  // ---- words, with the keys they speak of
  function tell(s: Extract<Step, { do: 'tell' }>): void {
    const p = s.picture, keys = p?.keys?.map(k => { const [n, f] = k.split('/'); return [parsePitch(n), f ?? ''] as [number, string]; }) ?? [];
    say(s.title ?? '', s.text, [...(p?.staff ? [staffPicture(p.staff, 0, 1.7)] : []), ...(p?.fingers ? [handCard('numbers') ?? fingers()] : []), ...(p?.hand ? [handCard(p.hand)!] : []), ...(p?.moves ? [moveCard(p.moves)] : [])]);
    if (keys.length) { mode('keys'); stage.keyboard(wide(keys.map(k => k[0])), true, keys); stage.onKey = pitch => { if (keys.some(k => k[0] === pitch)) stage.fall.held.set(pitch, 'R'); }; } else mode('words');
    put(backBtn(), primary('Go on', next));
  }

  // ---- finding keys
  function find(s: Extract<Step, { do: 'find' }>): void {
    mode('keys'); let i = 0, wrong = 0, busy = false; const start = performance.now();
    const ask = () => {
      const k = s.ask[i], exact = /\d$/.test(k), p = parsePitch(exact ? k : k + '4'), ok = (x: number) => (exact ? x === p : x % 12 === p % 12);
      stage.keyboard([48, 83], false); say(`Play ${exact ? 'the' : 'any'} ${label(p)}`, `${i + 1} of ${s.ask.length}`); busy = false;
      stage.listen = Array.from({ length: 88 }, (_, x) => x + 21).filter(ok);
      stage.onKey = x => {
        if (busy) return;
        if (ok(x)) { busy = true; stage.fall.held.set(x, 'R'); later(() => { if (++i < s.ask.length) ask(); else { score = Math.max(0, 1 - wrong / s.ask.length); lastOk = true; stage.onKey = () => {}; say(wrong ? 'All found' : 'All found, first time', wrong ? `${wrong} ${wrong === 1 ? 'key was' : 'keys were'} not the one. It gets quicker each time.` : `In ${Math.round((performance.now() - start) / 1000)} seconds.`); put(ghost('Once more', show), primary('Go on', next)); } }, 420); }
        else { wrong++; stage.fall.held.set(x, 'wrong'); say(`Play ${exact ? 'the' : 'any'} ${label(p)}`, `That was ${label(x)}. ${'CDE'.includes(label(p)[0]) ? 'Look for the two black keys.' : 'Look for the three black keys.'}`); }
      };
    };
    put(backBtn(), ghost('Skip', next)); ask();
  }

  // ---- reading single notes
  function name(s: Extract<Step, { do: 'name' }>): void {
    const notes = s.notes.map(parsePitch), count = s.count ?? 10; let i = 0, last = -1, right = 0; mode('keys');
    const ask = () => {
      const p = pickNote(course, notes, last, Math.random), t = performance.now(); let first = true, busy = false; last = p;
      stage.keyboard(wide(notes), false); stage.listen = [p]; const text = nameOf(s, p);
      const draw = (words: string) => say('Which key is this?', [words], [staffPicture([text], s.key ?? 0, 2)]); draw(`${i + 1} of ${count}`);
      stage.onKey = x => {
        if (busy) return;
        if (x === p) { busy = true; stage.fall.held.set(x, 'R'); if (first) right++; readNote(course, p, first, performance.now() - t); later(() => { if (++i < count) ask(); else { saveCourse(course); score = right / count; lastOk = score >= 0.7; stage.onKey = () => {}; say(`${right} of ${count} at once`, lastOk ? 'The notes that took longest will come back more often.' : 'Take your time. Find the nearest note you know, then count up or down.'); put(ghost('Once more', show), primary('Go on', next)); } }, 420); }
        else { first = false; stage.fall.held.set(x, 'wrong'); draw(x % 12 === p % 12 ? `Right name, but ${x < p ? 'higher up' : 'lower down'} on the piano.` : `That was ${label(x)}. This one is ${label(p)}.`); }
      };
    };
    put(backBtn(), ghost('Skip', next)); ask();
  }
  const nameOf = (s: { notes: string[] }, p: number) => s.notes.find(n => parsePitch(n) === p)!;

  // ---- by ear
  function echo(s: Extract<Step, { do: 'echo' }>): void {
    mode('keys'); let i = 0, right = 0;
    const lines = s.lines.map(x => { const t = emptySong(); writeLine(t, s.hand ?? 'R', x); return t; }), every = lines.flatMap(t => t.notes.map(n => n.pitch));
    const ask = () => {
      const notes = lines[i].notes; let k = 0, slips = 0, open = false;
      stage.keyboard(wide(every), settings.keyLabels, [[notes[0].pitch, '']]);
      const hear = () => { open = false; k = 0; sound.unlock(); let end = 0; for (const n of notes) { const t = 350 + (n.start / 480) * 600; voice.play(n.pitch, 80, performance.now() + t, (n.dur / 480) * 600 * 0.95); end = t + (n.dur / 480) * 600; } say('Listen', 'It starts on the marked key.'); later(() => { open = true; stage.listen = [notes[0].pitch]; say('Now you', `Play it back. ${i + 1} of ${lines.length}`); }, end); };
      put(backBtn(), ghost('Hear it again', hear), ghost('Skip', next)); hear();
      stage.onKey = x => {
        if (!open) return;
        if (x === notes[k].pitch) { stage.fall.held.set(x, 'R'); k++; if (k < notes.length) stage.listen = [notes[k].pitch]; else { open = false; if (!slips) right++; later(() => { if (++i < lines.length) ask(); else { score = right / lines.length; lastOk = true; say(`${right} of ${lines.length} by ear`, 'Playing what you hear is worth as much as reading.'); put(ghost('Once more', show), primary('Go on', next)); } }, 600); } }
        else { stage.fall.held.set(x, 'wrong'); slips++; if (slips % 3 === 0) hear(); else { say('Not quite', `Was it ${x < notes[k].pitch ? 'higher' : 'lower'}? Start again from the marked key.`); k = 0; } }
      };
    };
    ask();
  }

  // ---- something new to read
  function sight(s: Extract<Step, { do: 'sight' }>, done: number): void {
    const count = s.count ?? 1, song = makeReading(s.level, Date.now() % 1e9), how: Mode = s.level <= 3 || (mic.state === 'on' && !midi.names.length) ? 'wait' : 'perform';
    play({ do: 'play', tune: '', how, see: 'sheet', speed: s.speed, pass: 0.8, text: done ? undefined : 'You have not seen this one before. Look it over, then play slowly and keep going.' }, song, count > 1 ? `Something new, ${done + 1} of ${count}` : 'Something new', false, { start: startAt(song), more: () => sight(s, done), then: done + 1 < count ? () => sight(s, done + 1) : next });
  }
  /** Which finger goes where, to begin. */
  function startAt(song: Song): string { return (['R', 'L'] as const).map(x => { const n = song.notes.find(m => m.hand === x); return n && n.finger ? `${x === 'R' ? 'Right' : 'Left'} hand: finger ${n.finger} on ${label(n.pitch)}.` : ''; }).filter(Boolean).join(' '); }

  // ---- playing a tune
  function play(s: Extract<Step, { do: 'play' }>, song: Song, title = '', tap = false, o: { start?: string; more?: () => void; then?: () => void } = {}): void {
    mode('play'); autoFinger(song);
    const how: Mode = s.how ?? 'flow', see = s.see ?? 'notes', hands: HandChoice = s.hands ?? 'both', bar = songTimes(song).bars[0], beats = Math.max(2, Math.round((bar.end - bar.start) / bar.beat)), look: Look = { see, names: !!s.names && see !== 'sheet', fingers: see !== 'nothing' && !o.start, quiet: how !== 'watch' && how !== 'wait' && (see === 'sheet' || see === 'nothing') };
    let speed = s.speed ?? (how === 'watch' ? 1 : how === 'wait' ? 0.7 : 1), fails = 0;
    const st = (): Partial<PracticeSettings> => ({ mode: how, hands: how === 'watch' ? 'both' : hands, speed, metronome: !!s.click && how === 'flow', countInBeats: how === 'flow' ? beats : 0, anyKey: tap, playOther: how !== 'wait' && hands !== 'both' && !(mic.state === 'on' && !midi.names.length && !mic.headphones) });
    const two = song.notes.some(n => n.hand === 'R') && song.notes.some(n => n.hand === 'L'), who = !two || hands === 'both' ? '' : hands === 'R' ? 'Right hand. ' : 'Left hand. ';
    const head = title || song.title, what = tap ? 'Tap the rhythm on any key.' : how === 'watch' ? 'Listen and watch.' : how === 'wait' ? `${who}Clara waits for you.` : how === 'perform' ? 'Take your own time. Clara follows you.' : see === 'nothing' ? 'From memory. Nothing falls this time.' : see === 'sheet' ? 'Read it from the staff. Nothing falls this time.' : `${who}In time with the click.`;
    const words = s.text ?? what, title2 = head || (tap ? 'Tap the rhythm' : how === 'watch' ? 'Listen first' : how === 'wait' ? 'Find the notes' : see === 'nothing' ? 'From memory' : see === 'sheet' ? 'From the staff' : 'In time');
    const ready = () => {
      stage.load(song, st(), look); say(title2, [words, s.text && s.text !== what && !tap && how !== 'watch' ? what : null, o.start || null].filter((x): x is string => !!x));
      put(backBtn(), o.more ? ghost('Another one', o.more) : null, primary(how === 'watch' ? 'Play it to me' : 'Start', go, 'play'));
      if (how !== 'watch') stage.onKey = () => go();
      if (how === 'wait') go();
    };
    const go = () => { stage.onKey = () => {}; stage.again(); stage.start(); put(backBtn(), ghost('Start again', () => { stage.again(); ready(); }), how === 'watch' ? primary('Go on', next) : ghost('Skip', o.then ?? next)); };
    stage.onEnd = () => {
      if (how === 'watch') { put(backBtn(), ghost('Hear it again', go), primary('Go on', next)); return; }
      const g = stage.take.grade(), need = s.pass ?? (how === 'wait' ? 0.8 : tap ? 0.75 : 0.8), notes = g.score >= need, d = diagnose(stage.take);
      let snd: SoundResult | null = null; if (s.sound && stage.take.source === 'midi' && !(s.sound.kind === 'pedal' && !s.sound.at.length)) { snd = judgeSound(stage.take, s.sound); if (snd.note === 'few') snd = null; }
      const ok = notes && (!snd || snd.passed); if (!ok) fails++; score = g.score; lastOk = ok; if (look.quiet) stage.reveal();
      const pct = Math.round(g.score * 100), lines: string[] = [];
      if (notes && g.score > 0.97) lines.push(how === 'wait' ? 'Every note right the first time.' : 'Every note in its place.'); else lines.push(tap ? `${g.total - g.missed} of ${g.total} beats, ${g.early} early and ${g.late} late.` : how === 'flow' ? `${g.hit} of ${g.total} notes${g.early + g.late ? `, ${g.early} early and ${g.late} late` : ''}.` : `${g.clean} of ${g.total} notes right the first time.`);
      if (snd) lines.push(soundText(snd)); else if (s.sound && stage.take.source !== 'midi' && at === all.length - 1) lines.push(heardBy[stage.take.source]);
      const tip = tap ? '' : stepText(d, song); if (!notes && tip) lines.push(tip); else if (notes && !snd && firstPraise(d) && g.score <= 0.97) lines.push(firstPraise(d));
      if (!notes && fails >= 2 && how === 'flow' && speed > 0.45) { speed = Math.max(0.4, Math.round(speed * 0.85 * 20) / 20); lines.push(`Next time a little slower, at ${Math.round(speed * 100)}%.`); }
      say(ok ? (g.score > 0.97 ? 'Beautiful' : 'That works') : notes ? 'The notes are there' : `${pct}%, once more`, lines);
      const redo = () => { stage.load(song, st(), look); go(); }, on = o.then ?? next;
      put(backBtn(), ok ? ghost('Once more', redo) : ghost('Go on anyway', on), !ok && see !== 'notes' && !o.start ? ghost('See the notes fall', () => { stage.load(song, { ...st(), mode: 'wait', countInBeats: 0, metronome: false }, { see: 'notes', names: true, fingers: true, quiet: false }); go(); }) : null, ok ? primary('Go on', on) : primary('Once more', redo, 'play'));
    };
    ready();
  }

  // ---- the end
  function finish(): void {
    const now = Date.now();
    if (only) { reviewed(course, l.id, lastOk, now); saveCourse(course); mode('words'); say(lastOk ? 'Still there' : 'It needs another look', lastOk ? 'This one can rest for longer now.' : 'No harm done. It comes back tomorrow.'); const n = after(); put(ghost('Back to the lessons', () => door.back()), n ? primary('Next one', () => door.next(n)) : null); return; }
    if (lastOk) finishLesson(course, l, score, now); else atStep(course, l.id, all.length - 1); saveCourse(course);
    mode('words'); dots.replaceChildren(...all.map(() => h('i.done')));
    say(lastOk ? 'Lesson done' : 'Nearly there', [lastOk ? `You can now: ${l.goal.charAt(0).toLowerCase()}${l.goal.slice(1)}.` : 'The last step is not settled yet, so this lesson stays open. Come back to it whenever you like.', lastOk ? 'Clara will ask for it again in a day or so, to see if it stuck.' : null].filter((x): x is string => !!x));
    const n = after(); put(ghost('Back to the lessons', () => door.back()), n && n.id !== l.id ? primary(`Next: ${n.title}`, () => door.next(n)) : null);
  }

  show();
  return { el, leave() { gone = true; clearTimeout(timer); offDev(); stage.leave(); } };
}

/** Two hands with numbered fingers. */
function fingers(): HTMLElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 330 150'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Both hands from above. The thumbs are number 1 and the little fingers number 5.');
  const tall = [58, 104, 118, 108, 80], xs = [118, 88, 66, 44, 22]; let s = '';
  for (const right of [false, true]) { for (let i = 0; i < 5; i++) { const x = right ? 330 - xs[i] : xs[i], top = 128 - tall[i]; s += `<g><rect x="${x - 9}" y="${top}" width="18" height="${tall[i]}" rx="9" class="${right ? 'fr' : 'fl'}" ${i === 0 ? `transform="rotate(${right ? -28 : 28} ${x} 128)"` : ''}/></g>`; const a = i === 0 ? (right ? -28 : 28) * Math.PI / 180 : 0, ty = 128 - (tall[i] - 12), dx = i === 0 ? Math.sin(a) * (128 - ty) : 0, y = i === 0 ? 128 - Math.cos(a) * (128 - ty) : ty; s += `<text x="${x + dx}" y="${y + 5}" text-anchor="middle">${i + 1}</text>`; } s += `<rect x="${right ? 330 - 108 : 12}" y="96" width="96" height="46" rx="18" class="${right ? 'fr' : 'fl'}"/><text class="n" x="${right ? 330 - 60 : 60}" y="125" text-anchor="middle">${right ? 'Right' : 'Left'}</text>`; }
  svg.innerHTML = s; return h('div.fingers', svg);
}
