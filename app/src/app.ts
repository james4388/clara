/** Things every screen shares. */
import { Listener } from '../../engine/src/index.ts';
import { MidiLink, Mic, native, isNative } from './platform.ts';
import type { KeyInput } from './platform.ts';
import { audioContext, makeSound } from './sound.ts';
import type { Sound } from './sound.ts';
import { loadSettings, saveSettings } from './store.ts';
import type { AppSettings } from './store.ts';
import type { Palette } from './fall.ts';

export interface AppData { samples: Record<string, string>; songs: Record<string, string>; /** Script of the sheet reader, in builds that have it. */ scanWorker?: string }
const raw = document.getElementById('data')!.textContent!;
export const DATA: AppData = raw.startsWith('{') ? JSON.parse(raw) : { samples: {}, songs: {} };

export const settings: AppSettings = loadSettings();
export const keepSettings = () => saveSettings(settings);
export const sound: Sound = makeSound(DATA.samples);

/** The screen that wants keys right now. */
export const input: { to: (KeyInput & { heard?: boolean }) | null } = { to: null };
const watchers = new Set<() => void>();
export const onDevices = (f: () => void) => { watchers.add(f); return () => watchers.delete(f); };
const changed = () => watchers.forEach(f => f());

export const midi = new MidiLink({
  on: (p, v, t) => input.to?.on(p, v, t), off: (p, t) => input.to?.off(p, t), pedal: (d, t) => input.to?.pedal(d, t),
}, changed);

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
