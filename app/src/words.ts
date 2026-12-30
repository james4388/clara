/** The coach's voice. The engine finds reasons and numbers, and this puts them into words. */
import { keyAt, noteLabel, songKeys } from '../../engine/src/index.ts';
import type { Diagnosis, DrillStep, Found, Review, HandChoice, LessonData, Praise, Song, SoundResult, Source, Spot, Strand, Whole } from '../../engine/src/index.ts';
import { nameKey, settings } from './app.ts';

export const HAND: Record<HandChoice, string> = { L: 'left hand', R: 'right hand', both: 'both hands' };
export const STRAND: Record<Strand, string> = { play: 'Playing', read: 'Reading', rhythm: 'Rhythm', sound: 'Sound' };
export const bars = (a: number, b: number) => (a === b ? `Bar ${a + 1}` : `Bars ${a + 1} to ${b + 1}`);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** A note's name for a sentence. */
export function spoken(pitch: number, fifths = 0, minor = false): string { return noteLabel(pitch, settings.labels === 'solfege' ? 'solfege' : 'letters', fifths, minor).replace('♯♯', ' double sharp').replace('♭♭', ' double flat').replace('♯', ' sharp').replace('♭', ' flat'); }
/** The name of a key where it stands in a song: always the same one, or F sharp in one key and G flat in another, as the settings say. */
export function keyName(song: Song, pitch: number, tick: number): string { const k = nameKey(() => keyAt(songKeys(song), tick)); return spoken(pitch, k.fifths, k.minor); }
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const often = (s: Spot) => (s.of > 1 && s.times > 1 ? (s.times === s.of ? `, all ${s.of} times` : `, ${s.times} of ${s.of} times`) : '');

export const spotTitle = (s: Spot) => `${bars(s.bar, s.lastBar)}, ${HAND[s.hands]}`;
/** What went wrong and why, in one or two short sentences. */
export function spotText(s: Spot, song: Song): string {
  const n = (p: number) => keyName(song, p, s.from), want = s.note ? n(s.note.pitch) : '', got = s.instead !== undefined ? n(s.instead) : '';
  const where = s.places && s.places > 1 ? ` at ${s.places} places` : '';
  switch (s.cause) {
    case 'accidental': return `You played ${got} ${settings.names === 'keys' ? `instead of ${want}` : `where ${want} is written`}${where || often(s)}.`;
    case 'swap': return `You played ${got} instead of ${want}${where || often(s)}. ${where ? 'It is one habit, so mend it once.' : 'It is turning into a habit.'}`;
    case 'chord': return s.gone?.length ? `Part of the chord stayed away: ${list(s.gone.map(n))}${often(s)}.` : 'Not all notes of the chord came down.';
    case 'leap': return `It goes wrong where the hand has to jump${s.leap ? `, ${s.leap >= 12 ? 'more than an octave' : 'nearly an octave'}` : ''}. Move there earlier.`;
    case 'crossing': return 'It goes wrong where the thumb passes under, or a finger over it. Get the thumb ready sooner.';
    case 'together': return 'The hands do not fit together here yet. Each one needs to run by itself first.';
    case 'rhythm': return `One note keeps coming ${(s.ms ?? 0) < 0 ? 'too early' : 'too late'}, by about ${Math.round(Math.abs(s.ms ?? 0) / 10) * 10} ms.`;
    case 'stop': return `The music halts here for ${((s.ms ?? 0) / 1000).toFixed(1)} seconds. You find the notes, but not in time.`;
    case 'pedal': return `The pedal stayed down for ${Math.round(s.secs ?? 0)} seconds while the harmony changed. Lift it with each new bass note.`;
    case 'thin': return 'Only a part of these notes came. Slowly first, until each finger has its key.';
    case 'slips': return got ? `${got} came before ${want}.` : 'Wrong keys came first here.';
    default: return got ? `${want} was missed, and ${got} came instead.` : s.from === s.to && want ? `${want} was missed${often(s)}.` : 'Notes went missing here.';
  }
}
export function wholeText(w: Whole): string {
  switch (w.kind) {
    case 'tooFast': return `This speed is too fast for now. At ${Math.round(w.speed * 100)}% most of it will come out right, and that is what sticks.`;
    case 'rush': return 'You speed up as you go. Practice with the click, and breathe at the end of each phrase.';
    case 'drag': return 'You slow down as you go. Practice with the click at a speed you can hold.';
    case 'early': return `You are ahead of the beat most of the time, by about ${Math.round(Math.abs(w.ms) / 10) * 10} ms. Let the click come to you.`;
    case 'late': return `You are behind the beat most of the time, by about ${Math.round(w.ms / 10) * 10} ms. Look one note further ahead.`;
    case 'balance': return 'Your left hand is louder than the tune. Let it sink back.';
    case 'uneven': return `Quick notes in your ${HAND[w.hand]} come out uneven. Slow down until they are equal, then speed up again.`;
  }
}
export function praiseText(p: Praise): string {
  switch (p.kind) {
    case 'fixed': return `${bars(p.from!, p.to!)} gave you trouble before, and today it worked.`;
    case 'clean': return p.bars === 1 ? `${bars(p.from!, p.to!)} was free of mistakes.` : `${bars(p.from!, p.to!)} were free of mistakes.`;
    case 'steady': return 'Your timing was steady.';
    case 'most': return `${(p.share ?? 0) === 1 ? 'Every note was' : `${Math.floor((p.share ?? 0) * 100)}% of the notes were`} right the first time.`;
  }
}
/** The best thing to say first: something that worked. */
export const firstPraise = (d: Diagnosis) => d.praise.map(praiseText).filter(Boolean)[0] ?? '';

