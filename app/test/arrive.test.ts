import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arrivals, sameFile } from '../src/arrive.ts';
import type { Arrival } from '../src/arrive.ts';

const bytes = (s: string) => new TextEncoder().encode(s), wait = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const names = (lots: Arrival[][]) => lots.map(l => l.map(f => f.name));

test('one file is taken at once, also from a shell that does not count', async () => {
  const lots: Arrival[][] = [], a = new Arrivals(async f => { lots.push(f); });
  a.add({ type: 'open', name: 'a.mid', data: 'x' }, bytes); a.add({ type: 'open', name: 'b.mid', data: 'y', left: 0 }, bytes);
  await wait(5); assert.deepEqual(names(lots), [['a.mid'], ['b.mid']]); assert.deepEqual(lots[0][0].data, bytes('x'));
});
test('files sent together are taken together, with one that could not be read', async () => {
  const lots: Arrival[][] = [], a = new Arrivals(async f => { lots.push(f); });
  a.add({ type: 'open', name: 'a.mid', data: 'x', left: 2 }, bytes); a.add({ type: 'open', name: 'b.mid', left: 1 }, bytes);
  await wait(5); assert.equal(lots.length, 0);
  a.add({ type: 'open', name: 'c.mid', data: 'z', left: 0 }, bytes);
  await wait(5); assert.deepEqual(names(lots), [['a.mid', 'b.mid', 'c.mid']]); assert.equal(lots[0][1].data, null);
});
test('a slow file does not hold up the others for ever', async () => {
  const lots: Arrival[][] = [], a = new Arrivals(async f => { lots.push(f); }, 20);
  a.add({ type: 'open', name: 'a.mid', data: 'x', left: 1 }, bytes); await wait(40); assert.deepEqual(names(lots), [['a.mid']]);
  a.add({ type: 'open', name: 'late.mid', data: 'x', left: 0 }, bytes); await wait(5); assert.deepEqual(names(lots), [['a.mid'], ['late.mid']]);
});
test('one lot is finished before the next begins, and a failure does not stop what follows', async () => {
  const log: string[] = [], a = new Arrivals(async f => { log.push('in ' + f[0].name); await wait(15); log.push('out ' + f[0].name); if (f[0].name === 'a') throw new Error('no'); });
  for (const n of ['a', 'b']) a.add({ type: 'open', name: n, data: '' }, bytes);
  await wait(60); assert.deepEqual(log, ['in a', 'out a', 'in b', 'out b']);
});
test('the same file is known again, a changed one is not', () => {
  const songs = [{ id: 1, data: bytes('MThd one') }, { id: 2, data: bytes('MThd two') }];
  assert.equal(sameFile(songs, bytes('MThd two'))?.id, 2); assert.equal(sameFile(songs, bytes('MThd twp')), undefined); assert.equal(sameFile(songs, bytes('MThd')), undefined);
});
