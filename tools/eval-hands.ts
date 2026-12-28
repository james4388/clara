// Scores the hand splitter on two-track piano files whose hands are known.
// Usage: node tools/eval-hands.ts <folder of .mid files>
import { readFileSync, readdirSync } from 'node:fs';
import { readMidi } from '../engine/src/midi.ts';
import { splitHands } from '../engine/src/hands.ts';
import { TempoMap } from '../engine/src/time.ts';
const dir = process.argv[2];
let ok = 0, all = 0, base = 0; const rows: [number, string][] = [];
for (const f of readdirSync(dir).filter(x => /\.midi?$/i.test(x))) {
  try {
    const s = readMidi(readFileSync(dir + '/' + f));
    if (s.handSource !== 'file') { console.log('skip', f, s.parts.map(p => `${p.name}/${p.meanPitch | 0}/${p.noteCount}`).join(' ')); continue; }
    const notes = s.notes.filter(n => n.hand); const t = new TempoMap(s.tempos, s.ppq);
    const t0 = performance.now(); const h = splitHands(notes, x => t.toSec(x)); const ms = performance.now() - t0;
    const good = notes.filter((n, i) => n.hand === h[i]).length;
    ok += good; all += notes.length; base += notes.filter(n => (n.pitch >= 60 ? 'R' : 'L') === n.hand).length;
    rows.push([good / notes.length, `${f} ${notes.length} notes ${ms | 0} ms`]);
  } catch (e) { console.log('fail', f, String(e)); }
}
rows.sort((a, b) => a[0] - b[0]); for (const r of rows.slice(0, 12)) console.log((r[0] * 100).toFixed(1), r[1]);
console.log(`files ${rows.length}, notes ${all}, correct ${(100 * ok / all).toFixed(2)}%, median file ${(100 * rows[rows.length >> 1][0]).toFixed(1)}%, middle-C rule ${(100 * base / all).toFixed(2)}%`);
