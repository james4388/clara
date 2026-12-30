import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fb from '../src/index.ts';

function tune() {
  const s = fb.emptySong('Tune');
  fb.writeLine(s, 'R', 'e4/3:1 e4/3 f4/4 g4/5 | g4/5 f4/4 e4/3 d4/2 | c4/1 c4/1 d4/2 e4/3 | e4/3:3/2 d4/2:1/2 d4/2:2');
  fb.writeLine(s, 'L', 'c3+g3:4 | g2+g3 | c3+g3 | g2+g3:2 c3+g3:2');
  s.endTick = 480 * 16;
  return s;
}

/** Plays a session with a scripted player. */
function run(session: fb.PracticeSession, player: (n: fb.Note) => { pitch: number; late: number } | null, maxMs = 600000) {
  const ev: fb.PracticeEvent[] = [];
  session.on(e => ev.push(e));
  const queue: { at: number; pitch: number }[] = [];
  const planned = new Set<number>();
  let t = 1000;
  session.play(t);
  while (session.playing && t < maxMs) {
    t += 8;
    for (const n of session.expectedSoon(0.5)) {
      if (planned.has(n.id)) continue;
      const inMs = ((session.tempo.toSec(n.start) - session.sec) * 1000) / session.settings.speed;
      if (inMs > 50) continue;
      planned.add(n.id);
      const p = player(n);
      if (p) queue.push({ at: t + inMs + p.late, pitch: p.pitch });
    }
    session.advance(t);
    for (const q of queue.filter(q => q.at <= t)) { session.noteOn(q.pitch, 80, q.at); queue.splice(queue.indexOf(q), 1); }
    if (ev.at(-1)?.type === 'loop') planned.clear();
  }
  return { ev, t };
}

test('MIDI round trip keeps notes, hands, fingers, tempo and meter', () => {
  const s = tune();
  s.tempos.push({ tick: 1920, bpm: 72.5 }); s.keys.push({ tick: 0, fifths: -3, minor: true }); s.markers.push({ tick: 960, text: 'Chorus é' });
  s.pedals.push({ tick: 0, down: true, part: 0 }, { tick: 900, down: false, part: 0 });
  const r = fb.readMidi(fb.writeMidi(s));
  assert.equal(r.title, 'Tune');
  const flat = (x: fb.Song) => x.notes.map(n => [n.pitch, n.start, n.dur, n.hand, n.finger].join());
  assert.deepEqual(flat(r), flat(s));
  assert.ok(Math.abs(r.tempos[1].bpm - 72.5) < 0.01);
  assert.deepEqual(r.keys, s.keys); assert.deepEqual(r.markers, s.markers);
  assert.equal(r.notes.find(n => n.finger)!.fingerSource, 'file');
  assert.deepEqual(r.pedals.map(p => p.down), [true, false]);
});

test('MIDI reader survives damaged and odd files', () => {
  const b = fb.writeMidi(tune());
  for (let cut = 14; cut < b.length; cut += 7) fb.readMidi(b.slice(0, cut));
  assert.throws(() => fb.readMidi(new Uint8Array([1, 2, 3])), /not a MIDI/);
  // running status, note-on with velocity 0 as release, RIFF wrapper
  const trk = [0, 0x90, 60, 80, 0x60, 60, 0, 0, 64, 80, 0x60, 64, 0, 0, 0xff, 0x2f, 0];
  const f = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x52, 0x4d, 0x49, 0x44, 0x64, 0x61, 0x74, 0x61, 0, 0, 0, 0, 0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, trk.length, ...trk];
  const s = fb.readMidi(new Uint8Array(f));
  assert.deepEqual(s.notes.map(n => [n.pitch, n.start, n.dur]), [[60, 0, 96], [64, 96, 96]]);
  let x = 5; const noise = Uint8Array.from({ length: 4000 }, () => (x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8);
  noise.set(b.slice(0, 30)); fb.readMidi(noise);
});

test('text fingerings are read when they sit on notes, and lyrics are not', () => {
  const mk = (texts: string[]) => {
    const ev: number[] = [];
    texts.forEach((t, i) => { ev.push(i ? 0x60 : 0, 0xff, 5, t.length, ...[...t].map(c => c.charCodeAt(0)), 0, 0x90, 60 + i, 80, 0x60, 0x80, 60 + i, 0); });
    // deltas: the text of note i+1 follows 0x60 after the release
    ev.push(0, 0xff, 0x2f, 0);
    return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, ev.length, ...ev]);
  };
  assert.deepEqual(fb.readMidi(mk(['1', '2', '3', '1'])).notes.map(n => n.finger), [1, 2, 3, 1]);
  assert.deepEqual(fb.readMidi(mk(['la', '2', 'love', 'me'])).notes.map(n => n.finger), [0, 0, 0, 0]);
});

test('a one-track piano file is split into hands', () => {
  const s = tune();
  const notes = s.notes; const want = notes.map(n => n.hand);
  const got = fb.splitHands(notes, t => t / 800);
  assert.deepEqual(got, want);
});

test('fingering: five-finger position, scale, chords, and file fingers kept', () => {
  const s = fb.emptySong();
  fb.writeLine(s, 'R', 'c4:1/2 d4 e4 f4 g4 f4 e4 d4 c4:1');
  fb.autoFinger(s);
  assert.equal(s.notes.map(n => n.finger).join(''), '123454321');
  const c = fb.emptySong(); fb.writeLine(c, 'R', 'c4+e4+g4:1 c4+f4+a4'); fb.writeLine(c, 'L', 'c3+c4:1 g2+g3');
  fb.autoFinger(c);
  assert.deepEqual(c.notes.filter(n => n.hand === 'R').map(n => n.finger), [1, 3, 5, 1, 3, 5]);
  assert.deepEqual(c.notes.filter(n => n.hand === 'L').map(n => n.finger), [5, 1, 5, 1]);
  const k = fb.emptySong(); fb.writeLine(k, 'R', 'c4/2:1/2 d4 e4/4'); fb.autoFinger(k);
  assert.deepEqual(k.notes.map(n => [n.finger, n.fingerSource]), [[2, 'file'], [3, 'auto'], [4, 'file']]);
  for (const n of c.notes) assert.ok(n.finger >= 1 && n.finger <= 5);
});

