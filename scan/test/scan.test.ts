import assert from 'node:assert/strict';
import test from 'node:test';
import { readMusicXml } from '../../engine/src/index.ts';
import type { Note } from '../../engine/src/index.ts';
import { gray } from '../src/image.ts';
import type { Gray } from '../src/image.ts';
import { lookAt } from '../src/look.ts';
import { straighten } from '../src/page.ts';
import { layOut, toMusicXml } from '../src/score.ts';
import { RHYTHM, WHOLE, agreeOnKeys, lengthOf, tidy } from '../src/symbols.ts';
import type { Sym, Voice } from '../src/symbols.ts';

/** Writes symbols the short way: "note_4:C5@upper & note_2:C3@lower | barline". */
const line = (text: string, row = 0): Sym[] => text.split('|').flatMap(c => c.split('&').flatMap((s, i) => {
  const [head, voice = ''] = s.trim().split('@'), [r, p = ''] = head.split(':'), m = /^([A-G]\d)([#bN]*)(.*)$/.exec(p);
  const sym: Sym = { r, pitch: m ? m[1] : r.startsWith('rest') ? '_' : '.', lift: m?.[2] || '_', slur: m?.[3].includes('(') ? 'start' : m?.[3].includes(')') ? 'stop' : '', voice: voice as Voice, x: 100, y: 100, row };
  return i ? [{ ...sym, r: 'chord', pitch: '.', voice: '' as Voice }, sym] : [sym];
}));
const HEAD = 'clef_G2@upper & clef_F4@lower | keySignature_0 | timeSignature/4 | ';
const bars = (t: string) => layOut(tidy(line(HEAD + t)));
const starts = (b: ReturnType<typeof bars>[0]) => b.notes.map(n => `${n.step}${n.octave}@${(n.start * 4) / WHOLE}`).join(' ');
const FULL = 'note_4:C5@upper & note_1:C3@lower | note_4:D5@upper | note_4:E5@upper | note_4:F5@upper | barline | ';

test('the symbol list has the size the reader was made with', () => { assert.equal(RHYTHM.length, 285); assert.equal(RHYTHM[4], 'barline'); assert.equal(RHYTHM.at(-1), 'octaveShiftStop'); });
test('lengths', () => { assert.equal(lengthOf('note_4'), WHOLE / 4); assert.equal(lengthOf('note_4.'), (WHOLE * 3) / 8); assert.equal(lengthOf('note_12'), WHOLE / 12); assert.equal(lengthOf('note_8G'), 0); });

test('notes start when the first one before them ends', () => {
  const b = bars(FULL.repeat(3)); assert.equal(b.length, 3); assert.deepEqual(b[0].meter, [4, 4]);
  assert.equal(starts(b[0]), 'C5@0 C3@0 D5@1 E5@2 F5@3'); assert.ok(b.every(x => !x.odd));
});
test('a bar that does not add up is marked', () => { const b = bars(FULL + 'note_4:C5@upper & note_1:C3@lower | note_4:D5@upper | barline | ' + FULL.repeat(3)); assert.deepEqual(b.map(x => x.odd), [false, true, false, false, false]); });
test('one wrong length with one way out is put right, and still marked', () => {
  const b = bars(FULL + 'note_2:C5@upper & note_1:C3@lower | note_4:D5@upper | note_4:E5@upper | note_4:F5@upper | barline | ' + FULL.repeat(3));
  assert.equal(b[1].len, WHOLE); assert.ok(b[1].odd);
});
test('triplets read by half become whole', () => {
  const b = bars(FULL.repeat(3) + 'note_8:C5@upper & note_4:C3@lower | note_12:D5@upper | note_12:E5@upper | note_4:F5@upper & note_4:C3@lower | note_2:F5@upper & note_2:C3@lower | barline | ' + FULL);
  assert.equal(starts(b[3]), 'C5@0 C3@0 D5@0.3333333333333333 E5@0.6666666666666666 F5@1 C3@1 F5@2 C3@2');
});
test('a curve to the same key is a tie, to another a slur', () => {
  const b = bars('note_2:C5(@upper & note_1:C3@lower | note_2:C5)@upper | barline | note_2:C5(@upper & note_1:C3@lower | note_2:D5)@upper | barline');
  assert.ok(b[0].notes[0].tieStart && b[0].notes[2].tieStop); assert.ok(!b[1].notes.some(n => n.tieStart || n.tieStop));
});
test('a key that one line alone claims gives way to its neighbours', () => {
  const row = (k: number, lift: string, r: number) => line(`clef_G2@upper & clef_F4@lower | keySignature_${k} | note_4:B4${lift}@upper`, r);
  const out = agreeOnKeys([row(-1, 'b', 0), row(0, '', 1), row(-1, 'b', 2)]);
  assert.deepEqual(out.map(r => [r.find(s => s.r.startsWith('key'))!.r, r.at(-1)!.lift]), [['keySignature_-1', 'b'], ['keySignature_-1', 'b'], ['keySignature_-1', 'b']]);
  const change = agreeOnKeys([row(-1, 'b', 0), row(0, '', 1), row(0, '', 2)]); assert.equal(change[1].at(-1)!.lift, '_');
});
test('the engine reads the score back, with every note traced', () => {
  const b = bars(FULL.repeat(2) + 'repeatEnd | ' + FULL), { xml, notes } = toMusicXml(b, 'A & B'), seen = new Map<string, Note[]>(), at: number[] = [];
  const song = readMusicXml(xml, { trace: { note: (id, n) => seen.set(id, [...(seen.get(id) ?? []), n]), bar: i => at.push(i) } });
  assert.equal(song.title, 'A & B'); assert.deepEqual(at, [0, 1, 0, 1, 2]); assert.equal(seen.size, notes.length); assert.equal(seen.get('n0')!.length, 2);
  assert.equal(song.notes.filter(n => n.hand === 'L').length, 5); assert.ok(song.notes.every(n => n.hand));
});

/** A page with staves in pairs, some notes and stems, drawn at an angle and softened. */
function page(deg: number, soft: number): Gray {
  const w = 1500, h = 1900, g = gray(w, h, 235), t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), u = 13;
  const ink = (x: number, y: number) => {
    for (const top of [300, 420, 800, 920, 1300, 1420]) {
      const r = (y - top) / u; if (x < 200 || x > 1300) continue;
      if (r > -0.12 && r < 4.12 && (Math.abs(r - Math.round(r)) < 0.09 || (x - 200) % 275 < 3)) return true;
      const n = Math.floor((x - 240) / 60), nx = (x - 240) % 60, ny = y - top - ((n * 3) % 8) * (u / 2);
      if (n >= 0 && ((nx - 10) ** 2 / 64 + ny ** 2 / 32 < 1 || (nx > 16 && nx < 19 && ny < 0 && ny > -42))) return true;
    }
    return false;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = x - w / 2, b = y - h / 2; if (ink(a * c + b * s + w / 2, b * c - a * s + h / 2)) g.d[y * w + x] = 40; }
  for (let k = 0; k < soft; k++) { const d = g.d.slice(); for (let y = 0; y < h; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; g.d[i] = (d[i - 2] + d[i - 1] + d[i] + d[i + 1] + d[i + 2]) / 5; } }
  return g;
}
test('a good photo passes, a tilted one is straightened, a shaken one is caught', () => {
  const good = lookAt(page(0, 0)); assert.equal(good.look.staves, 6); assert.deepEqual(good.look.notes, []);
  const turned = page(7, 0), t = lookAt(turned); assert.equal(t.look.staves, 6); assert.ok(Math.abs(t.look.tilt - 7) < 0.3, String(t.look.tilt)); assert.deepEqual(t.look.notes, []);
  const flat = lookAt(straighten(turned, t.tracks, t.scale).page); assert.equal(flat.look.staves, 6); assert.ok(Math.abs(flat.look.tilt) < 0.2, String(flat.look.tilt));
  const shaken = lookAt(page(0, 40)); assert.equal(shaken.look.notes[0]?.what, 'blur'); assert.ok(shaken.look.notes[0].bad);
  assert.equal(lookAt(gray(800, 1000, 240)).look.notes[0].what, 'none');
});
