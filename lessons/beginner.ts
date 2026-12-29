/** Levels 1 to 3. The words, exercises and arrangements are Clara's own. Traditional tunes are named as such and are in the public domain. */
import { scale } from '../engine/src/patterns.ts';
import type { LessonData } from '../engine/src/lesson.ts';

export const BEGINNER: LessonData[] = [
  // ------------------------------------------------------------ level 1
  { id: '1-keys', level: 1, strand: 'play', title: 'Find your way around', goal: 'Find any white key by name', minutes: 5, steps: [
    { do: 'tell', title: 'Look at the black keys', text: 'They come in groups of two and three, all the way along. Everything on a piano is found from those groups.', picture: { keys: ['c#4', 'd#4', 'f#4', 'g#4', 'a#4'] } },
    { do: 'tell', title: 'C, D and E', text: 'These three sit around every group of two black keys. C is just left of the group, D in the middle, E just right of it.', picture: { keys: ['c4', 'd4', 'e4'] } },
    { do: 'find', ask: ['c', 'e', 'd', 'c', 'd', 'e'] },
    { do: 'tell', title: 'F, G, A and B', text: 'These four sit around every group of three. F is just left of the group, B just right of it. Then the names start again at C.', picture: { keys: ['f4', 'g4', 'a4', 'b4'] } },
    { do: 'find', ask: ['f', 'b', 'g', 'a', 'c', 'g', 'e', 'b', 'd', 'a'] },
  ] },
  { id: '1-right', level: 1, strand: 'play', title: 'Right hand, five notes', goal: 'Play a tune with five fingers of your right hand', minutes: 6, tunes: {
    five: { bpm: 80, right: 'c4/1:1 d4/2 e4/3 f4/4 | g4/5:2 g4/5 | g4/5:1 f4/4 e4/3 d4/2 | c4/1:4' },
    walk: { title: 'Down to the gate', by: 'Clara', bpm: 88, right: 'e4/3:1 d4/2 c4/1:2 | e4/3:1 f4/4 g4/5:2 | g4/5:1 f4/4 e4/3 d4/2 | e4/3:2 c4/1 | e4/3:1 d4/2 c4/1:2 | e4/3:1 f4/4 g4/5:2 | g4/5:1 e4/3 f4/4 d4/2 | c4/1:4' },
  }, steps: [
    { do: 'check', title: 'How to sit', items: ['You sit on the front half of the bench, facing the middle of the keys', 'Your elbows are about as high as the keys', 'Your shoulders are down and loose', 'Your feet are flat on the floor'] },
    { do: 'tell', title: 'Your fingers have numbers', text: 'The thumb is 1 and the little finger is 5, in both hands. Clara shows the number on the key you need next.', picture: { fingers: true } },
    { do: 'tell', title: 'Five keys, five fingers', text: 'Put your right thumb on middle C, the C nearest the middle of the piano. Let one finger rest on each key next to it, up to G.', picture: { keys: ['c4/1', 'd4/2', 'e4/3', 'f4/4', 'g4/5'] } },
    { do: 'play', tune: 'five', how: 'wait', names: true, text: 'Clara waits for every note, so take your time.' },
    { do: 'tell', title: 'The shape of the hand', text: 'Let your arm hang down and look at your hand. Bring that same round shape to the keys. Tap the others to see what often goes wrong, and turn the picture with a finger.', picture: { hand: 'shapes' } },
    { do: 'tell', title: 'How to press a key', text: 'Watch the hand come down, press and let go. Then try it on any key, along with the picture.', picture: { moves: ['sit', 'press'] } },
    { do: 'tell', title: 'Five fingers in turn', text: 'Every finger plays, and the others wait. Tap the button to see it slower.', picture: { moves: ['five'] } },
    { do: 'check', title: 'A look at your hand', items: ['Your fingers are curved, as if you held a small ball', 'You play on the side tip of the thumb, not its whole length', 'Your wrist is level with your hand, not hanging down', 'Fingers that are not playing stay close to their keys'] },
    { do: 'tell', title: 'Sometimes slow is fast', text: 'Every piece in Clara is learned the same way. Take a few bars. Play them so slowly that nothing goes wrong, then a little faster each time. One hand first, then the other, then both. It feels slow, and it is the quickest way there.' },
    { do: 'learn', tune: 'walk', last: 'notes' },
  ] },
  { id: '1-left', level: 1, strand: 'play', title: 'Left hand, five notes', goal: 'Play the same way with your left hand', minutes: 5, tunes: {
    five: { bpm: 80, left: 'c3/5:1 d3/4 e3/3 f3/2 | g3/1:2 g3/1 | g3/1:1 f3/2 e3/3 d3/4 | c3/5:4' },
    boat: { title: 'The slow boat', by: 'Clara', bpm: 84, left: 'c3/5:2 g3/1 | f3/2:1 e3/3 d3/4:2 | e3/3:2 g3/1 | f3/2:1 d3/4 c3/5:2 | c3/5:2 g3/1 | f3/2:1 e3/3 d3/4:2 | e3/3:1 f3/2 g3/1 d3/4 | c3/5:4' },
  }, steps: [
    { do: 'tell', title: 'The mirror of the right', text: 'In the left hand the little finger is on C and the thumb on G. The numbers go the other way round.', picture: { keys: ['c3/5', 'd3/4', 'e3/3', 'f3/2', 'g3/1'] } },
    { do: 'play', tune: 'five', how: 'wait', names: true },
    { do: 'learn', tune: 'boat', last: 'notes' },
    { do: 'echo', hand: 'L', lines: ['c3:1 d3 e3:2', 'e3:1 d3 c3:2', 'c3:1 g3 c3:2', 'g3:1 f3 e3:2'] },
  ] },
  { id: '1-beat', level: 1, strand: 'rhythm', title: 'A steady beat', goal: 'Hold notes for one, two and four beats', minutes: 5, tunes: {
    ones: { bpm: 72, right: 'c4/1:1 c4 c4 c4 | c4 c4 c4 c4' },
    mix: { bpm: 76, right: 'c4/1:1 c4 c4:2 | c4:1 c4 c4:2 | c4:2 c4 | c4:4' },
    bell: { title: 'Bells', by: 'Clara', bpm: 80, right: 'g4/5:2 e4/3 | g4/5:1 e4/3 c4/1:2 | d4/2:1 e4/3 f4/4 d4/2 | e4/3:4 | g4/5:2 e4/3 | g4/5:1 e4/3 c4/1:2 | d4/2:1 e4/3 f4/4 d4/2 | c4/1:4' },
  }, steps: [
    { do: 'tell', title: 'Music has a pulse', text: 'It is as even as a clock. Some notes last one beat, some two, some four. On paper the longer ones are open circles.', picture: { staff: ['b4:1', 'b4:2', 'b4:4'] } },
    { do: 'tap', tune: 'ones' }, { do: 'tap', tune: 'mix' },
    { do: 'learn', tune: 'bell', last: 'notes' },
    { do: 'check', title: 'Counting helps', items: ['I counted 1 2 3 4 out loud while I played', 'I held each long note for its full time'] },
  ] },
  { id: '1-paper', level: 1, strand: 'read', title: 'Notes on paper', goal: 'Read C to G for each hand', minutes: 7, tunes: {
    up: { bpm: 72, right: 'c4/1:1 d4 e4:2 | e4:1 f4 g4:2 | g4:1 f4 e4 d4 | c4:4' },
    low: { bpm: 72, left: 'c3/5:1 d3 e3:2 | e3:1 d3 c3:2 | c3:1 d3 e3 f3 | g3:4' },
  }, steps: [
    { do: 'tell', title: 'Higher on paper, higher on the piano', text: 'Notes sit on lines and in the spaces between them. One line to the next space is one white key to the next.', picture: { staff: ['c4', 'd4', 'e4', 'f4', 'g4'] } },
    { do: 'tell', title: 'Middle C has its own line', text: 'It hangs just under the upper staff, on a short line of its own. That makes it easy to spot. The G above it sits on the line the big curly sign wraps around.', picture: { staff: ['c4', 'g4'], keys: ['c4', 'g4'] } },
    { do: 'name', notes: ['c4', 'd4', 'e4', 'f4', 'g4'], count: 10 },
    { do: 'play', tune: 'up', how: 'wait', see: 'both' },
    { do: 'tell', title: 'The lower staff is for the left hand', text: 'Its sign has two dots, and the line between them is F. The C you start on is in the second space from the bottom.', picture: { staff: ['f3', 'c3'], keys: ['c3', 'f3'] } },
    { do: 'name', notes: ['c3', 'd3', 'e3', 'f3', 'g3'], count: 10 },
    { do: 'play', tune: 'low', how: 'wait', see: 'sheet' },
    { do: 'sight', level: 1, count: 2 },
  ] },
  { id: '1-two', level: 1, strand: 'play', title: 'A tune for two hands', goal: 'Pass a tune from one hand to the other', minutes: 6, tunes: {
    buns: { title: 'Hot Cross Buns', by: 'Traditional', bpm: 84, right: 'e4/3:1 d4/2 c4/1:2 | e4/3:1 d4/2 c4/1:2 | r:4 | e4/3:1 d4/2 c4/1:2', left: 'r:4 | r:4 | c3/5:1 c3 d3/4 d3 | r:4' },
    lamb: { title: 'Mary Had a Little Lamb', by: 'Traditional', bpm: 96, right: 'e4/3:1 d4/2 c4/1 d4/2 | e4/3 e4 e4:2 | r:4 | e4/3:1 g4/5 g4:2 | e4/3:1 d4/2 c4/1 d4/2 | e4/3 e4 e4 e4 | r:4 | c4/1:4', left: 'r:4 | r:4 | d3/4:1 d3 d3:2 | r:4 | r:4 | r:4 | d3/4:1 d3 e3/3 d3/4 | r:4' },
  }, steps: [
    { do: 'tell', title: 'Both hands ready', text: 'Right thumb on middle C, left little finger on the C below it. Keep both hands in place, even the one that waits.', picture: { keys: ['c3/5', 'd3/4', 'e3/3', 'f3/2', 'g3/1', 'c4/1', 'd4/2', 'e4/3', 'f4/4', 'g4/5'] } },
    { do: 'learn', tune: 'buns', last: 'both', quick: true },
    { do: 'learn', tune: 'lamb', last: 'both', quick: true },
  ] },

  // ------------------------------------------------------------ level 2
  { id: '2-steps', level: 2, strand: 'read', title: 'Steps and skips', goal: 'Read by the distance between notes', minutes: 6, tunes: {
    skip: { bpm: 76, right: 'c4/1:1 e4/3 g4/5:2 | f4/4:1 d4/2 e4/3:2 | g4/5:1 e4/3 f4/4 d4/2 | c4/1:4' },
    hill: { title: 'Over the hill', by: 'Clara', bpm: 84, right: 'c4/1:1 d4 e4 g4 | f4 d4 e4:2 | e4:1 g4 f4 e4 | d4:2 g4 | c4:1 d4 e4 g4 | f4 d4 e4:2 | g4:1 e4 d4 e4 | c4:4' },
  }, steps: [
    { do: 'tell', title: 'A step', text: 'From a line to the very next space, or from a space to the next line. On the piano it is the neighbour key.', picture: { staff: ['e4', 'f4'], keys: ['e4', 'f4'] } },
    { do: 'tell', title: 'A skip', text: 'From line to line, or from space to space. One key is left out in between, and one finger too.', picture: { staff: ['e4', 'g4'], keys: ['e4', 'g4'] } },
    { do: 'play', tune: 'skip', how: 'wait', see: 'both' },
    { do: 'learn', tune: 'hill', last: 'sheet' },
    { do: 'sight', level: 1, count: 1 }, { do: 'sight', level: 2, count: 2 },
  ] },
  { id: '2-marks', level: 2, strand: 'read', title: 'Three landmarks', goal: 'Find your place from notes you know', minutes: 6, steps: [
    { do: 'tell', title: 'Learn three, find them all', text: 'Middle C, the G above it and the F below it. The signs at the start of each staff point at that G and that F.', picture: { staff: ['f3', 'c4', 'g4'], keys: ['f3', 'c4', 'g4'] } },
    { do: 'name', notes: ['f3', 'c4', 'g4'], count: 8 },
    { do: 'tell', title: 'Then count from the nearest one', text: 'A note one step above G is A. Two steps below middle C is A as well. Look for the landmark first, then step.', picture: { staff: ['g4', 'a4', 'c4', 'a3'] } },
    { do: 'name', notes: ['e3', 'f3', 'g3', 'a3', 'b3', 'c4', 'd4', 'f4', 'g4', 'a4'], count: 14 },
    { do: 'sight', level: 2, count: 2 },
  ] },
  { id: '2-three', level: 2, strand: 'rhythm', title: 'Three beats in a bar', goal: 'Feel the swing of a waltz', minutes: 5, tunes: {
    pulse: { bpm: 96, meter: [3, 4], right: 'c4/1:1 c4 c4 | c4:2 c4:1 | c4:1 c4 c4 | c4:3' },
    waltz: { title: 'Paper lantern waltz', by: 'Clara', bpm: 104, meter: [3, 4], right: 'e4/3:2 g4/5:1 | f4/4:1 e4/3 d4/2 | e4/3:2 c4/1:1 | d4/2:3 | e4/3:2 g4/5:1 | f4/4:1 e4/3 d4/2 | c4/1:1 e4/3 d4/2 | c4/1:3', left: 'c3/5:3 | g3/1 | c3/5 | g3/1 | c3/5 | f3/2 | g3/1 | c3/5' },
  }, steps: [
    { do: 'tell', title: 'One, two, three', text: 'The first beat of every bar is the strongest, and the other two are light. The number at the start of the line says 3 beats.' },
    { do: 'tap', tune: 'pulse' },
    { do: 'learn', tune: 'waltz', last: 'both' },
  ] },
  { id: '2-hold', level: 2, strand: 'play', title: 'One hand holds', goal: 'Play a tune over long notes', minutes: 7, tunes: {
    drone: { bpm: 72, right: 'e4/3:1 f4/4 g4/5 e4/3 | d4/2 e4/3 f4/4 d4/2 | c4/1:4', left: 'c3/5:4 | g3/1:4 | c3/5:4' },
    lake: { title: 'Still water', by: 'Clara', bpm: 80, right: 'g4/5:1 e4/3 e4:2 | f4/4:1 d4/2 d4:2 | c4/1:1 d4/2 e4/3 f4/4 | g4/5:2 g4 | g4/5:1 e4/3 e4:2 | f4/4:1 d4/2 d4:2 | c4/1:1 e4/3 g4/5 e4/3 | c4/1:4', left: 'c3/5:4 | g3/1 | c3/5:2 f3/2 | e3/3:4 | c3/5:4 | g3/1 | c3/5:2 g3/1 | c3/5:4' },
  }, steps: [
    { do: 'tell', title: 'The trick', text: 'Press the long note, then forget about that hand. The finger stays down by its own weight while the other hand plays.', picture: { moves: ['hold'] } },
    { do: 'play', tune: 'drone', how: 'wait', names: true },
    { do: 'learn', tune: 'lake', last: 'both' },
    { do: 'check', items: ['The holding hand stayed soft, not pressed', 'I heard both notes start exactly together'] },
  ] },
  { id: '2-mirror', level: 2, strand: 'play', title: 'Mirror hands', goal: 'Move both hands at the same time', minutes: 5, tunes: {
    apart: { bpm: 72, right: 'c4/1:1 d4/2 e4/3 f4/4 | g4/5:2 g4 | g4/5:1 f4/4 e4/3 d4/2 | c4/1:4', left: 'g3/1:1 f3/2 e3/3 d3/4 | c3/5:2 c3 | c3/5:1 d3/4 e3/3 f3/2 | g3/1:4' },
    same: { bpm: 72, right: 'c4/1:1 d4/2 e4/3:2 | f4/4:1 e4/3 d4/2:2 | e4/3:1 f4/4 g4/5 d4/2 | c4/1:4', left: 'c3/5:1 d3/4 e3/3:2 | f3/2:1 e3/3 d3/4:2 | e3/3:1 f3/2 g3/1 d3/4 | c3/5:4' },
  }, steps: [
    { do: 'tell', title: 'Same fingers, opposite ways', text: 'When the hands move apart like a mirror, both use the same finger at the same time. That is the easiest way to play together.', picture: { keys: ['g3/1', 'f3/2', 'c4/1', 'd4/2'] } },
    { do: 'learn', tune: 'apart', last: 'notes', quick: true },
    { do: 'tell', title: 'Same way, different fingers', text: 'Now both go up together. The fingers differ, so it feels stranger. Go slower than you think you need.' },
    { do: 'learn', tune: 'same', last: 'both' },
  ] },
  { id: '2-touch', level: 2, strand: 'sound', title: 'Smooth and short', goal: 'Join notes, or let them hop', minutes: 5, tunes: {
    join: { bpm: 72, right: 'c4/1:1 d4/2 e4/3 f4/4 | g4/5 f4/4 e4/3 d4/2 | e4/3 f4/4 g4/5 e4/3 | c4/1:4' },
    hop: { bpm: 84, right: 'c4/1:1 e4/3 g4/5 e4/3 | f4/4 d4/2 g4/5:2 | c4/1:1 e4/3 g4/5 e4/3 | d4/2 d4 c4/1:2' },
  }, steps: [
    { do: 'tell', title: 'Smooth, or legato', text: 'Let go of a key only when the next one goes down, like walking: one foot is always on the ground. There is no gap and no blur.', picture: { moves: ['smooth'] } },
    { do: 'watch', tune: 'join' }, { do: 'play', tune: 'join', how: 'flow', speed: 0.9, sound: { kind: 'smooth' }, click: true },
    { do: 'tell', title: 'Short, or staccato', text: 'Touch the key and leave at once, as if it were warm. The hand stays loose and close to the keys.', picture: { moves: ['short'] } },
    { do: 'play', tune: 'hop', how: 'flow', speed: 0.9, sound: { kind: 'short' }, click: true },
  ] },
  { id: '2-ode', level: 2, strand: 'play', title: 'Ode to Joy', goal: 'Play a famous tune with both hands', minutes: 8, tunes: {
    ode: { title: 'Ode to Joy, first part', by: 'Ludwig van Beethoven', bpm: 92, right: 'e4/3:1 e4 f4/4 g4/5 | g4/5 f4/4 e4/3 d4/2 | c4/1 c4 d4/2 e4/3 | e4/3:2 d4/2 | e4/3:1 e4 f4/4 g4/5 | g4/5 f4/4 e4/3 d4/2 | c4/1 c4 d4/2 e4/3 | d4/2:2 c4/1', left: 'c3/5:4 | g3/1 | c3/5 | g3/1 | c3/5 | g3/1 | c3/5:4 | g3/1:2 c3/5' },
  }, steps: [
    { do: 'learn', tune: 'ode', last: 'sheet' },
    { do: 'tell', title: 'You have a piece', text: 'The full version is in your songs. Open it when you like, and the coach will help with the rest.' },
  ] },

  // ------------------------------------------------------------ level 3
  { id: '3-eighths', level: 3, strand: 'rhythm', title: 'Two notes to a beat', goal: 'Play eighth notes evenly', minutes: 5, tunes: {
    count: { bpm: 72, right: 'c4/1:1 c4 c4:1/2 c4 c4:1 | c4:1/2 c4 c4 c4 c4:1 c4 | c4:1 c4:1/2 c4 c4:1 c4 | c4:2 c4' },
    train: { title: 'The night train', by: 'Clara', bpm: 84, right: 'c4/1:1/2 d4 e4:1 e4:1/2 f4 g4:1 | f4:1/2 e4 d4:1 e4:2 | c4:1/2 d4 e4:1 e4:1/2 f4 g4:1 | f4:1/2 e4 d4:1 c4:2', left: 'c3/5:4 | g3/1:2 c3/5 | c3/5:4 | g3/1:2 c3/5' },
  }, steps: [
    { do: 'tell', title: 'One and two and', text: 'Two notes share one beat. Say "and" between the numbers. On paper their stems are joined by a beam.', picture: { staff: ['e4:1/2', 'f4:1/2', 'g4:1'] } },
    { do: 'tap', tune: 'count' },
    { do: 'learn', tune: 'train', last: 'both' },
  ] },
  { id: '3-rests', level: 3, strand: 'rhythm', title: 'Silence counts too', goal: 'Rest without losing the beat', minutes: 4, tunes: {
    gap: { bpm: 80, right: 'c4/1:1 r c4 r | c4 c4 r:2 | r:1 c4 r c4 | c4:4' },
    cat: { title: 'Tiptoe', by: 'Clara', bpm: 92, right: 'e4/3:1 r g4/5 r | f4/4:1/2 e4/3 d4/2:1 c4/1 r | e4/3 r g4/5 r | f4/4:1/2 d4/2 e4/3:1 c4/1 r', left: 'c3/5:1 r:1 e3/3 r | g3/1:2 c3/5:1 r | c3/5 r e3/3 r | g3/1:2 c3/5:1 r' },
  }, steps: [
    { do: 'tell', title: 'A rest is a note you do not play', text: 'It has a length like any other. Keep counting through it, and lift your hand so that the sound really stops.' },
    { do: 'tap', tune: 'gap' },
    { do: 'learn', tune: 'cat', last: 'both' },
  ] },
  { id: '3-thumb', level: 3, strand: 'play', title: 'The thumb goes under', goal: 'Play a whole scale in one hand', minutes: 7, tunes: {
    turn: { bpm: 66, right: 'e4/3:1 f4/1 e4/3 f4/1 | d4/2 e4/3 f4/1 g4/2 | f4/1 e4/3 d4/2 c4/1 | c4/1:4' },
    turnL: { bpm: 66, left: 'g3/1:1 a3/3 g3/1 a3/3 | g3/1 f3/2 g3/1 a3/3 | g3/1 f3/2 e3/3 d3/4 | c3/5:4' },
    right: scale('C', { bpm: 66, hands: 'R', value: 1 }), left: scale('C', { bpm: 66, hands: 'L', value: 1 }),
  }, steps: [
    { do: 'tell', title: 'More keys than fingers', text: 'Eight notes, five fingers. So after finger 3 the thumb slips under the hand to the next key, and the hand follows.', picture: { keys: ['c4/1', 'd4/2', 'e4/3', 'f4/1', 'g4/2', 'a4/3', 'b4/4', 'c5/5'] } },
    { do: 'tell', title: 'Watch the thumb', text: 'It sets off early, so it never has to hurry.', picture: { moves: ['under', 'over'] } },
    { do: 'play', tune: 'turn', how: 'wait' },
    { do: 'check', title: 'Watch the turn', items: ['The thumb started moving under as soon as it had played', 'My elbow did not swing out', 'My wrist stayed level through the turn'] },
    { do: 'learn', tune: 'right', last: 'notes' },
    { do: 'tell', title: 'In the left hand, finger 3 goes over', text: 'Going up, the left hand runs out of fingers at G. Then finger 3 crosses over the thumb.', picture: { keys: ['c3/5', 'd3/4', 'e3/3', 'f3/2', 'g3/1', 'a3/3', 'b3/2', 'c4/1'] } },
    { do: 'play', tune: 'turnL', how: 'wait' },
    { do: 'learn', tune: 'left', last: 'notes' },
  ] },
  { id: '3-chords', level: 3, strand: 'play', title: 'Three chords', goal: 'Play C, F and G and change between them', minutes: 7, tunes: {
    c: { bpm: 66, left: 'c3/5+e3/3+g3/1:2 r | c3/5+e3/3+g3/1:2 r' },
    cf: { bpm: 60, left: 'c3/5+e3/3+g3/1:4 | c3/5+f3/2+a3/1:4 | c3/5+e3/3+g3/1:4 | c3/5+f3/2+a3/1:4 | c3/5+e3/3+g3/1:4' },
    cg: { bpm: 60, left: 'c3/5+e3/3+g3/1:4 | b2/5+f3/2+g3/1:4 | c3/5+e3/3+g3/1:4 | b2/5+f3/2+g3/1:4 | c3/5+e3/3+g3/1:4' },
    all: { bpm: 66, left: 'c3/5+e3/3+g3/1:4 | c3/5+f3/2+a3/1:4 | b2/5+f3/2+g3/1:4 | c3/5+e3/3+g3/1:4' },
  }, steps: [
    { do: 'tell', title: 'A chord is a stack of skips', text: 'C, E and G together make the chord of C. Press all three at once, with the weight of your arm and not the strength of your fingers.', picture: { keys: ['c3/5', 'e3/3', 'g3/1'], staff: ['c3+e3+g3'] } },
    { do: 'tell', title: 'How a chord falls in', text: 'The arm does it. The fingers only hold the shape.', picture: { moves: ['chord'] } },
    { do: 'play', tune: 'c', how: 'wait' },
    { do: 'tell', title: 'C to F: one finger stays', text: 'Keep the little finger on C. Only the two upper notes move up. Whatever two chords share, you leave in place.', picture: { keys: ['c3/5', 'f3/2', 'a3/1'] } },
    { do: 'play', tune: 'cf', how: 'wait' },
    { do: 'tell', title: 'C to G: the thumb stays', text: 'Keep the thumb on G. The little finger goes one key down. This shape is called G seven, and it always wants to go home to C.', picture: { keys: ['b2/5', 'f3/2', 'g3/1'] } },
    { do: 'play', tune: 'cg', how: 'wait' },
    { do: 'learn', tune: 'all', last: 'sheet' },
  ] },
  { id: '3-saints', level: 3, strand: 'play', title: 'Chords under a tune', goal: 'Accompany yourself', minutes: 9, tunes: {
    saints: { title: 'When the Saints Go Marching In', by: 'Traditional', bpm: 108, right: 'r:1 c4/1 e4/3 f4/4 | g4/5:4 | r:1 c4/1 e4/3 f4/4 | g4/5:4 | r:1 c4/1 e4/3 f4/4 | g4/5:2 e4/3 | c4/1 e4/3 | d4/2:4 | r:1 e4/3 e4 d4/2 | c4/1:3 c4:1 | e4/3:2 g4/5:1 g4 | g4/5 f4/4:3 | r:1 r e4/3 f4/4 | g4/5:2 e4/3 | c4/1:2 d4/2 | c4/1:4', left: 'r:4 | c3/5+e3/3+g3/1:4 | r:4 | c3/5+e3/3+g3/1:4 | r:4 | c3/5+e3/3+g3/1:4 | c3/5+e3/3+g3/1:4 | b2/5+f3/2+g3/1:4 | c3/5+e3/3+g3/1:4 | c3/5+e3/3+g3/1:4 | c3/5+e3/3+g3/1:4 | c3/5+f3/2+a3/1:4 | c3/5+f3/2+a3/1:4 | c3/5+e3/3+g3/1:4 | c3/5+e3/3+g3/1:2 b2/5+f3/2+g3/1 | c3/5+e3/3+g3/1:4' },
  }, steps: [
    { do: 'tell', title: 'The chord goes down with the tune', text: 'Each chord lands together with a strong note of the melody. Play the chords softer, so the tune is on top.' },
    { do: 'learn', tune: 'saints', last: 'both' },
  ] },
  { id: '3-sharp', level: 3, strand: 'read', title: 'One black key', goal: 'Read in G and in F', minutes: 7, tunes: {
    g: { title: 'Kite string', by: 'Clara', bpm: 88, key: 1, right: 'g4/1:1 a4 b4 d5 | c5 b4 a4:2 | b4:1 d5 c5 a4 | g4:4 | d5:1 c5 b4 a4 | g4/2 f#4/1 g4/2:2 | b4/4:1 a4 g4 f#4/1 | g4/2:4' },
    f: { bpm: 80, key: -1, right: 'f4/1:1 g4 a4 bb4 | c5:2 a4 | bb4:1 a4 g4 a4 | f4:4' },
  }, steps: [
    { do: 'tell', title: 'A sign at the start counts all the way', text: 'One sharp beside the clef means that every F is played as F sharp, the black key to its right. The key is then G.', picture: { keys: ['g4', 'a4', 'b4', 'c5', 'd5', 'f#4'] } },
    { do: 'name', notes: ['g4', 'a4', 'b4', 'c5', 'd5', 'f#4'], key: 1, count: 10 },
    { do: 'learn', tune: 'g', last: 'sheet' },
    { do: 'tell', title: 'One flat', text: 'A single flat turns every B into B flat, the black key to its left. The key is then F.', picture: { keys: ['f4', 'g4', 'a4', 'bb4', 'c5'] } },
    { do: 'play', tune: 'f', how: 'wait', see: 'sheet' },
    { do: 'sight', level: 3, count: 2 },
  ] },
  { id: '3-loud', level: 3, strand: 'sound', title: 'Loud and soft', goal: 'Change the colour, not the speed', minutes: 5, tunes: {
    call: { title: 'Call and echo', by: 'Clara', bpm: 80, right: 'c4/1:1 e4/3 g4/5 e4/3 | f4/4 d4/2 e4/3:2 | c4/1:1 e4/3 g4/5 e4/3 | f4/4 d4/2 e4/3:2 | g4/5:1 f4/4 e4/3 d4/2 | e4/3 d4/2 c4/1:2 | g4/5:1 f4/4 e4/3 d4/2 | e4/3 d4/2 c4/1:2' },
  }, steps: [
    { do: 'tell', title: 'Speed makes it loud', text: 'A key that goes down fast is loud, and one that goes down slowly is soft. For loud notes let the arm drop in. For soft ones stay close and press slowly.', picture: { moves: ['loud'] } },
    { do: 'watch', tune: 'call', text: 'Play bars 1 and 2 loud, then 3 and 4 as a soft echo. The same again for the last four.' },
    { do: 'play', tune: 'call', how: 'wait', names: true },
    { do: 'play', tune: 'call', how: 'flow', speed: 0.9, click: true, see: 'both', sound: { kind: 'contrast', loud: [[0, 8], [16, 24]], soft: [[8, 16], [24, 32]] }, text: 'Bars 1 and 2 loud, 3 and 4 soft. Then 5 and 6 loud, 7 and 8 soft.' },
  ] },
];
