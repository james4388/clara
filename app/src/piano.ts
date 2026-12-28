/**
 * Playing on the connected piano. Everything the app sends goes through here, so that every note that starts also ends,
 * nothing still planned is sent after a stop, and what the piano may send back is not taken for the player.
 * Times are performance.now() times. Knows nothing of the screen or the device, so it can be tested alone.
 */
interface Planned { t: number; kind: 'up' | 'off' | 'on' | 'down'; pitch: number; vel: number; /** For an end: when its note started. */ from: number }
/** What goes first when times are equal: ends before starts, and the pedal after the notes it catches. */
const ORDER = { up: 0, off: 1, on: 2, down: 3 };
/** A key has to come up for a moment before it can be struck again. */
const GAP = 18;
/** How long an answer from the piano can take. */
const ECHO = 300;

export class PianoOut {
  private plan: Planned[] = [];
  private held = new Set<number>();
  private foot = false;
  private used = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private echoes: { note: boolean; pitch: number; value: number; until: number }[] = [];
  private echoed = new Set<number>();
  private readonly send: (bytes: number[]) => void;
  private readonly clock: () => number;
  constructor(send: (bytes: number[]) => void, clock = () => performance.now()) { this.send = send; this.clock = clock; }

  /** `durMs` 0 = until `off`. */
  play(pitch: number, vel: number, at: number, durMs: number): void {
    const t = Math.max(at, this.clock()), v = Math.max(1, Math.min(127, Math.round(vel)));
    const twin = this.plan.find(x => x.kind === 'on' && x.pitch === pitch && Math.abs(x.t - t) < 30);
    if (twin) {
      // Both hands on one key: it is struck once and kept as long as the longer note.
      const end = this.plan.find(x => x.kind === 'off' && x.pitch === pitch && x.from === twin.t);
      if (end && durMs > 0) { if (!this.plan.some(x => x.kind === 'on' && x.pitch === pitch && x.t > twin.t)) end.t = Math.max(end.t, t + durMs); } else if (end) this.plan.splice(this.plan.indexOf(end), 1);
      this.wake(); return;
    }
    // The same key again: let it up first, and never let the end of the older note cut the newer one.
    let ends = false;
    for (const x of this.plan) if (x.kind === 'off' && x.pitch === pitch && x.from < t) { ends = true; if (x.t > t - GAP) x.t = Math.max(x.from + 1, t - GAP); }
    if (!ends && this.held.has(pitch)) this.plan.push({ t: t - GAP, kind: 'off', pitch, vel: 0, from: 0 });
    this.plan.push({ t, kind: 'on', pitch, vel: v, from: t });
    // A later strike of this key may be planned already.
    const next = this.plan.reduce((m, x) => (x.kind === 'on' && x.pitch === pitch && x.t > t ? Math.min(m, x.t) : m), Infinity);
    const end = Math.min(durMs > 0 ? t + Math.max(20, durMs) : Infinity, Math.max(t + 1, next - GAP));
    if (end < Infinity) this.plan.push({ t: end, kind: 'off', pitch, vel: 0, from: t });
    this.wake();
  }
  off(pitch: number): void { if (this.held.has(pitch) || this.plan.some(x => x.kind === 'on' && x.pitch === pitch)) { this.plan.push({ t: this.clock(), kind: 'off', pitch, vel: 0, from: 0 }); this.wake(); } }
  pedal(down: boolean, at: number): void { this.plan.push({ t: Math.max(at, this.clock()), kind: down ? 'down' : 'up', pitch: 0, vel: 0, from: 0 }); this.wake(); }

  /** Ends what sounds and forgets what was planned. The music may go on from another place. */
  cut(): void {
    this.plan = [];
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const b: number[] = [];
    for (const p of this.held) b.push(0x80, p, 0);
    if (this.foot) b.push(0xb0, 64, 0);
    this.held.clear(); this.foot = false;
    if (b.length) this.out(b);
  }
  /** The same, and tells the piano to let go of everything, in case a message was lost on the way. */
  stop(): void { this.cut(); if (this.used) { this.used = false; this.out([0xb0, 64, 0, 0xb0, 123, 0]); } }
  /** The song is over: the last notes keep their length, then the pedal comes up. */
  finish(): void { const now = this.clock(); if (this.foot || this.plan.some(x => x.kind === 'down')) this.pedal(false, this.plan.reduce((m, x) => Math.max(m, x.t), now + 400)); }
  /** The piano is gone, so nothing can be sent. What it was left holding is cleared when it comes back. */
  lost(): void { this.plan = []; if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.held.clear(); this.foot = false; this.echoes = []; this.echoed.clear(); }

  /** Some pianos send back what they are told to play. True when this message is one of those. */
  isEcho(status: number, d1: number, d2: number): boolean {
    const now = this.clock(), kind = status & 0xf0;
    if (this.echoes.length) this.echoes = this.echoes.filter(e => e.until > now);
    const on = kind === 0x90 && d2 > 0;
    if (on || (kind === 0xb0 && d1 === 64)) {
      const i = this.echoes.findIndex(e => (on ? e.note && e.pitch === d1 && e.value === d2 : !e.note && e.value === (d2 >= 64 ? 127 : 0)));
      if (i < 0) return false;
      this.echoes.splice(i, 1);
      if (on) this.echoed.add(d1);
      return true;
    }
    return (kind === 0x80 || kind === 0x90) && this.echoed.delete(d1);
  }

  private wake() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.plan.length) return;
    let next = Infinity; for (const x of this.plan) next = Math.min(next, x.t);
    const wait = next - this.clock();
    if (wait <= 1) this.run(); else this.timer = setTimeout(() => { this.timer = null; this.run(); }, wait);
  }
  /** Sends everything that is due as one message, so a chord stays together over Bluetooth. */
  private run() {
    const now = this.clock(), due = this.plan.filter(x => x.t <= now + 1).sort((a, b) => a.t - b.t || ORDER[a.kind] - ORDER[b.kind]);
    this.plan = this.plan.filter(x => x.t > now + 1);
    const b: number[] = [];
    for (const x of due) {
      if (x.kind === 'on') { b.push(0x90, x.pitch, x.vel); this.held.add(x.pitch); this.echoes.push({ note: true, pitch: x.pitch, value: x.vel, until: now + ECHO }); }
      else if (x.kind === 'off') { if (this.held.delete(x.pitch)) b.push(0x80, x.pitch, 0); }
      else { const down = x.kind === 'down'; if (down === this.foot) continue; this.foot = down; b.push(0xb0, 64, down ? 127 : 0); this.echoes.push({ note: false, pitch: 64, value: down ? 127 : 0, until: now + ECHO }); }
    }
    if (b.length) { this.used = true; this.out(b); }
    this.wake();
  }
  private out(b: number[]) { for (let i = 0; i < b.length; i += 90) this.send(b.slice(i, i + 90)); }
}
