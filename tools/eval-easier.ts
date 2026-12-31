// Makes the easier versions of every song in a folder and says how they came out.
// Usage: node tools/eval-easier.ts <folder of .mid, .mxl or .musicxml files>
import { readFileSync, readdirSync } from 'node:fs';
import { easierTargets, easierVersions, readMidi, readMusicXmlFile, songLevel } from '../engine/src/index.ts';
const dir = process.argv[2], mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), pc = (x: number) => `${Math.round(x * 100)}%`;
const all: { step: number; whole: number; tune: number; harmony: number; speed: number }[] = []; let songs = 0, wanted = 0;
for (const f of readdirSync(dir, { recursive: true }).map(String).filter(f => /\.(midi?|mxl|musicxml)$/i.test(f)).sort()) try {
  const b = readFileSync(`${dir}/${f}`), s = /\.midi?$/i.test(f) ? readMidi(b) : await readMusicXmlFile(b), n = songLevel(s), want = easierTargets(n); if (!want.length) continue;
  const t = performance.now(), v = await easierVersions(s); songs++; wanted += want.length; for (const r of v) all.push({ step: want.indexOf(r.asked) + 1, whole: r.whole, tune: r.tune, harmony: r.harmony, speed: r.speed });
  console.log(`${n.toFixed(1)} -> ${v.map(r => `${r.level.toFixed(1)}${r.speed < 1 ? ` at ${pc(r.speed)}` : ''} (tune ${pc(r.whole)})`).join(', ') || 'none'}  ${f}  ${Math.round(performance.now() - t)} ms`);
} catch (e) { console.log('fail', f, String(e)); }
console.log(`${songs} songs, ${all.length} of ${wanted} versions`); for (const k of [1, 2, 3]) { const r = all.filter(x => x.step === k); if (r.length) console.log(`step ${k}: ${r.length}, tune ${pc(mean(r.map(x => x.whole)))}, on the beats ${pc(mean(r.map(x => x.tune)))}, harmony ${pc(mean(r.map(x => x.harmony)))}, speed ${pc(mean(r.map(x => x.speed)))}`); }
