import { emptySong, writeLine, type Song } from '../../engine/src/index.ts';

export interface BuiltIn { id: string; title: string; composer: string; level: 1 | 2 | 3 | 4; load: () => Song | string }

function tune(title: string, composer: string, bpm: number, beats: number, right: string, left: string, meter: [number, number] = [4, 4]): Song {
  const s = emptySong(title);
  s.composer = composer;
  s.tempos = [{ tick: 0, bpm }];
  s.meters = [{ tick: 0, num: meter[0], den: meter[1] }];
  s.keys = [{ tick: 0, fifths: 0, minor: false }];
  writeLine(s, 'R', right, { vel: 84 });
  writeLine(s, 'L', left, { vel: 66 });
  s.endTick = beats * s.ppq;
  return s;
}

/** Ids that name a MIDI file in app/songs are bundled as data by the build. */
export const BUILT_INS: BuiltIn[] = [
  { id: 'warm-up', title: 'Five-finger warm-up', composer: 'Exercise', level: 1, load: () => tune('Five-finger warm-up', 'Exercise', 80, 32,
    'c4/1:1 d4/2 e4/3 f4/4 | g4/5 f4/4 e4/3 d4/2 | c4/1 e4/3 d4/2 f4/4 | e4/3 g4/5 f4/4 d4/2 | c4/1 d4/2 e4/3 f4/4 | g4/5 f4/4 e4/3 d4/2 | c4/1:2 e4/3 | c4/1+e4/3+g4/5:4',
    'c3/5:1 d3/4 e3/3 f3/2 | g3/1 f3/2 e3/3 d3/4 | c3/5 e3/3 d3/4 f3/2 | e3/3 g3/1 f3/2 d3/4 | c3/5 d3/4 e3/3 f3/2 | g3/1 f3/2 e3/3 d3/4 | c3/5:2 g3/1 | c3/5+e3/3+g3/1:4') },
  { id: 'ode-to-joy', title: 'Ode to Joy', composer: 'Ludwig van Beethoven', level: 1, load: () => tune('Ode to Joy', 'Ludwig van Beethoven', 96, 64,
    `e4/3:1 e4/3 f4/4 g4/5 | g4/5 f4/4 e4/3 d4/2 | c4/1 c4/1 d4/2 e4/3 | e4/3:3/2 d4/2:1/2 d4/2:2 |
     e4/3:1 e4/3 f4/4 g4/5 | g4/5 f4/4 e4/3 d4/2 | c4/1 c4/1 d4/2 e4/3 | d4/2:3/2 c4/1:1/2 c4/1:2 |
     d4/2:1 d4/2 e4/3 c4/1 | d4/2 e4/3:1/2 f4/4 e4/3:1 c4/1 | d4/2 e4/3:1/2 f4/4 e4/3:1 d4/2 | c4/1 d4/2 g3/1:2 |
     e4/3:1 e4/3 f4/4 g4/5 | g4/5 f4/4 e4/3 d4/2 | c4/1 c4/1 d4/2 e4/3 | d4/2:3/2 c4/1:1/2 c4/1:2`,
    `c3/5+g3/1:4 | g2/5+g3/1 | c3/5+g3/1 | g2/5+g3/1 | c3/5+g3/1 | g2/5+g3/1 | c3/5+g3/1 | g2/5+g3/1:2 c3/5+g3/1 |
     g2/5+g3/1:4 | g2/5+g3/1:2 c3/5+g3/1 | g2/5+g3/1 c3/5+g3/1 | d3/4:2 g2/5 | c3/5+g3/1:4 | g2/5+g3/1 | c3/5+g3/1 | g2/5+g3/1:2 c3/5+g3/1`) },
  { id: 'twinkle', title: 'Twinkle, Twinkle, Little Star', composer: 'Traditional', level: 1, load: () => tune('Twinkle, Twinkle, Little Star', 'Traditional', 92, 48,
    `c4/1:1 c4/1 g4/4 g4/4 | a4/5 a4/5 g4/4:2 | f4/4:1 f4/4 e4/3 e4/3 | d4/2 d4/2 c4/1:2 | g4/5:1 g4/5 f4/4 f4/4 | e4/3 e4/3 d4/2:2 |
     g4/5:1 g4/5 f4/4 f4/4 | e4/3 e4/3 d4/2:2 | c4/1:1 c4/1 g4/4 g4/4 | a4/5 a4/5 g4/4:2 | f4/4:1 f4/4 e4/3 e4/3 | d4/2 d4/2 c4/1:2`,
    `c3/5:1 g3/1 e3/3 g3/1 | f3/5 a3/3 e3/5 g3/3 | d3/5 g3/1 c3/5 g3/1 | g2/5 f3/1 c3/3:2 | e3/3:1 g3/1 d3/4 g3/1 | c3/5 g3/1 g2/5:2 |
     e3/3:1 g3/1 d3/4 g3/1 | c3/5 g3/1 g2/5:2 | c3/5:1 g3/1 e3/3 g3/1 | f3/5 a3/3 e3/5 g3/3 | d3/5 g3/1 c3/5 g3/1 | g2/5 f3/1 c3/3:2`) },
  { id: 'jingle-bells', title: 'Jingle Bells (chorus)', composer: 'James Lord Pierpont', level: 1, load: () => tune('Jingle Bells (chorus)', 'James Lord Pierpont', 120, 64,
    `e4:1 e4 e4:2 | e4:1 e4 e4:2 | e4:1 g4 c4:3/2 d4:1/2 | e4:4 | f4:1 f4 f4:3/2 f4:1/2 | f4:1 e4 e4 e4:1/2 e4 | e4:1 d4 d4 e4 | d4:2 g4 |
     e4:1 e4 e4:2 | e4:1 e4 e4:2 | e4:1 g4 c4:3/2 d4:1/2 | e4:4 | f4:1 f4 f4:3/2 f4:1/2 | f4:1 e4 e4 e4:1/2 e4 | g4:1 g4 f4 d4 | c4:4`,
    `c3+g3:4 | c3+g3 | c3+g3 | c3+g3 | f3+a3 | c3+g3 | d3+f#3 | g2+g3 | c3+g3 | c3+g3 | c3+g3 | c3+g3 | f3+a3 | c3+g3 | g2+g3 | c3+e3+g3`) },
  { id: 'c-major-scale', title: 'C major scale, two octaves', composer: 'Exercise', level: 2, load: () => tune('C major scale, two octaves', 'Exercise', 84, 16,
    'c4/1:1/2 d4/2 e4/3 f4/1 g4/2 a4/3 b4/4 c5/1 d5/2 e5/3 f5/1 g5/2 a5/3 b5/4 c6/5:1 b5/4:1/2 a5/3 g5/2 f5/1 e5/3 d5/2 c5/1 b4/4 a4/3 g4/2 f4/1 e4/3 d4/2 c4/1:3/2',
    'c3/5:1/2 d3/4 e3/3 f3/2 g3/1 a3/3 b3/2 c4/1 d4/4 e4/3 f4/2 g4/1 a4/3 b4/2 c5/1:1 b4/2:1/2 a4/3 g4/1 f4/2 e4/3 d4/4 c4/1 b3/2 a3/3 g3/1 f3/2 e3/3 d3/4 c3/5:3/2') },
  { id: 'minuet-in-g', title: 'Minuet in G', composer: 'Christian Petzold', level: 2, load: () => 'minuet-in-g' },
  { id: 'prelude-in-c', title: 'Prelude in C, BWV 846', composer: 'J. S. Bach', level: 2, load: () => 'prelude-in-c' },
  { id: 'gymnopedie-1', title: 'Gymnopédie No. 1', composer: 'Erik Satie', level: 3, load: () => 'gymnopedie-1' },
  { id: 'fur-elise', title: 'Für Elise', composer: 'Ludwig van Beethoven', level: 3, load: () => 'fur-elise' },
  { id: 'entertainer', title: 'The Entertainer', composer: 'Scott Joplin', level: 4, load: () => 'entertainer' },
];
