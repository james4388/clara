/**
 * Clara's lessons, from a first note to concert pieces. Only words and notes are in this folder: how a lesson runs is the
 * engine's and the app's business. To add one, write it into a file here and run the tests, which check every bar.
 */
import type { Course } from '../engine/src/lesson.ts';
import { BEGINNER } from './beginner.ts';
import { INTERMEDIATE } from './intermediate.ts';
import { ADVANCED } from './advanced.ts';

export const COURSE: Course = {
  stages: [{ name: 'Beginner', levels: [1, 2, 3] }, { name: 'Intermediate', levels: [4, 5, 6] }, { name: 'Advanced', levels: [7, 8, 9] }],
  levels: [
    { level: 1, title: 'First notes' }, { level: 2, title: 'Two hands' }, { level: 3, title: 'Chords and scales' },
    { level: 4, title: 'Flow' }, { level: 5, title: 'Pedal and colour' }, { level: 6, title: 'Independent hands' },
    { level: 7, title: 'Reach' }, { level: 8, title: 'Big sound' }, { level: 9, title: 'Concert playing' },
  ],
  lessons: [...BEGINNER, ...INTERMEDIATE, ...ADVANCED],
};
