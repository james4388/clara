/** Levels 7 to 9. The words and studies are Clara's own. */
import { arpeggio, scale } from '../engine/src/patterns.ts';
import type { LessonData } from '../engine/src/lesson.ts';

/** The same figure over a row of places: {0} is the first note of each row, and so on. */
const over = (figure: string, rows: string[]) => rows.map(r => { const n = r.split(' '); return figure.replace(/\{(\d+)\}/g, (_, i) => n[Number(i)]); }).join(' | ');

export const ADVANCED: LessonData[] = [
  // ------------------------------------------------------------ level 7
  { id: '7-two-three', level: 7, strand: 'rhythm', title: 'Two against three', goal: 'Play three notes in one hand over two in the other', minutes: 8, tunes: {
    slow: { bpm: 60, right: 'g4/3:2/3 a4/4 b4/5 g4 a4 b4 | g4/3:4', left: 'g3/3:1 d3/5 g3 d3 | g3:4' },
    flow: { title: 'Two clocks', by: 'Clara', bpm: 66, key: -2, minor: true, right: 'g4/1:1/3 bb4/2 d5/4 g4 bb4 d5 g4 bb4 d5 g4 bb4 d5 | g4/1 c5/3 eb5/5 g4 c5 eb5 f#4/1 a4/2 d5/5 f#4 a4 d5 | g4/1 bb4/2 d5/4 g4 bb4 d5 g4/1 c5/3 eb5/5 g4 c5 eb5 | f#4/1 a4/2 d5/5 f#4 a4 d5 g4/1 bb4/3 d5/5 g5/5:1', left: 'g3/1:1/2 d3/2 bb2/3 d3/2 g3/1 d3 bb2 d3 | c3/3 g3/1 eb3/2 g3/1 d3/2 a3/1 d3/2 c3/3 | bb2/4 d3/2 g3/1 d3/2 c3/3 eb3/2 g3/1 eb3/2 | d3/3 a2/5 d3/3 f#3/2 g3/1 d3/2 g2/5:1' },
  }, steps: [
    { do: 'tell', title: 'One pattern, not two', text: 'Together the hands make a single rhythm: both, right, left, right. Say "nice cup of tea" to it, with "nice" where both hands meet.' },
    { do: 'watch', tune: 'slow' }, { do: 'play', tune: 'slow', how: 'wait' }, { do: 'play', tune: 'slow', how: 'flow', speed: 0.7, click: true }, { do: 'play', tune: 'slow', how: 'flow', speed: 1, click: true },
    { do: 'learn', tune: 'flow', last: 'both', speed: 0.6 },
  ] },
  { id: '7-octaves', level: 7, strand: 'play', title: 'Octaves', goal: 'Play octaves without getting tired', minutes: 7, tunes: {
    one: { bpm: 60, right: 'c4/1+c5/5:1 r c4+c5 r | d4+d5 r e4+e5 r | f4+f5 r g4+g5 r | c4+c5:2 r' },
    walk: { title: 'Giant steps to the door', by: 'Clara', bpm: 80, minor: true, right: 'a4/1+a5/5:1 e4+e5:1/2 a4+a5 b4+b5:1 c5+c6 | b4+b5:1 a4+a5:1/2 g#4/1+g#5/4 a4/1+a5/5:2 | d5+d6:1 c5+c6:1/2 b4+b5 c5+c6:1 a4+a5 | g#4/1+g#5/4:1 b4/1+b5/5 e4+e5:2', left: 'a2/5+c3/3+e3/1:2 g#2/5+d3/2+e3/1 | g#2/5+d3/2+e3/1:2 a2/5+c3/3+e3/1 | a2/5+d3/2+f3/1:2 a2/5+c3/3+e3/1 | g#2/5+b2/3+e3/1:4' },
    bass: { bpm: 72, left: 'c2/5+c3/1:1 g2+g3 a2+a3 e2+e3 | f2+f3 c2+c3 g2+g3 g1+g2 | c2+c3:4' },
  }, steps: [
    { do: 'tell', title: 'The hand is an arch', text: 'Thumb and little finger hold the shape, and the arm does the playing. Between two octaves let everything go loose. That short rest is what keeps you from getting tired.', picture: { moves: ['octave'] } },
    { do: 'play', tune: 'one', how: 'wait' },
    { do: 'check', title: 'Stop if it hurts', text: 'Pain in the wrist or forearm means it is time to stop for today, not to push on.', items: ['My wrist was loose between the octaves', 'My shoulders stayed down', 'Nothing hurt'] },
    { do: 'learn', tune: 'walk', last: 'both' }, { do: 'learn', tune: 'bass', last: 'both' },
  ] },
  { id: '7-trills', level: 7, strand: 'play', title: 'Trills and turns', goal: 'Decorate a note lightly', minutes: 6, tunes: {
    slow: { bpm: 66, right: 'g4/2:1/2 a4/3 g4 a4 g4 a4 g4 a4 | g4:1/4 a4 g4 a4 g4 a4 g4 a4 g4:2' },
    fast: { bpm: 60, right: over('{0}/2:1/8 {1}/3 {0} {1} {0} {1} {0} {1} {0}:1/2 {2}/1:1/4 {0}/2 {1}/3:2', ['g4 a4 f#4', 'c5 d5 b4']) + ' | g4/2:4', left: 'g3/1:2 d3/2 | c3/3:2 d3/2 | g2/5:4', key: 1 },
    turn: { title: 'Powdered wig', by: 'Clara', bpm: 72, key: 1, right: 'd5/4:3/2 e5/5:1/8 d5/4 c#5/3 d5/4 b4/2:1 g4/1 | a4/2:3/2 b4/3:1/8 a4/2 g#4/1 a4/2 d5/5:2 | c5/4:3/2 d5/5:1/8 c5/4 b4/3 c5/4 a4/2:1 f#4/1 | g4/2:4', left: 'g3/1:1 d3/2 b2/4 d3/2 | f#3/1 d3/2 f#3/1 d3/2 | a2/5 d3/2 f#3/1 d3/2 | g2/5:4' },
  }, steps: [
    { do: 'tell', title: 'Light, not strong', text: 'The keys only need to go half way up between notes. Stay close, use the smallest movement you can, and let the hand tremble rather than the fingers dig.', picture: { moves: ['trill'] } },
    { do: 'learn', tune: 'slow', last: 'notes' }, { do: 'learn', tune: 'fast', last: 'both', speed: 0.6, pass: 0.7 }, { do: 'learn', tune: 'turn', last: 'both', speed: 0.7, pass: 0.75 },
  ] },
  { id: '7-jumps', level: 7, strand: 'play', title: 'Big jumps', goal: 'Land without looking', minutes: 7, tunes: {
    left: { bpm: 72, left: 'c2/5:1 c3/5+e3/3+g3/1 g2/5 c3/5+e3/3+g3/1 | f2/5 c3/5+f3/2+a3/1 c2/5 c3/5+f3/2+a3/1 | g2/5 b2/5+f3/2+g3/1 d2/5 b2/5+f3/2+g3/1 | c2/5 c3/5+e3/3+g3/1 c2/5:2' },
    stride: { title: 'Late show', by: 'Clara', bpm: 92, right: 'g4/1+e5/5:1 e5/5:1/2 d5/4 c5/3:1 a4/1 | f4/1+c5/5:1 c5/5:1/2 bb4/4 a4/3:2 | f4/1+d5/5:1 d5:1/2 c5/4 b4/3:1 g4/1 | e4/1+c5/5:2 r', left: 'c2/5:1 c3/5+e3/3+g3/1 g2/5 c3/5+e3/3+g3/1 | f2/5 c3/5+f3/2+a3/1 c2/5 c3/5+f3/2+a3/1 | g2/5 b2/5+f3/2+g3/1 d2/5 b2/5+f3/2+g3/1 | c2/5 c3/5+e3/3+g3/1 c2/5:2' },
  }, steps: [
    { do: 'tell', title: 'Be early', text: 'A jump is missed because the hand leaves late. The moment the bass note sounds, the hand is already above the chord, waiting. The arm draws a low arc, never a high one.', picture: { moves: ['jump'] } },
    { do: 'learn', tune: 'left', last: 'nothing' }, { do: 'learn', tune: 'stride', last: 'both' },
  ] },
  { id: '7-top', level: 7, strand: 'sound', title: 'The top note sings', goal: 'Bring out the melody inside chords', minutes: 7, tunes: {
    hymn: { title: 'Evening hymn', by: 'Clara', bpm: 60, key: -3, right: 'g4/1+bb4/2+eb5/5:2 g4+bb4+d5/4:1 g4/1+bb4/2+eb5/5 | ab4/1+c5/2+f5/5:2 ab4+c5+eb5/4 | g4/1+bb4/2+eb5/5:1 g4/1+c5/3+eb5/5 f4/1+ab4/2+d5/5 f4+ab4+c5/4 | f4/1+ab4/2+bb4/3:2 f4+ab4+d5/5 | g4/1+bb4/2+eb5/5:2 bb4/1+eb5/3+g5/5 | ab4/1+c5/2+f5/5:1 ab4+c5+eb5/4 ab4/1+d5/3+f5/5:2 | g4/1+bb4/2+eb5/5:4', left: 'eb2/5+eb3/1:4 | ab2/5+eb3/1:4 | eb2/5+eb3/1:1 c2/5+c3/1 bb1/5+bb2/1:2 | bb1+bb2:4 | eb2+eb3:4 | ab1/5+ab2/1:2 bb1+bb2 | eb2+eb3:4', pedal: [[0.2, 2.05], [2.2, 4.05], [4.2, 8.05], [8.2, 9.05], [9.2, 10.05], [10.2, 12.05], [12.2, 16.05], [16.2, 20.05], [20.2, 22.05], [22.2, 24.05], [24.2, 28]] },
  }, steps: [
    { do: 'tell', title: 'One finger gets the weight', text: 'All notes of the chord go down together, but the hand leans on the little finger. Practice it slowly: hold the chord, and tap the top note alone until you hear it ring above the rest.', picture: { moves: ['top'] } },
    { do: 'learn', tune: 'hymn', last: 'both', sound: { kind: 'top', hand: 'R' } },
  ] },
  { id: '7-read', level: 7, strand: 'read', title: 'Read ahead', goal: 'Keep your eyes a bar in front', minutes: 7, steps: [
    { do: 'tell', title: 'Never look at what you are playing', text: 'By the time you play it, it is too late to read it. Look at the next bar while your hands finish this one. At first it feels like walking downstairs without looking.' },
    { do: 'name', notes: ['c2', 'e2', 'g2', 'bb2', 'eb3', 'ab3', 'd4', 'eb5', 'g5', 'bb5', 'c6'], key: -3, count: 14 },
    { do: 'sight', level: 6, count: 1 }, { do: 'sight', level: 7, count: 3 },
  ] },

  // ------------------------------------------------------------ level 8
  { id: '8-three-four', level: 8, strand: 'rhythm', title: 'Three against four', goal: 'Four notes over three, without counting', minutes: 8, tunes: {
    slow: { bpm: 60, meter: [3, 4], right: 'c5/1:3/4 d5/2 e5/3 f5/4 | g5/5:3', left: 'c3/5:1 g3/1 e3/3 | c3/5:3' },
    flow: { title: 'Night swim', by: 'Clara', bpm: 54, key: 4, minor: true, right: 'g#4/1:1/4 c#5/2 e5/4 c#5/2 g#4 c#5 e5 c#5 g#4 c#5 e5 c#5 g#4 c#5 e5 c#5 | a4/1 c#5/2 e5/4 c#5 a4 c#5 e5 c#5 g#4/1 b4/2 e5/5 b4/2 g#4 b4 e5 b4 | f#4/1 a4/2 c#5/4 a4 f#4 a4 c#5 a4 g#4/1 c5/3 d#5/4 c5/3 g#4 c5 d#5 c5 | g#4/1 c#5/2 e5/4 c#5 g#4 c#5 e5 c#5 c#5/2:2', left: 'c#3/5:1/3 g#3/2 c#4/1 g#3 e3/3 g#3/2 c#3/5 g#3 c#4 g#3 e3 g#3 | a2/5 e3/2 a3/1 e3 c#3/3 e3/2 e2/5 b2/2 e3/1 b2 g#2/3 b2/2 | f#2/5 c#3/2 f#3/1 c#3 a2/3 c#3/2 g#2/5 d#3/2 g#3/1 d#3 c3/3 d#3/2 | c#3/5 g#3/2 c#4/1 g#3 e3/3 g#3/2 c#3/5:2' },
  }, steps: [
    { do: 'tell', title: 'Meet on the beat, trust the rest', text: 'The hands meet once per beat. In between, neither may bend to the other. Play each hand until it runs by itself, then put them together and only listen for the meeting point.' },
    { do: 'watch', tune: 'slow' }, { do: 'play', tune: 'slow', how: 'wait' }, { do: 'play', tune: 'slow', how: 'flow', speed: 0.6, click: true }, { do: 'play', tune: 'slow', how: 'flow', speed: 1, click: true },
    { do: 'learn', tune: 'flow', last: 'both', speed: 0.55, pass: 0.75 },
  ] },
  { id: '8-arps', level: 8, strand: 'play', title: 'Arpeggios across the keyboard', goal: 'Three octaves, both hands', minutes: 8, tunes: {
    c: arpeggio('C', { bpm: 72, octaves: 3, value: 0.5, from: 48 }), cs: arpeggio('E', { bpm: 72, octaves: 3, value: 0.5, minor: 'harmonic', from: 52 }), d: arpeggio('D', { bpm: 60, octaves: 3, value: 0.25, from: 50 }),
    storm: { title: 'Storm front', by: 'Clara', bpm: 60, minor: true, left: over('{0}/5:1/4 {1}/2 {2}/1 {3}/3 {4}/2 {5}/1 {4}/2 {3}/3 {2}/1 {1}/2 {0}/5 {1}/2 {2}/1 {3}/3 {2}/1 {1}/2', ['a1 e2 a2 c3 e3 a3', 'd2 a2 d3 f3 a3 d4', 'e2 b2 e3 g#3 b3 e4', 'a1 e2 a2 c3 e3 a3']), right: 'a4/1+c5/2+e5/5:3 e5/4:1/2 f5/5 | f5/5+a4/1+d5/3:3 e5/4:1/2 d5/3 | b4/1+e5/5:2 g#4/1+d5/4 | a4/1+c5/3:4', pedal: [[0.1, 4.03], [4.15, 8.03], [8.15, 12.03], [12.15, 16]] },
  }, steps: [
    { do: 'tell', title: 'The arm draws the line', text: 'The fingers only touch down along the way. Think of one long sideways movement from the bottom to the top, not of a row of thumb crossings.', picture: { moves: ['arp'] } },
    { do: 'play', tune: 'c', how: 'wait' }, { do: 'play', tune: 'c', how: 'flow', speed: 0.8, click: true }, { do: 'play', tune: 'cs', how: 'wait' }, { do: 'play', tune: 'cs', how: 'flow', speed: 0.8, click: true },
    { do: 'learn', tune: 'd', last: 'nothing', quick: true, speed: 0.6, sound: { kind: 'even' } },
    { do: 'learn', tune: 'storm', last: 'both', speed: 0.6 },
  ] },
  { id: '8-repeat', level: 8, strand: 'play', title: 'Repeated notes and tremolo', goal: 'Fast repeats that stay light', minutes: 7, tunes: {
    fingers: { bpm: 60, right: 'e5/4:1/4 e5/3 e5/2 e5/1 e5/4 e5/3 e5/2 e5/1 f5/4 f5/3 f5/2 f5/1 f5/4 f5/3 f5/2 f5/1 | g5/4 g5/3 g5/2 g5/1 f5/4 f5/3 f5/2 f5/1 e5/4 e5/3 e5/2 e5/1 e5/4 e5/3 e5/2 e5/1 | e5/3:4' },
    trem: { bpm: 60, minor: true, left: 'a2/5:1/8 a3/1 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 a2 a3 | a2+a3:4' },
    drum: { title: 'Csárdás footsteps', by: 'Clara', bpm: 72, meter: [2, 4], minor: true, right: 'a4/1:1/4 a4/3 a4/2 a4/1 c5/3 c5/2 c5/1 e5/5 | d5/3 d5/2 d5/1 f5/4 e5/3 e5/2 e5/1 e5/4 | b4/3 b4/2 b4/1 d5/3 g#4/1 b4/3 e5/5 d5/4 | c5/3 e5/5 a4/1 c5/3 a4/2:1', left: 'a2/5:1/2 c3/3+e3/1 a2 c3+e3 | d2/5 a2/2+f3/1 a2/5 c3/3+e3/1 | e2/5 b2/3+d3/1 e2 g#2/3+d3/1 | a2/5 c3/3+e3/1 a2:1' },
  }, steps: [
    { do: 'tell', title: 'Change the finger', text: 'The same key again and again goes faster with 4 3 2 1 than with one finger. Each finger brushes the key towards you and makes room for the next.', picture: { moves: ['repeat'] } },
    { do: 'learn', tune: 'fingers', last: 'notes', speed: 0.6 },
    { do: 'tell', title: 'Tremolo comes from the forearm', text: 'Turn it like a key in a lock, quickly and loosely. The fingers hardly move. If the arm gets stiff, stop, shake it out and begin more slowly.', picture: { moves: ['tremolo'] } },
    { do: 'learn', tune: 'trem', last: 'notes', speed: 0.5, pass: 0.7 },
    { do: 'learn', tune: 'drum', last: 'both', speed: 0.6 },
  ] },
  { id: '8-chords', level: 8, strand: 'play', title: 'Chords that leap', goal: 'Full chords in both hands, on the move', minutes: 7, tunes: {
    bells: { title: 'Big bells', by: 'Clara', bpm: 60, key: -3, minor: true, right: 'c5/1+eb5/2+g5/3+c6/5:2 ab4/1+c5/2+eb5/3+ab5/5 | f4/1+ab4/2+c5/3+f5/5:2 g4/1+b4/2+d5/3+g5/5 | eb5/1+g5/2+c6/5:1 d5/1+f5/2+b5/5 c5/1+eb5/2+g5/3+c6/5:2 | g4/1+b4/2+d5/3+g5/5:2 c4/1+eb4/2+g4/3+c5/5', left: 'c2/5+c3/1:1 eb3/5+g3/2+c4/1 ab1/5+ab2/1 c3/5+eb3/3+ab3/1 | f1/5+f2/1 ab2/5+c3/3+f3/1 g1/5+g2/1 b2/5+d3/3+g3/1 | c2/5+c3/1 g1/5+g2/1 c2/5+c3/1 eb3/5+g3/2+c4/1 | g1/5+g2/1 b2/5+d3/3+g3/1 c2/5+c3/1:2', pedal: [[0.1, 2.05], [2.15, 4.05], [4.15, 6.05], [6.15, 8.05], [8.15, 9.05], [9.15, 10.05], [10.15, 12.05], [12.15, 14.05], [14.15, 16]] },
  }, steps: [
    { do: 'tell', title: 'Shape the hand in the air', text: 'Your fingers take the form of the next chord before they land, not after. Then the arm drops, and all notes sound as one. Loud comes from weight, and never from hitting.', picture: { moves: ['chord'] } },
    { do: 'learn', tune: 'bells', last: 'both', speed: 0.6 },
  ] },
  { id: '8-free', level: 8, strand: 'sound', title: 'Free time', goal: 'Bend the tempo and stay in one piece', minutes: 7, tunes: {
    lassu: { title: 'Letter never sent', by: 'Clara', bpm: 54, key: 2, minor: true, right: 'f#4/1:1/2 b4/3 d5/5:2 c#5/4:1/2 b4/3 | a#4/2:3/2 b4/3:1/4 c#5/4 f#4/1:2 | g4/1:1/2 b4/2 e5/5:2 d5/4:1/2 c#5/3 | d5/4:3/2 c#5/3:1/4 b4/2 b4:2 | f#4/1:1/2 b4/3 f#5/5:2 e5/4:1/2 d5/3 | c#5/2:3/2 d5/3:1/4 e5/4 d5/3:1 b4/1 | g4/1:1/2 b4/3 d5/5 c#5/4 a#4/1 c#5/3 e5/5 c#5/3 | b4/2:4', left: 'b2/5+f#3/1:4 | f#2/5+e3/1:4 | e2/5+b2/1:2 e2+g2/3 | b2/5+f#3/1:4 | b2/5+f#3/1:4 | f#2/5+e3/1:2 b2/5+f#3/1 | e2/5+b2/1:2 f#2/5+e3/1 | b1/5+b2/1:4' },
  }, steps: [
    { do: 'tell', title: 'Time you borrow, you give back', text: 'Stretch the long high notes, and flow on through the small ones that lead away from them. The listener should still be able to tap along.' },
    { do: 'learn', tune: 'lassu', last: 'both' },
    { do: 'play', tune: 'lassu', how: 'perform', see: 'both', text: 'Now in your own time. Clara follows you, and shows your tempo afterwards.' },
    { do: 'check', items: ['I knew where each phrase was going', 'After slowing down I found the pulse again', 'I would play it this way for someone I like'] },
  ] },
  { id: '8-read', level: 8, strand: 'read', title: 'Thick textures', goal: 'See chords as shapes', minutes: 8, steps: [
    { do: 'tell', title: 'Bottom, top, then fill', text: 'In a hurry, read the bass and the melody first. The notes between are usually the chord you expect. Leaving one out is better than stopping.' },
    { do: 'sight', level: 7, count: 1 }, { do: 'sight', level: 8, count: 3 },
  ] },

  // ------------------------------------------------------------ level 9
  { id: '9-thirds', level: 9, strand: 'play', title: 'Double thirds', goal: 'Two lines in one hand, both smooth', minutes: 9, tunes: {
    five: { bpm: 60, right: 'c4/1+e4/3:1/2 d4/2+f4/4 e4/3+g4/5 d4/2+f4/4 c4/1+e4/3 d4/2+f4/4 e4/3+g4/5 d4/2+f4/4 | c4/1+e4/3:4', left: 'c3/5+e3/3:1/2 d3/4+f3/2 e3/3+g3/1 d3/4+f3/2 c3/5+e3/3 d3/4+f3/2 e3/3+g3/1 d3/4+f3/2 | c3/5+e3/3:4' },
    scale: { bpm: 56, right: 'c4/1+e4/3:1/2 d4/2+f4/4 e4/3+g4/5 f4/1+a4/3 g4/2+b4/4 a4/3+c5/5 b4/1+d5/3 c5/2+e5/4 | b4/1+d5/3 a4/3+c5/5 g4/2+b4/4 f4/1+a4/3 e4/3+g4/5 d4/2+f4/4 c4/1+e4/3:1' },
    study: { title: 'Snow crystals', by: 'Clara', bpm: 63, key: -1, right: 'f4/1+a4/3:1/4 g4/2+bb4/4 a4/3+c5/5 g4/2+bb4/4 f4/1+a4/3 g4/2+bb4/4 a4/3+c5/5 g4/2+bb4/4 a4/1+c5/3 bb4/2+d5/4 c5/3+e5/5 bb4/2+d5/4 a4/1+c5/3:1 | g4/1+bb4/3:1/4 a4/2+c5/4 bb4/3+d5/5 a4/2+c5/4 g4/1+bb4/3 a4/2+c5/4 bb4/3+d5/5 a4/2+c5/4 e4/1+g4/3 f4/2+a4/4 g4/3+bb4/5 f4/2+a4/4 e4/1+g4/3:1 | f4/1+a4/3:4', left: 'f2/5+c3/1:2 f2+a2/3 | c3/5+g3/1:2 c3+e3/3 | f2/5+c3/1:4' },
  }, steps: [
    { do: 'tell', title: 'Slowly is the only way', text: 'Both notes must start as one, and each pair joins the next. Practice the upper line alone with its real fingers, then the lower one, then both.', picture: { moves: ['thirds'] } },
    { do: 'learn', tune: 'five', last: 'notes', sound: { kind: 'smooth' } }, { do: 'learn', tune: 'scale', last: 'notes', speed: 0.6 }, { do: 'learn', tune: 'study', last: 'both', speed: 0.5, pass: 0.75 },
  ] },
  { id: '9-octaves', level: 9, strand: 'play', title: 'Fast octaves', goal: 'Speed without force', minutes: 8, tunes: {
    groups: { bpm: 72, right: 'c5/1+c6/5:1/4 c5+c6 c5+c6 c5+c6 c5+c6:1 d5+d6:1/4 d5+d6 d5+d6 d5+d6 d5+d6:1 | e5+e6:1/4 e5+e6 e5+e6 e5+e6 e5+e6:1 c5+c6:2' },
    ride: { title: 'Hoofbeats', by: 'Clara', bpm: 76, meter: [2, 4], minor: true, right: 'a4/1+a5/5:1/4 a4+a5 b4+b5 c5+c6 b4+b5 a4+a5 g#4/1+g#5/4 b4/1+b5/5 | a4+a5 c5+c6 e5+e6 d5+d6 c5+c6 b4+b5 a4+a5:1/2 | f5+f6:1/4 e5+e6 d5+d6 c5+c6 b4+b5 d5+d6 c5+c6 b4+b5 | a4+a5:1/2 e4+e5 a4+a5:1', left: 'a2/5:1/2 c3/3+e3/1 e2/5 g#2/3+d3/1 | a2/5 c3/3+e3/1 a2 c3+e3 | d2/5 a2/2+f3/1 e2/5 g#2/3+d3/1 | a2/5 c3/3+e3/1 a2:1' },
  }, steps: [
    { do: 'tell', title: 'One drop, four bounces', text: 'Do not play four octaves. Drop the arm once and let the hand bounce, the way a ball does. Then group longer lines the same way: one impulse, several notes.', picture: { moves: ['bounce'] } },
    { do: 'learn', tune: 'groups', last: 'notes', speed: 0.6 },
    { do: 'check', text: 'Fast octaves hurt more hands than any other thing. Short bursts, then rest.', items: ['My forearm was soft after the last bar', 'Nothing hurt'] },
    { do: 'learn', tune: 'ride', last: 'both', speed: 0.5, pass: 0.75 },
  ] },
  { id: '9-cadenza', level: 9, strand: 'rhythm', title: 'Runs that fit no beat', goal: 'Five, seven and nine notes in one beat', minutes: 8, tunes: {
    groups: { bpm: 56, right: 'c5/1:1/5 d5/2 e5/3 f5/4 g5/5 g5/5:1/6 f5/4 e5/3 d5/2 c5/1 d5/2 e5/3:1/7 f5/4 g5/5 f5/4 e5/3 d5/2 c5/1 c5:1', left: 'c3/5:1 g3/1 e3/3 c3/5' },
    cad: { title: 'Fountain', by: 'Clara', bpm: 50, key: 6, right: 'f#4/2:1/7 g#4/3 a#4/4 b4/1 c#5/2 d#5/3 f5/1 f#5/2 g#5/3 a#5/4 b5/1 c#6/2 d#6/3 f6/4 f#6/5:2 | f#6/5:1/9 f6/4 d#6/3 c#6/2 b5/1 a#5/4 g#5/3 f#5/2 f5/1 d#5/3:1/7 c#5/2 b4/1 a#4/4 g#4/3 f#4/2 f4/1 f#4/2:2', left: 'f#2/5+c#3/2+f#3/1:4 | c#3/3+b3/1:2 f#2/5+f#3/1' },
  }, steps: [
    { do: 'tell', title: 'Aim for the last note', text: 'Do not count the small notes. Know where the run begins and where it must land, and spread everything between as evenly as sand. The left hand waits for you.' },
    { do: 'learn', tune: 'groups', last: 'both', speed: 0.6, pass: 0.75 },
    { do: 'watch', tune: 'cad' }, { do: 'play', tune: 'cad', how: 'wait' }, { do: 'play', tune: 'cad', how: 'perform', see: 'both', text: 'In your own time. Clara follows you.' },
  ] },
  { id: '9-layers', level: 9, strand: 'sound', title: 'Three layers', goal: 'Melody, bass and filling, each with its own colour', minutes: 9, tunes: {
    layers: { title: 'Lighthouse', by: 'Clara', bpm: 60, key: -5, right: 'f5/5+ab4/1:1/2 db4/1 f4/2 ab4/3 eb5/5 ab4/3 f4/2 ab4/3 | f5/5 bb4/3 gb4/2 bb4/3 gb5/5 bb4/3 gb4/2 bb4/3 | eb5/5 ab4/3 gb4/2 c4/1 f5/5 ab4/3 gb4/2 ab4/3 | db5/5+f4/1:4', left: 'db2/5:2 ab2/2 | gb2/5:2 db3/1 | ab1/5:2 ab2/1 | db2/5+ab2/2+db3/1:4', pedal: [[0.1, 4.03], [4.15, 8.03], [8.15, 12.03], [12.15, 16]] },
  }, steps: [
    { do: 'tell', title: 'An orchestra of ten fingers', text: 'The melody is the singer, the bass the cello, and the notes between are only light on the water. Practice melody and bass alone first, leaving the filling out, until it sounds complete without it.' },
    { do: 'learn', tune: 'layers', last: 'both', speed: 0.7 },
    { do: 'check', items: ['I could sing along with the top notes', 'The filling was softer than both the others', 'The pedal changed with every bass note'] },
  ] },
  { id: '9-read', level: 9, strand: 'read', title: 'Read like you talk', goal: 'Six sharps at first sight', minutes: 8, steps: [
    { do: 'tell', title: 'Read something new every day', text: 'Nothing else makes a good reader. Five minutes, never the same piece twice, and always slower than you would like.' },
    { do: 'sight', level: 8, count: 1 }, { do: 'sight', level: 9, count: 3 },
  ] },
  { id: '9-yours', level: 9, strand: 'play', title: 'A piece for an audience', goal: 'Bring one of your own songs to concert shape', minutes: 20, tunes: { warm: scale('F#', { bpm: 72, octaves: 2, value: 0.25, from: 54 }) }, steps: [
    { do: 'play', tune: 'warm', how: 'flow', speed: 1, click: true, text: 'A scale in F sharp to warm up.' },
    { do: 'tell', title: 'Know it in four ways', text: 'With your fingers, your ears, your eyes and your head. Choose five places in the piece where you could start again after a slip, and bookmark them. Practice starting at each.' },
    { do: 'check', title: 'Before you play for someone', items: ['I can start at five places without the notes', 'I can play the left hand alone from memory', 'I have played it through once a day for a week without stopping', 'I have recorded it and listened back'] },
    { do: 'yours', text: 'Choose the piece, and play it in Perform from the first note to the last. The coach listens and tells you what to polish.' },
  ] },
];
