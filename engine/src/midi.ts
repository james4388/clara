/**
 * Standard MIDI file reader and writer.
 *
 * Fingering inside a MIDI file is read in two forms:
 *  - Yamaha XF "fingering number" events: FF 7F 06 43 7B 05 cc nn ff
 *  - plain text or lyric events that hold only finger digits ("3", "1-3-5") at a note's tick
 * It is always written in the XF form, with the hand bit set.
 */
import { decideHands } from './hands.ts';
import { byTime } from './types.ts';
import { hasHalfPedal } from './pedal.ts';
import type { FootEvent, KeyEvent, MarkerEvent, MeterEvent, Note, Part, PedalEvent, Song, TempoEvent } from './types.ts';

interface RawNote { track: number; channel: number; pitch: number; vel: number; start: number; dur: number }
interface RawFinger { tick: number; channel: number; pitch: number; finger: number; left: boolean }
interface RawText { tick: number; track: number; kind: number; text: string }

class Reader {
  pos: number;
  readonly b: Uint8Array;
  readonly end: number;
  constructor(b: Uint8Array, pos = 0, end = b.length) { this.b = b; this.pos = pos; this.end = Math.min(end, b.length); }
  get done() { return this.pos >= this.end; }
  u8() { return this.pos < this.end ? this.b[this.pos++] : 0; }
  u16() { return (this.u8() << 8) | this.u8(); }
  u32() { return this.u16() * 65536 + this.u16(); }
  varint() {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const c = this.u8();
      v = v * 128 + (c & 0x7f);
      if (!(c & 0x80)) break;
    }
    return v;
  }
  bytes(n: number) {
    const s = this.b.subarray(this.pos, Math.min(this.pos + n, this.end));
    this.pos += n;
    return s;
  }
}

function decodeText(b: Uint8Array): string {
  let s: string;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('latin1').decode(b); }
  return s.replace(/\0/g, '').trim();
}

function findHeader(b: Uint8Array): number {
  // Usually at 0. RIFF (.rmi) files wrap it, and some files carry junk in front.
  for (let i = 0; i + 14 <= b.length && i < 4096; i++) {
    if (b[i] === 0x4d && b[i + 1] === 0x54 && b[i + 2] === 0x68 && b[i + 3] === 0x64) return i;
  }
  return -1;
}

export interface ReadOptions { title?: string }

