/** Sheet music view. The engine decides what to write; VexFlow engraves it, one line at a time as it comes into view. */
import { Accidental, BarlineType, Beam, Dot, Formatter, Fraction, Renderer, Stave, StaveConnector, StaveNote, StaveTie, Tuplet, Voice, VoiceMode, VexFlow } from 'vexflow/bravura';
import { buildScore, pedalSpans } from '../../engine/src/index.ts';
import type { Note, PracticeSession, Score, ScoreBar, ScoreItem, ScorePitch, Song } from '../../engine/src/index.ts';

const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const TOP = 34, GAP = 96, PLAIN = 252, WITH_PEDAL = 288;

interface Line { from: number; to: number; el: HTMLElement; drawn: boolean; widths: number[]; xs: { tick: number; x: number }[]; notes: Map<number, SVGElement[]> }

export class SheetView {
  readonly el: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly head: HTMLElement;
  private song!: Song;
  private session!: PracticeSession;
  private score!: Score;
  private lines: Line[] = [];
  private width = 0;
  private curLine = -1;
  private lit: SVGElement[] = [];
  scale = 1;
  fingers: 'off' | 'file' | 'auto' = 'auto';
  /** Write pedal marks under the lower staff. */
  pedal = false;
  private spans: { from: number; to: number; change: boolean }[] = [];
  private sys = PLAIN;
  ink = '#222';
  private readonly marks = new Map<number, string>();
  onBar: (bar: number) => void = () => {};
  private userScroll = 0;

  constructor() {
    this.head = document.createElement('div'); this.head.className = 'playhead';
    this.inner = document.createElement('div'); this.inner.className = 'pages';
    this.el = document.createElement('div'); this.el.className = 'sheet';
    this.el.append(this.inner);
    this.el.addEventListener('scroll', () => this.fill(), { passive: true });
    for (const e of ['touchmove', 'wheel']) this.el.addEventListener(e, () => { this.userScroll = performance.now(); }, { passive: true });
    this.inner.addEventListener('click', e => {
      const box = (e.target as Element).closest<HTMLElement>('.system'); if (!box) return;
      const line = this.lines[Number(box.dataset.i)], x = (e.clientX - box.getBoundingClientRect().left) / this.scale;
      let acc = 0; for (let b = line.from; b < line.to; b++) { acc += line.widths[b - line.from]; if (x < acc + 6) { this.onBar(b); return; } }
      this.onBar(line.to - 1);
    });
  }

  setSong(song: Song, session: PracticeSession): void { this.song = song; this.session = session; this.score = buildScore(song); this.marks.clear(); this.width = 0; this.layout(); }

  /** Call when the size, theme, fingers or notes change. */
  layout(force = false): void {
    const w = this.el.clientWidth - 24;
    if (!this.song || w < 120 || (!force && w === this.width)) return;
    this.width = w;
    this.spans = this.pedal ? pedalSpans(this.song) : []; this.sys = this.spans.length ? WITH_PEDAL : PLAIN;
    const usable = w / this.scale;
    const need = this.score.bars.map(b => this.estimate(b));
    this.lines = []; this.inner.replaceChildren(this.head); this.curLine = -1; this.lit = [];
    for (let i = 0; i < need.length;) {
      let j = i, sum = 62 + Math.abs(this.score.bars[i].fifths) * 10 + (i === 0 ? 24 : 0);
      const lead = sum;
      while (j < need.length && (j === i || (sum + need[j] <= usable && j - i < 8))) sum += need[j++];
      const last = j >= need.length, stretch = last && sum < usable * 0.7 ? 1.15 : (usable - lead) / (sum - lead);
      const widths = need.slice(i, j).map((n, k) => n * stretch + (k === 0 ? lead : 0));
      const el = document.createElement('div'); el.className = 'system'; el.dataset.i = String(this.lines.length); el.style.height = `${this.sys * this.scale}px`;
      this.inner.append(el);
      this.lines.push({ from: i, to: j, el, drawn: false, widths, xs: [], notes: new Map() });
      i = j;
    }
    this.fill();
  }

