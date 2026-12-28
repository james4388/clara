/** Core data model. Times are in MIDI ticks unless a name ends in Sec or Ms. */

export type Hand = 'L' | 'R';
export type FingerSource = 'none' | 'file' | 'auto' | 'user';

export interface Note {
  /** Stable within a song, survives edits. */
  id: number;
  /** MIDI number, 21 (A0) to 108 (C8) on a full piano. */
  pitch: number;
  start: number;
  dur: number;
  vel: number;
  /** null = backing music, never asked of the player. */
  hand: Hand | null;
  /** 1 = thumb ... 5 = little finger, 0 = not set. */
  finger: number;
  fingerSource: FingerSource;
  /** Index into Song.parts. */
  part: number;
}

export type PartRole = 'R' | 'L' | 'split' | 'backing' | 'off';

/** One (track, channel) stream of the source file. */
export interface Part {
  index: number;
  track: number;
  channel: number;
  name: string;
  program: number;
  drums: boolean;
  noteCount: number;
  meanPitch: number;
  role: PartRole;
}

export interface TempoEvent { tick: number; bpm: number }
export interface MeterEvent { tick: number; num: number; den: number }
/** fifths: -7..7, negative = flats. */
export interface KeyEvent { tick: number; fifths: number; minor: boolean }
export interface PedalEvent { tick: number; down: boolean; part: number }
/** What a pedal did exactly: `foot` 64 is the sustain pedal, 66 the middle one, 67 the soft one, `value` 0 (up) to 127 (down). */
export interface FootEvent { tick: number; foot: number; value: number; part: number }
export interface MarkerEvent { tick: number; text: string }

export interface Song {
  title: string;
  composer: string;
  ppq: number;
  /** Sorted by start, then pitch. */
  notes: Note[];
  parts: Part[];
  tempos: TempoEvent[];
  meters: MeterEvent[];
  keys: KeyEvent[];
  pedals: PedalEvent[];
  /** Where the pedal marks came from. Unset means the file, when there are any. 'user' with no marks: they want none. */
  pedalSource?: 'file' | 'user' | 'auto' | 'none';
  /** Pedals in finer detail than `pedals`: half pedal, and the soft and middle pedals. The sustain part counts only while `pedals` is as it came. */
  feet?: FootEvent[];
  markers: MarkerEvent[];
  /** End of the last bar that holds music. */
  endTick: number;
  /** How the hands were decided. */
  handSource: 'file' | 'auto';
}

export const byTime = (a: Note, b: Note) => a.start - b.start || a.pitch - b.pitch || a.id - b.id;
export const noteEnd = (n: Note) => n.start + n.dur;