export function readMidi(data: Uint8Array | ArrayBuffer, opts: ReadOptions = {}): Song {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  const at = findHeader(b);
  if (at < 0) throw new Error('This is not a MIDI file.');
  const head = new Reader(b, at + 4);
  const headLen = head.u32();
  const format = head.u16();
  head.u16();
  const division = head.u16();
  let ppq = division;
  let smpte = 0;
  if (division & 0x8000) {
    // Time-code files have no beats: treat a quarter as half a second.
    const fps = 256 - (division >> 8);
    smpte = (fps === 29 ? 29.97 : fps) * (division & 0xff);
    ppq = Math.max(1, Math.round(smpte / 2));
  }
  if (!ppq) ppq = 480;

  const raw: RawNote[] = [];
  const fingers: RawFinger[] = [];
  const texts: RawText[] = [];
  const names = new Map<number, string>();
  const programs = new Map<number, number>();
  const tempos: TempoEvent[] = [];
  const meters: MeterEvent[] = [];
  const keys: KeyEvent[] = [];
  const markers: MarkerEvent[] = [];
  const feetRaw: { tick: number; foot: number; value: number; key: number }[] = [];
  const guide = { r: 0, l: 0 };
  let copyrightName = '';

  let pos = at + 8 + headLen;
  let track = 0;
  let offset = 0;
  while (pos + 8 <= b.length) {
    const h = new Reader(b, pos);
    const id = String.fromCharCode(h.u8(), h.u8(), h.u8(), h.u8());
    const len = h.u32();
    const start = pos + 8;
    pos = start + len;
    if (id !== 'MTrk') { if (!/^[A-Za-z ]{4}$/.test(id)) break; continue; }
    const r = new Reader(b, start, start + len);
    let tick = format === 2 ? offset : 0;
    let status = 0;
    const open = new Map<number, RawNote[]>();
    const close = (ch: number, p: number) => {
      const n = open.get(ch * 128 + p)?.shift();
      if (n) n.dur = tick - n.start;
    };
    while (!r.done) {
      tick += r.varint();
      let c = r.u8();
      if (c < 0x80) { if (!status) continue; r.pos--; c = status; }
      if (c < 0xf0) {
        status = c;
        const ch = c & 15;
        const kind = c >> 4;
        const a = r.u8() & 0x7f;
        const v = kind === 12 || kind === 13 ? 0 : r.u8() & 0x7f;
        if (kind === 9 && v > 0) {
          const n: RawNote = { track, channel: ch, pitch: a, vel: v, start: tick, dur: -1 };
          const k = ch * 128 + a;
          const q = open.get(k);
          // Same key struck again before its release: end the earlier one here.
          if (q?.length) { const p = q.pop()!; p.dur = tick - p.start; }
          open.set(k, [n]);
          raw.push(n);
        } else if (kind === 8 || kind === 9) close(ch, a);
        else if (kind === 11 && (a === 64 || a === 66 || a === 67)) feetRaw.push({ tick, foot: a, value: v, key: track * 16 + ch });
        else if (kind === 12 && !programs.has(track * 16 + ch)) programs.set(track * 16 + ch, a);
      } else if (c === 0xff) {
        const type = r.u8();
        const n = r.varint();
        const d = r.bytes(n);
        status = 0;
        if (type === 0x2f) break;
        if (type === 0x51 && n >= 3) {
          const us = (d[0] << 16) | (d[1] << 8) | d[2];
          if (us > 0 && !smpte) tempos.push({ tick, bpm: 60000000 / us });
        } else if (type === 0x58 && n >= 2 && d[0] > 0) meters.push({ tick, num: d[0], den: 2 ** Math.min(d[1], 6) });
        else if (type === 0x59 && n >= 2) {
          const f = (d[0] << 24) >> 24;
          if (f >= -7 && f <= 7) keys.push({ tick, fifths: f, minor: d[1] === 1 });
        } else if (type === 0x7f && n >= 6 && d[0] === 0x43 && d[1] === 0x7b && d[2] === 0x05 && !(d[3] & 0xc0)) {
          const f = d[5] & 7;
          if (f >= 1 && f <= 5) fingers.push({ tick, channel: d[3] & 0x1f, pitch: d[4], finger: f, left: !!(d[5] & 8) });
        } else if (type === 0x7f && n >= 5 && d[0] === 0x43 && d[1] === 0x7b && d[2] === 0x0c) { guide.r = d[3]; guide.l = d[4]; }
        else if (type >= 1 && type <= 7) {
          const t = decodeText(d);
          if (!t) continue;
          if (type === 3) { if (!names.has(track)) names.set(track, t); }
          else if (type === 6) markers.push({ tick, text: t });
          else if (type === 2) copyrightName ||= t;
          if (type !== 3) texts.push({ tick, track, kind: type, text: t });
        }
      } else if (c === 0xf0 || c === 0xf7) { r.bytes(r.varint()); status = 0; }
      else status = 0;
    }
    for (const q of open.values()) for (const n of q) n.dur = Math.max(1, tick - n.start);
    offset = Math.max(offset, tick);
    track++;
  }

  // Parts: one per (track, channel) that has notes.
  const partOf = new Map<number, Part>();
  const parts: Part[] = [];
  raw.sort((x, y) => x.start - y.start || x.pitch - y.pitch);
  for (const n of raw) {
    const k = n.track * 16 + n.channel;
    let p = partOf.get(k);
    if (!p) {
      p = { index: 0, track: n.track, channel: n.channel, name: names.get(n.track) ?? '', program: programs.get(k) ?? [...programs].find(([q]) => q % 16 === n.channel)?.[1] ?? 0,
        drums: n.channel === 9, noteCount: 0, meanPitch: 0, role: 'backing' };
      partOf.set(k, p);
      parts.push(p);
    }
    p.noteCount++;
    p.meanPitch += n.pitch;
  }
  parts.sort((x, y) => x.track - y.track || x.channel - y.channel);
  parts.forEach((p, i) => { p.index = i; p.meanPitch /= p.noteCount; });

  const notes: Note[] = raw.map((n, i) => ({
    id: i + 1, pitch: n.pitch, start: n.start, dur: Math.max(1, n.dur), vel: n.vel,
    hand: null, finger: 0, fingerSource: 'none', part: partOf.get(n.track * 16 + n.channel)!.index,
  }));

  const feet: FootEvent[] = feetRaw.map(p => ({ tick: p.tick, foot: p.foot, value: p.value, part: partOf.get(p.key)?.index ?? 0 })).sort((x, y) => x.tick - y.tick);
  const pedals: PedalEvent[] = feet.filter(f => f.foot === 64).map(p => ({ tick: p.tick, down: p.value >= 64, part: p.part }));
  const endTick = notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
  const uniq = <T extends { tick: number }>(l: T[]) => {
    const m = new Map<number, T>();
    for (const e of l) m.set(e.tick, e);
    return [...m.values()].sort((x, y) => x.tick - y.tick);
  };
  const generic = /^(untitled|track ?\d*|piano|grand piano|acoustic.*|right.*|left.*|rh|lh|tempo.*|conductor.*|control.*|midi.*)$/i;
  const named = names.get(0);
  const song: Song = {
    title: opts.title || (named && !generic.test(named) ? named : '') || 'Untitled',
    composer: '', ppq, notes, parts,
    tempos: tempos.length ? uniq(tempos) : [{ tick: 0, bpm: 120 }],
    meters: meters.length ? uniq(meters) : [{ tick: 0, num: 4, den: 4 }],
    keys: uniq(keys), pedals, markers, endTick, handSource: 'auto',
  };
  notes.sort(byTime);

  // XF fingering, which can also carry the hand.
  const byKey = new Map<string, { n: Note; ch: number }[]>();
  for (const n of notes) {
    const ch = parts[n.part].channel;
    const k = ch + ':' + n.pitch;
    (byKey.get(k) ?? byKey.set(k, []).get(k)!).push({ n, ch });
  }
  const slack = ppq / 8;
  const xfHands = new Map<Note, 'L' | 'R'>();
  for (const f of fingers) {
    const hit = byKey.get(f.channel + ':' + f.pitch)?.find(x => x.n.start >= f.tick - 1 && x.n.start <= f.tick + slack && !x.n.finger);
    if (hit) { hit.n.finger = f.finger; hit.n.fingerSource = 'file'; xfHands.set(hit.n, f.left ? 'L' : 'R'); }
  }

  decideHands(song, guide, xfHands);
  // Both hands often carry the same pedal track: keep one, and only real changes.
  let down = false;
  const lead = song.parts.filter(p => p.role !== 'backing').map(p => p.index).find(i => pedals.some(p => p.part === i));
  song.pedals = pedals.filter(p => (lead === undefined || p.part === lead) && p.down !== down && ((down = p.down), true));
  if (texts.some(t => t.text === NO_PEDAL)) { song.pedals = []; song.pedalSource = 'user'; }
  // How far each pedal went, where that says more than up and down.
  const fine: FootEvent[] = [];
  for (const foot of [64, 66, 67]) {
    const all = feet.filter(f => f.foot === foot), from = song.parts.filter(p => p.role !== 'backing').map(p => p.index).find(i => all.some(f => f.part === i)) ?? all[0]?.part;
    let last = 0; const own = all.filter(f => f.part === from && f.value !== last && ((last = f.value), true));
    if (own.length && (foot !== 64 || own.some(f => f.value > 0 && f.value < 127))) fine.push(...own);
  }
  if (fine.length) song.feet = fine.sort((x, y) => x.tick - y.tick);
  // The last notes ring until the foot lifts.
  const lift = song.pedals.at(-1);
  if (lift && !lift.down && lift.tick > song.endTick) song.endTick = Math.min(lift.tick, song.endTick + ppq * 12);
  if (!fingers.length) textFingers(song, texts);
  return song;
}

