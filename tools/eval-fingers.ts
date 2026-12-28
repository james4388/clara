// Compares automatic fingering with the standard scale and arpeggio fingerings every method book gives.
import { emptySong, addNote } from '../engine/src/make.ts';
import { autoFinger } from '../engine/src/fingering.ts';
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 11];
// two octaves up, right hand and left hand
const R: Record<string, string> = { C: '123123412312345', G: '123123412312345', D: '123123412312345', A: '123123412312345', E: '123123412312345', B: '123123412312345', F: '123412312341234', 'Bb': '212312341231234', 'Eb': '212341231234123', 'Ab': '231231234123123', 'Db': '231234123123412', 'Gb': '234123123412312' };
const L: Record<string, string> = { C: '543213214321321', G: '543213214321321', D: '543213214321321', A: '543213214321321', E: '543213214321321', F: '543213214321321', B: '432143213214321', 'Bb': '321432132143213', 'Eb': '321432132143213', 'Ab': '321432132143213', 'Db': '321432132143213', 'Gb': '432132143213214' };
const root: Record<string, number> = { C: 60, Db: 61, D: 62, Eb: 63, E: 64, F: 65, Gb: 66, G: 67, Ab: 68, A: 69, Bb: 70, B: 71 };
let ok = 0, all = 0, passes = 0;
function run(name: string, pitches: number[], want: string, hand: 'R' | 'L', log = true) {
  const s = emptySong(); pitches.forEach((p, i) => addNote(s, { pitch: p, start: i * 240, dur: 240, hand }));
  autoFinger(s); const got = s.notes.sort((a, b) => a.start - b.start).map(n => n.finger).join('');
  const good = [...want].filter((c, i) => c === got[i]).length; ok += good; all += want.length; if (good === want.length) passes++;
  if (log && good !== want.length) console.log(name.padEnd(10), hand, 'want', want, 'got', got);
}
const verbose = !process.argv.includes('-q');
for (const k of Object.keys(R)) {
  const up = (b: number, sc: number[]) => Array.from({ length: 15 }, (_, i) => b + 12 * Math.floor(i / 7) + sc[i % 7]);
  run(k + ' up', up(root[k], MAJ), R[k], 'R', verbose); run(k + ' up', up(root[k] - 24, MAJ), L[k], 'L', verbose);
  run(k + ' down', up(root[k], MAJ).reverse(), [...R[k]].reverse().join(''), 'R', verbose); run(k + ' down', up(root[k] - 24, MAJ).reverse(), [...L[k]].reverse().join(''), 'L', verbose);
}
for (const k of ['A', 'E', 'D']) { const up = (b: number) => Array.from({ length: 15 }, (_, i) => b + 12 * Math.floor(i / 7) + MIN[i % 7]); run(k + ' minor', up(root[k]), R.C, 'R', verbose); run(k + ' minor', up(root[k] - 24), L.C, 'L', verbose); }
run('C arp', [60, 64, 67, 72, 76, 79, 84], '1231235', 'R', verbose); run('C arp', [36, 40, 43, 48, 52, 55, 60], '5421421', 'L', verbose);
run('five', [60, 62, 64, 65, 67, 65, 64, 62, 60], '123454321', 'R', verbose); run('five', [48, 50, 52, 53, 55, 53, 52, 50, 48], '543212345', 'L', verbose);
console.log(`same finger ${ok}/${all} = ${(100 * ok / all).toFixed(1)}%, whole patterns right ${passes}`);
