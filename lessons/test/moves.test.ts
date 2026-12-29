import assert from 'node:assert/strict';
import { test } from 'node:test';
import { solveHand } from '../../app/src/hand3d.ts';
import { motion } from '../../app/src/motion.ts';
import { MOVES } from '../../app/src/moves.ts';

for (const hand of ['R', 'L'] as const) test(`the moving hand reaches every key of every movement, hand ${hand}`, () => {
  for (const [name, d] of Object.entries(MOVES)) {
    const m = motion(d[hand]!, hand, d.bpm, d.style, d.lead, d.tail, d.vel); assert.ok(m.notes.length > 0 && m.length < 20, name);
    for (const n of m.notes) {
      let warm: number[][] = [], p; for (const back of [0.12, 0.06, 0]) { const t = n.on + Math.min(0.12, (n.off - n.on) * 0.4) - back, f = m.frame(t); p = solveHand({ ...f, at: f.at - m.base, tips: f.tips.map(q => ({ ...q, x: q.x - m.base })) }, warm); warm = p.rad; }
      assert.ok(p!.miss[n.finger] < 9, `${name}: finger ${n.finger + 1} is ${p!.miss[n.finger].toFixed(1)} mm from its key at ${n.on.toFixed(2)}`);
      assert.ok((m.held(n.on + Math.min(0.08, (n.off - n.on) * 0.4)).get(n.at) ?? 0) > 0.6, `${name}: the key at ${n.on.toFixed(2)} is not down`);
    }
    const first = m.frame(0), last = m.frame(m.length); assert.ok(Math.abs(first.at - last.at) < 0.2, `${name} jumps where it starts again`);
    for (let t = 0; t < m.length; t += 0.05) { const f = m.frame(t); assert.ok([f.at, f.wrist, f.knuckles, f.tilt, ...f.tips.flatMap(q => [q.x, q.y])].every(Number.isFinite), name); }
  }
});