/** Finger digits written as text or lyrics. Accepted only when most such events sit on notes. */
function textFingers(song: Song, texts: RawText[]) {
  const digit = /^(?:(rh|lh|r|l)[ :.]?)?([1-5](?:[-/, ]?[1-5]){0,4})$/i;
  const cands = texts.map(t => ({ t, m: digit.exec(t.text) })).filter(x => x.m);
  if (cands.length < 3) return;
  const sets: { notes: Note[]; digits: number[] }[] = [];
  for (const { t, m } of cands) {
    const digits = [...m![2].replace(/[^1-5]/g, '')].map(Number);
    const hand = m![1]?.[0].toUpperCase();
    let at = song.notes.filter(n => n.hand && Math.abs(n.start - t.tick) <= 2);
    const own = at.filter(n => song.parts[n.part].track === t.track);
    if (own.length) at = own;
    if (hand) at = at.filter(n => n.hand === hand);
    if (at.length === digits.length) sets.push({ notes: at, digits });
    else if (digits.length === 1 && at.length) {
      // One digit on a chord: the melody note.
      sets.push({ notes: [at[at.length - 1]], digits });
    }
  }
  if (sets.length < cands.length * 0.7) return;
  for (const s of sets) {
    const down = s.digits.length > 1 && s.notes[0].hand === 'L' && s.digits[0] < s.digits[1];
    const d = down ? [...s.digits].reverse() : s.digits;
    s.notes.forEach((n, i) => { if (!n.finger) { n.finger = d[i]; n.fingerSource = 'file'; } });
  }
}

