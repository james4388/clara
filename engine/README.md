# The engine

Everything about music and practising, and nothing about screens, sound or devices. It has no dependencies and runs in a
browser, in Node, and in any JavaScript runtime with `atob`. Import from `engine/src/index.ts`.

## The idea

```
file ─ readMidi / readMusicXml ─▶ Song ─▶ autoFinger ─▶ PracticeSession ─▶ events ─▶ your screen and speakers
                                   │                         ▲
                                   ├▶ buildScore (staves)     └─ noteOn(pitch, velocity, time) from MIDI, Listener or touch
                                   └▶ Editor (undo) ─▶ writeMidi
```

`Song` is plain data: notes with a pitch, start and length in ticks, a **hand** (`'L'`, `'R'`, or `null` for backing music) and
a **finger** (1 to 5) that remembers whether it came from the file, the algorithm or the player.

## A practice screen

```ts
const song = readMidi(bytes);            // decides the hands, keeps fingers found in the file
autoFinger(song);                        // fills in the rest
autoPedal(song);                         // suggests pedal where a song has none

const session = new PracticeSession(song, { mode: 'wait', hands: 'R', speed: 0.7 });
session.on(e => {
  if (e.type === 'sound') speaker.play(e.note.pitch, e.note.vel, e.at, e.durMs);
  if (e.type === 'waiting') screen.light(e.notes);
  if (e.type === 'result') score.add(e.result);
});
session.play(performance.now());
// every frame:       session.advance(performance.now()); screen.draw(session.tick);
// on a key press:    session.noteOn(pitch, velocity, performance.now());
// any time:          session.update({ hands: 'both', speed: 0.9, loop: { from, to } });
```

| Mode | What happens |
|---|---|
| `watch` | The app plays, nothing is judged |
| `wait` | The music stops at each note or chord until the player has it |
| `flow` | The music keeps going, and notes are good, early, late or missed |
| `perform` | The music follows the player's own speed, and only the notes count. `Run` records it, see `src/run.ts` |

A loop may start and end anywhere, also inside a bar. `loopStops`, `nudgeLoop` and `loopHere` give a screen its buttons: they move
an end by bar, beat or note, or to where the song is now. `loopRest` is the wait between two rounds, in seconds.

All times you pass in are milliseconds from one clock of your choice, so tests can run a whole piece in no time.

## A lesson app

A lesson is a list of steps, each a title, practice settings and a goal. `planSong` writes one for any song: a few bars at a time,
the right hand from 10% speed upward, once without the notes, the left hand in the same way, then both, slowly again, and joined to
what came before. A step can `climb` in speed, be `blind` (the screen hides the notes) or show `anchors` (notes both hands strike
together). A teacher's own lesson is the same shape:

```ts
const lesson: Lesson = { title: 'Crossing the thumb', steps: [
  { title: 'Watch',       settings: { mode: 'watch', loop } },
  { title: 'Right hand',  settings: { mode: 'wait', hands: 'R', speed: 0.6, loop }, goal: { accuracy: 0.9 } },
] };
const runner = new LessonRunner(session, lesson, e => { /* step, passed, again, finished: say something kind */ });
runner.start();
```

`suggest(score.bars, session.bars)` turns the player's own mistakes into the next thing to practise: which bars, which hand, how
fast, and why. [examples/coach.ts](examples/coach.ts) is a complete coach with a simulated pupil in about 40 lines.

`Take` sits between the keys and the session and remembers what was played. `diagnose(take)` turns that into at most three places with a
likely cause, and `drill(session, spot)` into practice steps. `review(recording, piece)` does the same for a recording, however freely it
was played. All of them give reasons and numbers, never sentences: Clara's are in `app/src/words.ts`.

## Parts