test('spelling and key', () => {
  assert.deepEqual(fb.spell(66, 1), { step: 'F', alter: 1, octave: 4 });
  assert.deepEqual(fb.spell(70, -1), { step: 'B', alter: -1, octave: 4 });
  assert.deepEqual(fb.spell(75, 0, true), { step: 'D', alter: 1, octave: 5 }); // Für Elise
  assert.deepEqual(fb.spell(59, -6), { step: 'C', alter: -1, octave: 4 });
  assert.deepEqual(fb.spell(60, 7), { step: 'B', alter: 1, octave: 3 });
  assert.equal(fb.noteLabel(61, 'letters', 2), 'C♯'); assert.equal(fb.noteLabel(60, 'octaves'), 'C4'); assert.equal(fb.noteLabel(67, 'solfege'), 'Sol');
  assert.equal(fb.chordName([48, 64, 67]), 'C'); assert.equal(fb.chordName([52, 60, 67]), 'C/E'); assert.equal(fb.chordName([57, 60, 64, 67]), 'Am7');
  const s = fb.emptySong(); fb.writeLine(s, 'R', 'd4:1 e4 f#4 g4 a4 b4 c#5 d5 a4 f#4 d4:4'); assert.equal(fb.songKeys(s)[0].fifths, 2);
});

test('names by piano key: one for each key, and white keys by their own letter', () => {
  const name = (p: number, style?: fb.LabelStyle) => fb.noteLabel(p, style, fb.PLAIN.fifths, fb.PLAIN.minor), ONE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
  for (let p = 21; p <= 108; p++) { assert.equal(name(p), ONE[p % 12]); assert.equal(name(p, 'octaves'), ONE[p % 12] + (Math.floor(p / 12) - 1)); }
  // A G in C sharp minor is F double sharp on paper.
  assert.equal(fb.noteLabel(67, 'letters', 4, true), 'F♯♯'); assert.equal(name(67), 'G');
  assert.equal(fb.chordName([48, 64, 67], 4, true), 'B♯'); assert.equal(fb.chordName([48, 64, 67], fb.PLAIN.fifths, fb.PLAIN.minor), 'C');
});

function checkScore(s: fb.Song) {
  const sc = fb.buildScore(s);
  const shown = new Set<number>();
  let odd = 0;
  for (const b of sc.bars) for (const st of [b.right, b.left]) for (const v of st.voices) {
    let p = b.bar.start;
    for (const i of v) { assert.ok(Math.abs(i.start - p) < s.ppq / 50, `gap in bar ${b.bar.index}`); p = i.start + i.dur; i.pitches.forEach(x => shown.add(x.id));
      const q = i.dur / s.ppq; const plain = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 }[i.value] * (i.dots ? 1.5 : 1) * (i.tuplet ? 2 / 3 : 1); if (Math.abs(plain - q) > 0.01 && !(i.value === 'w' && !i.pitches.length)) odd++; }
    assert.ok(Math.abs(p - b.bar.end) < s.ppq / 50, `bar ${b.bar.index} ends at ${p}, not ${b.bar.end}`);
  }
  return { sc, shown, odd };
}

test('notation: values, ties, dots, triplets, two voices', () => {
  const s = tune();
  const { sc, shown, odd } = checkScore(s);
  assert.equal(odd, 0); assert.equal(shown.size, s.notes.length); assert.equal(sc.bars.length, 4);
  assert.deepEqual(sc.bars[3].right.voices[0].map(i => i.value + '.'.repeat(i.dots)), ['q.', '8', 'h']);
  const t = fb.emptySong(); fb.writeLine(t, 'R', 'c5:1/3 d5 e5 f5:1 g5:3/2 a5:1/2 | b5:3 c6:2'); t.endTick = 480 * 12;
  const r = checkScore(t);
  assert.equal(r.odd, 0);
  assert.deepEqual(r.sc.bars[0].right.voices[0].slice(0, 3).map(i => [i.value, i.tuplet]), [['8', 1], ['8', 1], ['8', 1]]);
  const tied = r.sc.bars[1].right.voices[0].at(-1)!; assert.ok(tied.pitches[0].tieOut); assert.ok(r.sc.bars[2].right.voices[0][0].pitches[0].tieIn);
  const v = fb.emptySong(); fb.writeLine(v, 'R', 'g5:1 a5 b5 c6'); fb.writeLine(v, 'R', 'c5:4'); v.endTick = 1920;
  assert.equal(checkScore(v).sc.bars[0].right.voices.length, 2);
  const c68 = fb.emptySong(); c68.meters = [{ tick: 0, num: 6, den: 8 }]; fb.writeLine(c68, 'R', 'c5:3/2 d5:1 e5:1/2'); c68.endTick = 1440;
  assert.deepEqual(checkScore(c68).sc.bars[0].right.voices[0].map(i => i.value + '.'.repeat(i.dots)), ['q.', 'q', '8']);
});

