/**
 * What the app needs from the device, in one place. Inside the installed apps a shell answers
 * (Swift on iPad, Java on Android); in a browser the web platform does, as far as it can.
 * Both shells speak the messages in docs/shell.md, so a feature is written once, here.
 */
export type NativeMsg =
  /** `files`: this install tells the device that it opens MIDI files. `mid`: what the device takes a .mid file for. Only from the iPad. */
  | { type: 'hello'; version: string; device: string; files?: boolean; mid?: string }
  | { type: 'midi'; d: [number, number, number]; ago: number }
  /** `outs`: how many of them can be played by the app. */
  | { type: 'devices'; inputs: string[]; outs?: number }
  | { type: 'mic'; rate: number; pcm: string }
  | { type: 'micState'; state: 'on' | 'off' | 'denied' | 'failed'; headphones: boolean; error?: string }
  /** A song file from another app. Without `data` it could not be read. `left`: how many of the same lot are still to come. */
  | { type: 'open'; name: string; data?: string; left?: number }
  /** Android's back gesture. */
  | { type: 'back' };

interface Handler { postMessage(m: unknown): void }
interface AndroidShell { post(json: string): void; abilities(): string }
const host = window as unknown as { webkit?: { messageHandlers?: { clara?: Handler } }; claraShell?: AndroidShell };
const swift = host.webkit?.messageHandlers?.clara, android = host.claraShell;
const handler: Handler | undefined = swift ?? (android && { postMessage: m => android.post(JSON.stringify(m)) });
export const isNative = !!handler;
/** What the shell does itself. The page does the rest with web standards. */
const abilities = new Set(swift ? ['midi', 'mic', 'save', 'sound', 'scanfiles'] : android ? android.abilities().split(' ') : []);
export const can = (what: 'midi' | 'mic' | 'save' | 'sound' | 'scan' | 'scanfiles') => abilities.has(what);
/** What to call the thing in the player's hands. */
export const DEVICE = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad'
  : /iPhone|Android/.test(navigator.userAgent) ? (Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet') : 'computer';

const listeners = new Set<(m: NativeMsg) => void>();
(window as unknown as { claraNative: (m: NativeMsg) => void }).claraNative = m => { for (const l of listeners) l(m); };
export const onNative = (f: (m: NativeMsg) => void) => { listeners.add(f); return () => listeners.delete(f); };
/** What the shell said of itself. */
export const shell: { files?: boolean; mid?: string } = {};
onNative(m => { if (m.type === 'hello') { shell.files = m.files; shell.mid = m.mid; } });
export function native(cmd: string, args: Record<string, unknown> = {}): void { handler?.postMessage({ cmd, ...args }); }

export function toB64(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
export function fromB64(s: string): Uint8Array { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }

/** Keys arriving from a connected piano. */
export interface KeyInput {
  on(pitch: number, vel: number, at: number): void; off(pitch: number, at: number): void; pedal(down: boolean, at: number): void;
  /** Every movement of a pedal: 64 sustain, 66 middle, 67 soft, from 0 (up) to 127 (down). */
  foot?(foot: number, value: number, at: number): void;
}

export class MidiLink {
  names: string[] = [];
  /** A piano is there that the app can play. */
  playable = false;
  /** A sustain pedal has been heard from, so one is there. */
  hasPedal = false;
  /** Messages to leave out, set by whoever plays on the piano. */
  ignore: (status: number, d1: number, d2: number) => boolean = () => false;
  supported = can('midi') || 'requestMIDIAccess' in navigator;
  private readonly to: KeyInput;
  private readonly changed: () => void;
  private outs: { send(d: number[]): void }[] = [];

  constructor(to: KeyInput, changed: () => void) {
    this.to = to;
    this.changed = changed;
    onNative(m => {
      if (m.type === 'midi') this.receive(m.d, performance.now() - m.ago);
      else if (m.type === 'devices') { this.names = m.inputs; this.playable = (m.outs ?? m.inputs.length) > 0; changed(); }
    });
  }
  /** Shows the pairing screen in the app, or asks the browser for access. */
  async connect(): Promise<void> {
    if (can('midi')) { native('bluetooth'); return; }
    if (!this.supported) return;
    const acc = await (navigator as unknown as { requestMIDIAccess(): Promise<{ inputs: Map<string, { name: string; onmidimessage: unknown }>; outputs: Map<string, { name: string; send(d: number[]): void }>; onstatechange: unknown }> }).requestMIDIAccess();
    const scan = () => {
      this.names = [];
      for (const i of acc.inputs.values()) {
        this.names.push(i.name);
        i.onmidimessage = (e: { data: Uint8Array; timeStamp: number }) => this.receive([e.data[0], e.data[1] ?? 0, e.data[2] ?? 0], e.timeStamp || performance.now());
      }
      // Only the pianos heard from, not a computer's own synthesizer.
      this.outs = [...acc.outputs.values()].filter(o => this.names.includes(o.name));
      this.playable = this.outs.length > 0;
      this.changed();
    };
    acc.onstatechange = scan;
    scan();
  }
  private receive(d: ArrayLike<number>, at: number) {
    const kind = d[0] & 0xf0;
    if (this.ignore(d[0], d[1], d[2])) return;
    if (kind === 0x90 && d[2] > 0) this.to.on(d[1], d[2], at);
    else if (kind === 0x80 || kind === 0x90) this.to.off(d[1], at);
    else if (kind === 0xb0 && (d[1] === 64 || d[1] === 66 || d[1] === 67)) { this.to.foot?.(d[1], d[2], at); if (d[1] === 64) { this.hasPedal = true; this.to.pedal(d[2] >= 64, at); } }
  }
  send(bytes: number[]): void { if (can('midi')) native('midi.out', { bytes }); else for (const o of this.outs) o.send(bytes); }
}

/**
 * Safari sorts pages by how they use sound. 'playback' plays even with the iPad muted, but refuses the
 * microphone, so it has to change before listening starts and back afterwards.
 */
export function audioUse(type: 'playback' | 'play-and-record'): void {
  const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (s) try { s.type = type; } catch { /* older Safari */ }
}

export type MicState = 'off' | 'starting' | 'on' | 'denied' | 'failed';

/** Raw microphone samples, with the browser's speech clean-up switched off. */
export class Mic {
  state: MicState = 'off';
  headphones = false;
  why = '';
  private readonly data: (x: Float32Array, rate: number) => void;
  private readonly changed: () => void;
  private stopWeb: (() => void) | null = null;

  constructor(data: (x: Float32Array, rate: number) => void, changed: () => void) {
    this.data = data;
    this.changed = changed;
    onNative(m => {
      if (m.type === 'mic') {
        const b = fromB64(m.pcm), i16 = new Int16Array(b.buffer, 0, b.length >> 1), x = new Float32Array(i16.length);
        for (let i = 0; i < x.length; i++) x[i] = i16[i] / 32768;
        data(x, m.rate);
      } else if (m.type === 'micState') { this.state = m.state; this.headphones = m.headphones; this.why = m.error ?? ''; changed(); }
    });
  }

  async start(ctx: () => AudioContext): Promise<void> {
    this.state = 'starting'; this.changed();
    if (can('mic')) { native('mic.start'); return; }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
      ctx();
      audioUse('play-and-record');
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ac = ctx();
      const src = ac.createMediaStreamSource(s);
      const url = URL.createObjectURL(new Blob([`registerProcessor('tap', class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}process(i){const c=i[0][0];if(c)for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===1024){this.port.postMessage(this.b);this.b=new Float32Array(1024);this.n=0}}return true}})`], { type: 'text/javascript' }));
      let node: AudioNode;
      try {
        await ac.audioWorklet.addModule(url);
        const w = new AudioWorkletNode(ac, 'tap', { numberOfOutputs: 0 });
        w.port.onmessage = e => this.data(e.data as Float32Array, ac.sampleRate);
        node = w;
      } catch {
        // Some frames refuse worklets from a blob address.
        const p = ac.createScriptProcessor(1024, 1, 1);
        p.onaudioprocess = e => { this.data(e.inputBuffer.getChannelData(0).slice(), ac.sampleRate); };
        p.connect(ac.destination);
        node = p;
      }
      src.connect(node);
      this.stopWeb = () => { src.disconnect(); node.disconnect(); s.getTracks().forEach(t => t.stop()); };
      this.state = 'on';
    } catch (e) {
      const n = (e as DOMException).name;
      this.state = n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'failed';
      this.why = n;
      audioUse('playback');
    }
    this.changed();
  }
  stop(): void { if (can('mic')) native('mic.stop'); if (this.stopWeb) { this.stopWeb(); audioUse('playback'); } this.stopWeb = null; this.state = 'off'; this.changed(); }
}

/** Hands a file to the person: the system's own save or share screen in the app, a download in a browser. */
export async function saveFile(name: string, data: Uint8Array): Promise<boolean> {
  if (can('save')) { native('share', { name, data: toB64(data) }); return true; }
  const claude = (window as unknown as { claude?: { use(n: string): Promise<{ save(o: unknown): Promise<unknown> } | null> } }).claude;
  if (claude) {
    try { const d = await claude.use('downloads'); if (!d) return false; await d.save({ filename: name, data: new Blob([data as BlobPart], { type: 'audio/midi' }) }); return true; } catch { return false; }
  }
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'audio/midi' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
