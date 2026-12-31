# Easier versions: how they are made, and how far to trust them

Clara makes up to three easier versions of a song from its own notes: a level 9 becomes a 7, a 5 and a 3. No service, no trained
model, nothing leaves the device. `engine/src/simplify.ts` does it, `tune.ts` finds the tune, `level.ts` says how hard the result is.

## The idea

1. **Find what must stay.** The tune is found by a search for the most singable line (either hand, also under or inside an
   accompaniment). The bass and the harmony of each beat are worked out from the notes.
2. **Give each hand a limit per level**: strokes a second, keys at once, width of a grip, distance of a jump.
3. **Take away in an arranger's order** until both hands are inside their limits: trills and grace notes, doubled notes, the middle
   of thick chords (the third stays, so a minor chord stays minor), the notes between the beats of a run, wide jumps (moved by an
   octave), and a busy left hand. Below level 5.6 the right hand has the tune and the left hand everything else.
4. **Only where it is needed.** The song is weighed in stretches of two to eight bars. Easy bars stay as they are.
5. **Slower instead of emptier.** Where the tune itself is too quick for a level, the version is made for 80, 65 or 50% speed, the way
   arrangers do, and says so.
6. **No version rather than a bad one.** One that loses more than a fifth of the tune on the beats, or strays from the harmony, is left out.

Nothing is ever added: every note was in the song at that moment, at most an octave away.

## What was measured

All of this is measured on scores that are not part of Clara. 239 songs: classical pieces, pop songs, rags and popular piano arrangements. 95 of them
were looked at only once, after everything was settled; the numbers below are from those unless noted.

| Question | Answer |
|---|---|
| Does it find a version? | Every one of the 95 songs got at least one, 75 of them two or three |
| Are they easier? | By an outside judge, fitted to 652 pieces with published grades and never used to make them: 97% of 183 versions are. The others are first steps down that it finds about as hard as the song |
| Is the tune still there? | 92% of its notes in the first step, 88% in the second, 77% in the third. On the beats 96, 94 and 90% |
| Do they keep the tune a human arranger would keep? | Five easy arrangements by people, compared twelve notes at a time: 87 to 99% of their tune is in Clara's version of the same level. For another song it is 69 to 76% |
| Wrong notes? | 0.4% of what sounds is a tone the original did not have within that beat, from notes held a little longer (129 versions) |
| Is the tune found? | 50 pop songs whose sung line is known: 89% of the sung notes when it was recorded by a player, 81% when all notes are equally loud |
| Can the level be trusted? | 172 scores with published grades: 1.0 level off on average, 77% within one level |

## What it does badly

- **Several voices of equal weight**, as in fugues: it has to choose one as the tune.
- **A tune hidden inside broken chords** shared by both hands, as in parts of Liebestraum: some arpeggio notes are taken for the tune.
- **Pieces that are all speed**: a flight of the bumblebee at level 2 is only its beats.
- **Unmeasured playing** recorded without a click has no beats to hold on to, so what goes is chosen less well.
- **Musical sense.** No measure here hears whether a version is beautiful. That needs an ear, and the pencil is there for it.
- It keeps the key. Many easy arrangements move to one with fewer black keys; `Transpose` in the settings does that.

## Where the numbers behind it come from

The level estimate was fitted to 67 public domain scores with levels given by judgement, easy arrangements among them. The weights for finding the tune
were fitted to 40 songs of POP909 (MIT licence). Published grades, concert pieces under non-commercial licences and other people's difficulty data were
used for measuring only, and none of it is in Clara.

Read for this: Ramoneda and others, *Difficulty-Controlled Simplification of Piano Scores with Synthetic Data* (2025), whose trained model makes 74 to 78% of its
versions easier by its own measure; Nakamura and Yoshii, *Statistical Piano Reduction Controlling Performance Difficulty* (2018), for the idea of a limit per hand and second;
Ramoneda and others, *Towards Explainable and Interpretable Musical Difficulty Estimation* (2024), for the outside judge.