test('wait mode: stops for every note, counts slips, finishes', () => {
  const s = tune(); const p = new fb.PracticeSession(s, { mode: 'wait' });
  const keep = new fb.ScoreKeeper(p.bars); p.on(e => { if (e.type === 'result') keep.add(e.result); });
  const { ev } = run(p, n => ({ pitch: n.pitch, late: 300 }));
  assert.equal(ev.filter(e => e.type === 'result').length, s.notes.length);
  assert.equal(ev.filter(e => e.type === 'waiting').length, 15); assert.equal(ev.at(-1)!.type, 'ended');
  const sum = keep.summary({ speed: 1, hands: 'both', mode: 'wait', at: 0 }); assert.equal(sum.accuracy, 1); assert.equal(sum.stars, 3);
  const q = new fb.PracticeSession(s, { mode: 'wait', hands: 'R' }); q.play(0); for (let t = 0; t < 500; t += 10) q.advance(t);
  assert.ok(q.waiting); assert.equal(q.noteOn(61, 80, 500), null); assert.equal(q.noteOn(64, 80, 510)!.pitch, 64);
  const wrong = new fb.PracticeSession(s, { mode: 'wait', hands: 'R' }); const seen: fb.PracticeEvent[] = []; wrong.on(e => seen.push(e)); wrong.play(0); wrong.advance(10); wrong.advance(20);
  wrong.noteOn(61, 80, 20); wrong.noteOn(64, 80, 30); assert.deepEqual(seen.filter(e => e.type === 'wrong' || e.type === 'result').map(e => e.type), ['wrong', 'result']);
});

test('flow mode: timing verdicts, misses, other hand played by the app', () => {
  const s = tune();
  const p = new fb.PracticeSession(s, { mode: 'flow', hands: 'R', speed: 0.5 });
  let i = 0; const { ev } = run(p, n => (i++ % 5 === 4 ? null : { pitch: n.pitch, late: i % 5 === 1 ? 120 : i % 5 === 2 ? -45 : 10 }));
  const res = ev.filter(e => e.type === 'result').map(e => e.result);
  assert.equal(res.length, 15); assert.equal(res.filter(r => r.verdict === 'missed').length, 3); assert.equal(res.filter(r => r.verdict === 'late').length, 3);
  for (const r of res.filter(r => r.verdict === 'late')) assert.ok(Math.abs(r.deltaMs - 120) < 12, String(r.deltaMs));
  const snd = ev.filter(e => e.type === 'sound').map(e => e.note.hand); assert.equal(snd.length, 10); assert.ok(snd.every(h => h === 'L'));
});

test('hands and speed can change mid-play, position is kept', () => {
  const s = tune(); const p = new fb.PracticeSession(s, { mode: 'wait', hands: 'both' }); p.play(0); p.advance(10); p.advance(20);
  assert.ok(p.waiting); assert.equal(p.expected().length, 3);
  p.update({ hands: 'L' }); assert.deepEqual(p.expected().map(n => n.hand), ['L', 'L']);
  p.update({ hands: 'R', speed: 0.5 }); assert.deepEqual(p.expected().map(n => n.pitch), [64]); p.noteOn(64, 80, 30);
  const at = p.tick; p.advance(130); assert.ok(Math.abs(p.tick - at - 40) < 6, `${p.tick - at}`);
  p.update({ mode: 'watch' }); p.advance(200); assert.ok(p.tick > at + 40);
});

test('loop repeats, and clean passes raise the speed', () => {
  const s = tune(); const p = new fb.PracticeSession(s, { mode: 'wait', hands: 'R', speed: 0.8, loop: { from: 1920, to: 3840 }, ramp: true, rampStep: 0.1, rampTo: 1 });
  const speeds: number[] = []; let n = 0; p.on(e => { if (e.type === 'loop') { speeds.push(e.speed); if (++n === 4) p.pause(); } });
  const { ev } = run(p, x => ({ pitch: x.pitch, late: 40 }));
  assert.deepEqual(speeds, [0.9, 1, 1, 1]);
  for (const e of ev) if (e.type === 'result') assert.ok(e.result.note.start >= 1920 && e.result.note.start < 3840);
});

test('count-in and metronome', () => {
  const p = new fb.PracticeSession(tune(), { mode: 'flow', countInBeats: 4, metronome: true }); const ev: fb.PracticeEvent[] = []; p.on(e => ev.push(e)); p.play(0);
  for (let t = 0; t < 2300; t += 10) p.advance(t); assert.equal(p.tick, 0); assert.ok(p.countingIn);
  for (let t = 2300; t < 3100; t += 10) p.advance(t); assert.ok(p.tick > 0);
  const c = ev.filter(e => e.type === 'click'); assert.equal(c.filter(e => e.countIn).length, 4); assert.ok(c.some(e => !e.countIn));
  assert.deepEqual(c.slice(0, 2).map(e => Math.round(e.at)), [0, 600]);
});

test('coach finds the bad bar and the lesson runs to the end', () => {
  const s = tune(); const p = new fb.PracticeSession(s, { mode: 'flow' }); const k = new fb.ScoreKeeper(p.bars); p.on(e => { if (e.type === 'result') k.add(e.result); });
  run(p, n => (n.hand === 'L' && n.start === 3840 ? null : { pitch: n.pitch, late: 0 }));
  const sg = fb.suggest(k.bars, p.bars)[0]; assert.equal(sg.toBar, 2); assert.equal(sg.hands, 'L'); assert.equal(sg.reason, 'missed');
  const les = fb.planSong(s, p.bars); assert.ok(les.steps.length >= 8);
  const q = new fb.PracticeSession(s); const log: string[] = [];
  const r = new fb.LessonRunner(q, les, e => { log.push(e.type); if (e.type === 'passed') r.go(r.index + 1); });
  r.start(); let t = 0; const done = new Set<string>();
  q.on(e => { if (e.type === 'loop' || e.type === 'seek') done.clear(); });
  while (!log.includes('finished') && t < 2e6) { if (!q.playing) q.play(t); t += 10; q.advance(t); if (q.playing && !q.restLeft && !q.countingIn) for (const n of q.expectedSoon(0.02)) if (!done.has(n.id + '') && q.tempo.toSec(n.start) <= q.sec + 0.005) { done.add(n.id + ''); q.noteOn(n.pitch, 80, t); } }
  assert.equal(log.filter(x => x === 'passed').length, les.steps.length); assert.equal(log.at(-1), 'finished');
});

