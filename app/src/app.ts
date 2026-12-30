/** Things every screen shares. */
import { Listener, PLAIN } from '../../engine/src/index.ts';
import type { PracticeSession } from '../../engine/src/index.ts';
import { MidiLink, Mic, native, isNative } from './platform.ts';
import type { KeyInput } from './platform.ts';
import { PianoOut } from './piano.ts';
import { audioContext, makeSound } from './sound.ts';
import type { Sound } from './sound.ts';
import { loadSettings, saveSettings } from './store.ts';
import type { AppSettings } from './store.ts';
import type { Palette } from './fall.ts';

export interface AppData { samples: Record<string, string>; songs: Record<string, string>; /** Script of the sheet reader, in builds that have it. */ scanWorker?: string; version?: string }
const raw = document.getElementById('data')!.textContent!;
export const DATA: AppData = raw.startsWith('{') ? JSON.parse(raw) : { samples: {}, songs: {} };

export const settings: AppSettings = loadSettings();
export const keepSettings = () => saveSettings(settings);
/** The key that notes are named in. By piano key it is always the same, so G is G in every song. */
export const nameKey = (inSong: () => { fifths: number; minor: boolean }): { fifths: number; minor: boolean } => (settings.names === 'song' ? inSong() : PLAIN);
export const sound: Sound = makeSound(DATA.samples);

/** The screen that wants keys right now. */
export const input: { to: (KeyInput & { heard?: boolean }) | null } = { to: null };
const watchers = new Set<() => void>();
export const onDevices = (f: () => void) => { watchers.add(f); return () => watchers.delete(f); };
const changed = () => watchers.forEach(f => f());

export const midi = new MidiLink({
  on: (p, v, t) => input.to?.on(p, v, t), off: (p, t) => input.to?.off(p, t), pedal: (d, t) => input.to?.pedal(d, t), foot: (f, v, t) => input.to?.foot?.(f, v, t),
}, changed);

const piano = new PianoOut(b => midi.send(b));
midi.ignore = (s, a, b) => piano.isEcho(s, a, b);
/**
 * Every note the app plays, on the connected piano or on this device, never both.
 * Clicks stay on the device: a piano has no sound for them.
 */
export const voice = {
  get onPiano() { return settings.speakThroughPiano && midi.playable; },
  /** `ringMs` is the length with the pedal, for when no pedal is sent. */
  play(pitch: number, vel: number, at: number, durMs: number, ringMs = durMs, pedalled = false) { if (this.onPiano) piano.play(pitch, vel, at, pedalled ? durMs : ringMs); else sound.play(pitch, vel, at, ringMs); },
  off(pitch: number) { piano.off(pitch); sound.off(pitch); },
  pedal(down: boolean, at: number) { if (this.onPiano) piano.pedal(down, at); },
  foot(foot: number, value: number, at: number) { if (this.onPiano) piano.foot(foot, value, at); },
  /** The music jumps: end what sounds on the piano. */
  cut() { piano.cut(); },
  finish() { piano.finish(); },
  quiet() { piano.stop(); sound.quiet(); },
  through(on: boolean) { this.quiet(); settings.speakThroughPiano = on; settings.pianoAsked = true; keepSettings(); changed(); },
};
let wasPlayable = false;
watchers.add(() => {
  if (wasPlayable && !midi.playable) piano.lost();
  // It may still hold notes from when it went away.
  if (!wasPlayable && midi.playable && settings.speakThroughPiano) midi.send([0xb0, 64, 0, 0xb0, 123, 0]);
  wasPlayable = midi.playable;
});
addEventListener('pagehide', () => piano.stop());

let listener: Listener | null = null, rate = 0;
export const hearing = {
  get listener() { return listener; },
  expect(p: number[]) { listener?.expect(p); },
  own(p: number, ms: number) { listener?.ownSound(p, ms); },
};
export const mic = new Mic((x, r) => {
  if (!listener || r !== rate) { rate = r; listener = new Listener(r, n => { const at = performance.now() - n.agoMs; input.to?.on(n.pitch, 40 + n.strength * 50, at); setTimeout(() => input.to?.off(n.pitch, performance.now()), 260); }); }
  listener.sensitivity = settings.micLevel;
  listener.push(x);
}, changed);
export const startMic = () => mic.start(audioContext);

const EBONY: Palette = { ground: '#1d1722', ground2: '#18121d', line: 'rgba(255,240,230,.06)', bar: 'rgba(255,240,230,.17)', ink: '#f6efe6', dim: 'rgba(246,239,230,.5)', R: '#ff8a5c', Rb: '#e8683a', L: '#5cc8d8', Lb: '#2fa3b8', onNote: '#21141a', felt: '#a51f3f', white: '#f4eee4', whiteEdge: '#b9aea2', black: '#231b28', wrong: '#ff4d6d', good: '#ffd166', keyInk: '#4a3f4d' };
const IVORY: Palette = { ground: '#fbf8f1', ground2: '#f3eee3', line: 'rgba(60,40,50,.07)', bar: 'rgba(60,40,50,.2)', ink: '#2b2029', dim: 'rgba(43,32,41,.52)', R: '#f0713f', Rb: '#cf5324', L: '#2b9fb4', Lb: '#1b7f93', onNote: '#fffaf3', felt: '#a51f3f', white: '#ffffff', whiteEdge: '#cbbfb0', black: '#2b222e', wrong: '#d4244c', good: '#c98a00', keyInk: '#5d505f' };
const dark = matchMedia('(prefers-color-scheme: dark)');
export const palette = (): Palette => (isDark() ? EBONY : IVORY);
export const isDark = () => settings.theme === 'ebony' || (settings.theme === 'auto' && (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : dark.matches));
export function applyTheme(): void { document.documentElement.dataset.look = isDark() ? 'ebony' : 'ivory'; if (isNative) native('look', { dark: isDark() }); }
const themeWatch = new Set<() => void>();
export const onTheme = (f: () => void) => { themeWatch.add(f); return () => themeWatch.delete(f); };
dark.addEventListener('change', () => { applyTheme(); themeWatch.forEach(f => f()); });
new MutationObserver(() => { applyTheme(); themeWatch.forEach(f => f()); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
export const themeChanged = () => { applyTheme(); themeWatch.forEach(f => f()); };

/** The session on screen, for the automated screen checks. */
export const probe: { session: (() => PracticeSession) | null; /** Keys that would be right just now. */ listen: (() => number[]) | null } = { session: null, listen: null };
