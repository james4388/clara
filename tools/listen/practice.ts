// Clara's real practice modes, hearing the test sounds of test_sounds.py. Any version of listener.ts can be named.
// Usage: node practice.ts <listener module> <part> <parts> [sensitivity] [files, as a pattern]. practice_table.py adds the parts up.
import { readdirSync, readFileSync } from 'node:fs';
import { PracticeSession, TempoMap } from '../../engine/src/index.ts';
const [mod, part, parts, sens, only] = process.argv.slice(2); const { Listener } = await import(mod); const T = (process.env.CLARA_SOUND ?? process.env.HOME + '/clara-sound') + '/test/';
const add = (o: any, k: string, v: number[]) => { const a = (o[k] ??= v.map(() => 0)); v.forEach((x, i) => (a[i] += x)); };
const res: any = {};
const files = readdirSync(T).filter(f => f.endsWith('.f32')).filter((_, i) => i % +parts === +part).filter(f => !only || new RegExp(only).test(f));
let sd = 1; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return ((sd >> 8) & 0x3fffff) / 0x400000; };
for (const f of files) {
  const [name, cond] = f.split('.'); const b = readFileSync(T + f), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const N: number[][] = JSON.parse(readFileSync(T + name + '.json', 'utf8')); const kind = name.startsWith('k_') ? name.slice(0, -2) : name.replace(/\d+$/, '');
  if (/^(test|dev|k_song|k_fast)$/.test(kind)) {
    // Perform: the player plays the piece, Clara follows by ear.
    const notes = N.map((n, i) => ({ id: i, pitch: n[2], start: Math.round(n[0] * 960), dur: Math.max(10, Math.round((n[1] - n[0]) * 960)), vel: Math.round(n[3] * 127), hand: n[2] < 60 ? 'L' : 'R', part: 0 }));
    const song: any = { title: '', ppq: 480, notes, tempos: [{ tick: 0, bpm: 120, usPerQuarter: 500000, us: 500000 }], meters: [{ tick: 0, num: 4, den: 4 }], keys: [], parts: [], pedals: [], endTick: Math.round(60 * 960), handSource: 'file' };
    const s = new PracticeSession(song, { mode: 'perform', hands: 'both' }); let good = 0, missed = 0, wrong = 0, place = 0, ticks = 0;
    s.on((e: any) => { if (e.type === 'result') e.result.verdict === 'missed' ? missed++ : good++; else if (e.type === 'wrong') wrong++; });
    let now = 0; const l = new Listener(22050, (n: any) => s.noteOn(n.pitch, 60, now - n.agoMs)); if (sens) l.sensitivity = +sens;
    s.play(0); const first = N[0]?.[0] ?? 0;
    for (let i = 0; i < x.length; i += 441) { now = ((i + 441) / 22050) * 1000; l.push(x.subarray(i, i + 441)); s.advance(now); if (i % 1323 === 0) l.expect(s.expectedSoon(0).map((n: any) => n.pitch)); if (now / 1000 > first + 1) { ticks++; const last = N.reduce((a, n) => (n[0] <= now / 1000 ? n[0] : a), 0); if (s.sec > last - 1.5 && s.sec < now / 1000 + 1.5) place++; } }
    add(res, `perform ${kind} ${cond}`, [N.length, good, wrong, ticks, place]);
  }
  if (/^k_(single|chord)/.test(kind)) {
    // Wait: one chord at a time is due; now and then with one key that is not really played.
    const ch: { t: number; p: number[] }[] = []; for (const n of N) { const c = ch.at(-1); if (c && n[0] - c.t < 0.06) c.p.push(n[2]); else ch.push({ t: n[0], p: [n[2]] }); }
    let now = 0, k = 0, got = new Set<number>(), late = 0, slip = 0; let due: number[] = [], fake = -1;
    const set = () => { const c = ch[k]; due = c ? [...c.p] : []; fake = -1; if (c && k % 2 && c.p.length > 1) { const i = Math.floor(rnd() * due.length), q = due[i] + [-1, 1, 2, -2, 12, -12][Math.floor(rnd() * 6)]; if (!due.includes(q) && !(ch[k - 1]?.p.includes(q))) { fake = q; due[i] = q; } } got = new Set(); l.expect(due); };
    const l = new Listener(22050, (n: any) => { if (now / 1000 < (ch[k]?.t ?? 99) - 0.03) { slip++; return; } if (due.includes(n.pitch)) { if (!got.has(n.pitch)) { got.add(n.pitch); late = Math.max(late, now / 1000 - ch[k].t); } } else slip++; l.expect(due.filter(p => !got.has(p))); }); if (sens) l.sensitivity = +sens;
    set(); 
    for (let i = 0; i < x.length && k < ch.length; i += 441) {
      now = ((i + 441) / 22050) * 1000; l.push(x.subarray(i, i + 441)); const c = ch[k], end = Math.min(ch[k + 1]?.t ?? 99, c.t + 1);
      if (now / 1000 >= end) { const real = due.filter(p => p !== fake), hit = real.filter(p => got.has(p)).length; add(res, `wait ${kind} ${cond}`, [real.length, hit, fake < 0 ? 1 : 0, fake < 0 && hit === real.length ? 1 : 0, fake >= 0 ? 1 : 0, fake >= 0 && got.has(fake) ? 1 : 0, fake >= 0 && got.size === due.length ? 1 : 0, slip, late * 1000]); k++; late = 0; slip = 0; set(); }
    }
  }
  if (kind === 'talk' || kind === 'noise') {
    // Nobody plays: a chord is due, and only talking is heard.
    let any = 0, chords = 0, now = 0, got = new Set<number>(); const due = () => { const r = 48 + Math.floor(rnd() * 24); return [r, r + 4, r + 7]; }; let d = due();
    const l = new Listener(22050, (n: any) => { if (d.includes(n.pitch)) { got.add(n.pitch); if (got.size === d.length) { chords++; d = due(); got = new Set(); l.expect(d); } } else any++; }); if (sens) l.sensitivity = +sens; l.expect(d);
    for (let i = 0; i < x.length; i += 441) l.push(x.subarray(i, i + 441)); add(res, `alone ${kind}`, [1, any, chords]);
  }
}
console.log(JSON.stringify(res));