test('editor: change hand, fingers, move, add, delete, undo everything', () => {
  const s = tune(); fb.autoFinger(s); const start = JSON.stringify(s.notes); const e = new fb.Editor(s);
  const ids = s.notes.filter(n => n.hand === 'R').slice(0, 2).map(n => n.id);
  e.setHand(ids, 'L'); assert.ok(s.notes.filter(n => ids.includes(n.id)).every(n => n.hand === 'L' && n.finger > 0));
  e.setFinger([ids[0]], 2); assert.equal(s.notes.find(n => n.id === ids[0])!.fingerSource, 'user');
  e.move(ids, 240, 1); e.resize(ids, -100, 60); const id = e.add({ pitch: 72, start: 0, dur: 480, hand: 'R' }); e.remove([id]); e.splitAt(60, 0, 1e9); e.quantize(ids, 480);
  const end = JSON.stringify(s.notes);
  let n = 0; while (e.undo()) n++; assert.ok(n >= 7); assert.equal(JSON.stringify(s.notes), start);
  while (e.redo()); assert.equal(JSON.stringify(s.notes), end);
});

test('transpose and recorder', () => {
  const t = fb.transpose(tune(), 2); assert.equal(t.notes.find(n => n.hand === 'R')!.pitch, 66); assert.ok(t.notes.every(n => n.finger));
  const r = new fb.Recorder(); [48, 60, 64, 67].forEach((p, i) => { r.noteOn(p, 70, 1000 + (i ? 500 * (i - 1) : 0)); r.noteOff(p, 1400 + i * 500); });
  const s = r.finish(9000); assert.equal(s.notes.length, 4); assert.equal(s.notes[0].start, 0); assert.equal(s.notes[0].hand, 'L');
});

test('MusicXML: hands from staves, fingers, ties, repeat with endings, tempo', () => {
  const note = (st: string, o: number, d: number, x = '', staff = 1) => `<note><pitch><step>${st}</step><octave>${o}</octave></pitch><duration>${d}</duration>${x}<staff>${staff}</staff></note>`;
  const xml = `<?xml version="1.0"?><!DOCTYPE score-partwise PUBLIC "x" "y"><score-partwise><work><work-title>T &amp; T</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes><direction><sound tempo="90"/></direction>
  ${note('C', 5, 2, '<notations><technical><fingering>3</fingering></technical></notations>')}${note('D', 5, 2, '<tie type="start"/>')}<backup><duration>4</duration></backup>${note('C', 3, 4, '', 2)}</measure>
  <measure number="2"><barline location="left"><ending number="1" type="start"/></barline>${note('D', 5, 4, '<tie type="stop"/>')}<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline></measure>
  <measure number="3"><barline location="left"><ending number="2" type="start"/></barline>${note('E', 5, 4)}<barline><ending number="2" type="stop"/></barline></measure></part></score-partwise>`;
  const s = fb.readMusicXml(xml);
  assert.equal(s.title, 'T & T'); assert.equal(s.tempos[0].bpm, 90); assert.equal(s.keys[0].fifths, 1);
  assert.deepEqual(s.notes.filter(n => n.hand === 'R').map(n => [n.pitch, n.start / 480, n.dur / 480]), [[72, 0, 2], [74, 2, 6], [72, 8, 2], [74, 10, 2], [76, 12, 4]]);
  assert.equal(s.notes.find(n => n.pitch === 72)!.finger, 3); assert.equal(s.notes.filter(n => n.hand === 'L').length, 2);
});

export { checkScore };

test('pedal: spans, suggestions, files and undo', () => {
  // A waltz bass wants one pedal to a bar, changed on the first beat.
  const s = fb.emptySong(); s.meters = [{ tick: 0, num: 3, den: 4 }];
  fb.writeLine(s, 'R', 'e5:3 d5 c5 b4'); fb.writeLine(s, 'L', 'c3:1 e4+g4 e4+g4 g2 f4+b4 f4+b4 c3 e4+g4 e4+g4 g2 f4+b4 f4+b4', { gate: 0.6 });
  fb.autoPedal(s);
  assert.equal(s.pedalSource, 'auto');
  const spans = fb.pedalSpans(s);
  assert.equal(spans.length, 4);
  spans.forEach((x, i) => { assert.ok(x.from - i * 1440 >= 0 && x.from - i * 1440 < 240, `press ${i} just after the bar line`); assert.equal(x.change, i > 0); });
  // Suggestions stay out of saved files; the player's own marks go in, and so does "none at all".
  assert.equal(fb.readMidi(fb.writeMidi(s)).pedals.length, 0);
  const ed = new fb.Editor(s);
  ed.pedal('Move', l => [{ from: 0, to: 960 }, ...l.slice(1)]);
  assert.equal(s.pedalSource, 'user');
  assert.deepEqual(fb.pedalSpans(fb.readMidi(fb.writeMidi(s))).map(x => [x.from, x.to]), fb.pedalSpans(s).map(x => [x.from, x.to]));
  ed.undo(); assert.equal(s.pedalSource, 'auto'); assert.equal(fb.pedalSpans(s).length, 4);
  ed.pedal('None', () => []);
  const none = fb.readMidi(fb.writeMidi(s)); fb.autoPedal(none); assert.equal(none.pedals.length, 0);
  // A walking scale is clearer without.
  const c = fb.emptySong(); fb.writeLine(c, 'R', 'c4:1/2 d4 e4 f4 g4 f4 e4 d4 c4 d4 e4 f4 g4:2'); fb.writeLine(c, 'L', 'c3:1/2 d3 e3 f3 g3 f3 e3 d3 c3 d3 e3 f3 g3:2'); fb.autoPedal(c);
  assert.equal(c.pedals.length, 0);
});

test('pedal: notes ring to the lift, keys do not', () => {
  const s = fb.emptySong(); fb.writeLine(s, 'R', 'c4:1 e4 g4 c5'); s.pedals = [{ tick: 0, down: true, part: 0 }, { tick: 1920, down: false, part: 0 }];
  const p = new fb.PracticeSession(s); const got: number[][] = [], feet: boolean[] = [];
  p.on(e => { if (e.type === 'sound') got.push([Math.round(e.durMs), Math.round(e.ringMs)]); if (e.type === 'pedal') feet.push(e.down); });
  p.play(0); for (let t = 0; t <= 2600; t += 16) p.advance(t);
  assert.deepEqual(got, [[600, 2400], [600, 1800], [600, 1200], [600, 600]]);
  assert.ok(p.pedalAt(1) && !p.pedalAt(2.5));
});