  private estimate(b: ScoreBar): number {
    const ticks = new Set<number>(); let acc = 0;
    for (const v of [...b.right.voices, ...b.left.voices]) for (const i of v) { ticks.add(Math.round(i.start)); if (i.pitches.some(p => p.alter !== 0)) acc += 0.35; }
    return Math.max(96, 34 + ticks.size * 25 + acc * 9);
  }

  private fill(): void {
    const top = this.el.scrollTop - 200, bottom = this.el.scrollTop + this.el.clientHeight + 300, hh = this.sys * this.scale;
    this.lines.forEach((l, i) => { if (!l.drawn && (i + 1) * hh > top && i * hh < bottom) this.drawLine(l); });
  }

  private drawLine(l: Line): void {
    l.drawn = true;
    l.el.replaceChildren(); l.xs = []; l.notes.clear();
    const holder = document.createElement('div'); l.el.append(holder);
    const r = new Renderer(holder, Renderer.Backends.SVG);
    const total = l.widths.reduce((a, b) => a + b, 0) + 14;
    r.resize(total * this.scale, this.sys * this.scale);
    const ctx = r.getContext(); ctx.scale(this.scale, this.scale);
    ctx.setFillStyle(this.ink); ctx.setStrokeStyle(this.ink);
    let x = 4, lowest = TOP + GAP + 78;
    const open = new Map<number, { note: StaveNote; i: number }>();
    const byId = new Map(this.song.notes.map(n => [n.id, n]));
    for (let b = l.from; b < l.to; b++) {
      const sb = this.score.bars[b], prev = this.score.bars[b - 1], w = l.widths[b - l.from], first = b === l.from;
      const staves = (['right', 'left'] as const).map((side, si) => {
        const st = new Stave(x, TOP + si * GAP - 10, w);
        const s = sb[side];
        if (first) st.addClef(s.clef); else if (prev[side].clef !== s.clef) st.addClef(s.clef, 'small');
        if (first || prev.fifths !== sb.fifths) if (sb.fifths || (prev && prev.fifths !== sb.fifths)) st.addKeySignature(KEYS[sb.fifths + 7], !first && prev && !sb.fifths ? KEYS[prev.fifths + 7] : undefined);
        if (sb.meter) st.addTimeSignature(`${sb.meter.num}/${sb.meter.den}`);
        if (b === this.score.bars.length - 1) st.setEndBarType(BarlineType.END);
        st.setStyle({ strokeStyle: this.ink, fillStyle: this.ink });
        st.setContext(ctx).draw();
        return st;
      });
      if (first) {
        for (const t of ['brace', 'singleLeft'] as const) new StaveConnector(staves[0], staves[1]).setType(t).setContext(ctx).draw();
      }
      new StaveConnector(staves[0], staves[1]).setType(b === this.score.bars.length - 1 ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();
      ctx.save(); ctx.setFont('system-ui', 10, 'normal'); ctx.setFillStyle(this.ink + '99'); ctx.fillText(String(b + 1), x + (first ? 1 : -3), TOP + 6); ctx.restore();

      const built = (['right', 'left'] as const).flatMap((side, si) => sb[side].voices.map((v, vi, all) => this.voice(v, sb, sb[side].clef, si, vi, all.length)));
      const startX = Math.max(...staves.map(s => s.getNoteStartX()));
      staves.forEach(s => s.setNoteStartX(startX));
      const fm = new Formatter();
      for (const side of [0, 1]) { const vs = built.filter(v => v.staff === side).map(v => v.voice); Accidental.applyAccidentals(vs, KEYS[sb.fifths + 7]); fm.joinVoices(vs); }
      try { fm.format(built.map(v => v.voice), Math.max(30, x + w - startX - 16)); } catch { x += w; continue; }
      const xs = new Map<number, number>();
      for (const v of built) {
        // Beams must exist before the notes are drawn, or each note draws its own flag.
        const beat = sb.bar.beat / this.score.ppq;
        const unit = beat >= 1.5 ? new Fraction(3, 8) : sb.bar.den === 2 ? new Fraction(1, 2) : new Fraction(1, 4);
        let beams: Beam[] = [];
        try { beams = Beam.generateBeams(v.notes.filter(n => !n.isRest() || true), { groups: [unit], stemDirection: v.stem || undefined, maintainStemDirections: false, beamRests: false }); } catch { /* odd rhythm: flags instead */ }
        v.voice.draw(ctx, staves[v.staff]);
        beams.forEach(bm => { bm.setStyle({ fillStyle: this.ink, strokeStyle: this.ink }); bm.setContext(ctx).draw(); });
        v.tuplets.forEach(t => t.setContext(ctx).draw());
        if (this.fingers !== 'off') { ctx.save(); ctx.setFont('system-ui', 10.5, 'bold'); ctx.setFillStyle(this.ink); v.items.forEach((it, k) => { if (it.pitches.length) lowest = Math.max(lowest, this.drawFingers(ctx, v.notes[k], it.pitches, v.stem ? v.stem > 0 : v.staff === 0, staves[v.staff], byId)); }); ctx.restore(); }
        v.items.forEach((it, k) => {
          const n = v.notes[k];
          if (v.staff && it.pitches.length) lowest = Math.max(lowest, ...n.getYs().map(q => q + 8), n.hasStem() ? n.getStemExtents().topY : 0, n.hasStem() ? n.getStemExtents().baseY : 0);
          const nx = n.getAbsoluteX() + 5, t = Math.round(it.start);
          if (it.pitches.length || !xs.has(t)) xs.set(t, nx);
          it.pitches.forEach((p, pi) => {
            const el = n.noteHeads[pi]?.getSVGElement?.() as SVGElement | undefined;
            if (el) { el.classList.add('nh'); const list = l.notes.get(p.id) ?? []; list.push(el); l.notes.set(p.id, list); const m = this.marks.get(p.id); if (m) el.classList.add(m); }
            if (p.tieIn) {
              const o = open.get(p.id);
              new StaveTie({ firstNote: o?.note, lastNote: n, firstIndexes: [o?.i ?? pi], lastIndexes: [pi] } as ConstructorParameters<typeof StaveTie>[0]).setContext(ctx).draw();
            }
            if (p.tieOut) open.set(p.id, { note: n, i: pi }); else open.delete(p.id);
          });
        });
      }
      for (const [tick, px] of [...xs].sort((a, c) => a[0] - c[0])) if (!l.xs.length || (tick > l.xs[l.xs.length - 1].tick && px >= l.xs[l.xs.length - 1].x)) l.xs.push({ tick, x: px });
      x += w;
    }
    for (const o of open.values()) new StaveTie({ firstNote: o.note, lastNote: undefined, firstIndexes: [o.i], lastIndexes: [o.i] } as unknown as ConstructorParameters<typeof StaveTie>[0]).setContext(ctx).draw();
    l.xs.push({ tick: this.score.bars[l.to - 1].bar.end, x: x - 4 });
    if (this.spans.length) this.drawPedal(ctx, l, Math.min(this.sys - 12, lowest + 22));
    this.shade(l);
  }

  /** Where a moment stands on its line. */
  private xAt(l: Line, t: number): number {
    const xs = l.xs; let k = 0; while (k + 1 < xs.length && xs[k + 1].tick <= t) k++;
    const p = xs[k], q = xs[k + 1] ?? p;
    return p.x + (q.x - p.x) * (q.tick > p.tick ? Math.max(0, Math.min(1, (t - p.tick) / (q.tick - p.tick))) : 0);
  }

  /** Pedal marks: Ped, a line while it is held, a peak where it changes, a hook where it lifts. Suggested ones stand in brackets with a dashed line. */
  private drawPedal(ctx: ReturnType<Renderer['getContext']>, l: Line, y: number): void {
    const from = this.score.bars[l.from].bar.start, to = this.score.bars[l.to - 1].bar.end, auto = this.song.pedalSource === 'auto';
    const at = (t: number) => this.xAt(l, t) - 5;
    ctx.save(); ctx.setFillStyle(this.ink); ctx.setStrokeStyle(this.ink); ctx.setLineWidth(1.3);
    this.spans.forEach((s, i) => {
      if (s.to <= from || s.from >= to) return;
      const next = this.spans[i + 1], joins = !!next?.change;
      let x = s.from < from ? l.xs[0].x - 8 : at(s.from);
      if (s.from >= from) {
        if (s.change) x = at(this.spans[i - 1].to) + 5;
        else {
          let w = 25; ctx.setFont('Bravura', 23, 'normal');
          if (auto) { ctx.save(); ctx.setFont('Georgia, serif', 17, 'normal'); ctx.fillText('(', x - 5, y + 1); ctx.fillText(')', x + 25, y + 1); ctx.restore(); w = 33; }
          ctx.fillText('\uE650', x, y); x += w;
        }
      }
      const end = s.to >= to - 1 && !(joins && next.from < to) ? l.xs[l.xs.length - 1].x : at(s.to) - (joins ? 5 : 2);
      const lift = s.to <= to + 1;
      if (auto) ctx.setLineDash([5, 3]);
      if (end > x) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(end, y); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.beginPath();
      if (joins && s.to < to - 1) { ctx.moveTo(end, y); ctx.lineTo(end + 5, y - 9); ctx.lineTo(end + 10, y); }
      else if (lift) { ctx.moveTo(Math.max(x, end), y); ctx.lineTo(Math.max(x, end), y - 8); }
      ctx.stroke();
    });
    ctx.restore();
  }

  private voice(items: ScoreItem[], sb: ScoreBar, clef: 'treble' | 'bass', staff: number, vi: number, count: number) {
    const stem = count > 1 ? (vi === 0 ? 1 : -1) : 0;
    const notes = items.map(it => {
      const rest = !it.pitches.length, whole = rest && it.value === 'w' && items.length === 1;
      const keys = rest ? [clef === 'treble' ? (count > 1 ? (vi ? 'e/4' : 'f/5') : 'b/4') : count > 1 ? (vi ? 'g/2' : 'a/3') : 'd/3']
        : it.pitches.map(p => `${p.step.toLowerCase()}${p.alter > 0 ? '#'.repeat(p.alter) : 'b'.repeat(-p.alter)}/${p.octave}`);
      const n = new StaveNote({ keys, duration: it.value + (rest ? 'r' : ''), dots: it.dots, clef, autoStem: !stem, ...(stem ? { stemDirection: stem } : {}), alignCenter: whole } as ConstructorParameters<typeof StaveNote>[0]);
      for (let d = 0; d < it.dots; d++) Dot.buildAndAttach([n], { all: true });
      n.setStyle({ fillStyle: rest && count > 1 ? this.ink + '88' : this.ink, strokeStyle: this.ink });
      return n;
    });
    const voice = new Voice({ numBeats: sb.bar.num, beatValue: sb.bar.den }).setMode(VoiceMode.SOFT);
    const tuplets: Tuplet[] = [];
    for (let i = 0; i < items.length;) {
      const t = items[i].tuplet; if (!t) { i++; continue; }
      let j = i; while (j < items.length && items[j].tuplet === t) j++;
      const small = items.slice(i, j).some(x => x.value === '16' || x.value === '32');
      const tp = new Tuplet(notes.slice(i, j), small && j - i > 3 ? { numNotes: 6, notesOccupied: 4, bracketed: false } : { numNotes: 3, notesOccupied: 2, bracketed: items.slice(i, j).some(x => x.value === 'q') });
      tp.setStyle({ fillStyle: this.ink, strokeStyle: this.ink });
      tuplets.push(tp);
      i = j;
    }
    voice.addTickables(notes);
    return { voice, notes, items, tuplets, staff, stem };
  }

  /** Finger numbers go on last, clear of stems and beams: above the right hand, below the left. */
  private drawFingers(ctx: ReturnType<Renderer['getContext']>, n: StaveNote, ps: ScorePitch[], above: boolean, stave: Stave, by: Map<number, Note>): number {
    const list = ps.filter(p => !p.tieIn).map(p => by.get(p.id)).filter(x => x && x.finger && (this.fingers === 'auto' || x.fingerSource !== 'auto')) as Note[];
    if (!list.length) return 0;
    const ys = n.getYs(), st = n.hasStem() ? n.getStemExtents() : null;
    const tips = [...ys, ...(st ? [st.topY, st.baseY] : [])];
    let y = above ? Math.min(...tips, stave.getYForLine(0) + 4) - 7 : Math.max(...tips, stave.getYForLine(4) - 4) + 15;
    for (const x of above ? list : list.reverse()) { ctx.fillText(String(x.finger), n.getAbsoluteX() + 2.5, y); y += above ? -11 : 11; }
    return above ? 0 : y - 11;
  }

  /** The song's note nearest to a tap, if one is close. */
  noteAt(x: number, y: number): number | undefined {
    let best: number | undefined, far = 26;
    for (const l of this.lines) for (const [id, els] of l.notes) for (const e of els) { const r = e.getBoundingClientRect(), d = Math.hypot((r.left + r.right) / 2 - x, (r.top + r.bottom) / 2 - y); if (d < far) { far = d; best = id; } }
    return best;
  }

  mark(id: number, cls: string): void {
    this.marks.set(id, cls);
    for (const l of this.lines) for (const el of l.notes.get(id) ?? []) { el.classList.remove('hit', 'late', 'early', 'missed'); el.classList.add(cls); }
  }
  clearMarks(): void { this.marks.clear(); for (const el of this.inner.querySelectorAll('.nh')) el.classList.remove('hit', 'late', 'early', 'missed'); }

  private shade(l: Line): void {
    l.el.querySelectorAll('.loopshade').forEach(e => e.remove());
    const loop = this.session.settings.loop; if (!loop) return;
    // Whole bars go from bar line to bar line, an end inside a bar stops right before its note.
    let x = 4, a = -1, z = -1;
    for (let b = l.from; b < l.to; b++) {
      const w = l.widths[b - l.from], bar = this.score.bars[b].bar;
      if (loop.from < bar.end - 1 && loop.to > bar.start + 1) {
        if (a < 0) a = loop.from > bar.start + 1 ? this.xAt(l, loop.from) - 9 : x;
        z = loop.to < bar.end - 1 ? this.xAt(l, loop.to) - 9 : x + w;
      }
      x += w;
    }
    if (a < 0) return;
    const d = document.createElement('div'); d.className = 'loopshade'; d.style.cssText = `left:${a * this.scale}px;width:${(z - a) * this.scale}px;height:${(TOP + GAP + 66) * this.scale}px`;
    l.el.prepend(d);
  }
  refreshLoop(): void { for (const l of this.lines) if (l.drawn) this.shade(l); }

  /** Moves the playhead and keeps its line in view. */
  update(tick: number, follow: boolean): void {
    if (!this.lines.length) return;
    let i = Math.max(0, this.curLine);
    const end = (l: Line) => this.score.bars[l.to - 1].bar.end, start = (l: Line) => this.score.bars[l.from].bar.start;
    if (!(tick >= start(this.lines[i]) && tick < end(this.lines[i]))) { i = this.lines.findIndex(l => tick < end(l)); if (i < 0) i = this.lines.length - 1; }
    const l = this.lines[i], hh = this.sys * this.scale;
    if (!l.drawn) this.drawLine(l);
    if (i !== this.curLine) {
      this.curLine = i;
      if (performance.now() - this.userScroll > 2500 || follow) this.el.scrollTo({ top: Math.max(0, i * hh - (this.el.clientHeight > hh * 1.7 ? hh * 0.3 : Math.max(0, (hh - this.el.clientHeight) / 2))), behavior: follow ? 'smooth' : 'auto' });
      this.fill();
    }
    const xs = l.xs; let k = 0; while (k + 1 < xs.length && xs[k + 1].tick <= tick) k++;
    const p = xs[k], q = xs[k + 1] ?? p, u = q.tick > p.tick ? Math.max(0, Math.min(1, (tick - p.tick) / (q.tick - p.tick))) : 0;
    const x = (p.x + (q.x - p.x) * u) * this.scale;
    this.head.style.transform = `translate(${x}px, ${i * hh}px)`; this.head.style.height = `${(TOP + GAP + 70) * this.scale}px`;
  }
  /** Colours the notes sounding or wanted now. */
  light(ids: Iterable<number>): void {
    for (const el of this.lit) el.classList.remove('now');
    this.lit = [];
    const l = this.lines[this.curLine]; if (!l) return;
    for (const id of ids) for (const el of l.notes.get(id) ?? []) { el.classList.add('now'); this.lit.push(el); }
  }
}
void VexFlow;
