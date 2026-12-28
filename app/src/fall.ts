/** The falling-note view and the keyboard under it, on one canvas. */
import { noteLabel } from '../../engine/src/index.ts';
import type { Bar, LabelStyle, Note, PracticeSession, Song } from '../../engine/src/index.ts';

const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (p: number) => BLACK.has(p % 12);

export interface FallOptions {
  labels: 'off' | LabelStyle;
  keyLabels: boolean;
  fingers: 'off' | 'file' | 'auto';
  /** Draw the pedal lane when the song has marks to show. */
  pedal: boolean;
  range: 'fit' | 'full';
  zoom: number;
  fifths: (tick: number) => { fifths: number; minor: boolean };
}
export interface Palette { ground: string; ground2: string; line: string; bar: string; ink: string; dim: string; R: string; Rb: string; L: string; Lb: string; onNote: string; felt: string; white: string; whiteEdge: string; black: string; wrong: string; good: string; keyInk: string }

type State = 'hit' | 'late' | 'early' | 'missed';

export class FallView {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private song!: Song;
  private session!: PracticeSession;
  private start!: Float64Array;
  private end!: Float64Array;
  private longest = 0;
  private byId = new Map<number, number>();
  private barSec: number[] = [];
  opts: FallOptions;
  pal: Palette;
  private w = 0; private h = 0; private dpr = 1;
  private keyX = new Map<number, { x: number; w: number }>();
  keyH = 150;
  /** Keys held by the player: pitch -> verdict colour. */
  readonly held = new Map<number, 'R' | 'L' | 'wrong' | 'free'>();
  /** Keys the app is sounding. */
  readonly sounding = new Map<number, { hand: 'R' | 'L' | null; until: number }>();
  readonly states = new Map<number, State>();
  private flashes: { pitch: number; t: number; hand: 'R' | 'L'; kind: State }[] = [];
  selected: number | null = null;
  /** The player's own pedal, once their piano has sent one. */
  foot: { down: boolean; at: number } | null = null;
  /** Width of the pedal lane at the left, 0 without one. */
  private gut = 0;
  chord = '';