// ---- Perform: the music follows the player

/** Plays a list of [pitch, ms after the one before] into a session in perform mode, drawing at 60 frames a second. */
function perform(s: fb.Song, keys: [number, number][], settings: Partial<fb.PracticeSettings> = {}, from = 0) {
  const p = new fb.PracticeSession(s, { mode: 'perform', ...settings }), log = { good: 0, missed: 0, wrong: [] as number[], sounds: [] as { pitch: number; at: number }[], ended: 0, loops: 0, back: 0, p, now: 0 };
  p.on(e => { if (e.type === 'result') { if (e.result.verdict === 'good') log.good++; else log.missed++; } if (e.type === 'wrong') log.wrong.push(e.pitch); if (e.type === 'sound') log.sounds.push({ pitch: e.note.pitch, at: e.at }); if (e.type === 'ended') log.ended++; if (e.type === 'loop') log.loops++; });
  if (from) p.seek(from);
  p.play(0); let now = 0, at = 500, sec = p.sec;
  const until = (t: number) => { while (now + 16 < t) { now += 16; p.advance(now); if (p.sec < sec - 1e-9) log.back++; sec = p.sec; } };
  for (const [pitch, after] of keys) { at += after; until(at); p.noteOn(pitch, 80, at); sec = p.sec; }
  log.now = at; until(at + 3000);
  return log;
}
const line = (text: string, hand: 'R' | 'L' = 'R', s = fb.emptySong()) => { fb.writeLine(s, hand, text); return s; };
const pitches = (s: fb.Song, hand?: 'R' | 'L') => s.notes.filter(n => !hand || n.hand === hand).sort((a, b) => a.start - b.start || a.pitch - b.pitch).map(n => n.pitch);
const TUNE = 'c4:1 e4 g4 c5 b4 g4 d4 f4 a4 g4 e4 c4 f4 d4 b3 c4:2';

test('perform: any speed, pauses and rushes, all notes right, nothing late', () => {
  const s = line(TUNE), all = pitches(s);
  for (const gap of [(i: number) => 600, (i: number) => 150 + 40 * i, (i: number) => (i === 7 ? 6000 : 300), (i: number) => (i % 2 ? 250 : 900)]) {
    const r = perform(s, all.map((x, i) => [x, gap(i)]));
    assert.deepEqual([r.good, r.missed, r.wrong.length, r.ended, r.back], [all.length, 0, 0, 1, 0]);
  }
});

test('perform: the roll takes the player\'s speed and rests at the next note', () => {
  const s = line('c4:1 d4 e4 f4 g4 a4 b4 c5 d5 e5 f5 g5 a5 b5 c6'), all = pitches(s); // 600 ms each as written
  const p = new fb.PracticeSession(s, { mode: 'perform' }); p.play(0); let now = 0;
  for (let i = 0; i < 10; i++) { for (const t = i * 300; now < t; now += 10) p.advance(now); p.noteOn(all[i], 80, now); }
  assert.ok(p.pace > 1.8 && p.pace < 2.2, `pace ${p.pace}`);
  const a = p.sec; for (const t = now + 150; now < t; now += 10) p.advance(now);
  assert.ok(p.sec - a > 0.2 && p.sec - a < 0.4, `moved ${p.sec - a}`);
  for (const t = now + 3000; now < t; now += 10) p.advance(now);
  assert.ok(p.waiting && p.sec <= 6.0001 && p.sec > 5.9, `rests at ${p.sec}`);
});

test('perform: rolled chords, a wrong key, an extra one, a skipped note', () => {
  const s = line('c4+e4+g4:1 f4+a4+c5 g4+b4+d5 c4+e4+g4 d4+f4+a4 g4+b4+d5 c4+g4+c5:2'), all = pitches(s);
  const rolled = all.map((x, i): [number, number] => [x, i % 3 ? 70 : 500]);
  assert.deepEqual([perform(s, rolled).good, perform(s, rolled).wrong], [21, []]);
  const slip = [...rolled]; slip.splice(9, 0, [54, 400]); const w = perform(s, slip);
  assert.deepEqual([w.good, w.missed, w.wrong], [21, 0, [54]]);
  const gone = rolled.filter((_, i) => i !== 10), g = perform(s, gone);
  assert.deepEqual([g.good, g.missed, g.wrong.length, g.ended], [20, 1, 0, 1]);
  const t = line(TUNE), notes = pitches(t).map((x): [number, number] => [x, 350]); notes.splice(6, 1); const k = perform(t, notes);
  assert.deepEqual([k.good, k.missed, k.wrong.length, k.ended], [15, 1, 0, 1]);
});

test('perform: a neighbour hit by accident is wrong, a trill is not', () => {
  const s = line(TUNE), notes = pitches(s).map((x): [number, number] => [x, 350]);
  const slip = [...notes]; slip.splice(5, 0, [78, 200], [66, 120]); assert.deepEqual(perform(s, slip).wrong, [78, 66]);
  const trill = [...notes]; trill.splice(6, 0, [69, 90], [67, 90], [69, 90], [67, 90], [69, 90], [67, 90]); const r = perform(s, trill);
  assert.deepEqual([r.good, r.missed, r.wrong], [16, 0, []]);
});

test('perform: repeated notes stay in step', () => {
  const s = line('c4:1/2 c4 c4 c4 d4 d4 d4 d4 e4 e4 c4 c4 g4 g4 g4 c4:2'), r = perform(s, pitches(s).map((x, i) => [x, i % 3 ? 180 : 260]));
  assert.deepEqual([r.good, r.missed, r.wrong.length, r.ended], [16, 0, 0, 1]);
});

