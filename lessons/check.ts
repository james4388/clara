/** What the level check asks for: one short thing to play per level, taken from the lessons, and what players say about themselves. */
export const LEVEL_CHECK: { level: number; lesson: string; tune: string }[] = [
  { level: 1, lesson: '1-right', tune: 'five' }, { level: 2, lesson: '2-hold', tune: 'drone' }, { level: 3, lesson: '3-eighths', tune: 'train' },
  { level: 4, lesson: '4-broken', tune: 'music' }, { level: 5, lesson: '5-scales', tune: 'd' }, { level: 6, lesson: '6-off', tune: 'rag' },
  { level: 7, lesson: '7-two-three', tune: 'flow' }, { level: 8, lesson: '8-arps', tune: 'd' }, { level: 9, lesson: '9-thirds', tune: 'study' },
];
export const STARTS: { text: string; level: number }[] = [
  { text: 'I am new to the piano', level: 0 }, { text: 'Simple tunes, mostly one hand', level: 2 }, { text: 'Short pieces with both hands', level: 4 },
  { text: 'Whole pieces, classical or pop', level: 6 }, { text: 'Hard concert pieces', level: 8 },
];