| File | Gives you |
|---|---|
| `midi.ts` | `readMidi`, `writeMidi`. Fingers are read from the Yamaha XF fingering event and from digit-only text events on notes, and written as the XF event |
| `musicxml.ts` | `readMusicXmlFile` for .musicxml and .mxl, with fingers and repeats |
| `hands.ts` | `decideHands`: tracks and names first, then `splitHands`, a search that weighs reach, movement and crossing |
| `fingering.ts` | `autoFinger`: finds the least awkward fingers for the whole line, never touching fingers from the file or the player |
| `notation.ts` | `buildScore`: bars, voices, rests, ties and beams, ready for any staff drawing library |
| `theory.ts` | Keys, note spelling, note names, chord names |
| `practice.ts`, `score.ts` | The session, and what to remember about how it went. Modes: `watch`, `wait`, `flow` (in time), `perform` (the music follows the player) |
| `follow.ts` | `Follower`: which note of the score each key belongs to and how fast the player is going, with no judgement of timing. `speedCurve` turns a performance into a speed per bar |
| `coach.ts` | `suggest`, `phrases`, `planSong`, `LessonRunner` |
| `take.ts`, `diagnose.ts` | What was played, and the few things worth working on, each with practice steps |
| `review.ts` | `review`: a recording against its piece, or against itself. `findPiece`: which song is it? |
| `touch.ts` | `judgeSound`: smooth, short, even, loud and soft, balance, pedal. Needs MIDI |
| `lesson.ts`, `course.ts` | Lessons as data, progress over levels, short reviews after 1 to 80 days, `Ladder` to find a level |
| `reading.ts`, `patterns.ts` | New music to read at nine levels, and scales and arpeggios with fingers |
| `level.ts` | `songLevel`: a number from 1 to 9 for any song, from its notes |
| `pedal.ts` | `pedalSpans` reads the marks as held stretches, `autoPedal` suggests them where a song has none (`song.pedalSource` says which), `setPedals` writes them back |
| `edit.ts` | `Editor`: hand, finger, move, length, add, delete, quantize, pedal, with undo. Also `transpose` |
| `record.ts`, `make.ts` | A song from live playing with its pedals (half, soft and middle too, `song.feet`), or from a line of text: `writeLine(song, 'R', 'C4/1:1 D4 E4 r F4:2')` |
| `listen/` | `Listener`: feed it microphone samples, tell it what to expect, and it reports struck keys |

## How well the hard parts work

Measured on music the engine was not tuned on, unless noted.

| Part | Result |
|---|---|
| Hand split with no track information | 92.8% of 185,535 notes in 69 classical pieces. Splitting at middle C gives 82.7% |
| Suggested pedal | 22 scores with printed pedal marks: 85% of suggested presses fall where one is printed, and 64% of the printed ones are suggested (`tools/eval-pedal.ts`). Of 9 pieces usually played dry, 6 stay dry |
| Suggested pedal for playing recorded without one | 53 concert performances with their pedal taken away: 66% of the held time was held by the pianist too, and it holds about half again as much as they did. Pieces the pianist played dry get pedal as well |
| Automatic fingers | Same finger as the printed one 57 to 58% of the time (1,626 printed fingers, 7 scores). Two pianists agree about 60 to 80% of the time in published studies |
| Notation | 70 real files with no bar that fails to add up. Fast ornaments and loosely played files are simplified |
| Listener, told what to expect | 95% of notes and 93% of whole chords in slower concert pieces, 78 to 88% of notes in very fast ones |
| Listener, chord with one wrong key | Accepted 12 to 21% of the time. Use MIDI where that matters |
| Coach, one habit played in three rounds | A simulated player: the right place comes first 97 to 99% of the time, with the right cause 95 to 97% (`tools/eval-coach.ts`). From a single round 79% and 57% |
| Song level | 16 known pieces against levels given by hand: 85% within one level, 0.7 off on average. The top of the scale rests on two pieces |
| Listener delay | About 70 ms |
| Follower (`perform`), keys from MIDI | 53 concert performances, 145,167 keys, free tempo: within 1.5 beats of the pianist for 97.6% of keys, and it lost its place once per 2,000 keys (54 pieces used for tuning: 98.4%). Dropped, wrong and extra keys (3% each) change nothing. After a jump to another place it needs about 12 keys to be there |
| Follower, by microphone | Nine concert recordings, first minute of each: seven stay in place at least 95% of the time, two with long rests only about 80%. It counts 70 to 97% of the notes, so use MIDI to judge |

The listener was trained on synthetic piano sound and measured on real recordings, not yet on an iPad in a room.