test('perform: going back a few bars and skipping ahead are followed', () => {
  const text = 'c4:1 e4 g4 c5 b4 g4 d4 f4 a4 f4 e4 c4 g4 b4 d5 f5 e5 c5 a4 f4 d4 b3 g3 b3 c4 g4 e4 c5 a4 e4 f4 d4 g4 e4 a4 c5 d5 b4 g4 f4 e4 d4 b3 c4', s = line(text), all = pitches(s);
  const go = (parts: [number, number][]) => { const keys: [number, number][] = parts.flatMap(([a, b]) => all.slice(a, b).map((x): [number, number] => [x, 300])); return perform(s, keys); };
  for (const parts of [[[0, 30], [14, 44]], [[0, 12], [24, 44]]] as [number, number][][]) { const r = go(parts); assert.equal(r.ended, 1); assert.ok(r.wrong.length < 10, `wrong ${r.wrong.length}`); }
});

test('perform: the other hand is played for you, at your speed', () => {
  const s = line('c5:1 d5 e5 f5 g5 a5 b5 c6'); fb.writeLine(s, 'L', 'c3:1/2 e3 g3 e3 d3 f3 a3 f3 c3 e3 g3 e3 g2 b2 d3 c3');
  const r = perform(s, pitches(s, 'R').map(x => [x, 300]), { hands: 'R' });
  assert.equal(r.good, 8); assert.equal(r.sounds.length, 16); assert.ok(r.sounds.every((x, i) => !i || x.at >= r.sounds[i - 1].at - 65));
  // Notes on the beat come with the player's key, those between fall between.
  for (let i = 3; i < 8; i++) { const key = 500 + 300 * (i + 1); assert.ok(Math.abs(r.sounds[i * 2].at - key) < 45, `beat ${i}: ${r.sounds[i * 2].at - key}`); if (i < 7) assert.ok(r.sounds[i * 2 + 1].at > key + 60 && r.sounds[i * 2 + 1].at < key + 260); }
});

test('perform: starts anywhere, loops, and never judges a key before the start', () => {
  const s = line(TUNE), all = pitches(s), ppq = s.ppq;
  const mid = perform(s, [[61, 100], ...all.slice(8).map((x): [number, number] => [x, 300])], {}, ppq * 8); assert.deepEqual([mid.good, mid.missed, mid.wrong.length, mid.ended], [8, 0, 0, 1]);
  const loop = perform(s, [...all.slice(4, 8), ...all.slice(4, 8), ...all.slice(4, 8)].map(x => [x, 280]), { loop: { from: ppq * 4, to: ppq * 8 } });
  assert.deepEqual([loop.good, loop.missed, loop.wrong.length, loop.loops, loop.ended], [12, 0, 0, 3, 0]);
});

test('perform: the speed curve shows what the player did', () => {
  const s = line(TUNE), r = perform(s, pitches(s).map((x, i) => [x, i < 8 ? 300 : 1200]));
  const c = fb.speedCurve(r.p.trace, r.p.bars.map(b => ({ from: r.p.tempo.toSec(b.start), to: r.p.tempo.toSec(b.end) })));
  assert.ok(Math.abs(c[0]! - 2) < 0.05 && Math.abs(c[2]! - 0.5) < 0.05, String(c));
});

// ---- Recording with the pedals

/** Plays chords with the keys let go early, the foot holding them. */
function recorded(foot: (r: fb.Recorder) => void, opts = {}) {
  const r = new fb.Recorder();
  for (let b = 0; b < 4; b++) [43, 50, 59, 67].forEach((p, i) => { const at = 1000 + b * 1000 + i * 137; r.noteOn(p + b, 60 + i, at); r.noteOff(p + b, at + 90); });
  foot(r); return r.finish(5600, opts);
}
const ticks = (ms: number) => Math.round((ms / 60000) * 100 * 480);

test('recording: the pedal is kept, saved as MIDI and read back the same', () => {
  const s = recorded(r => { for (let b = 0; b < 4; b++) { r.foot(64, 127, 1050 + b * 1000); r.foot(64, 0, 1970 + b * 1000); } });
  assert.deepEqual(s.pedals.map(p => [p.tick, p.down]).slice(0, 4), [[ticks(50), true], [ticks(970), false], [ticks(1050), true], [ticks(1970), false]]);
  assert.equal(s.feet, undefined); assert.equal(s.endTick, ticks(3970));
  const b = fb.readMidi(fb.writeMidi(s)); fb.autoPedal(b);
  assert.deepEqual(b.pedals.map(p => [p.tick, p.down]), s.pedals.map(p => [p.tick, p.down])); assert.equal(b.endTick, s.endTick); assert.notEqual(b.pedalSource, 'auto');
  const p = new fb.PracticeSession(b), rings: number[] = []; p.on(e => { if (e.type === 'sound') rings.push(Math.round(e.ringMs)); }); p.play(0); for (let t = 0; t < 6000; t += 16) p.advance(t);
  assert.ok(Math.abs(rings[0] - 970) < 3 && Math.abs(rings[3] - (970 - 411)) < 3, String(rings));
});

