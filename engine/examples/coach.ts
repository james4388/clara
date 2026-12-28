// A lesson coach in one screen of code. Run it with: node engine/examples/coach.ts
// It writes a short song, plans a lesson for it, and "plays" it with a pupil who often hits a wrong key first.
import { LessonRunner, PracticeSession, ScoreKeeper, autoFinger, emptySong, planSong, suggest, writeLine } from '../src/index.ts';

const song = emptySong('Two small phrases');
writeLine(song, 'R', 'C4:1 D4:1 E4:1 F4:1 G4:2 E4:2 F4:1 E4:1 D4:1 E4:1 C4:4');
writeLine(song, 'L', 'C3:4 E3:4 D3:4 C3:4');
autoFinger(song);

const session = new PracticeSession(song);
const score = new ScoreKeeper(session.bars);
session.on(e => { if (e.type === 'result') score.add(e.result); });

let now = 0, done = false;
const coach = new LessonRunner(session, planSong(song, session.bars), e => {
  if (e.type === 'step') { console.log(`\n${e.step.title}`); session.play(now); }
  if (e.type === 'again') console.log(`  ${Math.round(e.accuracy * 100)}%, once more`);
  if (e.type === 'passed') { console.log(`  passed with ${Math.round(e.accuracy * 100)}%`); coach.go(e.index + 1); }
  if (e.type === 'finished') done = true;
});

// The pupil presses each key as it comes up, sometimes the wrong one first, and gets better with practice.
let skill = 0.75, seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
coach.start();
while (!done) {
  session.advance(now += 10);
  if (!session.playing || session.settings.mode === 'watch') continue;
  for (const n of session.expected()) {
    if (session.tick < n.start) continue; // not yet
    if (random() > skill) { session.noteOn(n.pitch + 1, 70, now); if (session.settings.mode === 'flow') continue; }
    session.noteOn(n.pitch, 80, now);
    skill = Math.min(0.99, skill + 0.004);
  }
}
const next = suggest(score.bars, session.bars).map(s => `bars ${s.fromBar + 1} to ${s.toBar + 1}, hands: ${s.hands}, at ${s.speed * 100}%`);
console.log('\nPractise next:', next.length ? next : 'nothing, it all sits well');