class Writer {
  out: number[] = [];
  u8(...v: number[]) { for (const x of v) this.out.push(x & 255); }
  u16(v: number) { this.u8(v >> 8, v); }
  u32(v: number) { this.u8(v >>> 24, v >>> 16, v >>> 8, v); }
  varint(v: number) {
    const s = [v & 127];
    while ((v = Math.floor(v / 128)) > 0) s.unshift((v & 127) | 128);
    this.u8(...s);
  }
}

export interface WriteOptions {
  /** Write fingerings, including automatic ones. Default true. */
  fingering?: boolean;
}

/** Text left in a file whose owner took all pedal marks out, so that none are suggested again. */
const NO_PEDAL = 'pedal: none';

/** Writes a format 1 file: tempo track, right hand (channel 1), left hand (channel 2), then backing parts. */
export function writeMidi(song: Song, opts: WriteOptions = {}): Uint8Array {
  const withFingers = opts.fingering ?? true;
  type Ev = { tick: number; order: number; bytes: number[] };
  const text = (kind: number, s: string) => { const e = [...new TextEncoder().encode(s)].slice(0, 120); return [0xff, kind, e.length, ...e]; };
  const track = (evs: Ev[], end: number) => {
    evs.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const w = new Writer();
    let t = 0;
    for (const e of evs) { w.varint(Math.max(0, Math.round(e.tick) - t)); w.u8(...e.bytes); t = Math.max(t, Math.round(e.tick)); }
    w.varint(Math.max(0, Math.round(end) - t));
    w.u8(0xff, 0x2f, 0);
    return w.out;
  };
  const end = song.notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
  const tracks: number[][] = [];
  const meta: Ev[] = [{ tick: 0, order: 0, bytes: text(3, song.title) }];
  for (const t of song.tempos) { const us = Math.min(0xffffff, Math.round(60000000 / t.bpm)); meta.push({ tick: t.tick, order: 1, bytes: [0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255] }); }
  for (const m of song.meters) meta.push({ tick: m.tick, order: 1, bytes: [0xff, 0x58, 4, m.num, Math.round(Math.log2(m.den)), 24, 8] });
  for (const k of song.keys) meta.push({ tick: k.tick, order: 1, bytes: [0xff, 0x59, 2, k.fifths & 255, k.minor ? 1 : 0] });
  if (song.pedalSource === 'user' && !song.pedals.length) meta.push({ tick: 0, order: 2, bytes: text(1, NO_PEDAL) });
  for (const m of song.markers) meta.push({ tick: m.tick, order: 2, bytes: text(6, m.text) });
  tracks.push(track(meta, end));

  const noteEvents = (list: Note[], ch: number): Ev[] => {
    const evs: Ev[] = [];
    for (const n of list) {
      if (withFingers && n.finger && n.hand) evs.push({ tick: n.start, order: 2, bytes: [0xff, 0x7f, 6, 0x43, 0x7b, 5, ch, n.pitch, (n.hand === 'L' ? 8 : 0) | n.finger] });
      evs.push({ tick: n.start, order: 3, bytes: [0x90 | ch, n.pitch, Math.max(1, Math.min(127, Math.round(n.vel)))] });
      evs.push({ tick: n.start + n.dur, order: 1, bytes: [0x80 | ch, n.pitch, 0] });
    }
    return evs;
  };
  const half = hasHalfPedal(song), pedalParts = new Set(song.notes.filter(n => n.hand).map(n => n.part));
  (['R', 'L'] as const).forEach((h, ch) => {
    const evs: Ev[] = [{ tick: 0, order: 0, bytes: text(3, h === 'R' ? 'Right hand' : 'Left hand') }, { tick: 0, order: 0, bytes: [0xc0 | ch, 0] }];
    let last: boolean | undefined;
    for (const f of song.feet ?? []) if (pedalParts.has(f.part) && (f.foot !== 64 || half)) evs.push({ tick: f.tick, order: 2, bytes: [0xb0 | ch, f.foot, f.value] });
    // A suggestion is worked out afresh each time, so it never turns into the song's own marks.
    if (song.pedalSource !== 'auto' && !half) for (const p of song.pedals) if (pedalParts.has(p.part) && p.down !== last) { evs.push({ tick: p.tick, order: 2, bytes: [0xb0 | ch, 64, p.down ? 127 : 0] }); last = p.down; }
    tracks.push(track([...evs, ...noteEvents(song.notes.filter(n => n.hand === h), ch)], end));
  });
  let next = 2;
  for (const p of song.parts) {
    const list = song.notes.filter(n => !n.hand && n.part === p.index);
    if (!list.length) continue;
    const ch = p.drums ? 9 : next % 16 === 9 ? ++next % 16 : next % 16;
    if (!p.drums) next++;
    const evs: Ev[] = [{ tick: 0, order: 0, bytes: text(3, p.name || 'Backing') }];
    if (!p.drums) evs.push({ tick: 0, order: 0, bytes: [0xc0 | ch, p.program] });
    tracks.push(track([...evs, ...noteEvents(list, ch)], end));
  }

  const w = new Writer();
  w.u8(0x4d, 0x54, 0x68, 0x64); w.u32(6); w.u16(1); w.u16(tracks.length); w.u16(song.ppq);
  const size = w.out.length + tracks.reduce((s, t) => s + t.length + 8, 0);
  const out = new Uint8Array(size);
  out.set(w.out, 0);
  let o = w.out.length;
  for (const t of tracks) {
    out.set([0x4d, 0x54, 0x72, 0x6b, t.length >>> 24, (t.length >>> 16) & 255, (t.length >>> 8) & 255, t.length & 255], o);
    out.set(t, o + 8);
    o += 8 + t.length;
  }
  return out;
}