test('recording: half pedal, soft and middle pedal come back as they were, in time', () => {
  const moves: [number, number, number][] = [[67, 127, 400], [64, 30, 1040], [64, 80, 1070], [64, 127, 1100], [64, 45, 1950], [66, 127, 2100], [64, 110, 2200], [67, 0, 2500], [66, 0, 3000], [64, 0, 3900]];
  const s = fb.readMidi(fb.writeMidi(recorded(r => moves.forEach(([f, v, at]) => r.foot(f, v, at)))));
  assert.deepEqual(s.feet!.map(f => [f.foot, f.value, f.tick]), moves.map(([f, v, at]) => [f, v, Math.max(0, ticks(at - 1000))]));
  assert.deepEqual(s.pedals.map(p => p.down), [true, false, true, false]); assert.ok(fb.hasHalfPedal(s));
  const p = new fb.PracticeSession(s), got: string[] = []; p.on(e => { if (e.type === 'foot') got.push(`${e.foot}=${e.value}@${Math.round(e.at / 50)}`); }); p.play(0); for (let t = 0; t < 6000; t += 16) p.advance(t);
  assert.deepEqual(got.map(x => x.split('@')[0]), moves.map(([f, v]) => `${f}=${v}`));
  p.seek(ticks(1500)); assert.deepEqual([...p.feetAt()], [[67, 0], [64, 110], [66, 127]].sort((a, b) => [...p.feetAt().keys()].indexOf(a[0]) - [...p.feetAt().keys()].indexOf(b[0])));
  // Marks changed by hand win over the fine movements; the other pedals stay.
  const ed = new fb.Editor(s); ed.pedal('None', () => []); const t = fb.readMidi(fb.writeMidi(s)); assert.equal(t.pedals.length, 0); assert.ok(t.feet!.every(f => f.foot !== 64) && t.feet!.length === 4);
  ed.undo(); assert.ok(fb.hasHalfPedal(s));
});

test('recording: a sliding pedal is thinned, a pedal left down ends, and one not used stays unused', () => {
  const slide = recorded(r => { for (let i = 0; i <= 127; i++) r.foot(64, i, 1500 + i * 3); });
  assert.ok(slide.feet!.length < 30 && slide.feet!.some(f => f.value === 127)); assert.equal(slide.pedals.length, 2); assert.equal(slide.pedals[1].tick, ticks(4600));
  const crossing = slide.pedals[0].tick; assert.ok(Math.abs(crossing - ticks(500 + 64 * 3)) <= ticks(4));
  const dry = fb.readMidi(fb.writeMidi(recorded(() => {}, { dry: true }))); fb.autoPedal(dry); assert.equal(dry.pedals.length, 0);
  const unknown = fb.readMidi(fb.writeMidi(recorded(() => {}))); fb.autoPedal(unknown); assert.equal(unknown.pedalSource, 'auto'); assert.ok(unknown.pedals.length >= 4);
});

test('loop ends: by bar, beat or note, and never past each other', () => {
  const s = tune(), bars = fb.buildBars(s.meters, s.ppq, s.endTick), stops = (k: fb.LoopStep) => fb.loopStops(s, bars, k);
  assert.deepEqual(stops('bar'), [0, 1920, 3840, 5760, 7680]);
  assert.equal(stops('beat').length, 17);
  assert.deepEqual(stops('note').slice(-4), [5760, 6480, 6720, 7680]);
  assert.deepEqual(fb.nudgeLoop({ from: 0, to: 1920 }, 'to', 1, stops('beat')), { from: 0, to: 2400 });
  // From inside a bar, a step by bar rests on the next bar line.
  assert.deepEqual(fb.nudgeLoop({ from: 0, to: 2400 }, 'to', -1, stops('bar')), { from: 0, to: 1920 });
  assert.equal(fb.nudgeLoop({ from: 0, to: 1920 }, 'to', -1, stops('bar')), null);
  assert.equal(fb.nudgeLoop({ from: 0, to: 1920 }, 'from', -1, stops('note')), null);
  assert.equal(fb.nudgeLoop({ from: 5760, to: 7680 }, 'to', 1, stops('bar')), null);
  // Here: what sounds now is inside.
  assert.deepEqual(fb.loopHere({ from: 0, to: 1920 }, 'to', 6600, stops('bar')), { from: 0, to: 7680 });
  assert.deepEqual(fb.loopHere({ from: 0, to: 1920 }, 'to', 6500, stops('note')), { from: 0, to: 6720 });
  assert.deepEqual(fb.loopHere({ from: 0, to: 7680 }, 'from', 6500, stops('note')), { from: 6480, to: 7680 });
  assert.deepEqual(fb.loopHere({ from: 0, to: 7680 }, 'to', 1980, stops('bar'), 100), { from: 0, to: 1920 }, 'a late tap means the bar line just passed');
  // Past the other end: the loop moves along.
  assert.deepEqual(fb.loopHere({ from: 0, to: 1920 }, 'from', 4000, stops('bar')), { from: 3840, to: 5760 });
  assert.deepEqual(fb.loopHere({ from: 3840, to: 5760 }, 'to', 1000, stops('bar')), { from: 0, to: 1920 });
  assert.deepEqual(fb.loopHere({ from: 0, to: 1920 }, 'from', 7680, stops('bar')), { from: 5760, to: 7680 });
  assert.deepEqual(fb.placeOf(bars, 2400), { bar: 2, beat: 2 });
  assert.deepEqual(fb.placeOf(bars, 1920), { bar: 2, beat: 1 });
  assert.deepEqual(fb.placeOf(bars, 1920, true), { bar: 1, beat: 0 });
  assert.deepEqual(fb.placeOf(bars, 2160, true), { bar: 2, beat: 1.5 });
});

/** Runs for a while and writes down every event with its time. */
function watchFor(s: fb.PracticeSession, ms: number, each: (t: number) => void = () => {}) {
  const log: (fb.PracticeEvent & { t: number })[] = []; let t = 1000; s.on(e => log.push({ ...e, t })); s.play(t);
  while (t < 1000 + ms) { t += 8; s.advance(t); each(t); }
  return log;
}

test('loop inside a bar: only its notes, cut at its end, again and again', () => {
  const s = tune(), loop = { from: 960, to: 2640 }; // beat 3 of bar 1 to beat 2.5 of bar 2, at 100 a minute
  const p = new fb.PracticeSession(s, { mode: 'watch', loop });
  const log = watchFor(p, 6400), on = log.filter(e => e.type === 'sound'), end = 1680 / 480 * 600;
  assert.equal(log.filter(e => e.type === 'loop').length, 3);
  assert.ok(on.every(e => e.note.start >= loop.from && e.note.start < loop.to));
  const round = on.length / 4; assert.ok(Math.abs(round - Math.round(round)) < 0.6);
  for (const e of on) { const from = (e.note.start - loop.from) / 480 * 600; assert.ok(from + e.ringMs <= end + 1 && from + e.durMs <= end + 1, 'nothing rings past the end'); }
});

