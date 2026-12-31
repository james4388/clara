/** Songs, progress and settings kept on the device. */
import { newCourseState } from '../../engine/src/index.ts';
import type { TakeInfo } from './takes.ts';
import type { BarStats, Cause, Change, CourseState, HandChoice, LoopStep, RunSummary, PracticeSettings, LabelStyle } from '../../engine/src/index.ts';

/** A bookmark: a favorite part of a song, in quarter notes from its start. */
export interface Part { id: string; name: string; from: number; to: number }
/** A place the coach has marked, in quarter notes, until it goes well. */
export interface OpenSpot { from: number; to: number; hands: HandChoice; cause: Cause; seen: number; last: number }
export interface Progress { bars: Record<number, BarStats>; runs: RunSummary[]; lastTick: number; practised: number; lessonStep: number; /** The step of the plan that comes next, and those that are done. */ planAt: number; planDone: number[]; parts: Part[]; spots: OpenSpot[]; /** Their own word on how hard the song is, over Clara's estimate. */ level?: number; settings?: Partial<PracticeSettings> }
export interface StoredSong { /** Made with Clara's own recorder. */ recorded?: boolean; id: string; title: string; composer: string; data: Uint8Array; added: number; seconds: number; hasFingers: boolean }
export interface AppSettings {
  view: 'fall' | 'both' | 'sheet';
  theme: 'auto' | 'ebony' | 'ivory';
  labels: 'off' | LabelStyle;
  /** What notes are called by: the key to press, so that G is always G, or the song's key, as in sheet music, where the same key can be F double sharp. */
  names: 'keys' | 'song';
  keyLabels: boolean;
  fingers: 'off' | 'file' | 'auto';
  pedal: 'off' | 'file' | 'auto';
  range: 'fit' | 'full';
  zoom: number;
  volume: number;
  speakThroughPiano: boolean;
  /** They were asked where songs should sound. */
  pianoAsked: boolean;
  chords: boolean;
  micLevel: number;
  windowMs: number;
  /** What the ends of a loop move by. */
  loopStep: LoopStep;
  /** Where practice starts, as a part of full speed. */
  slowest: number;
}
export const APP_DEFAULTS: AppSettings = { view: 'fall', theme: 'auto', labels: 'letters', names: 'keys', keyLabels: true, fingers: 'auto', pedal: 'auto', range: 'fit', zoom: 1, volume: 0.8, speakThroughPiano: false, pianoAsked: false, chords: false, micLevel: 0.5, windowMs: 180, loopStep: 'bar', slowest: 0.1 };

