import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SongIndex, plain, readQuery } from '../src/search.ts';
import { BUILT_INS } from '../src/songs.ts';

const mine = [
  { title: 'Nocturne Op.9 No.2', composer: 'Frédéric Chopin', level: 6 },
  { title: 'Prelude Op. 28 No. 4', composer: 'Chopin', level: 4 },
  { title: 'Prelude Op. 28 No. 20', composer: 'Chopin', level: 5 },
  { title: 'Hungarian Rhapsody No. 2', composer: 'Liszt', level: 9 },
  { title: 'Prelude in C# minor', composer: 'Sergei Rachmaninoff', level: 8 },
  { title: 'Người ơi, người ở đừng về', composer: 'Dân ca', level: 3 },
  { title: 'Recording, Dec 28 9:07 PM', composer: 'You', also: 'recording', level: 9 },
  { title: 'Lassan, slow', composer: 'You', also: 'recording', level: 9 },
  { title: 'Next Level', composer: '', level: 2 },
  { title: '月の光', composer: 'ドビュッシー', level: 7 },
];
const index = new SongIndex(mine, s => s), titles = (q: string) => index.find(q).items.map(s => s.title);

test('accents, capitals and punctuation do not matter', () => {
  const b = new SongIndex(BUILT_INS, s => s), one = (q: string) => b.find(q).items.map(s => s.id);
  assert.deepEqual(one('fur elise'), ['fur-elise']); assert.deepEqual(one('FÜR'), ['fur-elise']); assert.deepEqual(one('gymnopedie'), ['gymnopedie-1']);
  assert.deepEqual(one('bwv846'), ['prelude-in-c']); assert.deepEqual(one('BWV 846'), ['prelude-in-c']); assert.deepEqual(one('twinkle twinkle little'), ['twinkle']);
  assert.deepEqual(one('beethoven').sort(), ['fur-elise', 'ode-to-joy']); assert.deepEqual(one('js bach'), ['prelude-in-c']); assert.deepEqual(one('j.s. bach'), ['prelude-in-c']);
  assert.deepEqual(titles('nguoi oi'), ['Người ơi, người ở đừng về']); assert.deepEqual(titles('đừng về'), titles('dung ve')); assert.equal(titles('月の').length, 1);
  assert.equal(plain("  D'un   Cahier (d’Esquisses) "), 'dun cahier desquisses');
});
test('every word has to fit, in any order, over title and composer', () => {
  assert.deepEqual(titles('chopin nocturne'), ['Nocturne Op.9 No.2']); assert.deepEqual(titles('nocturne liszt'), []); assert.deepEqual(titles('op 28 no 4'), ['Prelude Op. 28 No. 4']);
  assert.deepEqual(titles('c sharp minor'), ['Prelude in C# minor']); assert.deepEqual(titles('c# minor'), ['Prelude in C# minor']);
  assert.deepEqual(titles('turne'), ['Nocturne Op.9 No.2']);
});
test('numbers are whole numbers once they are typed', () => {
  assert.deepEqual(titles('prelude no 2'), ['Prelude Op. 28 No. 4', 'Prelude Op. 28 No. 20']); // 28 and 20 may still be coming
  assert.deepEqual(titles('no 2 prelude'), []); assert.deepEqual(titles('no 2 hung'), ['Hungarian Rhapsody No. 2']); assert.deepEqual(titles('8'), []);
});
test('titles that begin with the words come first', () => {
  const x = new SongIndex([{ title: 'Sonata, theme from the Moon film', composer: '' }, { title: 'Clair de lune', composer: 'Moon' }, { title: 'Moonlight Sonata', composer: '' }, { title: 'Moon', composer: '' }], s => s);
  assert.deepEqual(x.find('moon').items.map(s => s.title), ['Moon', 'Moonlight Sonata', 'Sonata, theme from the Moon film', 'Clair de lune']);
});
test('levels and recordings', () => {
  assert.deepEqual(titles('level 9'), ['Hungarian Rhapsody No. 2', 'Recording, Dec 28 9:07 PM', 'Lassan, slow']); assert.deepEqual(titles('chopin level 5'), ['Prelude Op. 28 No. 20']); assert.deepEqual(titles('level 1'), []);
  assert.equal(titles('level').length, mine.length); assert.deepEqual(titles('next level'), ['Next Level']); assert.deepEqual(readQuery('Level 3 bach').words, ['bach']);
  assert.deepEqual(titles('recording').sort(), ['Lassan, slow', 'Recording, Dec 28 9:07 PM']);
});
test('near spellings help only when nothing fits', () => {
  assert.deepEqual(index.find('rachmaninov'), { items: [mine[4]], close: true }); assert.deepEqual(index.find('noctrune'), { items: [mine[0]], close: true });
  assert.equal(new SongIndex(BUILT_INS, s => s).find('betoven').items.length, 2); assert.equal(index.find('rachmaninoff').close, false); assert.deepEqual(index.find('xyzzy'), { items: [], close: false }); assert.deepEqual(index.find('lizt'), { items: [mine[3]], close: true });
});
test('nothing typed shows everything as it was', () => { assert.deepEqual(index.find('  ').items, mine); assert.deepEqual(index.find('...').items, mine); });
test('5,000 songs take a moment, not a wait', () => {
  const big = new SongIndex(Array.from({ length: 5000 }, (_, i) => ({ title: `Etude No. ${i} in ${'CDEFGAB'[i % 7]} major`, composer: ['Czerny', 'Chopin', 'Liszt', 'Hanon'][i % 4] })), s => s);
  const t = performance.now(); assert.equal(big.find('etude 4321').items.length, 1); assert.equal(big.find('czerney').items.length, 1250); assert.ok(performance.now() - t < 1000);
});
