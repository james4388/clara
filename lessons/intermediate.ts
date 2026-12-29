/** Levels 4 to 6. The words, exercises and arrangements are Clara's own. Traditional tunes and old masters are in the public domain. */
import { arpeggio, chromatic, scale } from '../engine/src/patterns.ts';
import type { LessonData } from '../engine/src/lesson.ts';

export const INTERMEDIATE: LessonData[] = [
  // ------------------------------------------------------------ level 4
  { id: '4-dots', level: 4, strand: 'rhythm', title: 'Long and short', goal: 'Play dotted notes in time', minutes: 5, tunes: {
    tap: { bpm: 76, right: 'c4/1:3/2 c4:1/2 c4:1 c4 | c4:3/2 c4:1/2 c4:2 | c4:1 c4 c4:3/2 c4:1/2 | c4:4' },
    march: { title: 'Lantern parade', by: 'Clara', bpm: 92, key: 1, right: 'd4/1:3/2 g4/3:1/2 b4/5:1 g4/3 | a4/4:3/2 b4/5:1/2 g4/3:2 | e4/2:3/2 g4/3:1/2 a4/4:1 b4/5 | a4/4:4 | d4/1:3/2 g4/3:1/2 b4/5:1 g4/3 | a4/4:3/2 b4/5:1/2 g4/3:2 | b4/5:1 a4/4 g4/3:3/2 f#4/2:1/2 | g4/3:4', left: 'g2/5+d3/1:4 | d3/2+f#3/1:2 g2/5+d3/1 | c3/5+e3/3:2 c3/5+g3/1 | d3/4+f#3/2:4 | g2/5+d3/1:4 | d3/2+f#3/1:2 g2/5+d3/1 | c3/4+e3/2:2 d3/3+f#3/1 | g2/5+d3/1:4' },
  }, steps: [
    { do: 'tell', title: 'A dot adds half', text: 'A quarter note with a dot lasts one and a half beats. The short note after it falls on the "and" of beat two. Count "one, two and".', picture: { staff: ['e4:3/2', 'f4:1/2'] } },
    { do: 'tap', tune: 'tap' },
    { do: 'learn', tune: 'march', last: 'sheet' },
  ] },
  { id: '4-scales', level: 4, strand: 'play', title: 'Scales in G and F', goal: 'Two octaves with each hand', minutes: 7, tunes: {
    g: scale('G', { bpm: 72, hands: 'R', octaves: 2, from: 55 }), gl: scale('G', { bpm: 72, hands: 'L', octaves: 2, from: 55 }),
    f: scale('F', { bpm: 72, hands: 'R', octaves: 2 }), fl: scale('F', { bpm: 72, hands: 'L', octaves: 2 }),
    c: scale('C', { bpm: 66, contrary: true }),
  }, steps: [
    { do: 'tell', title: 'Think in two groups', text: 'A scale is a group of three notes and a group of four, over and over. The thumb begins each group. Get the thumbs ready early and the rest follows.', picture: { moves: ['under', 'over'] } },
    { do: 'play', tune: 'g', how: 'wait' }, { do: 'play', tune: 'gl', how: 'wait' },
    { do: 'tell', title: 'F is the odd one in the right hand', text: 'B flat is a black key, and the thumb stays off black keys here. So the right hand starts with 1 2 3 4, and the thumb lands on C.', picture: { keys: ['f4/1', 'g4/2', 'a4/3', 'bb4/4', 'c5/1', 'd5/2', 'e5/3', 'f5/4'] } },
    { do: 'play', tune: 'f', how: 'wait' }, { do: 'play', tune: 'fl', how: 'wait' },
    { do: 'tell', title: 'Now both, in mirror', text: 'From middle C the hands go apart and come back. Both thumbs pass at the same moment.' },
    { do: 'learn', tune: 'c', last: 'nothing', quick: true, sound: { kind: 'even' } },
  ] },
  { id: '4-broken', level: 4, strand: 'play', title: 'Broken chords', goal: 'Keep a rolling left hand going', minutes: 7, tunes: {
    roll: { bpm: 66, left: 'c3/5:1/2 g3/1 e3/3 g3/1 c3/5 g3/1 e3/3 g3/1 | c3/5 a3/1 f3/2 a3/1 c3/5 a3/1 f3/2 a3/1 | b2/5 g3/1 f3/2 g3/1 b2/5 g3/1 f3/2 g3/1 | c3/5 g3/1 e3/3 g3/1 c3/5:2' },
    music: { title: 'Music box', by: 'Clara', bpm: 76, right: 'e5/3:2 g5/5:1 e5/3 | f5/4:2 d5/2 | d5/2:1 e5/3 f5/4 d5/2 | e5/3:4 | e5/3:2 g5/5:1 e5/3 | f5/4:2 d5/2 | b4/1:1 d5/2 g5/5 f5/4 | e5/3:2 c5/1', left: 'c3/5:1/2 g3/1 e3/3 g3/1 c3 g3 e3 g3 | b2/5 g3/1 f3/2 g3/1 b2 g3 f3 g3 | b2/5 g3/1 f3/2 g3/1 b2 g3 f3 g3 | c3/5 g3/1 e3/3 g3/1 c3 g3 e3 g3 | c3/5 g3/1 e3/3 g3/1 c3 g3 e3 g3 | c3/5 a3/1 f3/2 a3/1 c3 a3 f3 a3 | b2/5 g3/1 f3/2 g3/1 b2 g3 f3 g3 | c3/5 g3/1 e3/3 g3/1 c3/5:2' },
  }, steps: [
    { do: 'tell', title: 'The same chords, one note at a time', text: 'Low, high, middle, high. Mozart used this all the time. Let the forearm rock gently from side to side, so that the fingers need not work so hard.', picture: { moves: ['rock'] } },
    { do: 'learn', tune: 'roll', last: 'notes' },
    { do: 'learn', tune: 'music', last: 'both' },
  ] },
  { id: '4-sing', level: 4, strand: 'sound', title: 'Let the tune sing', goal: 'Play one hand louder than the other', minutes: 6, tunes: {
    grace: { title: 'Amazing Grace', by: 'Traditional', bpm: 84, meter: [3, 4], key: 1, right: 'r:2 d4/1:1 | g4/3:2 b4/5:1/2 g4/3 | b4/5:2 a4/4:1 | g4/3:2 e4/2:1 | d4/1:2 d4:1 | g4/3:2 b4/5:1/2 g4/3 | b4/4:2 a4/3:1 | d5/5:3 | d5:2 b4/3:1 | d5/5:2 b4/4:1/2 g4/2 | b4/5:2 a4/4:1 | g4/3:2 e4/2:1 | d4/1:2 d4:1 | g4/3:2 b4/5:1/2 g4/3 | b4/5:2 a4/4:1 | g4/3:3', left: 'r:3 | g2/5+d3/1:3 | g2/5+d3/1 | c3/4+e3/2 | g2/5+d3/1 | g2/5+d3/1 | g2/5+d3/1 | d3/3+f#3/1 | d3/3+f#3/1 | g2/5+d3/1 | g2/5+d3/1 | c3/4+e3/2 | g2/5+d3/1 | g2/5+d3/1 | d3/3+f#3/1 | g2/5+d3/1' },
  }, steps: [
    { do: 'tell', title: 'Two people at one piano', text: 'One sings and one plays along quietly. Give the right hand the weight of your arm. Let the left barely touch the bottom of the keys.' },
    { do: 'learn', tune: 'grace', last: 'both', sound: { kind: 'balance', over: 'R' } },
  ] },
  { id: '4-read', level: 4, strand: 'read', title: 'Both hands at sight', goal: 'Read two staves at once', minutes: 7, steps: [
    { do: 'tell', title: 'Look before you play', text: 'Take ten seconds. Which key is it in? How many beats? Where does each hand start? Then play slowly and do not stop for mistakes.' },
    { do: 'name', notes: ['g2', 'a2', 'c3', 'e3', 'b3', 'c4', 'e4', 'a4', 'c5', 'd5', 'e5'], count: 14 },
    { do: 'sight', level: 3, count: 1 }, { do: 'sight', level: 4, count: 3 },
    { do: 'check', items: ['My eyes stayed on the page and not on my hands', 'I kept going after a wrong note', 'I was looking at the next bar before this one ended'] },
  ] },
  { id: '4-minor', level: 4, strand: 'play', title: 'The sad cousin', goal: 'Play in A minor', minutes: 7, tunes: {
    scale: scale('A', { bpm: 66, minor: 'harmonic', octaves: 1, from: 57 }),
    chords: { bpm: 60, minor: true, left: 'a2/5+c3/3+e3/1:4 | a2/5+d3/2+f3/1:4 | g#2/5+d3/2+e3/1:4 | a2/5+c3/3+e3/1:4' },
    rain: { title: 'Rain on the roof', by: 'Clara', bpm: 80, minor: true, right: 'e5/5:1 c5/3 a4/1 c5/3 | b4/2:3/2 c5/3:1/2 d5/4:2 | d5/4:1 b4/2 g#4/1 b4/2 | c5/3:3/2 b4/2:1/2 a4/1:2 | e5/5:1 c5/3 a4/1 c5/2 | d5/3:3/2 e5/4:1/2 f5/5:2 | e5/4:1 d5/3 b4/1 g#4/2 | a4/1:4', left: 'a2/5+c3/3+e3/1:4 | g#2/5+d3/2+e3/1:4 | g#2/5+d3/2+e3/1:4 | a2/5+c3/3+e3/1:4 | a2/5+c3/3+e3/1:4 | a2/5+d3/2+f3/1:4 | g#2/5+d3/2+e3/1:4 | a2/5+c3/3+e3/1:4' },
  }, steps: [
    { do: 'tell', title: 'Same keys, another home', text: 'A minor uses the white keys of C, but A is home. The G is raised to G sharp when it leads back there.', picture: { keys: ['a3', 'b3', 'c4', 'd4', 'e4', 'f4', 'g#4', 'a4'] } },
    { do: 'play', tune: 'scale', how: 'wait' }, { do: 'learn', tune: 'chords', last: 'notes' },
    { do: 'learn', tune: 'rain', last: 'sheet' },
  ] },

  // ------------------------------------------------------------ level 5
  { id: '5-pedal', level: 5, strand: 'sound', title: 'The right pedal', goal: 'Let chords ring on', minutes: 6, tunes: {
    ring: { bpm: 60, right: 'c4/1+e4/3+g4/5:2 r | f4/1+a4/3+c5/5:2 r | g4/1+b4/3+d5/5:2 r | c4/1+e4/3+g4/5:2 r', pedal: [[0.5, 3.5], [4.5, 7.5], [8.5, 11.5], [12.5, 15.5]] },
    climb: { title: 'Cathedral', by: 'Clara', bpm: 66, right: 'r:2 c4/1:1 e4/3 | g4/5:4 | r:2 d4/1:1 g4/3 | b4/5:4 | r:2 a4/1:1 c5/3 | e5/5:4 | r:2 g4/1:1 b4/3 | c5/5:4', left: 'c3/5:1 g3/1 r:2 | r:4 | g2/5:1 d3/1 r:2 | r:4 | a2/5:1 e3/1 r:2 | r:4 | g2/5:1 d3/1 r:2 | c3/5+g3/1:4', pedal: [[0.2, 7.8], [8.2, 15.8], [16.2, 23.8], [24.2, 27.9], [28.2, 32]] },
  }, steps: [
    { do: 'tell', title: 'What it does', text: 'The right pedal lifts all the felts off the strings, so notes go on after you let go. Keep your heel on the floor and press with the ball of the foot.' },
    { do: 'watch', tune: 'ring', text: 'The strip on the left shows when the pedal is down.' },
    { do: 'play', tune: 'ring', how: 'flow', speed: 1, click: true, sound: { kind: 'pedal', at: [] }, text: 'Press the chord, then the pedal. Let go with your hands and listen to it ring.' },
    { do: 'learn', tune: 'climb', last: 'both', sound: { kind: 'pedal', at: [8, 16, 24, 28] } },
  ] },
  { id: '5-change', level: 5, strand: 'sound', title: 'Change it with the chord', goal: 'Join chords with the pedal', minutes: 7, tunes: {
    four: { bpm: 56, right: 'c4/1+e4/3+g4/5:4 | c4/1+f4/3+a4/5:4 | b3/1+d4/2+g4/5:4 | c4/1+e4/3+g4/5:4', pedal: [[0.3, 4.05], [4.35, 8.05], [8.35, 12.05], [12.35, 16]] },
    river: { title: 'Slow river', by: 'Clara', bpm: 60, right: 'e4/1+g4/2+c5/5:2 e4+g4+b4/4 | e4/1+a4/3+c5/5:2 d4/1+a4/3+c5/5 | d4/1+f4/2+b4/5:2 d4+f4+a4/4 | e4/1+g4/3+c5/5:4', left: 'c3/5:2 e2 | a2:2 f2 | g2:2 g2 | c3/5:4', pedal: [[0.2, 2.05], [2.3, 4.05], [4.3, 6.05], [6.3, 8.05], [8.3, 10.05], [10.3, 12.05], [12.3, 16]] },
  }, steps: [
    { do: 'tell', title: 'Hands down, foot up', text: 'As the new chord goes down, the foot comes up, and then goes straight down again. The old sound clears and nothing breaks. It feels backwards at first.' },
    { do: 'watch', tune: 'four' },
    { do: 'play', tune: 'four', how: 'wait' },
    { do: 'play', tune: 'four', how: 'flow', speed: 1, click: true, sound: { kind: 'pedal', at: [4, 8, 12] } },
    { do: 'learn', tune: 'river', last: 'both', sound: { kind: 'pedal', at: [2, 4, 6, 8, 10, 12] } },
  ] },
  { id: '5-scales', level: 5, strand: 'play', title: 'Scales with both hands', goal: 'Two octaves, hands together', minutes: 8, tunes: {
    c1: scale('C', { bpm: 60, octaves: 1 }), c: scale('C', { bpm: 66, octaves: 2 }), g: scale('G', { bpm: 66, octaves: 2, from: 55 }), d: scale('D', { bpm: 66, octaves: 2 }), a: scale('A', { bpm: 66, octaves: 2, from: 57 }),
  }, steps: [
    { do: 'tell', title: 'The thumbs pass at different times', text: 'That is what makes this hard. But both third fingers always play together. Use them as your meeting point.', picture: { keys: ['e3/3', 'a3/3', 'e4/3', 'a4/3'] } },
    { do: 'learn', tune: 'c1', last: 'notes' },
    { do: 'learn', tune: 'c', last: 'nothing', quick: true, sound: { kind: 'even' } },
    { do: 'play', tune: 'g', how: 'wait' }, { do: 'play', tune: 'g', how: 'flow', speed: 0.8, click: true },
    { do: 'play', tune: 'd', how: 'wait' }, { do: 'play', tune: 'd', how: 'flow', speed: 0.8, click: true },
    { do: 'play', tune: 'a', how: 'wait' }, { do: 'play', tune: 'a', how: 'flow', speed: 0.8, click: true },
  ] },
  { id: '5-six', level: 5, strand: 'rhythm', title: 'Six in a bar', goal: 'Feel two big beats of three', minutes: 7, tunes: {
    tap: { bpm: 90, meter: [6, 8], right: 'c4/1:1/2 c4 c4 c4 c4 c4 | c4:1 c4:1/2 c4:3/2 | c4:3/4 c4:1/4 c4:1/2 c4:1 c4:1/2 | c4:3' },
    green: { title: 'Greensleeves', by: 'Traditional', bpm: 84, meter: [6, 8], minor: true, right: 'r:5/2 a4/1:1/2 | c5/2:1 d5/3:1/2 e5/4:3/4 f5/5:1/4 e5/4:1/2 | d5/3:1 b4/2:1/2 g4/1:3/4 a4/2:1/4 b4/3:1/2 | c5/4:1 a4/2:1/2 a4:3/4 g#4/1:1/4 a4/2:1/2 | b4/3:1 g#4/2:1/2 e4/1:1 a4/2:1/2 | c5/2:1 d5/3:1/2 e5/4:3/4 f5/5:1/4 e5/4:1/2 | d5/3:1 b4/2:1/2 g4/1:3/4 a4/2:1/4 b4/3:1/2 | c5/4:3/4 b4/3:1/4 a4/2:1/2 g#4/1:3/4 f#4/2:1/4 g#4/3:1/2 | a4/4:3', left: 'r:3 | a2/5:1/2 e3/2 a3/1:2 | g2/5:1/2 d3/2 g3/1:2 | a2/5:1/2 e3/2 a3/1:2 | e2/5:1/2 b2/2 e3/1:2 | a2/5:1/2 e3/2 a3/1:2 | g2/5:1/2 d3/2 g3/1:2 | a2/5:1/2 e3/1 c3/3 e2/5 b2/2 e3/1 | a2/5+e3/1:3' },
  }, steps: [
    { do: 'tell', title: 'Two beats, three notes each', text: 'Count "one two three four five six", and lean on one and four. It swings like a boat.' },
    { do: 'tap', tune: 'tap' }, { do: 'learn', tune: 'green', last: 'both' },
  ] },
  { id: '5-read', level: 5, strand: 'read', title: 'Beyond the five notes', goal: 'Read while the hand moves', minutes: 7, steps: [
    { do: 'tell', title: 'Read shapes, not letters', text: 'A run up is one thing, not five notes. So is a chord you know. The more you see at once, the more time you have.' },
    { do: 'name', notes: ['e2', 'g2', 'b2', 'd3', 'a3', 'b3', 'd4', 'f4', 'c5', 'e5', 'f5', 'g5', 'a5'], count: 14 },
    { do: 'sight', level: 4, count: 1 }, { do: 'sight', level: 5, count: 3 },
  ] },
  { id: '5-arp', level: 5, strand: 'play', title: 'Arpeggios', goal: 'Roll chords over two octaves', minutes: 6, tunes: {
    one: arpeggio('C', { bpm: 60, octaves: 1 }), c: arpeggio('C', { bpm: 60, octaves: 2 }), g: arpeggio('G', { bpm: 60, octaves: 2, from: 55 }), am: arpeggio('A', { bpm: 60, octaves: 2, minor: 'harmonic', from: 57 }),
  }, steps: [
    { do: 'tell', title: 'A chord on a long walk', text: 'The thumb has further to go here. Do not twist to reach it. Let the arm carry the hand along, and the thumb arrives by itself.', picture: { moves: ['arp'] } },
    { do: 'learn', tune: 'one', last: 'notes' }, { do: 'learn', tune: 'c', last: 'nothing' },
    { do: 'play', tune: 'g', how: 'wait' }, { do: 'play', tune: 'am', how: 'wait' },
    { do: 'check', items: ['My wrist moved sideways with the notes', 'My elbow stayed loose', 'I did not reach for the thumb note, I moved to it'] },
  ] },
  { id: '5-minuet', level: 5, strand: 'play', title: 'Minuet in G', goal: 'Learn the first half of a real piece', minutes: 12, steps: [
    { do: 'tell', title: 'How to start a piece', text: 'Listen to all of it first. Then take four bars at a time, and join each part to the one before. This minuet by Petzold is in your songs.' },
    { do: 'song', song: 'minuet-in-g', bars: [1, 8], how: 'watch' },
    { do: 'song', song: 'minuet-in-g', bars: [1, 4], hands: 'R', how: 'wait' }, { do: 'song', song: 'minuet-in-g', bars: [1, 4], hands: 'L', how: 'wait' }, { do: 'song', song: 'minuet-in-g', bars: [1, 4], how: 'wait' },
    { do: 'song', song: 'minuet-in-g', bars: [5, 8], hands: 'R', how: 'wait' }, { do: 'song', song: 'minuet-in-g', bars: [5, 8], hands: 'L', how: 'wait' }, { do: 'song', song: 'minuet-in-g', bars: [5, 8], how: 'wait' },
    { do: 'song', song: 'minuet-in-g', bars: [1, 8], how: 'flow', speed: 0.6, see: 'both' }, { do: 'song', song: 'minuet-in-g', bars: [1, 8], how: 'flow', speed: 0.8, see: 'both' },
  ] },

  // ------------------------------------------------------------ level 6
  { id: '6-off', level: 6, strand: 'rhythm', title: 'Off the beat', goal: 'Play against the pulse without losing it', minutes: 7, tunes: {
    tap: { bpm: 84, right: 'c4/1:1/2 c4:1 c4 c4 c4:1/2 | c4:1/2 c4:1 c4:1/2 c4:2 | r:1/2 c4 c4 c4 r:1/2 c4 c4:1 | c4:4' },
    rag: { title: 'Corner café', by: 'Clara', bpm: 88, right: 'e5/3:1/2 g5/5:1 e5/3:1/2 c5/1:1/2 d5/2:1 e5/3:1/2 | f5/4:1/2 a5/5:1 f5/4:1/2 d5/2:2 | g4/1:1/2 b4/2:1 d5/4:1/2 f5/5:1/2 e5/4:1 d5/3:1/2 | e5/4:1/2 c5/1:3/2 r:2 | e5/3:1/2 g5/5:1 e5/3:1/2 c5/1:1/2 d5/2:1 e5/3:1/2 | f5/4:1/2 a5/5:1 f5/4:1/2 d5/2:2 | b4/1:1/2 d5/3:1 f5/5:1/2 e5/4:1/2 d5/3:1 b4/1:1/2 | c5/2:4', left: 'c3/5:1 e3/3+g3/1 g2/5 e3/3+g3/1 | d3/5 f3/3+a3/1 a2/5 f3/3+a3/1 | g2/5 f3/2+g3/1 d3/4 f3/2+g3/1 | c3/5 e3/3+g3/1 g2/5 e3/3+g3/1 | c3/5 e3/3+g3/1 g2/5 e3/3+g3/1 | d3/5 f3/3+a3/1 a2/5 f3/3+a3/1 | g2/5 f3/2+g3/1 d3/4 f3/2+g3/1 | c3/5 e3/3+g3/1 c3/5:2' },
  }, steps: [
    { do: 'tell', title: 'The left hand is the clock', text: 'The tune lands between the beats and holds over them. That only works if the beat never moves. Play the left hand alone until it runs by itself.' },
    { do: 'tap', tune: 'tap' }, { do: 'learn', tune: 'rag', last: 'both' },
  ] },
  { id: '6-run', level: 6, strand: 'play', title: 'Even sixteenths', goal: 'Run without bumps', minutes: 7, tunes: {
    wheel: { title: 'Spinning wheel', by: 'Clara', bpm: 60, right: 'c5/1:1/4 d5/2 e5/3 f5/4 g5/5 f5/4 e5/3 d5/2 c5/1 e5/3 d5/2 f5/4 e5/3 g5/5 f5/4 d5/2 | c5/1 e5/2 f5/3 g5/4 a5/5 g5/4 f5/3 e5/2 f5/4 e5/3 d5/2 c5/1 d5/2 e5/3 f5/4 d5/2 | b4/1 d5/2 e5/3 f5/4 g5/5 f5/4 e5/3 d5/2 e5/4 d5/3 c5/2 b4/1 c5/2 d5/3 b4/1 d5/3 | c5/1 d5/2 e5/3 f5/4 g5/5 e5/3 d5/2 b4/1 c5/2:2', left: 'c3/5+g3/1:2 c3/5+e3/3 | f2/5+c3/1:2 f2/5+a2/3 | g2/5+d3/1:2 g2/5+b2/3 | c3/5+g3/1:2 c3/5+e3/3' },
    d: scale('D', { bpm: 52, octaves: 2, value: 0.25 }),
  }, steps: [
    { do: 'tell', title: 'Even first, fast later', text: 'Bumps come from fingers that hit too hard, often the thumb. Play lightly, and listen for a string of equal pearls.', picture: { moves: ['shift'] } },
    { do: 'learn', tune: 'wheel', last: 'both', speed: 0.7, sound: { kind: 'even', hand: 'R' } },
    { do: 'play', tune: 'd', how: 'wait' }, { do: 'play', tune: 'd', how: 'flow', speed: 0.7, click: true }, { do: 'play', tune: 'd', how: 'flow', speed: 1, click: true, see: 'nothing', sound: { kind: 'even' } },
  ] },
  { id: '6-chromatic', level: 6, strand: 'play', title: 'Every key in turn', goal: 'A smooth chromatic scale', minutes: 5, tunes: {
    r: chromatic('c4', { bpm: 63, hands: 'R', octaves: 1 }), l: chromatic('c3', { bpm: 63, hands: 'L', octaves: 1 }), both: chromatic('c4', { bpm: 72, hands: 'both', octaves: 2 }),
  }, steps: [
    { do: 'tell', title: 'Three on black, thumb on white', text: 'Finger 3 takes every black key and the thumb the white ones between. Where two white keys meet, finger 2 helps out.', picture: { keys: ['c4/2', 'c#4/3', 'd4/1', 'd#4/3', 'e4/1', 'f4/2', 'f#4/3', 'g4/1'] } },
    { do: 'tell', title: 'Watch where the hand sits', text: 'Close to the black keys, with small movements.', picture: { moves: ['chromatic'] } },
    { do: 'play', tune: 'r', how: 'wait' }, { do: 'play', tune: 'l', how: 'wait' }, { do: 'learn', tune: 'both', last: 'nothing', quick: true, sound: { kind: 'even' } },
  ] },
  { id: '6-swell', level: 6, strand: 'sound', title: 'Grow and fade', goal: 'Shape a phrase like a breath', minutes: 6, tunes: {
    wave: { title: 'Tide', by: 'Clara', bpm: 72, meter: [3, 4], key: -1, right: 'c4/1:1 f4/2 a4/3 | c5/5:2 bb4/4:1 | a4/2:1 bb4/3 c5/4 | d5/5:3 | c5/4:1 bb4/3 a4/2 | g4/1:2 a4/2:1 | bb4/4:1 g4/2 e4/1 | f4/2:3', left: 'f2/5:1/2 c3/2 f3/1:2 | f2/5:1/2 c3/2 f3/1:2 | f2/5:1/2 c3/2 f3/1:2 | bb2/5:1/2 d3/3 f3/1:2 | f2/5:1/2 c3/2 f3/1:2 | c3/5:1/2 e3/3 g3/1:2 | c3/5:1/2 e3/3 g3/1:2 | f2/5:1/2 c3/2 f3/1:2', pedal: [[0.2, 3.05], [3.2, 6.05], [6.2, 9.05], [9.2, 12.05], [12.2, 15.05], [15.2, 18.05], [18.2, 21.05], [21.2, 24]] },
  }, steps: [
    { do: 'tell', title: 'Every phrase goes somewhere', text: 'Find its highest point, here the D in bar 4. Get a little louder on the way there and softer on the way back. Sing it once, and you will know how.' },
    { do: 'learn', tune: 'wave', last: 'both', sound: { kind: 'swell', top: 9 } },
  ] },
  { id: '6-read', level: 6, strand: 'read', title: 'Three sharps, three flats', goal: 'Read in more keys', minutes: 7, steps: [
    { do: 'tell', title: 'Know the key before you start', text: 'Play its scale once. Your hand then knows which black keys belong, and your eyes are free for the music.' },
    { do: 'name', notes: ['f#4', 'g#4', 'c#5', 'a4', 'e4', 'b3', 'c#3', 'f#3', 'g#3', 'e3', 'a2'], key: 3, count: 12 },
    { do: 'sight', level: 5, count: 1 }, { do: 'sight', level: 6, count: 3 },
  ] },
  { id: '6-voices', level: 6, strand: 'play', title: 'Two voices in one hand', goal: 'Hold one note while others move', minutes: 7, tunes: {
    hold: { bpm: 60, right: 'c4/1+e4/3:1 c4+f4/4 c4+g4/5 c4+f4/4 | c4/1+e4/3:2 b3/1+d4/2 | c4/1+e4/3:4' },
    duet: { title: 'Two sisters', by: 'Clara', bpm: 66, key: 1, right: 'b4/3+d5/5:1 a4/2+c5/4 g4/1+b4/3 a4/2+c5/4 | f#4/1+a4/3:2 g4/2+b4/4 | e4/1+c5/5:1 e4+b4/4 d4/1+a4/4 d4+b4/5 | g4/2+b4/4:2 f#4/1+a4/3 | b4/3+d5/5:1 a4/2+c5/4 g4/1+b4/3 a4/2+c5/4 | f#4/1+a4/3:2 g4/2+b4/4 | e4/1+c5/5:1 d4/1+b4/4 c4/1+a4/4 f#4/2+a4/4 | g4/3:4', left: 'g2/5:2 d3/1 | d3/1:2 g2/5 | c3/2:2 d3/1 | d3/1:4 | g2/5:2 d3/1 | d3/1:2 g2/5 | c3/2:2 d3/1 | g2/5+d3/1:4' },
  }, steps: [
    { do: 'tell', title: 'Think of two singers', text: 'Give the top singer more weight by leaning your hand slightly towards the little finger. The lower one just follows.', picture: { moves: ['hold'] } },
    { do: 'play', tune: 'hold', how: 'wait' }, { do: 'learn', tune: 'duet', last: 'both', sound: { kind: 'top', hand: 'R' } },
  ] },
  { id: '6-moon', level: 6, strand: 'sound', title: 'Moonlight', goal: 'A soft carpet of sound', minutes: 9, tunes: {
    moon: { title: 'Moonlight Sonata, opening', by: 'Ludwig van Beethoven', bpm: 52, key: 4, minor: true,
      right: 'g#3/1:1/3 c#4/2 e4/4 g#3 c#4 e4 g#3 c#4 e4 g#3 c#4 e4 | g#3 c#4 e4 g#3 c#4 e4 g#3 c#4 e4 g#3 c#4 e4 | a3 c#4 e4 a3 c#4 e4 a3 d4 f#4 a3 d4 f#4 | g#3 c4 f#4 g#3 c#4 e4 g#3 c#4 d#4 f#3 c4 d#4 | e3 g#3 c#4 g#3 c#4 e4 g#3 c#4 e4 g#3 c#4 e4',
      left: 'c#2/5+c#3/1:4 | b1/5+b2/1:4 | a1/5+a2/1:2 f#1/5+f#2/1 | g#1/5+g#2/1:2 g#1+g#2 | c#2/5+c#3/1:4', pedal: [[0.15, 4.05], [4.2, 8.05], [8.2, 10.05], [10.2, 12.05], [12.2, 13.05], [13.15, 14.05], [14.15, 15.05], [15.15, 16.05], [16.2, 20]] },
  }, steps: [
    { do: 'tell', title: 'Three notes to every beat', text: 'The right hand rocks in threes, so evenly that you stop noticing it. The left hand lays down octaves. Everything is quiet.' },
    { do: 'learn', tune: 'moon', last: 'both', speed: 0.75, sound: { kind: 'even', hand: 'R' } },
    { do: 'check', items: ['The three notes sounded like one soft cloud', 'The pedal changed with every new bass note', 'My right hand stayed on the keys, without lifting'] },
  ] },
];