test('wait between loops: quiet, then on, with the count-in after it', () => {
  const s = tune(), loop = { from: 0, to: 1920 };
  const p = new fb.PracticeSession(s, { mode: 'watch', loop, loopRest: 2 }), seen: number[] = [];
  const log = watchFor(p, 8000, () => seen.push(p.restLeft));
  const i = log.findIndex(e => e.type === 'rest'), done = log.find(e => e.type === 'rested')!, back = log.find(e => e.type === 'seek')!;
  assert.ok(back.type === 'seek' && back.resting);
  assert.ok(Math.abs(done.t - log[i].t - 2000) < 20, `waited ${done.t - log[i].t}`);
  assert.ok(!log.some(e => e.type === 'sound' && e.t > log[i].t && e.t < done.t));
  assert.ok(Math.max(...seen) <= 2);
  const after = log.find(e => e.type === 'sound' && e.t >= done.t)!; assert.ok(after.t - done.t < 30);
  const c = new fb.PracticeSession(s, { mode: 'flow', loop, loopRest: 1, countInBeats: 4, playOther: true });
  const l2 = watchFor(c, 8000), d2 = l2.find(e => e.type === 'rested')!, clicks = l2.filter(e => e.type === 'click' && e.t >= d2.t), next = l2.find(e => e.type === 'sound' && e.t > d2.t);
  assert.equal(clicks.length, 4); assert.ok(next === undefined || next.t - d2.t > 2300);
  // Paused in the wait, it starts at once when played again.
  const q = new fb.PracticeSession(s, { mode: 'watch', loop, loopRest: 5 }); watchFor(q, 2600); assert.ok(q.restLeft > 0); q.pause(); assert.equal(q.restLeft, 0);
});

test('wait between loops: the right first note ends it, a wrong one is not counted', () => {
  for (const mode of ['wait', 'perform'] as const) {
    const s = tune(), loop = { from: 0, to: 960 }, p = new fb.PracticeSession(s, { mode, hands: 'R', loop, loopRest: 5, playOther: false }), log: fb.PracticeEvent[] = []; p.on(e => log.push(e));
    let t = 1000; p.play(t); const go = (ms: number) => { for (const to = t + ms; t < to;) p.advance((t += 8)); };
    go(100); for (const n of s.notes.filter(n => n.hand === 'R' && n.start < 960)) { p.noteOn(n.pitch, 80, t); go(560); }
    go(900); assert.ok(p.restLeft > 3, `${mode} waits`);
    const first = s.notes.find(n => n.hand === 'R')!;
    assert.equal(p.noteOn(first.pitch + 1, 80, t), null); assert.ok(p.restLeft > 3); assert.ok(!log.some(e => e.type === 'wrong'), `${mode}: trying a key in the pause is no mistake`);
    assert.equal(p.noteOn(first.pitch, 80, t)?.id, first.id, `${mode} comes along`); assert.equal(p.restLeft, 0);
    const n = log.filter(e => e.type === 'result').length; go(560); assert.equal(log.filter(e => e.type === 'result').length, n);
  }
});

test('count-in for a loop that starts between beats stays on the beats', () => {
  const s = tune(), p = new fb.PracticeSession(s, { mode: 'watch', loop: { from: 1920 + 240, to: 3840 }, countInBeats: 4 });
  const log = watchFor(p, 4000), clicks = log.filter(e => e.type === 'click');
  assert.deepEqual(clicks.map(e => e.accent), [false, false, false, true]);
  const start = log.find(e => e.type === 'sound')!; assert.ok(start.type === 'sound' && Math.abs(start.at - clicks[3].at - (start.note.start - 1920) / 480 * 600) < 25);
});

test('moving an end while it plays sends no note twice', () => {
  const s = tune(), p = new fb.PracticeSession(s, { mode: 'watch', loop: { from: 0, to: 3840 } });
  let k = 0; const log = watchFor(p, 2300, () => { if (++k % 5 === 0) p.update({ loop: { from: 0, to: 3840 + (k % 10 ? 480 : 0) } }); }), on = log.filter(e => e.type === 'sound').map(e => e.note.id);
  assert.equal(new Set(on).size, on.length);
});

test('loops inside bars come round cleanly in every way to practise', () => {
  const s = tune(), bars = fb.buildBars(s.meters, s.ppq, s.endTick), stops = fb.loopStops(s, bars, 'note');
  for (const mode of ['wait', 'flow', 'perform'] as const) for (const loopRest of [0, 1]) for (let i = 1; i < stops.length - 4; i += 3) {
    const loop = { from: stops[i], to: stops[i + 3] }, p = new fb.PracticeSession(s, { mode, loop, loopRest, playOther: true }), owed = s.notes.filter(n => n.start >= loop.from && n.start < loop.to), what = `${mode} ${loopRest} ${loop.from}`;
    let rounds = 0, hits = 0, round: number[] = [];
    p.on(e => {
      if (e.type === 'result') { assert.equal(e.result.verdict, 'good', what); assert.ok(owed.includes(e.result.note), what); hits++; round.push(e.result.note.id); }
      else if (e.type === 'wrong') assert.fail(`${what}: wrong key`);
      else if (e.type === 'loop') { assert.deepEqual([...round].sort(), owed.map(n => n.id).sort(), what); round = []; rounds++; }
    });
    let t = 1000; p.play(t); const struck = new Set<number>(); p.on(e => { if (e.type === 'loop') struck.clear(); });
    while (rounds < 3 && t < 60000) { p.advance((t += 8)); if (p.restLeft) continue; for (const n of owed) if (rounds < 3 && !struck.has(n.id) && p.tempo.toSec(n.start) <= p.sec + 0.021) { struck.add(n.id); p.noteOn(n.pitch, 80, t); } }
    assert.equal(rounds, 3, what); assert.equal(hits, owed.length * 3, what);
  }
});
