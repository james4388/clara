/**
 * MusicXML reader (.musicxml, .xml and compressed .mxl). Sheet music files are the best
 * source of printed fingerings, which MIDI files rarely carry. Repeats and first/second
 * endings are played out so the song runs as written.
 */
import { byTime } from './types.ts';
import type { Hand, Note, Song } from './types.ts';
import { assignParts, guessRoles } from './hands.ts';

export interface XmlNode { name: string; attrs: Record<string, string>; kids: XmlNode[]; text: string }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m);

/** Minimal XML parser: elements, attributes, text. Enough for MusicXML, no DTDs or entities beyond the basic ones. */
export function parseXml(src: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, kids: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*(?:\[[\s\S]*?\]\s*)?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(src));) {
    const top = stack[stack.length - 1];
    if (m[6] !== undefined) { if (m[6].trim()) top.text += unesc(m[6]); }
    else if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1 && top.name === m[2]) stack.pop(); }
    else if (m[3]) {
      const attrs: Record<string, string> = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unesc(a[2] ?? a[3]);
      const n: XmlNode = { name: m[3], attrs, kids: [], text: '' };
      top.kids.push(n);
      if (!m[5]) stack.push(n);
    }
  }
  return root;
}
const kid = (n: XmlNode | undefined, ...path: string[]): XmlNode | undefined => { for (const p of path) n = n?.kids.find(k => k.name === p); return n; };
const val = (n: XmlNode | undefined, ...path: string[]) => kid(n, ...path)?.text.trim() ?? '';
const num = (n: XmlNode | undefined, ...path: string[]) => { const v = parseFloat(val(n, ...path)); return Number.isFinite(v) ? v : 0; };

async function inflate(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Reads the score out of a compressed .mxl file. */
export async function unzipMxl(b: Uint8Array): Promise<string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This .mxl file is damaged.');
  const files = new Map<string, () => Promise<Uint8Array>>();
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0 && p + 46 <= b.length; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    files.set(name, async () => {
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      const d = b.subarray(s, s + size);
      return method === 0 ? d : inflate(d);
    });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  let main = '';
  const c = files.get('META-INF/container.xml');
  if (c) main = kid(parseXml(new TextDecoder().decode(await c())), 'container', 'rootfiles', 'rootfile')?.attrs['full-path'] ?? '';
  if (!files.has(main)) main = [...files.keys()].find(n => /\.(xml|musicxml)$/i.test(n) && !n.startsWith('META-INF')) ?? '';
  const f = files.get(main);
  if (!f) throw new Error('No score was found in this .mxl file.');
  return decodeXml(await f());
}