const mem = new Map<string, string>();
const ls = {
  get(k: string) { try { return localStorage.getItem(k) ?? mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
  set(k: string, v: string) { mem.set(k, v); try { localStorage.setItem(k, v); } catch { /* private window: this visit only */ } },
};
const read = <T>(k: string, d: T): T => { try { const v = ls.get(k); return v ? { ...d, ...JSON.parse(v) } : d; } catch { return d; } };

export const loadSettings = (): AppSettings => read('fb.settings', APP_DEFAULTS);
export const saveSettings = (s: AppSettings) => ls.set('fb.settings', JSON.stringify(s));
export const loadProgress = (id: string): Progress => read<Progress>('fb.p.' + id, { bars: {}, runs: [], lastTick: 0, practised: 0, lessonStep: 0, planAt: 0, planDone: [], parts: [], spots: [] });
const pieces = () => read<Record<string, string>>('fb.pieces', {});
/** The song a recording is of: its id, '' for none, null when nobody has looked yet. */
export const linkedPiece = (id: string): string | null => pieces()[id] ?? null;
/** Is this somebody playing, rather than a piece to learn? */
export const isRecording = (s: { id: string; composer: string; recorded?: boolean }) => !!s.recorded || s.composer === 'You' || linkedPiece(s.id) !== null;
export const linkPiece = (id: string, piece: string) => ls.set('fb.pieces', JSON.stringify({ ...pieces(), [id]: piece }));
/** What is known of a take played in Perform. */
export const allTakes = () => read<Record<string, TakeInfo>>('fb.takes', {});
export const takeInfo = (id: string): TakeInfo | null => allTakes()[id] ?? null;
/** Where each recording belongs: a take with the piece it was played in, any other with the piece the coach knows it by. */
export const homes = (): Record<string, string> => ({ ...pieces(), ...Object.fromEntries(Object.entries(allTakes()).filter(([, t]) => t.of).map(([id, t]) => [id, t.of])) });
/** A take goes among the recordings, with its piece. */
export function putTake(s: StoredSong, i: TakeInfo): void { ls.set('fb.takes', JSON.stringify({ ...allTakes(), [s.id]: i })); linkPiece(s.id, i.of); void putSong(s); }
/** What is known of an easier version. Which song it is of stands in its id, so that it can never get lost. */
export interface EasierInfo { /** The speed its level is for, as a part of the song's own. */ speed: number; changes: Partial<Record<Change, number>>; /** Changed by hand, so it is not made again. */ edited?: boolean }
export const versionId = (of: string, level: number) => `my-v.${of}~${level}`;
export const versionOf = (id: string): { of: string; level: number } | null => { const m = /^my-v\.(.+)~(\d)$/.exec(id); return m ? { of: m[1], level: Number(m[2]) } : null; };
export const allEasier = () => read<Record<string, EasierInfo>>('fb.easier', {});
export const putEasier = (id: string, i: EasierInfo | null) => { const all = allEasier(); if (i) all[id] = i; else delete all[id]; ls.set('fb.easier', JSON.stringify(all)); };
/** Have all levels of a song been tried? Whoever picks a version before the last one is made gets the rest the next time. */
export const easierDone = (of: string, is?: boolean): boolean => { const all = read<Record<string, boolean>>('fb.easierdone', {}); if (is !== undefined) { if (is) all[of] = true; else delete all[of]; ls.set('fb.easierdone', JSON.stringify(all)); } return !!all[of]; };
/** A version somebody has worked on stays as they left it. */
export const versionEdited = (id: string) => { if (versionOf(id)) putEasier(id, { ...(allEasier()[id] ?? { speed: 1, changes: {} }), edited: true }); };
export const saveProgress = (id: string, p: Progress) => ls.set('fb.p.' + id, JSON.stringify({ ...p, runs: p.runs.slice(-60) }));
/** An edited song that becomes a copy takes the bookmarks along. */
export function carryParts(from: string, to: string): void {
  if (from === to) return;
  const parts = loadProgress(from).parts, p = loadProgress(to), mine = new Set(parts.map(x => x.id));
  if (parts.length) saveProgress(to, { ...p, parts: [...parts, ...p.parts.filter(x => !mine.has(x.id))].sort((a, b) => a.from - b.from) });
}

export const loadCourse = (): CourseState => read<CourseState>('fb.course', newCourseState());
export const saveCourse = (s: CourseState) => ls.set('fb.course', JSON.stringify(s));
/** Estimated levels of the songs, worked out once per song. The 2: the way of estimating is the second one. */
export const loadLevels = () => read<Record<string, number>>('fb.levels2', {});
export const saveLevels = (l: Record<string, number>) => ls.set('fb.levels2', JSON.stringify(l));

/** Minutes practised per local day, for the last few weeks. */
export function addPractice(ms: number, day = dayKey(new Date())): void { const d = read<Record<string, number>>('fb.days', {}); d[day] = (d[day] ?? 0) + ms; ls.set('fb.days', JSON.stringify(d)); }
export const practiceDays = () => read<Record<string, number>>('fb.days', {});
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let dbp: Promise<IDBDatabase> | null = null;
const memSongs = new Map<string, StoredSong>();
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((ok, no) => {
    // The app's first name. Songs people saved before it became Clara live here, so this stays.
    const r = indexedDB.open('fallboard', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, no) => { const r = f(d.transaction('songs', mode).objectStore('songs')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
export async function listSongs(): Promise<StoredSong[]> { try { return (await tx('readonly', s => s.getAll() as IDBRequest<StoredSong[]>)).sort((a, b) => b.added - a.added); } catch { return [...memSongs.values()]; } }
export async function putSong(s: StoredSong): Promise<void> { memSongs.set(s.id, s); try { await tx('readwrite', o => o.put(s)); } catch { /* kept in memory for this visit */ } }
export async function dropSong(id: string): Promise<void> { memSongs.delete(id); try { await tx('readwrite', o => o.delete(id)); } catch { /* nothing stored */ } }
