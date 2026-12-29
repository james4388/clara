/** The falling-note view and the keyboard under it, on one canvas. */
import { noteLabel } from '../../engine/src/index.ts';
import type { Bar, FootMove, LabelStyle, Note, PlayedNote, PracticeSession, Song } from '../../engine/src/index.ts';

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
  /** Playing from memory: the notes stay away, and so does every hint on the keys. */
  blind?: boolean;
  /** Tie together the notes that both hands strike at the same moment. */
  anchors?: boolean;
  /** No room for notes: only the keyboard. */
  keysOnly?: boolean;
  /** Keys to show, instead of those the song needs. */
  reach?: [number, number];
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
  /** Keys a lesson points at, with a finger or a name on them. */
  readonly hints = new Map<number, string>();
  /** The player's own pedal, once their piano has sent one. */
  foot: { down: boolean; at: number } | null = null;
  /** Sideways zoom, 1 = the whole keyboard, and the middle of what shows, from 0 (lowest key) to 1 (highest). */
  zoomX = 1;
  private mid = 0.5;
  private slideTo: number | null = null;
  private maxX = 1;
  private lastDraw = 0;
  /** A finger is on the notes, so nothing may slide by itself. */
  touched = false;
  private edges: { x: number; y: number; w: number; h: number; pitch: number }[] = [];
  /** Width of the pedal lane at the left, 0 without one. */
  private gut = 0;
  chord = '';
  /** While recording: what was played. The notes then rise from the keys instead of falling to them. */
  live: { notes: (PlayedNote & { hand?: 'R' | 'L' })[]; feet: FootMove[]; reach: [number, number] } | null = null;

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
  private readonly boardCanvas = document.createElement('canvas');
  private restBoard(): HTMLCanvasElement {
    if (this.board) return this.board;
    const { pal, w, keyH, dpr } = this, c = this.boardCanvas;
    c.width = Math.round(w * dpr); c.height = Math.round((keyH + 6) * dpr);
    const g = c.getContext('2d')!; g.scale(dpr, dpr);
    g.fillStyle = pal.black; g.fillRect(0, 0, w, keyH + 6);
    for (const pass of [false, true]) for (const [p, k] of this.keyX) {
      if (isBlack(p) !== pass || k.x > w || k.x + k.w < 0) continue;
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
    this.caps.clear();
    this.place();
  }
  private place(): void {
    this.board = null;
    if (!this.song || !this.w) return;
    this.gut = this.opts.keysOnly ? 0 : this.live || (this.opts.pedal && this.session.pedals.length) ? (this.w < 600 ? 26 : 40) : 0;
    let lo = 21, hi = 108;
    if (this.opts.range === 'fit') {
      lo = 127; hi = 0;
      for (const n of this.song.notes) if (n.hand) { lo = Math.min(lo, n.pitch); hi = Math.max(hi, n.pitch); }
      if (this.live) [lo, hi] = this.live.reach;
      else if (this.opts.reach) [lo, hi] = this.opts.reach;
      else if (lo > hi) { lo = 48; hi = 83; }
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
    this.maxX = Math.max(1, whites / 8); this.zoomX = Math.min(this.maxX, Math.max(1, this.zoomX));
    const room = this.w - this.gut, all = room * this.zoomX, half = 0.5 / this.zoomX;
    this.mid = Math.min(1 - half, Math.max(half, this.mid));
    const ww = all / whites, bw = ww * 0.6;
    this.keyX.clear();
    let x = this.gut - (this.mid * all - room / 2);
    for (let p = lo; p <= hi; p++) {
      if (isBlack(p)) { const off = { 1: -0.58, 3: -0.42, 6: -0.6, 8: -0.5, 10: -0.4 }[p % 12]!; this.keyX.set(p, { x: x + off * bw, w: bw }); }
      else { this.keyX.set(p, { x, w: ww }); x += ww; }
    }
    this.keyH = Math.round(this.opts.keysOnly ? this.h - 6 : Math.min(this.h * 0.36, Math.max(84, Math.min(190, ww * 4.3))));
  }

  /** Zooms and slides sideways. `at` is the point on screen that stays under the fingers, `by` how far they moved. */
  sideways(zoom: number, at: number, by: number): void {
    const room = this.w - this.gut, z = Math.min(this.maxX, Math.max(1, zoom)), here = this.mid + (at - by - this.gut - room / 2) / (room * this.zoomX);
    this.slideTo = null; this.zoomX = z < 1.03 ? 1 : z; this.mid = here - (at - this.gut - room / 2) / (room * this.zoomX);
    this.caps.clear(); this.place();
  }
  showAll(): void { this.zoomX = 1; this.slideTo = null; this.layout(); }
  /** Slides until this key is in the middle. */
  slideToKey(pitch: number): void { const k = this.keyX.get(pitch); if (k) this.slideTo = this.mid + (k.x + k.w / 2 - this.gut - (this.w - this.gut) / 2) / ((this.w - this.gut) * this.zoomX); }
  /** The sign at the edge under a point: which key it stands for. */
  edgeAt(x: number, y: number): number | null { return this.edges.find(e => x >= e.x - 8 && x <= e.x + e.w + 8 && y >= e.y - 8 && y <= e.y + e.h + 8)?.pitch ?? null; }
  private inView(p: number): boolean { const k = this.keyX.get(p); return !!k && k.x + k.w / 2 > this.gut && k.x + k.w / 2 < this.w; }
  /** When zoomed in: signs for the next notes that are out of view, and a slide towards them when none of them is in view. */
  private outside(now: number, sec: number, hit: number): void {
    const { g, pal, session: s, song, opts } = this, dt = Math.min(0.1, (now - this.lastDraw) / 1000); this.lastDraw = now; this.edges = [];
    if (this.zoomX === 1) return;
    if (this.slideTo !== null) {
      const half = 0.5 / this.zoomX, to = Math.min(1 - half, Math.max(half, this.slideTo)), left = to - this.mid;
      if (Math.abs(left) < 0.0005) { this.mid = to; this.slideTo = null; } else this.mid += left * (1 - Math.exp(-dt / 0.14));
      this.place();
    }
    const soon: Note[] = [], owed = s.settings.mode === 'watch' ? [] : s.expected(), reach = sec + 1.2 * Math.max(0.3, s.pace);
    const mine = (n: Note) => s.settings.mode === 'watch' ? n.hand !== null && (s.settings.hands === 'both' || n.hand === s.settings.hands) : s.isMine(n);
    for (const n of owed) if (n.hand) soon.push(n);
    for (let i = this.first(sec); i < this.start.length && this.start[i] < reach; i++) { const n = song.notes[i]; if (mine(n) && !soon.includes(n)) soon.push(n); }
    if (!soon.length) return;
    if (s.playing && !this.touched && this.slideTo === null && !soon.some(n => this.inView(n.pitch))) this.slideToKey(soon[0].pitch);
    for (const left of [true, false]) {
      const n = soon.find(x => { const k = this.keyX.get(x.pitch); return k && !this.inView(x.pitch) && (k.x < this.w / 2) === left; }); if (!n) continue;
      const key = opts.fifths(n.start), t = noteLabel(n.pitch, opts.labels === 'solfege' ? 'solfege' : 'octaves', key.fifths, key.minor);
      g.font = `700 15px ${FONT}`; const tw = g.measureText(t).width, bw = tw + 30, bh = 30, x = left ? this.gut + 4 : this.w - bw - 4, y = hit - bh - 10;
      g.beginPath(); g.roundRect(x, y, bw, bh, 15); g.fillStyle = pal.ground; g.fill(); g.lineWidth = 2; g.strokeStyle = n.hand === 'R' ? pal.R : pal.L; g.stroke();
      const ax = left ? x + 9 : x + bw - 9, d = left ? 1 : -1, my = y + bh / 2; g.beginPath(); g.moveTo(ax, my); g.lineTo(ax + 7 * d, my - 5.5); g.lineTo(ax + 7 * d, my + 5.5); g.closePath(); g.fillStyle = g.strokeStyle; g.fill();
      g.fillStyle = pal.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, left ? x + 20 : x + 10, my + 0.5);
      this.edges.push({ x, y, w: bw, h: bh, pitch: n.pitch });
    }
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
    if (y < top || x < this.gut) return null;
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
    if (this.live) { this.drawLive(now, this.live); return; }
    const { g, w, pal, session: s, opts } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (opts.keysOnly) { g.fillStyle = pal.ground; g.fillRect(0, 0, w, this.h); this.keys(now, s.sec); return; }
    const hit = this.hitY, pps = this.pps, sec = s.sec - (s.countInLeft > 0 ? s.countInLeft : 0), top = sec + hit / pps;
    this.lanes(hit);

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

    // Notes.
    const mine = (n: Note) => s.settings.mode === 'watch' ? n.hand !== null && (s.settings.hands === 'both' || n.hand === s.settings.hands) : s.isMine(n);
    const from = this.first(sec - this.longest - 0.05);
    if (!opts.blind) for (const pass of [0, 1, 2]) for (let i = from; i < this.start.length && this.start[i] < top; i++) {
      const n = this.song.notes[i];
      if ((n.hand === null ? 0 : isBlack(n.pitch) ? 2 : 1) !== pass || this.end[i] < sec - 0.02) continue;
      if (n.hand === null) continue;
      this.note(n, i, sec, hit, pps, mine(n), loop ? n.start >= loop.from && n.start < loop.to : true);
    }

    if (opts.anchors && !opts.blind) this.anchors(from, top, sec, hit, pps);
    if (this.gut) this.pedalLane(sec, hit, pps);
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
    this.outside(now, sec, hit);
    if (this.gut) this.pedalFoot(now, sec);
    if (this.chord) { g.font = '700 26px ' + FONT; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillStyle = pal.ink; g.fillText(this.chord, w - 16, this.zoomX > 1 ? 60 : 14); }
    if (s.countInLeft > 0) {
      const bar = s.bars.find(b => b.end > s.tick) ?? s.bars[0], beat = s.tempo.toSec(bar.start + bar.beat) - s.tempo.toSec(bar.start);
      const n = Math.ceil(s.countInLeft / beat - 0.001);
      g.font = '800 130px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = pal.ink; g.globalAlpha = 0.25 + 0.6 * ((s.countInLeft / beat) % 1 || 1); g.fillText(String(n), w / 2, hit * 0.45); g.globalAlpha = 1;
    }
  }

  private lanes(hit: number): void {
    const { g, w, h, pal } = this;
    g.fillStyle = pal.ground; g.fillRect(0, 0, w, h);
    // A soft column behind the black keys.
    g.fillStyle = pal.ground2;
    for (const [p, k] of this.keyX) if (isBlack(p)) g.fillRect(k.x, 0, k.w, hit);
    g.fillStyle = pal.line;
    for (const [p, k] of this.keyX) if (p % 12 === 0 || p % 12 === 5) g.fillRect(Math.round(k.x), 0, 1, hit);
  }

  /** Recording: every note grows out of its key while it is held, then rises. With the pedal down it leaves a faint trail for as long as it rings. */
  private drawLive(now: number, live: NonNullable<FallView['live']>): void {
    const { g, pal, gut } = this, hit = this.hitY, pps = this.pps, oldest = now - (hit / pps) * 1000 - 200, Y = (at: number) => hit - ((now - at) / 1000) * pps;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.lanes(hit);
    // When the pedal was down, from the newest back.
    const held: { from: number; to: number }[] = []; let to = Infinity;
    for (let i = live.feet.length - 1; i >= 0; i--) {
      const f = live.feet[i]; if (f.foot !== 64) continue;
      if (f.value >= 64) { const last = held[held.length - 1]; if (last && last.from === to) last.from = f.at; else held.push({ from: f.at, to }); }
      to = f.at; if (to < oldest && f.value < 64) break;
    }
    const seen: number[] = [];
    for (let i = live.notes.length - 1, quiet = 0; i >= 0 && quiet < 40; i--) { const n = live.notes[i], ring = held.find(p => n.end !== null && p.from <= n.end && p.to > n.end); if ((n.end ?? now) < oldest && !(ring && ring.to > oldest)) quiet++; else { quiet = 0; seen.push(i); } }
    for (const pass of [false, true]) for (const i of seen) {
      const n = live.notes[i], black = isBlack(n.pitch), k = this.keyX.get(n.pitch); if (black !== pass || !k || k.x > this.w || k.x + k.w < gut) continue;
      const pad = black ? 0.5 : Math.min(3, k.w * 0.09), x = k.x + pad, w = k.w - pad * 2, yt = Y(n.at), yb = Math.max(yt + 5, Y(n.end ?? now)), color = n.hand === 'L' ? (black ? pal.Lb : pal.L) : black ? pal.Rb : pal.R;
      const ring = n.end !== null && held.find(p => p.from <= n.end! && p.to > n.end!);
      if (ring) {
        // Struck again, the string starts anew.
        let end = Math.min(ring.to, now); for (let j = i + 1; j < live.notes.length && live.notes[j].at < end; j++) if (live.notes[j].pitch === n.pitch) { end = live.notes[j].at; break; }
        g.globalAlpha = 0.2; g.fillStyle = color; g.fillRect(x + w * 0.25, yb - 2, w * 0.5, Math.max(0, Math.min(hit, Y(end)) - yb + 2)); g.globalAlpha = 1;
      }
      this.pill(x, yt, w, Math.min(hit, yb) - yt, Math.min(7, w / 2, (yb - yt) / 2), color, n.end === null);
      if (this.opts.labels !== 'off') this.name(noteLabel(n.pitch, this.opts.labels), x + w / 2, yt, Math.min(yb, hit), w, pal.onNote, false, true);
    }
    // The pedal beside them.
    const pw = gut < 30 ? 12 : 18, px = Math.round((gut - pw) / 2);
    g.fillStyle = pal.ground2; g.fillRect(0, 0, gut, hit); g.fillStyle = pal.bar; g.fillRect(gut - 1, 0, 1, hit); g.fillStyle = pal.good;
    for (const p of held) { const a = Y(p.from), b = Math.min(hit, Y(Math.min(p.to, now))); if (b > 0) { g.beginPath(); g.roundRect(px + 1, a, pw - 2, Math.max(3, b - a), Math.min(5, Math.max(3, b - a) / 2)); g.fill(); } }
    this.keys(now, 0);
    this.pedalFoot(now, 0);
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
    const { g, pal, gut, h, keyH } = this, top = h - keyH, want = this.live ? !!this.foot?.down : !!this.session.pedalAt(sec), w = gut < 30 ? 16 : 22, ph = Math.min(keyH * 0.52, 76), x = (gut - w) / 2, y = top + (keyH - ph) / 2 - 8 + (want ? 5 : 0);
    g.fillStyle = pal.black; g.fillRect(0, top - 6, gut, keyH + 6); g.fillStyle = pal.felt; g.fillRect(0, top - 6, gut, 6);
    g.beginPath(); g.roundRect(x + w * 0.28, top, w * 0.44, y - top + 8, 0); g.fillStyle = 'rgba(255,255,255,.18)'; g.fill();
    g.beginPath(); g.roundRect(x, y, w, ph, [w * 0.3, w * 0.3, w * 0.5, w * 0.5]);
    g.fillStyle = want ? pal.good : 'rgba(255,255,255,.14)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = want ? pal.good : 'rgba(255,255,255,.4)';
    const f = this.live ? null : this.foot;
    if (f) {
      // A change of pedal takes a moment, so only a foot that stays wrong is shown as wrong.
      const near = this.session.pedals.some(p => Math.abs(p.from - sec) < 0.35 || Math.abs(p.to - sec) < 0.35), off = f.down !== !!want && !near && this.session.playing && now - f.at > 250;
      if (off) { g.strokeStyle = pal.wrong; g.lineWidth = 3; }
      g.stroke();
      if (f.down) { g.beginPath(); g.arc(gut / 2, y + ph - w * 0.52, w * 0.27, 0, 7); g.fillStyle = off ? pal.wrong : want ? pal.black : pal.white; g.fill(); }
    } else g.stroke();
    g.font = `600 ${gut < 30 ? 9 : 11}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = want ? pal.good : 'rgba(255,255,255,.6)'; g.fillText(this.live ? 'Pedal' : want ? 'Hold' : 'Up', gut / 2, h - 8);
  }

  private note(n: Note, i: number, sec: number, hit: number, pps: number, mine: boolean, inLoop: boolean): void {
    const k = this.keyX.get(n.pitch); if (!k || k.x > this.w || k.x + k.w < this.gut) return;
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
    // The name sits at the leading edge, which reaches the keys first. Fingers are shown on the keys.
    if (opts.labels !== 'off') {
      const key = opts.fifths(n.start);
      this.name(noteLabel(n.pitch, opts.labels, key.fifths, key.minor), x + w / 2, yt, Math.min(yb, hit), w, st === 'missed' ? pal.wrong : pal.onNote, st === 'missed', clip);
    }
    g.globalAlpha = 1;
  }

  private readonly wide = new Map<string, number>();
  /** Width of a name in units of its font size. */
  private em(t: string): number { let e = this.wide.get(t); if (e === undefined) { this.g.font = `600 20px ${FONT}`; this.wide.set(t, (e = this.g.measureText(t).width / 20)); } return e; }
  /** Every note gets its name: smaller on a narrow note, on two lines where that reads better, and above a note that is too short for it. */
  private name(t: string, cx: number, yt: number, yb: number, w: number, ink: string, hollow: boolean, sinking: boolean): void {
    const { g, pal } = this, room = yb - yt - 4, fit = (x: string) => (w - 1) / this.em(x);
    let lines = [t], fs = Math.min(14, fit(t));
    const cut = t.search(/[♯♭𝄪𝄫#\d]/u);
    if (cut > 0 && w - 1 < 9 * this.em('G' + t.slice(cut))) { const two = [t.slice(0, cut), t.slice(cut)], f = Math.min(12, fit(two[0]), fit(two[1])); if (f > fs + 1 && Math.max(7, f) * 1.95 <= room) { lines = two; fs = f; } }
    // Capitals are about three quarters of the font size high, so a short note takes more than its height suggests.
    if (lines.length === 1) fs = Math.min(fs, (yb - yt - 2.5) / 0.74);
    fs = Math.max(7, fs);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `600 ${fs}px ${FONT}`; g.fillStyle = ink;
    if (lines.length === 1 && fs * 0.74 + 2 <= yb - yt) { g.fillText(t, cx, yb - Math.min(4, (yb - yt - fs * 0.74) / 2)); return; }
    if (lines.length === 2) { lines.forEach((l, i) => g.fillText(l, cx, yb - 4 - (lines.length - 1 - i) * fs * 0.95)); return; }
    if (sinking) return; // almost gone, and its name was there on the way down
    // Beside other notes, so with an edge that keeps it readable on any colour.
    const a = g.globalAlpha; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = pal.ground; g.strokeText(t, cx, yt - 2); g.fillStyle = hollow ? ink : pal.ink; g.fillText(t, cx, yt - 2); g.globalAlpha = a;
  }

  /** Fingers to show on the keys: those of notes that sound now, and of the next few moments, the nearest one strongest. */
  private fingers(sec: number): Map<number, { note: Note; alpha: number }[]> {
    const out = new Map<number, { note: Note; alpha: number }[]>(), { opts, session: s, song } = this;
    if (opts.fingers === 'off' || opts.blind || opts.keysOnly) return out;
    const reach = sec + Math.max(0.3, s.pace), owed = new Set(s.settings.mode === 'watch' ? [] : s.expected().map(n => n.id)), mine = (n: Note) => s.settings.mode === 'watch' ? n.hand !== null && (s.settings.hands === 'both' || n.hand === s.settings.hands) : s.isMine(n);
    const loop = s.settings.loop, end = loop ? loop.to : Infinity;
    let moment = -1, at = -1;
    for (let i = this.first(sec - this.longest - 0.05); i < this.start.length; i++) {
      const n = song.notes[i], t = this.start[i];
      const next = owed.has(n.id) || t > sec + 0.02;
      if (next && t > reach && !owed.has(n.id) || n.start >= end) break;
      if (!mine(n) || !n.finger || (opts.fingers !== 'auto' && n.fingerSource === 'auto')) continue;
      if (!next && this.end[i] - 0.03 <= sec) continue;
      if (next && t - at > 0.035) { moment++; at = t; if (moment > 3) break; }
      const alpha = !next || moment === 0 ? 1 : 0.5, here = out.get(n.pitch);
      // One key, one moment: the nearest. Both hands on it at once: both. Struck again right after: the new finger.
      if (!here) out.set(n.pitch, [{ note: n, alpha }]);
      else if (here[0].note.start === n.start) { if (here.length < 2 && here[0].note.hand !== n.hand) here.push({ note: n, alpha }); }
      else if (next && moment === 0 && t - sec < 0.3 * s.pace && !owed.has(here[0].note.id)) out.set(n.pitch, [{ note: n, alpha }]);
    }
    return out;
  }
  private badges(sec: number): void {
    const { g, pal, h, keyH, opts } = this, top = h - keyH;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [p, list] of this.fingers(sec)) {
      const k = this.keyX.get(p); if (!k || !this.inView(p)) continue;
      const black = isBlack(p), named = opts.keyLabels && !black && (k.w >= 20 || p % 12 === 0), cx = k.x + k.w / 2;
      const bottom = black ? top + keyH * 0.62 - 6 : h - (named ? 24 : 8), r = Math.max(6, Math.min(13, k.w * (black ? 0.68 : 0.44), black ? 12 : (bottom - top - keyH * 0.62) / 2 + 2));
      list.forEach(({ note: n, alpha }, i) => {
        const cy = bottom - r - i * (r * 2 + 2), hand = n.hand === 'R' ? pal.R : pal.L;
        g.globalAlpha = alpha;
        if (k.w >= 11) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = pal.white; g.fill(); g.lineWidth = Math.max(1.5, r * 0.18); g.strokeStyle = hand; g.stroke(); }
        const fs = Math.max(9, r * 1.4); g.font = `800 ${fs}px ${FONT}`;
        if (k.w < 11) { g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = pal.white; g.strokeText(String(n.finger), cx, cy); }
        g.fillStyle = pal.keyInk; g.fillText(String(n.finger), cx, cy + fs * 0.05);
      });
    }
    g.globalAlpha = 1;
  }

  private keys(now: number, sec: number): void {
    const { g, pal, w, h, keyH, opts, session: s } = this;
    const top = h - keyH;
    g.drawImage(this.restBoard(), 0, top - 6, w, keyH + 6);
    // What to press next, shown on the keys.
    const next = new Map<number, Note>();
    if (s.settings.mode !== 'watch' && !opts.blind && !opts.keysOnly) {
      const list = s.expected();
      const soon = list.length && (s.waiting || s.tempo.toSec(list[0].start) - sec < 0.9);
      if (soon) for (const n of list) next.set(n.pitch, n);
    }
    const lit = new Set<number>();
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
      }
      if (opts.keyLabels && !pass && (k.w >= 20 || p % 12 === 0)) {
        g.font = `600 ${Math.min(13, k.w * 0.42 + 2)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.fillStyle = c ? pal.onNote : pal.keyInk; g.globalAlpha = c ? 1 : 0.62;
        g.fillText(p % 12 === 0 ? noteLabel(p, 'octaves', 0) : noteLabel(p, opts.labels === 'solfege' ? 'solfege' : 'letters', 0), k.x + k.w / 2, h - 8); g.globalAlpha = 1;
      }
    }
    this.badges(sec);
    this.marks();
  }
  /** A gold tie between the hands wherever they come down together. */
  private anchors(from: number, top: number, sec: number, hit: number, pps: number): void {
    const { g, pal, song } = this, near = song.ppq / 16; g.save(); g.strokeStyle = g.fillStyle = pal.good; g.lineWidth = 3; g.lineCap = 'round';
    for (let i = from; i < this.start.length && this.start[i] < top;) {
      let j = i; while (j + 1 < this.start.length && song.notes[j + 1].start - song.notes[i].start <= near) j++;
      const at = song.notes.slice(i, j + 1).filter(n => n.hand), l = at.filter(n => n.hand === 'L').map(n => this.keyX.get(n.pitch)), r = at.filter(n => n.hand === 'R').map(n => this.keyX.get(n.pitch)), y = hit - (this.start[i] - sec) * pps;
      if (l.length && r.length && y <= hit + 1 && y > 0) { const xs = [...l, ...r].filter(k => !!k).map(k => k!.x + k!.w / 2); if (xs.length > 1) { g.globalAlpha = 0.9; g.beginPath(); g.moveTo(Math.min(...xs), y - 2); g.lineTo(Math.max(...xs), y - 2); g.stroke(); for (const x of xs) { g.beginPath(); g.arc(x, y - 2, 5, 0, 7); g.fill(); } } }
      i = j + 1;
    }
    g.restore();
  }
  private marks(): void {
    const { g, pal, h, keyH } = this, top = h - keyH;
    for (const [p, text] of this.hints) {
      const k = this.keyX.get(p); if (!k) continue; const black = isBlack(p), r = Math.max(8, Math.min(17, k.w * (black ? 0.62 : 0.4))), cx = k.x + k.w / 2, cy = black ? top + keyH * 0.62 - r - 7 : h - r - 26;
      if (this.held.has(p)) continue;
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = pal.good; g.fill();
      if (text) { g.font = `800 ${Math.round(r * 1.25)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#21141a'; g.fillText(text, cx, cy + r * 0.07); }
    }
  }
}

export const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
export type { Bar };