export function drillTitle(d: DrillStep): string {
  const who = cap(HAND[d.settings.hands ?? 'both']);
  switch (d.tag) {
    case 'tap': return 'Only the rhythm. Tap it on any key.';
    case 'climb': return `${who}, slow and then faster`;
    case 'blind': return `${who}, without the notes`;
    case 'joined': return 'Both hands, slow and then faster';
    case 'back': return 'With the bars around it';
  }
}

// ---- a recording
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const where = (f: Found) => (f.spot ? `, ${bars(f.spot.bar, f.spot.lastBar).toLowerCase()}` : '');
export function foundTitle(f: Found): string {
  switch (f.cause) {
    case 'swap': return `The same slip, ${f.at.length} times`;
    case 'pedal': return 'The pedal stays down';
    case 'thin': return `Notes left out${where(f)}`;
    case 'missed': case 'slips': return `A rough spot${where(f)}`;
    case 'differs': return 'It went differently this time';
  }
}
export function foundText(f: Found, song: Song): string {
  const n = (p: number) => keyName(song, p, f.spot?.from ?? 0);
  switch (f.cause) {
    case 'swap': return `${n(f.got!)} sounds where ${n(f.want!)} belongs. It is one habit, so mend it once and all of these are right.`;
    case 'pedal': return `At ${clock(f.at[0])} it was held for ${Math.round(f.secs!)} seconds while the harmony changed. Lift it with each new bass note, then press again.`;
    case 'thin': return `About ${f.heard} of the ${f.of} notes between ${clock(f.at[0])} and ${clock(f.until + 1)} came. Slowly first, until each finger has its key.`;
    case 'missed': case 'slips': return `${f.heard} of ${f.of} notes came between ${clock(f.at[0])} and ${clock(f.until + 1)}. Take this apart, one hand at a time.`;
    case 'differs': return f.want !== undefined && f.got !== undefined ? `You played ${n(f.got)} here, and ${n(f.want)} the other ${f.heard === 1 ? 'time' : `${f.heard} times`}.` : f.want !== undefined ? `${n(f.want)} was missing here, and there the other ${f.heard} times.` : `${n(f.got!)} came in here, and not the other ${f.heard} times.`;
  }
}
/** What went well, before anything else. */
export function reviewPraise(r: Review): string {
  const long = r.clean && r.clean.to - r.clean.from >= 15 ? ` From ${clock(r.clean.from)} to ${clock(r.clean.to)} there was not one slip.` : '';
  if (r.right === null) return `I heard ${r.notes} notes.${r.found.length ? '' : ' Nothing stood out.'}`;
  const p = Math.round(r.right * 100);
  return `${p >= 90 ? `${p}% of the keys you struck were right, and that is good playing.` : p >= 75 ? `${p}% of the keys you struck were right.` : 'You got through it, and that is where every piece begins.'}${long}`;
}
export const heardBy: Record<Source, string> = { midi: '', mic: 'By microphone I hear the notes and roughly when they come. For touch, balance and pedal, connect your piano by Bluetooth or cable.', touch: 'On the screen I can judge notes and timing. For touch and pedal, connect your piano.' };

export function soundText(r: SoundResult): string {
  if (r.note === 'few') return 'I need to hear a few more notes to judge the sound.';
  switch (r.kind) {
    case 'smooth': return r.passed ? 'Smooth. Each note led into the next.' : 'There were gaps between the notes. Hold each key until the next one goes down.';
    case 'short': return r.passed ? 'Nice and short.' : 'The notes were still long. Leave the key the moment it has sounded.';
    case 'even': return r.passed ? 'Beautifully even.' : 'Some notes came sooner or later than their neighbours. Slower, and listen for equal pearls.';
    case 'contrast': return r.passed ? 'I heard the loud and the soft clearly.' : 'Loud and soft sounded nearly the same. Overdo it.';
    case 'swell': return r.passed ? 'The phrase grew and came back.' : 'It stayed at one level. Grow towards the highest note, then let go.';
    case 'balance': return r.passed ? 'The tune was on top.' : 'The accompaniment was too strong. Let that hand hardly touch the keys.';
    case 'top': return r.passed ? 'The top notes sang.' : 'The top notes were no louder than the rest. Lean on the little finger.';
    case 'pedal': return r.passed ? 'The pedal changed cleanly.' : r.note === 'pedalNone' ? 'I did not hear the pedal. Press it with your right foot.' : r.note === 'pedalHeld' ? 'The pedal stayed down over a change, so the chords ran together.' : 'The pedal came up too late or stayed up. Up with the new chord, then straight down again.';
  }
}
/** What to say about a step that was just played, when there is one clear thing. */
export function stepText(d: Diagnosis, song: Song): string { const s = d.spots[0]; if (s) return `${bars(s.bar, s.lastBar)}: ${spotText(s, song)}`; return d.whole[0] ? wholeText(d.whole[0]) : ''; }
export const minutes = (l: LessonData) => `${l.minutes} min`;
