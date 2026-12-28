/** Songs, progress and settings kept on the device. */
import type { BarStats, LoopStep, RunSummary, PracticeSettings, LabelStyle } from '../../engine/src/index.ts';

/** A bookmark: a favorite part of a song, in quarter notes from its start. */
export interface Part { id: string; name: string; from: number; to: number }
export interface Progress { bars: Record<number, BarStats>; runs: RunSummary[]; lastTick: number; practised: number; lessonStep: number; parts: Part[]; settings?: Partial<PracticeSettings> }
export interface StoredSong { id: string; title: string; composer: string; data: Uint8Array; added: number; seconds: number; hasFingers: boolean }
export interface AppSettings {
  view: 'fall' | 'both' | 'sheet';
  theme: 'auto' | 'ebony' | 'ivory';
  labels: 'off' | LabelStyle;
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
}
export const APP_DEFAULTS: AppSettings = { view: 'fall', theme: 'auto', labels: 'letters', keyLabels: true, fingers: 'auto', pedal: 'auto', range: 'fit', zoom: 1, volume: 0.8, speakThroughPiano: false, pianoAsked: false, chords: false, micLevel: 0.5, windowMs: 180, loopStep: 'bar' };

const mem = new Map<string, string>();
const ls = {
  get(k: string) { try { return localStorage.getItem(k) ?? mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
  set(k: string, v: string) { mem.set(k, v); try { localStorage.setItem(k, v); } catch { /* private window: this visit only */ } },
};
const read = <T>(k: string, d: T): T => { try { const v = ls.get(k); return v ? { ...d, ...JSON.parse(v) } : d; } catch { return d; } };

export const loadSettings = (): AppSettings => read('fb.settings', APP_DEFAULTS);
export const saveSettings = (s: AppSettings) => ls.set('fb.settings', JSON.stringify(s));
export const loadProgress = (id: string): Progress => read<Progress>('fb.p.' + id, { bars: {}, runs: [], lastTick: 0, practised: 0, lessonStep: 0, parts: [] });
export const saveProgress = (id: string, p: Progress) => ls.set('fb.p.' + id, JSON.stringify({ ...p, runs: p.runs.slice(-60) }));
/** An edited song that becomes a copy takes the bookmarks along. */
export function carryParts(from: string, to: string): void {
  if (from === to) return;
  const parts = loadProgress(from).parts, p = loadProgress(to), mine = new Set(parts.map(x => x.id));
  if (parts.length) saveProgress(to, { ...p, parts: [...parts, ...p.parts.filter(x => !mine.has(x.id))].sort((a, b) => a.from - b.from) });
}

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
