// Compares suggested pedalling with the marks printed in scores. Usage: node tools/eval-pedal.ts folder-of-mxl
import { readFileSync, readdirSync } from 'node:fs';
import { buildBars, pedalSpans, pedalWeights, readMusicXmlFile, suggestPedal } from '../engine/src/index.ts';
import type { Song } from '../engine/src/index.ts';

// Pieces usually played with little or no pedal: a suggestion there is a mistake.
const DRY = /Minuet|Sonata_No\._16|12_Variations|BWV_847|Bumblebee|To_You_C_Major|Toccata/i, dry: { f: string; s: Song }[] = [];
const dir = process.argv[2], songs: { f: string; s: Song; spans: { from: number; to: number }[] }[] = [];
for (const f of readdirSync(dir)) if (f.endsWith('.mxl')) try {
  const s = await readMusicXmlFile(readFileSync(`${dir}/${f}`)), spans = pedalSpans(s), bars = buildBars(s.meters, s.ppq, s.endTick).length;
  if (DRY.test(f)) { s.pedals = []; dry.push({ f, s }); }
  else if (spans.length > bars * 0.55) { s.pedals = []; songs.push({ f, s, spans }); } else if (process.env.ALL && !spans.length) songs.push({ f, s, spans });
} catch { /* not a score this reader takes */ }

/** Held-time agreement, and how many printed presses have a suggested one within a quarter beat (and the other way round). */
export function rate(w = pedalWeights, print = false, pick = (_: number) => true) {
  let A = 0, F = 0, n = 0;
  songs.forEach(({ f, s, spans }, i) => {
    if (!pick(i)) return;
    const got = suggestPedal(s, w), step = s.ppq / 4, on = (l: { from: number; to: number }[]) => { const a = new Uint8Array(Math.ceil(s.endTick / step)); for (const x of l) a.fill(1, Math.round(x.from / step), Math.round(x.to / step)); return a; };
    const a = on(spans), b = on(got); let same = 0; a.forEach((v, k) => { if (v === b[k]) same++; });
    // Only where the score does mark the pedal does a press count against the suggestion.
    const near = (x: { from: number }, l: { from: number }[]) => l.some(y => Math.abs(x.from - y.from) <= s.ppq * 0.3);
    const hit = spans.filter(x => near(x, got)).length / Math.max(1, spans.length), ok = got.filter(x => near(x, spans)).length / Math.max(1, got.length), f1 = hit + ok ? (2 * hit * ok) / (hit + ok) : 0;
    A += same / a.length; F += f1; n++;
    if (print) console.log(f.slice(0, 48).padEnd(48), 'held', (same / a.length).toFixed(2), 'found', hit.toFixed(2), 'right', ok.toFixed(2), 'marks', spans.length, 'suggested', got.length, 'share', (b.reduce((x, y) => x + y, 0) / b.length).toFixed(2));
  });
  let D = 0, dn = 0; dry.forEach(({ f, s }, i) => { if (!pick(i)) return; const share = suggestPedal(s, w).reduce((a, x) => a + x.to - x.from, 0) / s.endTick; D += share; dn++; if (print) console.log(f.slice(0, 48).padEnd(48), 'should stay dry, held', share.toFixed(2)); });
  return { dry: D / dn, agree: A / n, presses: F / n, n };
}
if (!process.env.TUNE) console.log(rate(pedalWeights, true));
else {
  let best = { ...pedalWeights }, bs = 0; const score = (w: typeof pedalWeights, odd: number) => { const r = rate(w, false, i => (i >> 1) % 2 === odd); return r.agree * 0.4 + r.presses * 0.6 - r.dry * 0.8; };
  bs = score(best, 0); console.log('start', bs, 'other half', score(best, 1));
  const keys = Object.keys(best) as (keyof typeof best)[], until = Date.now() + Number(process.env.TUNE) * 1000;
  while (Date.now() < until) { const t = { ...best }; for (const k of keys) if (Math.random() < 0.35 && k !== 'leap' && k !== 'hold') t[k] = k === 'high' ? Math.random() * 0.95 : k === 'off' ? Math.random() * 0.5 : t[k] * Math.exp((Math.random() - 0.5) * 0.8); const v = score(t, 0); if (v > bs) { bs = v; best = t; } }
  console.log('tuned', bs, 'other half', score(best, 1), JSON.stringify(best, (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v));
}
