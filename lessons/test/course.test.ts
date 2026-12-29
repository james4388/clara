import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSE } from '../index.ts';
import * as fb from '../../engine/src/index.ts';

const SONGS = ['warm-up', 'ode-to-joy', 'twinkle', 'jingle-bells', 'c-major-scale', 'minuet-in-g', 'prelude-in-c', 'gymnopedie-1', 'fur-elise', 'entertainer'];
test('every lesson holds together: bars add up, hands end together, nothing is missing', () => { assert.deepEqual(fb.checkCourse(COURSE, SONGS), []); });
test('all nine levels have lessons, and every strand reaches the top', () => {
  for (let l = 1; l <= 9; l++) assert.ok(fb.doneOn(COURSE, fb.newCourseState(), l).of >= 4, `level ${l}`);
  for (const s of fb.STRANDS) assert.ok(COURSE.lessons.filter(x => x.strand === s).at(-1)!.level === 9, s);
});