function decodeXml(b: Uint8Array): string {
  const utf16 = (b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff);
  return new TextDecoder(utf16 ? (b[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8').decode(b);
}

/** Told where each written note and bar landed in the song, for tools that point back at the score. Repeats are told each time they are played. */
export interface XmlTrace { note?(id: string, note: Note): void; bar?(index: number, tick: number, length: number): void }
export interface XmlOptions { title?: string; trace?: XmlTrace }

export async function readMusicXmlFile(data: Uint8Array | ArrayBuffer, opts: XmlOptions = {}): Promise<Song> {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  return readMusicXml(b[0] === 0x50 && b[1] === 0x4b ? await unzipMxl(b) : decodeXml(b), opts);
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PPQ = 480;

interface MNote { id: string; at: number; dur: number; pitch: number; staff: number; finger: number; tieStart: boolean; tieStop: boolean; vel: number }
interface MBar { notes: MNote[]; len: number; tempo: { at: number; bpm: number }[]; pedal: { at: number; down: boolean }[]; key?: { fifths: number; minor: boolean }; meter?: { num: number; den: number }; fwd: boolean; back: number; ending: number[]; label: string }

export function readMusicXml(src: string, opts: XmlOptions = {}): Song {
  const score = kid(parseXml(src), 'score-partwise');
  if (!score) throw new Error('This is not a MusicXML score I can read.');
  const song: Song = {
    title: opts.title || val(score, 'work', 'work-title') || val(score, 'movement-title') || 'Untitled',
    composer: score.kids.find(k => k.name === 'identification')?.kids.find(k => k.name === 'creator' && k.attrs.type !== 'lyricist')?.text.trim() ?? '',
    ppq: PPQ, notes: [], parts: [], tempos: [], meters: [], keys: [], pedals: [], markers: [], endTick: 0, handSource: 'file',
  };
  const names = new Map((kid(score, 'part-list')?.kids ?? []).filter(k => k.name === 'score-part').map(k => [k.attrs.id, { name: val(k, 'part-name'), program: num(k, 'midi-instrument', 'midi-program') || 1, drums: num(k, 'midi-instrument', 'midi-channel') === 10 }]));

  const partBars = score.kids.filter(k => k.name === 'part').map(part => {
    let div = 1, meter = { num: 4, den: 4 };
    const bars: MBar[] = [];
    let ending: number[] = [];
    for (const m of part.kids.filter(k => k.name === 'measure')) {
      const bar: MBar = { notes: [], len: 0, tempo: [], pedal: [], fwd: false, back: 0, ending: [], label: '' };
      let t = 0, max = 0, last = 0, loud = 80, endEnding = false;
      const tk = (d: number) => Math.round((d * PPQ) / div);
      for (const e of m.kids) {
        if (e.name === 'attributes') {
          div = num(e, 'divisions') || div;
          const k = kid(e, 'key'); if (k) bar.key = { fifths: num(k, 'fifths'), minor: val(k, 'mode') === 'minor' };
          const tm = kid(e, 'time'); if (tm && num(tm, 'beats')) bar.meter = meter = { num: val(tm, 'beats').split('+').reduce((s, x) => s + Number(x), 0), den: num(tm, 'beat-type') || 4 };
        } else if (e.name === 'backup') t -= tk(num(e, 'duration'));
        else if (e.name === 'forward') { t += tk(num(e, 'duration')); max = Math.max(max, t); }
        else if (e.name === 'direction' || e.name === 'sound') {
          const s = e.name === 'sound' ? e : kid(e, 'sound');
          if (s?.attrs.tempo) bar.tempo.push({ at: t, bpm: parseFloat(s.attrs.tempo) });
          else {
            const mm = kid(e, 'direction-type', 'metronome');
            const unit: Record<string, number> = { half: 2, quarter: 1, eighth: 0.5 };
            const per = num(mm, 'per-minute');
            if (per) bar.tempo.push({ at: t, bpm: per * (unit[val(mm, 'beat-unit')] ?? 1) * (kid(mm, 'beat-unit-dot') ? 1.5 : 1) });
          }
          if (s?.attrs.dynamics) loud = Math.max(20, Math.min(120, parseFloat(s.attrs.dynamics) * 0.9));
          const ped = e.kids.flatMap(k => k.kids).find(k => k.name === 'pedal');
          if (ped && (ped.attrs.type === 'start' || ped.attrs.type === 'stop')) bar.pedal.push({ at: t, down: ped.attrs.type === 'start' });
          else if (ped?.attrs.type === 'change') bar.pedal.push({ at: Math.max(0, t - 1), down: false }, { at: t + 20, down: true });
          const reh = e.kids.flatMap(k => k.kids).find(k => k.name === 'rehearsal'); if (reh) bar.label = reh.text.trim();
        } else if (e.name === 'barline') {
          const rep = kid(e, 'repeat');
          if (rep?.attrs.direction === 'forward') bar.fwd = true;
          if (rep?.attrs.direction === 'backward') bar.back = Number(rep.attrs.times) || 2;
          const en = kid(e, 'ending');
          if (en) { if (en.attrs.type === 'start') ending = (en.attrs.number.match(/\d+/g) ?? ['1']).map(Number); else endEnding = true; }
        } else if (e.name === 'note') {
          const chord = !!kid(e, 'chord');
          const dur = tk(num(e, 'duration'));
          const at = chord ? last : t;
          const p = kid(e, 'pitch');
          if (p && !kid(e, 'cue')) {
            const grace = !!kid(e, 'grace');
            const ties = e.kids.filter(k => k.name === 'tie').map(k => k.attrs.type);
            const f = e.kids.filter(k => k.name === 'notations').flatMap(k => k.kids).filter(k => k.name === 'technical').flatMap(k => k.kids).find(k => k.name === 'fingering');
            const fn = parseInt(f?.text ?? '');
            bar.notes.push({ id: e.attrs.id ?? '', at: grace ? Math.max(0, at - PPQ / 8) : at, dur: grace ? PPQ / 8 : dur, pitch: (num(p, 'octave') + 1) * 12 + STEP[val(p, 'step')] + num(p, 'alter'),
              staff: num(e, 'staff') || 1, finger: fn >= 1 && fn <= 5 ? fn : 0, tieStart: ties.includes('start'), tieStop: ties.includes('stop'), vel: loud });
          }
          if (!chord && !kid(e, 'grace')) { last = t; t += dur; max = Math.max(max, t); } else if (!chord) last = t;
        }
      }
      bar.ending = ending;
      if (endEnding) ending = [];
      const full = (PPQ * 4 * meter.num) / meter.den;
      bar.len = max > 0 && max < full * 1.001 ? (m.attrs.implicit === 'yes' || max < full * 0.99 ? max : full) : Math.max(max, max ? 0 : full);
      bars.push(bar);
    }
    return { id: part.attrs.id, bars };
  });
  if (!partBars.length) throw new Error('This score has no parts.');

  // Order of bars with repeats and endings played out.
  const lead = partBars[0].bars, order: number[] = [];
  let from = 0, pass = 1;
  for (let i = 0, guard = 0; i < lead.length && guard < 5000; guard++) {
    const b = lead[i];
    if (b.fwd && i !== from) { from = i; pass = 1; }
    if (b.ending.length && !b.ending.includes(pass)) { i++; continue; }
    order.push(i);
    if (b.back && pass < Math.max(b.back, ...b.ending.map(n => n + (lead.slice(i + 1).some(x => x.ending.includes(n + 1)) ? 1 : 0)))) { pass++; i = from; continue; }
    if (b.back) { from = i + 1; pass = 1; }
    i++;
  }

  let id = 1, tick = 0;
  const partIdx = new Map<string, number>();
  const partFor = (pi: number, staff: number) => {
    const k = pi + ':' + staff;
    let i = partIdx.get(k);
    if (i === undefined) {
      const nm = names.get(partBars[pi].id);
      i = song.parts.length;
      song.parts.push({ index: i, track: pi, channel: nm?.drums ? 9 : staff - 1, name: nm?.name ?? '', program: Math.max(0, (nm?.program ?? 1) - 1), drums: nm?.drums ?? false, noteCount: 0, meanPitch: 0, role: 'backing' });
      partIdx.set(k, i);
    }
    return i;
  };
  const tied = new Map<string, Note>();
  for (const bi of order) {
    const len = Math.max(...partBars.map(p => p.bars[bi]?.len ?? 0), 1);
    const lb = lead[bi];
    const fullLen = (m: { num: number; den: number }) => (PPQ * 4 * m.num) / m.den;
    if (lb.key && (song.keys.at(-1)?.fifths !== lb.key.fifths)) song.keys.push({ tick, ...lb.key });
    // A bar shorter than its time signature (a pickup) gets its own one-bar meter so bar lines stay right.
    const written = lead.slice(0, bi + 1).findLast(b => b.meter)?.meter ?? { num: 4, den: 4 };
    let want = written;
    if (Math.abs(fullLen(written) - len) > 2) for (const den of [4, 8, 16, 32]) { const n = (len * den) / (PPQ * 4); if (Math.abs(n - Math.round(n)) < 1e-6) { want = { num: Math.round(n), den }; break; } }
    const cur = song.meters.at(-1);
    if (!cur || cur.num !== want.num || cur.den !== want.den) song.meters.push({ tick, ...want });
    if (lb.label) song.markers.push({ tick, text: lb.label });
    opts.trace?.bar?.(bi, tick, len);
    partBars.forEach((p, pi) => {
      const bar = p.bars[bi];
      if (!bar) return;
      for (const x of bar.tempo) if (x.bpm > 0) song.tempos.push({ tick: tick + x.at, bpm: x.bpm });
      for (const n of bar.notes) {
        const part = partFor(pi, n.staff), k = part + ':' + n.pitch;
        const open = tied.get(k);
        if (n.tieStop && open && Math.abs(open.start + open.dur - (tick + n.at)) < 5) { open.dur += n.dur; if (n.id) opts.trace?.note?.(n.id, open); if (!n.tieStart) tied.delete(k); continue; }
        const note: Note = { id: id++, pitch: n.pitch, start: tick + n.at, dur: Math.max(1, n.dur), vel: Math.round(n.vel), hand: null, finger: n.finger, fingerSource: n.finger ? 'file' : 'none', part };
        song.notes.push(note);
        if (n.id) opts.trace?.note?.(n.id, note);
        song.parts[part].noteCount++; song.parts[part].meanPitch += n.pitch;
        if (n.tieStart) tied.set(k, note); else tied.delete(k);
      }
      for (const x of bar.pedal) song.pedals.push({ tick: tick + x.at, down: x.down, part: pi });
    });
    tick += len;
  }
  song.endTick = tick;
  for (const p of song.parts) p.meanPitch /= p.noteCount || 1;
  if (!song.tempos.length) song.tempos.push({ tick: 0, bpm: 100 });
  // The same key twice at once (two voices sharing a note) is one key press.
  song.notes.sort(byTime);
  const seen = new Map<string, Note>();
  song.notes = song.notes.filter(n => {
    const k = n.start + ':' + n.pitch + ':' + n.part, o = seen.get(k);
    if (o) { o.dur = Math.max(o.dur, n.dur); o.finger ||= n.finger; if (o.finger) o.fingerSource = 'file'; return false; }
    seen.set(k, n); return true;
  });

  // Two staves of one part are the two hands.
  const roles = guessRoles(song.parts);
  partBars.forEach((_, pi) => {
    const own = song.parts.filter(p => p.track === pi && !p.drums);
    if (own.length === 2 && !own.some(p => roles[p.index] === 'backing')) own.forEach(p => { roles[p.index] = (p.channel === 0 ? 'R' : 'L') as Hand; });
  });
  assignParts(song, roles);
  return song;
}