  constructor(opts: FallOptions, pal: Palette) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fall';
    this.g = this.canvas.getContext('2d')!;
    this.opts = opts;
    this.pal = pal;
  }

  /** Rounded bars are stamped from small ready-made pictures: drawing hundreds of fresh rounded shapes every frame slows a browser down over time. */
  private readonly caps = new Map<string, HTMLCanvasElement>();
  private pill(x: number, y: number, w: number, h: number, r: number, color: string, topOnly = false, bottomOnly = false): void {
    r = Math.max(1, Math.round(r)); w = Math.max(2, w);
    { const q = this.dpr, e = Math.round((y + h) * q) / q; y = Math.round(y * q) / q; h = Math.max(1 / q, e - y); }
    const g = this.g, d = this.dpr, key = `${color}|${Math.round(w * d)}|${r}`;
    let c = this.caps.get(key);
    if (!c) {
      if (this.caps.size > 240) this.caps.clear();
      c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * d)); c.height = Math.round((r * 2 + 2) * d);
      const q = c.getContext('2d')!; q.scale(c.width / w, d); q.fillStyle = color; q.beginPath(); q.roundRect(0, 0, w, r * 2 + 2, r); q.fill();
      this.caps.set(key, c);
    }
    const W = c.width, R = r * d;
    const half = Math.floor((h * d) / 2) / d, cap = Math.floor(Math.min(r, half) * d) / d, a = bottomOnly ? 0 : cap, b = topOnly ? 0 : cap; // whole device pixels, or hairlines show
    if (a) g.drawImage(c, 0, 0, W, (a / r) * R, x, y, w, a);
    if (b) g.drawImage(c, 0, c.height - (b / r) * R, W, (b / r) * R, x, y + h - b, w, b);
    if (h - a - b > 0) { g.fillStyle = color; g.fillRect(x, y + a, w, h - a - b); }
  }
  /** The keyboard at rest, drawn once per layout. */
  private board: HTMLCanvasElement | null = null;
  private restBoard(): HTMLCanvasElement {
    if (this.board) return this.board;
    const { pal, w, keyH, dpr } = this, c = document.createElement('canvas');
    c.width = Math.round(w * dpr); c.height = Math.round((keyH + 6) * dpr);
    const g = c.getContext('2d')!; g.scale(dpr, dpr);
    g.fillStyle = pal.black; g.fillRect(0, 0, w, keyH + 6);
    for (const pass of [false, true]) for (const [p, k] of this.keyX) {
      if (isBlack(p) !== pass) continue;
      const kh = pass ? keyH * 0.62 : keyH;
      g.beginPath(); g.roundRect(k.x + (pass ? 0 : 0.5), 6 - (pass ? 0 : 4), k.w - (pass ? 0 : 1), kh + (pass ? 0 : 3), [0, 0, pass ? 4 : 6, pass ? 4 : 6]);
      g.fillStyle = pass ? pal.black : pal.white; g.fill();
      if (pass) { g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(k.x + k.w * 0.14, 6, k.w * 0.72, kh * 0.86); } else { g.strokeStyle = pal.whiteEdge; g.lineWidth = 1; g.stroke(); }
    }
    g.fillStyle = pal.felt; g.fillRect(0, 0, w, 6);
    return (this.board = c);
  }

  setSong(song: Song, session: PracticeSession): void {
    this.song = song; this.session = session;
    const t = session.tempo;
    this.start = Float64Array.from(song.notes, n => t.toSec(n.start));
    this.end = Float64Array.from(song.notes, n => t.toSec(n.start + n.dur));
    this.longest = 0; this.byId.clear();
    song.notes.forEach((n, i) => { this.longest = Math.max(this.longest, this.end[i] - this.start[i]); this.byId.set(n.id, i); });
    this.barSec = session.bars.map(b => t.toSec(b.start));
    this.states.clear(); this.flashes = [];
    this.layout();
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    if (!r.width || (r.width === this.w && r.height === this.h && dpr === this.dpr)) return;
    this.w = r.width; this.h = r.height; this.dpr = dpr;
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.layout();
  }

  layout(): void {
    this.board = null; this.caps.clear();
    if (!this.song || !this.w) return;
    this.gut = this.opts.pedal && this.session.pedals.length ? (this.w < 600 ? 26 : 40) : 0;
    let lo = 21, hi = 108;
    if (this.opts.range === 'fit') {
      lo = 127; hi = 0;
      for (const n of this.song.notes) if (n.hand) { lo = Math.min(lo, n.pitch); hi = Math.max(hi, n.pitch); }
      if (lo > hi) { lo = 48; hi = 83; }
      // Whole octaves from C to B where possible, never less than what fills the screen with real-size keys.
      lo = Math.max(21, lo - 2); hi = Math.min(108, hi + 2);
      // A phone stops at the nearest C or F below and E or B above, so its keys stay wider.
      const tight = this.w < 600;
      while (lo > 21 && lo % 12 !== 0 && !(tight && lo % 12 === 5)) lo--;
      while (hi < 108 && hi % 12 !== 11 && !(tight && hi % 12 === 4)) hi++;
      const min = Math.min(52, Math.max(21, Math.floor(this.w / 44)));
      const whites = () => { let c = 0; for (let p = lo; p <= hi; p++) if (!isBlack(p)) c++; return c; };
      for (let up = (lo + hi) / 2 < 62; whites() < min && (lo > 21 || hi < 108); up = !up) { if (up && hi < 108) hi = Math.min(108, hi + 12); else if (lo > 21) lo = Math.max(21, lo - 12); else hi = Math.min(108, hi + 12); if (hi === 107) hi = 108; }
    }
    if (isBlack(lo)) lo--; if (isBlack(hi)) hi++;
    let whites = 0;
    for (let p = lo; p <= hi; p++) if (!isBlack(p)) whites++;
    const ww = (this.w - this.gut) / whites, bw = ww * 0.6;
    this.keyX.clear();
    let x = this.gut;
    for (let p = lo; p <= hi; p++) {
      if (isBlack(p)) { const off = { 1: -0.58, 3: -0.42, 6: -0.6, 8: -0.5, 10: -0.4 }[p % 12]!; this.keyX.set(p, { x: x + off * bw, w: bw }); }
      else { this.keyX.set(p, { x, w: ww }); x += ww; }
    }
    this.keyH = Math.round(Math.min(this.h * 0.36, Math.max(84, Math.min(190, ww * 4.3))));
  }

  get hitY() { return this.h - this.keyH - 6; }
  get pps() { return Math.max(60, this.hitY / (3.6 / this.opts.zoom)); }

  mark(id: number, s: State): void {
    this.states.set(id, s);
    const i = this.byId.get(id);
    if (i !== undefined) { const n = this.song.notes[i]; if (n.hand) this.flashes.push({ pitch: n.pitch, t: performance.now(), hand: n.hand, kind: s }); }
  }
  clearMarks(fromTick = 0, toTick = Infinity): void { for (const id of [...this.states.keys()]) { const n = this.song.notes[this.byId.get(id) ?? -1]; if (!n || (n.start >= fromTick && n.start < toTick)) this.states.delete(id); } }

  /** Which key is under a point, or null above the keyboard. */
  keyAt(x: number, y: number): number | null {
    const top = this.h - this.keyH;
    if (y < top) return null;
    for (const pass of [true, false]) for (const [p, k] of this.keyX) if (isBlack(p) === pass && x >= k.x && x < k.x + k.w && (!pass || y < top + this.keyH * 0.62)) return p;
    return null;
  }
  noteAt(x: number, y: number): Note | null {
    const s = this.session.sec + (this.hitY - y) / this.pps;
    let best: Note | null = null;
    for (let i = this.first(s - this.longest - 0.1); i < this.start.length && this.start[i] <= s + 0.08; i++) {
      const n = this.song.notes[i], k = this.keyX.get(n.pitch);
      if (n.hand && k && s <= this.end[i] + 0.05 && x >= k.x - 4 && x <= k.x + k.w + 4 && (!best || isBlack(n.pitch))) best = n;
    }
    return best;
  }
  private first(sec: number): number { let lo = 0, hi = this.start.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.start[m] < sec) lo = m + 1; else hi = m; } return lo; }

  draw(now: number): void {
    this.resize();
    if (!this.w || !this.song) return;
    const { g, w, h, pal, session: s } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const hit = this.hitY, pps = this.pps, sec = s.sec - (s.countInLeft > 0 ? s.countInLeft : 0), top = sec + hit / pps;
    g.fillStyle = pal.ground; g.fillRect(0, 0, w, h);
    // Lanes: a soft column behind the black keys.
    g.fillStyle = pal.ground2;
    for (const [p, k] of this.keyX) if (isBlack(p)) g.fillRect(k.x, 0, k.w, hit);
    g.fillStyle = pal.line;
    for (const [p, k] of this.keyX) if (p % 12 === 0 || p % 12 === 5) g.fillRect(Math.round(k.x), 0, 1, hit);

    // Bars.
    const loop = s.settings.loop;
    g.font = '600 12px ' + FONT; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    for (let i = 0; i < this.barSec.length; i++) {
      const t = this.barSec[i]; if (t < sec - 0.2) continue; if (t > top) break;
      const y = hit - (t - sec) * pps;
      g.fillStyle = pal.bar; g.fillRect(0, y, w, 1);
      g.fillStyle = pal.dim; g.fillText(String(i + 1), this.gut + 8, y - 5);
    }
    if (loop) {
      const a = hit - (s.tempo.toSec(loop.from) - sec) * pps, b = hit - (s.tempo.toSec(loop.to) - sec) * pps;
      g.fillStyle = pal.ground; g.globalAlpha = 0.72;
      if (b > 0) g.fillRect(0, 0, w, Math.min(hit, b));
      if (a < hit) g.fillRect(0, a, w, hit - a);
      g.globalAlpha = 1; g.fillStyle = pal.good;
      for (const y of [a, b]) if (y > 0 && y < hit) g.fillRect(0, y - 1, w, 2);
    }

    if (this.gut) this.pedalLane(sec, hit, pps);
    // Notes.
    const mine = (n: Note) => s.settings.mode === 'watch' ? n.hand !== null && (s.settings.hands === 'both' || n.hand === s.settings.hands) : s.isMine(n);
    const from = this.first(sec - this.longest - 0.05);
    for (const pass of [0, 1, 2]) for (let i = from; i < this.start.length && this.start[i] < top; i++) {
      const n = this.song.notes[i];
      if ((n.hand === null ? 0 : isBlack(n.pitch) ? 2 : 1) !== pass || this.end[i] < sec - 0.02) continue;
      if (n.hand === null) continue;
      this.note(n, i, sec, hit, pps, mine(n), loop ? n.start >= loop.from && n.start < loop.to : true);
    }

    // Glow where keys were struck.
    this.flashes = this.flashes.filter(f => now - f.t < 420);
    for (const f of this.flashes) {
      const k = this.keyX.get(f.pitch); if (!k) continue;
      const u = (now - f.t) / 420, c = f.kind === 'missed' ? pal.wrong : f.hand === 'R' ? pal.R : pal.L;
      const cx = k.x + k.w / 2, r = 12 + u * 44, gr = g.createRadialGradient(cx, hit, 0, cx, hit, r);
      gr.addColorStop(0, c); gr.addColorStop(1, 'transparent');
      g.globalAlpha = (1 - u) * (f.kind === 'missed' ? 0.35 : 0.8); g.fillStyle = gr; g.fillRect(cx - r, hit - r, r * 2, r); g.globalAlpha = 1;
    }
    this.keys(now, sec);
    if (this.gut) this.pedalFoot(now, sec);
    if (this.chord) { g.font = '700 26px ' + FONT; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillStyle = pal.ink; g.fillText(this.chord, w - 16, 14); }
    if (s.countInLeft > 0) {
      const bar = s.bars.find(b => b.end > s.tick) ?? s.bars[0], beat = s.tempo.toSec(bar.start + bar.beat) - s.tempo.toSec(bar.start);
      const n = Math.ceil(s.countInLeft / beat - 0.001);
      g.font = '800 130px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = pal.ink; g.globalAlpha = 0.25 + 0.6 * ((s.countInLeft / beat) % 1 || 1); g.fillText(String(n), w / 2, hit * 0.45); g.globalAlpha = 1;
    }
  }

  /** Held pedal as a ribbon that falls with the notes: press where it begins, lift where it ends. Suggested pedal is drawn in outline. */
  private pedalLane(sec: number, hit: number, pps: number): void {
    const { g, pal, gut } = this, w = gut < 30 ? 12 : 18, x = Math.round((gut - w) / 2), own = this.song.pedalSource !== 'auto';
    g.fillStyle = pal.ground2; g.fillRect(0, 0, gut, hit); g.fillStyle = pal.bar; g.fillRect(gut - 1, 0, 1, hit);
    g.save(); g.beginPath(); g.rect(0, 0, gut, hit); g.clip();
    for (const p of this.session.pedals) {
      if (p.to < sec) continue;
      const yb = hit - (p.from - sec) * pps - 1, yt = Math.min(yb - 4, hit - (p.to - sec) * pps + 5);
      if (yb < 0) break;
      g.beginPath(); g.roundRect(x + 1, yt, w - 2, yb - yt, Math.min(5, (yb - yt) / 2));
      g.globalAlpha = own ? 1 : 0.24; g.fillStyle = pal.good; g.fill(); g.globalAlpha = 1;
      if (!own) { g.lineWidth = 1.5; g.strokeStyle = pal.good; g.stroke(); }
      // The press is what the foot has to catch, so that edge is solid.
      g.fillStyle = pal.good; g.fillRect(x, yb - 4, w, 4);
    }
    g.restore();
  }
  /** The pedal itself, beside the keys: down when it should be, with a dot for the player's own foot. */
  private pedalFoot(now: number, sec: number): void {
    const { g, pal, gut, h, keyH } = this, top = h - keyH, want = this.session.pedalAt(sec), w = gut < 30 ? 16 : 22, ph = Math.min(keyH * 0.52, 76), x = (gut - w) / 2, y = top + (keyH - ph) / 2 - 8 + (want ? 5 : 0);
    g.fillStyle = pal.black; g.fillRect(0, top - 6, gut, keyH + 6); g.fillStyle = pal.felt; g.fillRect(0, top - 6, gut, 6);
    g.beginPath(); g.roundRect(x + w * 0.28, top, w * 0.44, y - top + 8, 0); g.fillStyle = 'rgba(255,255,255,.18)'; g.fill();
    g.beginPath(); g.roundRect(x, y, w, ph, [w * 0.3, w * 0.3, w * 0.5, w * 0.5]);
    g.fillStyle = want ? pal.good : 'rgba(255,255,255,.14)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = want ? pal.good : 'rgba(255,255,255,.4)';
    const f = this.foot;
    if (f) {
      // A change of pedal takes a moment, so only a foot that stays wrong is shown as wrong.
      const near = this.session.pedals.some(p => Math.abs(p.from - sec) < 0.35 || Math.abs(p.to - sec) < 0.35), off = f.down !== !!want && !near && this.session.playing && now - f.at > 250;
      if (off) { g.strokeStyle = pal.wrong; g.lineWidth = 3; }
      g.stroke();
      if (f.down) { g.beginPath(); g.arc(gut / 2, y + ph - w * 0.52, w * 0.27, 0, 7); g.fillStyle = off ? pal.wrong : want ? pal.black : pal.white; g.fill(); }
    } else g.stroke();
    g.font = `600 ${gut < 30 ? 9 : 11}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = want ? pal.good : 'rgba(255,255,255,.6)'; g.fillText(want ? 'Hold' : 'Up', gut / 2, h - 8);
  }

  private note(n: Note, i: number, sec: number, hit: number, pps: number, mine: boolean, inLoop: boolean): void {
    const k = this.keyX.get(n.pitch); if (!k) return;
    const { g, pal, opts } = this;
    const black = isBlack(n.pitch), R = n.hand === 'R';
    const pad = black ? 0.5 : Math.min(3, k.w * 0.09), x = k.x + pad, w = k.w - pad * 2;
    let yb = hit - (this.start[i] - sec) * pps;
    const yt = Math.min(hit - (this.end[i] - sec) * pps + 2, yb - 5);
    const st = this.states.get(n.id);
    const color = R ? (black ? pal.Rb : pal.R) : black ? pal.Lb : pal.L;
    const r = Math.min(7, w / 2, (yb - yt) / 2);
    const clip = yb > hit; if (clip) yb = hit;
    if (yb <= yt) return;
    g.globalAlpha = (mine ? 1 : 0.38) * (inLoop ? 1 : 0.35);
    if (st === 'missed') { g.lineWidth = 2; g.strokeStyle = pal.wrong; g.globalAlpha *= 0.8; g.strokeRect(x + 1, yt + 1, w - 2, Math.max(2, yb - yt - 2)); }
    else {
      this.pill(x, yt, w, yb - yt, r, color, clip);
      if (this.start[i] <= sec && mine) { const o = g.globalAlpha; g.globalAlpha = o * 0.16; g.fillStyle = pal.onNote; g.fillRect(x, yt, w, yb - yt); g.globalAlpha = o; }
    }
    if (this.selected === n.id) { g.lineWidth = 3; g.strokeStyle = pal.ink; g.strokeRect(x, yt, w, yb - yt); }
    // Finger and name sit at the leading edge, which reaches the keys first.
    const finger = opts.fingers !== 'off' && n.finger && (opts.fingers === 'auto' || n.fingerSource !== 'auto') ? n.finger : 0;
    let y = Math.min(yb, hit) - 4;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const ink = st === 'missed' ? pal.wrong : pal.onNote;
    if (finger) {
      const fs = Math.min(19, Math.max(10, w * 0.62));
      const need = fs + 2;
      {
        g.font = `800 ${fs}px ${FONT}`;
        if (yb - yt < need) { g.fillStyle = pal.ink; g.fillText(String(finger), x + w / 2, yt - 3); }
        else { g.fillStyle = ink; g.fillText(String(finger), x + w / 2, y - 1); y -= fs + 1; }
      }
    }
    if (opts.labels !== 'off' && w >= 13) {
      const key = opts.fifths(n.start), t = noteLabel(n.pitch, opts.labels, key.fifths, key.minor);
      const fs = Math.min(14, Math.max(8.5, (w / Math.max(1.6, t.length)) * 1.25));
      if (y - yt >= fs) { g.font = `600 ${fs}px ${FONT}`; g.fillStyle = ink; g.fillText(t, x + w / 2, y - 1); }
    }
    g.globalAlpha = 1;
  }

  private keys(now: number, sec: number): void {
    const { g, pal, w, h, keyH, opts, session: s } = this;
    const top = h - keyH;
    g.drawImage(this.restBoard(), 0, top - 6, w, keyH + 6);
    // What to press next, shown on the keys.
    const next = new Map<number, Note>();
    if (s.settings.mode !== 'watch') {
      const list = s.expected();
      const soon = list.length && (s.waiting || s.tempo.toSec(list[0].start) - sec < 0.9);
      if (soon) for (const n of list) next.set(n.pitch, n);
    }
    const lit = new Set<number>();
    const key = opts.fifths(s.tick);
    for (const pass of [false, true]) for (const [p, k] of this.keyX) {
      if (isBlack(p) !== pass) continue;
      const kh = pass ? keyH * 0.62 : keyH;
      const held = this.held.get(p), snd = this.sounding.get(p);
      let c = '';
      if (held) c = held === 'wrong' ? pal.wrong : held === 'free' ? pal.dim : pal[held];
      else if (snd && snd.until > now) c = snd.hand ? pal[snd.hand] : pal.dim;
      const kx = k.x + (pass ? 0 : 1), kw = k.w - (pass ? 0 : 2), kr = pass ? 4 : 5;
      // A lit white key is painted before its black neighbours, which are then put back on top.
      if (pass && !c && !next.has(p)) { if (lit.has(p - 1) || lit.has(p + 1)) { const b = this.restBoard(), d = this.dpr; g.drawImage(b, k.x * d, 6 * d, k.w * d, kh * d, k.x, top, k.w, kh); } continue; }
      if (c) { lit.add(p); g.globalAlpha = held ? 0.95 : 0.7; if (pass) { g.fillStyle = pal.black; g.fillRect(kx, top, kw, kh - 2); } this.pill(kx, top, kw, kh - 2, kr, c, false, true); g.globalAlpha = 1; }
      const n = next.get(p);
      if (n && !held) {
        const pulse = s.waiting ? 0.55 + 0.35 * Math.sin(now / 190) : 0.45;
        lit.add(p);
        if (pass) { g.fillStyle = pal.black; g.fillRect(kx, top, kw, kh - 2); }
        g.globalAlpha = pulse; this.pill(kx, top, kw, kh - 2, kr, pal[n.hand as 'R' | 'L'], false, true); g.globalAlpha = 1;
        const f = opts.fingers !== 'off' && n.finger && (opts.fingers === 'auto' || n.fingerSource !== 'auto') ? n.finger : 0;
        if (f && k.w > 11) { const rr = Math.min(12, k.w * 0.42), cy = top + kh - rr - (pass ? 7 : 24); g.beginPath(); g.arc(k.x + k.w / 2, cy, rr, 0, 7); g.fillStyle = pal.white; g.fill(); g.fillStyle = pal.keyInk; g.font = `800 ${rr * 1.35}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(f), k.x + k.w / 2, cy + 0.5); }
      }
      if (opts.keyLabels && !pass && (k.w >= 20 || p % 12 === 0)) {
        g.font = `600 ${Math.min(13, k.w * 0.42 + 2)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.fillStyle = c ? pal.onNote : pal.keyInk; g.globalAlpha = c ? 1 : 0.62;
        g.fillText(p % 12 === 0 ? noteLabel(p, 'octaves', 0) : noteLabel(p, opts.labels === 'solfege' ? 'solfege' : 'letters', key.fifths > 6 || key.fifths < -6 ? 0 : 0), k.x + k.w / 2, h - 8); g.globalAlpha = 1;
      }
    }
  }
}

export const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
export type { Bar };
