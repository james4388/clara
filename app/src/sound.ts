import { fromB64, isNative, native } from './platform.ts';

/** The app's own piano. Web Audio in a browser, the shell's sampler inside the iPad app. */
export interface Sound {
  /** `at` is performance.now() time. durMs 0 = until noteOff. */
  play(pitch: number, vel: number, at: number, durMs: number): void;
  off(pitch: number): void;
  click(at: number, accent: boolean): void;
  quiet(): void;
  setVolume(v: number): void;
  setPedal(down: boolean): void;
  /** Call from a tap, before any sound. */
  unlock(): void;
}

let ctx: AudioContext | null = null;
export function audioContext(): AudioContext {
  if (!ctx) {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (s) try { s.type = 'playback'; } catch { /* older Safari */ }
    ctx = new AudioContext({ latencyHint: 'interactive' });
  }
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

class WebPiano implements Sound {
  private bufs = new Map<number, AudioBuffer>();
  private out: GainNode | null = null;
  private live: { pitch: number; src: AudioBufferSourceNode; g: GainNode; end: number; held: boolean }[] = [];
  private volume = 0.8;
  private pedal = false;
  private loading = false;
  private readonly samples: Record<string, string>;
  constructor(samples: Record<string, string>) { this.samples = samples; }

  unlock(): void {
    const ac = audioContext();
    if (!this.out) {
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      this.out = ac.createGain(); this.out.gain.value = this.volume;
      this.out.connect(comp); comp.connect(ac.destination);
    }
    if (this.loading) return;
    this.loading = true;
    for (const [k, b64] of Object.entries(this.samples)) ac.decodeAudioData(fromB64(b64).buffer as ArrayBuffer).then(b => this.bufs.set(Number(k), b)).catch(() => {});
  }
  get ready() { return this.bufs.size > 0; }

  play(pitch: number, vel: number, at: number, durMs: number): void {
    const ac = ctx;
    if (!ac || !this.out || !this.bufs.size) return;
    let best = 60, d = 999;
    for (const k of this.bufs.keys()) if (Math.abs(k - pitch) < d) { d = Math.abs(k - pitch); best = k; }
    const t = Math.max(ac.currentTime, ac.currentTime + (at - performance.now()) / 1000);
    const src = ac.createBufferSource(), g = ac.createGain(), lp = ac.createBiquadFilter();
    src.buffer = this.bufs.get(best)!;
    src.playbackRate.value = 2 ** ((pitch - best) / 12);
    const v = Math.max(0.05, vel / 127);
    lp.type = 'lowpass'; lp.frequency.value = Math.min(16000, 1200 + 13000 * v * v + pitch * 20);
    g.gain.value = v ** 1.5 * 1.1;
    src.connect(lp); lp.connect(g); g.connect(this.out);
    src.start(t);
    const n = { pitch, src, g, end: Infinity, held: durMs === 0 };
    this.live.push(n);
    src.onended = () => { this.live = this.live.filter(x => x !== n); };
    if (durMs > 0) this.release(n, t + durMs / 1000);
    if (this.live.length > 72) this.release(this.live.shift()!, ac.currentTime);
  }
  private release(n: { src: AudioBufferSourceNode; g: GainNode; end: number }, t: number) {
    if (this.pedal && t !== ctx!.currentTime) t += 0.6;
    if (n.end <= t) return;
    n.end = t;
    n.g.gain.cancelScheduledValues(t);
    n.g.gain.setTargetAtTime(0, t, 0.09);
    n.src.stop(t + 0.7);
  }
  off(pitch: number): void { if (ctx) for (const n of this.live) if (n.pitch === pitch && n.held) { n.held = false; this.release(n, ctx.currentTime + 0.02); } }
  click(at: number, accent: boolean): void {
    const ac = ctx; if (!ac || !this.out) return;
    const t = Math.max(ac.currentTime, ac.currentTime + (at - performance.now()) / 1000);
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = accent ? 1760 : 1175; o.type = 'triangle';
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(accent ? 0.5 : 0.3, t + 0.001); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.08);
  }
  quiet(): void { if (!ctx) return; for (const n of this.live) { n.g.gain.cancelScheduledValues(0); n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); try { n.src.stop(ctx.currentTime + 0.25); } catch { /* already over */ } } this.live = []; }
  setVolume(v: number): void { this.volume = v; if (this.out) this.out.gain.value = v; }
  setPedal(d: boolean): void { this.pedal = d; }
}

class NativePiano implements Sound {
  private loaded = false;
  private readonly samples: Record<string, string>;
  constructor(samples: Record<string, string>) { this.samples = samples; }
  unlock(): void { if (this.loaded) return; this.loaded = true; for (const [k, data] of Object.entries(this.samples)) native('sound.load', { pitch: Number(k), data }); }
  private wait(at: number) { return Math.max(0, at - performance.now()); }
  play(pitch: number, vel: number, at: number, durMs: number): void { native('sound.on', { pitch, vel: vel / 127, wait: this.wait(at), dur: durMs }); }
  off(pitch: number): void { native('sound.off', { pitch }); }
  click(at: number, accent: boolean): void { native('sound.click', { wait: this.wait(at), accent }); }
  quiet(): void { native('sound.quiet'); }
  setVolume(v: number): void { native('sound.volume', { v }); }
  setPedal(down: boolean): void { native('sound.pedal', { down }); }
}

export const makeSound = (samples: Record<string, string>): Sound => (isNative ? new NativePiano(samples) : new WebPiano(samples));
