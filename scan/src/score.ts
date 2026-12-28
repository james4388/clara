/** From what the reader saw to a playable score: when each note starts, bars, ties, repeats, then MusicXML. */
import { WHOLE, isBar, isLow, isTimed, lengthOf } from './symbols.ts';
import type { Chord, Sym, Voice } from './symbols.ts';

export interface ScoreNote { start: number; dur: number; step: string; alter: number; octave: number; staff: 1 | 2; voice: Voice; grace: boolean; tieStart: boolean; tieStop: boolean; sym: Sym }
export interface Bar { notes: ScoreNote[]; len: number; /** Length by the time signature. */ due: number; key?: number; meter?: [number, number]; fwd: boolean; back: boolean; volta?: { n: number; stop: boolean }; row: number; x0: number; x1: number; /** Something about its lengths does not add up. */ odd: boolean; /** Put right by a guess. */ guessed?: boolean; rests: { voice: Voice; start: number; dur: number }[] }

const ALTER: Record<string, number> = { '#': 1, '##': 2, b: -1, bb: -2 };

interface Rest { voice: Voice; start: number; dur: number }
/** Everything that starts together. */
interface Group { notes: ScoreNote[]; rests: Rest[] }
type Draft = Bar & { groups: Group[] };

export function layOut(cs: Chord[]): Bar[] {
  const fresh = (): Draft => ({ notes: [], len: 0, due: 0, fwd: false, back: false, row: -1, x0: 0, x1: 0, odd: false, rests: [], groups: [] });
  const out: Draft[] = []; let bar = fresh(), full = false;
  let key = 99, volta = 0, voltaOpen = false, voltaBar = -9, row = -1;
  const oct = { clef: [0, 0], shift: [0, 0] };
  const meters: { at: number; den: number }[] = [];
  const close = (x?: number) => { if (x !== undefined) bar.x1 = x; out.push(bar); bar = fresh(); full = false; if (x !== undefined) bar.x0 = x; if (voltaOpen) bar.volta = { n: volta, stop: false }; };
  for (const c of cs) {
    const s = c[0];
    if (s.row !== row) { row = s.row; if (full) close(); bar.x0 = 0; oct.shift = [0, 0]; }
    if (isTimed(s)) {
      if (!full) { full = true; bar.row = row; if (!bar.x0) bar.x0 = Math.max(0, Math.min(...c.map(n => n.x)) - 20); }
      const g: Group = { notes: [], rests: [] }, longest = Math.max(0, ...c.map(n => lengthOf(n.r)));
      for (const n of c) {
        if (!isTimed(n)) continue;
        const grace = n.r.includes('G'), d = /_0/.test(n.r) ? Math.max(longest, WHOLE) : lengthOf(n.r), low = isLow(n) ? 1 : 0;
        if (n.pitch.length !== 2) { if (d > 0) g.rests.push({ voice: n.voice, start: 0, dur: d }); continue; }
        g.notes.push({ start: 0, dur: grace ? 0 : d, step: n.pitch[0], octave: Number(n.pitch[1]) + oct.clef[low] + oct.shift[low], alter: ALTER[n.lift] ?? 0, staff: low ? 2 : 1, voice: n.voice, grace, tieStart: n.slur.includes('start'), tieStop: n.slur.includes('stop'), sym: n });
      }
      bar.groups.push(g); bar.notes.push(...g.notes); bar.rests.push(...g.rests);
    } else if (isBar(s)) {
      const back = s.r.startsWith('repeatEnd'), fwd = s.r.includes('Start'), x = Math.max(...c.map(n => n.x));
      if (back) (full ? bar : out.at(-1) ?? bar).back = true;
      if (full) close(x); else if (x > bar.x0) bar.x0 = x;
      if (fwd) bar.fwd = true;
    } else if (s.r.startsWith('clef')) for (const n of c) oct.clef[isLow(n) ? 1 : 0] = n.r.endsWith('8vb') ? -1 : n.r.endsWith('8va') ? 1 : 0;
    else if (s.r.startsWith('keySignature')) { const k = Number(s.r.split('_')[1]); if (k !== key) bar.key = key = k; }
    else if (s.r.startsWith('timeSignature')) { const den = Number(s.r.split('/')[1]), at = out.length + (full ? 1 : 0); if (meters.at(-1)?.at === at) meters.pop(); if (meters.at(-1)?.den !== den || at > 0) meters.push({ at, den }); }
    else if (s.r === 'voltaStart') { volta = out.length <= voltaBar + 1 ? volta + 1 : 1; voltaOpen = true; bar.volta = { n: volta, stop: false }; }
    else if (s.r.startsWith('volta')) { const b = full ? bar : out.at(-1); if (b?.volta) b.volta.stop = true; if (!full) delete bar.volta; voltaOpen = false; voltaBar = out.length + (full ? 1 : 0); }
    else if (s.r.startsWith('octaveShift')) for (const n of c) oct.shift[isLow(n) ? 1 : 0] = n.r.endsWith('8va') ? 1 : n.r.endsWith('8vb') ? -1 : 0;
  }
  if (full) close();
  for (const b of out) { place(b.groups, 0); b.len = lengthNow(b); }
  meter(out, meters);
  for (const b of out) repair(b);
  ties(out); check(out);
  return out;
}
const lengthNow = (b: Bar) => Math.max(0, ...b.notes.map(n => n.start + n.dur), ...b.rests.map(r => r.start + r.dur));

/**
 * The reader says what starts together, not when. A group starts when the first note still sounding ends,
 * but not before the voices of its own notes are free. Where a voice was misread that second rule does harm,
 * so `skip` switches it off for chosen places (one bit for each place where it applies). Returns how many there are.
 */
function place(gs: Group[], skip: number): number {
  let time = 0, sound: number[] = [], places = 0; const free = new Map<Voice, number>();
  gs.forEach((g, i) => {
    const all = [...g.notes.filter(n => n.dur > 0), ...g.rests];
    const want = Math.max(time, ...all.map(n => free.get(n.voice) ?? 0));
    if (want > time) { if (!((skip >> places) & 1)) time = want; places++; }
    sound = sound.filter(e => e > time + 1);
    for (const n of [...g.notes, ...g.rests]) n.start = time;
    if (!all.length) return;
    for (const n of [...all].sort((a, b) => b.dur - a.dur)) {
      // A bar-long rest in a voice that plays later in the bar is only there to fill the staff.
      if (!('step' in n) && n.dur >= WHOLE && gs.slice(i + 1).some(o => o.notes.some(p => p.voice.slice(0, 5) === n.voice.slice(0, 5)))) continue;
      free.set(n.voice, time + n.dur); sound.push(time + n.dur);
    }
    if (sound.length) { time = Math.min(...sound); sound = sound.filter(e => e > time + 1); }
  });
  return places;
}
/** How badly a bar fits: each hand's distance from the length the time signature asks for, then loose ends. */
function misfit(b: Draft): number {
  const ev = [...b.notes.filter(n => !n.grace), ...b.rests.filter(r => r.dur < WHOLE || r.dur <= b.due)]; let bad = 0;
  for (const low of [false, true]) { const own = ev.filter(e => e.voice.startsWith('lower') === low); if (own.length) bad += Math.abs(Math.max(...own.map(e => e.start + e.dur)) - b.due) / WHOLE; }
  for (const v of new Set(ev.map(e => e.voice))) { let end = -1; for (const e of ev.filter(o => o.voice === v).sort((p, q) => p.start - q.start || p.dur - q.dur)) { if (end >= 0 && Math.abs(e.start - end) > 2 && e.start + 2 >= end) bad += 0.01; if (end > e.start + 2) bad += 0.012; end = Math.max(end, e.start + e.dur); } }
  return bad;
}
/** Tries the few ways a bar that does not add up may have been meant, and keeps the one that fits best. */
function repair(b: Draft) {
  const n0 = place(b.groups, 0), first = misfit(b); if (first < 0.02 || !b.due) return;
  let best = first, keep = { skip: 0, set: null as Set<ScoreNote | Rest> | null };
  const was = new Map<ScoreNote | Rest, number>([...b.notes, ...b.rests].map(n => [n, n.dur]));
  const put = (set: Set<ScoreNote | Rest> | null) => { for (const [n, d] of was) n.dur = set?.has(n) ? Math.round((d * 2) / 3) : d; };
  for (const set of [null, ...halfTriplets(b)]) {
    put(set); const n = Math.min(6, set ? place(b.groups, 0) : n0);
    for (let skip = 0; skip < 1 << n; skip++) { place(b.groups, skip); const m = misfit(b) + (set ? 0.004 : 0) + (skip ? 0.002 : 0); if (m < best - 1e-6) { best = m; keep = { skip, set }; } }
  }
  put(keep.set); if (keep.set) for (const n of b.notes) if (keep.set.has(n)) n.sym = { ...n.sym, r: n.sym.r.replace(/_(\d+)/, (_, d: string) => '_' + (Number(d) * 3) / 2) };
  place(b.groups, keep.skip); b.len = lengthNow(b);
  if (best > 0.02) guess(b, keep.skip);
}
/**
 * Still wrong: perhaps one single note or rest has the wrong length, or a rest at the start was not seen.
 * If exactly one such change makes the bar whole, it is taken, and the bar stays marked for a look.
 */
function guess(b: Draft, skip: number) {
  const fits: { all: (ScoreNote | Rest)[]; dur: number; sign: string }[] = [], sign = () => b.notes.map(n => n.start).join();
  for (const g of b.groups) for (const v of new Set([...g.notes, ...g.rests].map(n => n.voice))) {
    const all = [...g.notes, ...g.rests].filter(n => n.voice === v && n.dur > 0), was = all[0]?.dur; if (!was || all.some(n => n.dur !== was)) continue;
    for (const f of [1 / 2, 2, 2 / 3, 3 / 2, 3 / 4, 4 / 3]) {
      const dur = Math.round(was * f); for (const n of all) n.dur = dur;
      place(b.groups, skip); if (misfit(b) < 0.005) { const q = sign(); if (!fits.some(o => o.sign === q)) fits.push({ all, dur, sign: q }); }
      for (const n of all) n.dur = was;
    }
  }
  if (fits.length === 1) { for (const n of fits[0].all) n.dur = fits[0].dur; b.guessed = true; }
  place(b.groups, skip);
  const end = Math.max(0, ...b.notes.map(n => n.start + n.dur)), gap = b.due - end;
  if (!b.guessed && gap > 2 && gap <= b.due / 2 && b.rests.some(r => r.start === 0 && r.dur >= b.due) && !b.rests.some(r => r.start === 0 && r.dur < b.due)) { for (const n of [...b.notes, ...b.rests]) if (!('step' in n) && n.dur >= b.due) continue; else n.start += gap; b.guessed = true; }
  b.len = lengthNow(b);
}
/** Runs of equal notes of which only some were read as triplets: perhaps all of them are. */
function halfTriplets(b: Draft): Set<ScoreNote | Rest>[] {
  const out: Set<ScoreNote | Rest>[] = [];
  for (const v of new Set(b.notes.map(n => n.voice))) for (const base of [WHOLE / 4, WHOLE / 8, WHOLE / 16, WHOLE / 32]) {
    const three = (base * 2) / 3; let run: { plain: (ScoreNote | Rest)[]; n: number; had: boolean } = { plain: [], n: 0, had: false };
    const end = () => { if (run.had && run.plain.length && run.n % 3 === 0) out.push(new Set(run.plain)); run = { plain: [], n: 0, had: false }; };
    for (const g of b.groups) {
      const own = [...g.notes, ...g.rests].filter(n => n.voice === v && n.dur > 0); if (!own.length) continue;
      if (own.every(n => Math.abs(n.dur - base) < 2)) { run.plain.push(...own); run.n++; } else if (own.every(n => Math.abs(n.dur - three) < 2)) { run.had = true; run.n++; } else end();
    }
    end();
  }
  return out.slice(0, 6);
}

/** The reader sees only the lower number of a time signature. The upper one follows from how long the bars are. */
function meter(b: Bar[], marks: { at: number; den: number }[]) {
  const mid = (a: Bar[]) => { const l = a.map(x => x.len).filter(v => v > 0).sort((x, y) => x - y); return l.length ? l[l.length >> 1] : 0; };
  const usual = mid(b) || WHOLE;
  const cuts = marks.length && marks[0].at === 0 ? marks : [{ at: 0, den: marks[0]?.den ?? 4 }, ...marks];
  let was = '';
  cuts.forEach((m, i) => {
    const part = b.slice(m.at, cuts[i + 1]?.at ?? b.length); let len = mid(part) || usual;
    // Too few bars agree, or the length makes no sense in that meter: believe the bars before.
    const sane = (l: number) => Math.abs((l * m.den) / WHOLE - Math.round((l * m.den) / WHOLE)) < 0.01 && l * m.den >= 2 * WHOLE;
    if (part.length && !sane(len) && part.filter(x => Math.abs(x.len - len) < 2).length < Math.max(3, part.length * 0.4)) len = [...part.map(x => x.len), part[0] && b[m.at - 1]?.due].filter((l): l is number => !!l && sane(l)).sort((x, y) => part.filter(q => q.len === y).length - part.filter(q => q.len === x).length)[0] ?? (b[m.at - 1]?.due || usual);
    let num = 0, den = m.den;
    for (const d of [m.den, 2 * m.den, 4 * m.den]) if (d <= 16 && Math.abs((len * d) / WHOLE - Math.round((len * d) / WHOLE)) < 0.01) { num = Math.round((len * d) / WHOLE); den = d; break; }
    if (!num) num = Math.max(1, Math.round((len * den) / WHOLE));
    if (part.length && `${num}/${den}` !== was) { part[0].meter = [num, den]; was = `${num}/${den}`; }
    for (const x of part) x.due = (num * WHOLE) / den;
  });
  // A rest alone in its hand fills the bar, whatever its length says.
  for (const x of b) for (const low of [false, true]) { const r = x.rests.filter(q => q.voice.startsWith('lower') === low); if (r.length === 1 && r[0].dur === WHOLE && x.due < WHOLE && !x.notes.some(n => (n.staff === 2) === low)) r[0].dur = x.due; }
  for (const x of b) if (x.rests.length) x.len = Math.max(0, ...x.notes.map(n => n.start + n.dur), ...x.rests.map(r => r.start + r.dur));
}

/** The reader has one sign for slurs and ties. A curve to the same key right after is a tie. */
function ties(b: Bar[]) {
  const all = b.map((x, i) => ({ x, i }));
  const pairs: [ScoreNote, ScoreNote][] = [];
  for (const { x, i } of all) for (const n of x.notes) {
    if (!n.tieStart || n.grace) continue;
    const end = n.start + n.dur, over = end >= x.len - 1, next = over ? b[i + 1]?.notes : x.notes, when = over ? 0 : end;
    const t = next?.find(o => o !== n && !o.grace && o.tieStop && Math.abs(o.start - when) < 2 && o.step === n.step && o.octave === n.octave && o.alter === n.alter && o.staff === n.staff);
    if (t) {
      pairs.push([n, t]);
      // A tied chord is held as a whole.
      const mates = (l: ScoreNote[], q: ScoreNote) => l.filter(o => o !== q && !o.grace && o.start === q.start && o.dur === q.dur && o.voice === q.voice);
      for (const m of mates(x.notes, n)) { const o = mates(next!, t).find(p => p.step === m.step && p.octave === m.octave && p.alter === m.alter); if (o) pairs.push([m, o]); }
    }
  }
  for (const x of b) for (const n of x.notes) n.tieStart = n.tieStop = false;
  for (const [p, q] of pairs) { p.tieStart = true; q.tieStop = true; }
}

/** Marks bars whose lengths do not add up. They are the first places to look for a wrong note. */
function check(b: Bar[]) {
  b.forEach((x, i) => {
    const ends = new Map<Voice, number>(); let gap = false;
    const ev = [...x.notes.filter(n => !n.grace).map(n => ({ v: n.voice, s: n.start, e: n.start + n.dur })), ...x.rests.map(r => ({ v: r.voice, s: r.start, e: r.start + r.dur }))].sort((p, q) => p.s - q.s);
    for (const e of ev) { const was = ends.get(e.v); if (was !== undefined && Math.abs(was - e.s) > 2 && !ev.some(o => o.v === e.v && o.s === e.s && o !== e)) gap = true; ends.set(e.v, Math.max(was ?? 0, e.e)); }
    const hand = (low: boolean) => Math.max(0, ...ev.filter(e => e.v.startsWith('lower') === low).map(e => e.e)), hands = [hand(false), hand(true)].filter(v => v > 0);
    const short = hands.some(h => Math.abs(h - x.due) > 2);
    // A pickup and the bar that makes up for it at a repeat or the end are meant to be short.
    const edge = (i === 0 || i === b.length - 1 || x.back || x.fwd || b[i - 1]?.back) && hands.every(h => h < x.due) && (hands.length < 2 || Math.abs(hands[0] - hands[1]) < 2);
    x.odd = (short && !edge) || gap || !!x.guessed;
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const TYPES: [number, string][] = [[1, 'whole'], [2, 'half'], [4, 'quarter'], [8, 'eighth'], [16, '16th'], [32, '32nd'], [64, '64th'], [128, '128th']];

/** Writes the score. Every note carries an id, n0, n1 and so on in reading order, so its place on the photo can be found again. */
export function toMusicXml(b: Bar[], title: string): { xml: string; notes: ScoreNote[] } {
  const two = b.some(x => x.notes.some(n => n.staff === 2)), notes: ScoreNote[] = [], o: string[] = [];
  const V: Record<string, number> = { '': 1, upper: 1, upper2: 2, lower: 5, lower2: 6 }, DIV = WHOLE / 4;
  b.forEach((x, i) => {
    const pickup = i === 0 && x.len < x.due - 2;
    o.push(`<measure number="${i + 1}"${pickup ? ' implicit="yes"' : ''}>`);
    if (x.fwd || (x.volta && b[i - 1]?.volta?.n !== x.volta.n)) o.push(`<barline location="left">${x.volta && b[i - 1]?.volta?.n !== x.volta.n ? `<ending number="${x.volta.n}" type="start"/>` : ''}${x.fwd ? '<repeat direction="forward"/>' : ''}</barline>`);
    if (!i || x.key !== undefined || x.meter) o.push(`<attributes>${i ? '' : `<divisions>${DIV}</divisions>`}${x.key !== undefined ? `<key><fifths>${x.key}</fifths></key>` : ''}${x.meter ? `<time><beats>${x.meter[0]}</beats><beat-type>${x.meter[1]}</beat-type></time>` : ''}${!i && two ? '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>' : ''}</attributes>`);
    let t = 0;
    const go = (to: number) => { if (to < t) o.push(`<backup><duration>${t - to}</duration></backup>`); else if (to > t) o.push(`<forward><duration>${to - t}</duration></forward>`); t = to; };
    for (const v of ['upper', '', 'upper2', 'lower', 'lower2'] as Voice[]) {
      const own = x.notes.filter(n => n.voice === v), groups = new Map<string, ScoreNote[]>();
      for (const n of own) { const k = n.grace ? 'g' + notes.length + own.indexOf(n) : `${n.start}:${n.dur}`; groups.set(k, [...(groups.get(k) ?? []), n]); }
      const rests = x.rests.filter(r => r.voice === v && !own.some(n => n.start === r.start && !n.grace));
      const items = [...[...groups.values()].map(g => ({ at: g[0].start, dur: g[0].dur, g })), ...rests.map(r => ({ at: r.start, dur: r.dur, g: null as ScoreNote[] | null }))].sort((p, q) => p.at - q.at || p.dur - q.dur);
      for (const it of items) {
        go(it.at);
        if (!it.g) { o.push(`<note><rest/><duration>${it.dur}</duration><voice>${V[v]}</voice><staff>${v.startsWith('lower') ? 2 : 1}</staff></note>`); t += it.dur; continue; }
        it.g.forEach((n, k) => {
          const kern = /_(\d+)/.exec(n.sym.r), num = Number(kern?.[1] ?? 4) || 1, base = 2 ** Math.floor(Math.log2(num)), dots = (n.sym.r.match(/\./g) ?? []).length;
          o.push(`<note id="n${notes.length}">${n.grace ? '<grace/>' : ''}${k ? '<chord/>' : ''}<pitch><step>${n.step}</step>${n.alter ? `<alter>${n.alter}</alter>` : ''}<octave>${n.octave}</octave></pitch>${n.grace ? '' : `<duration>${n.dur}</duration>`}${n.tieStop ? '<tie type="stop"/>' : ''}${n.tieStart ? '<tie type="start"/>' : ''}<voice>${V[v]}</voice><type>${TYPES.find(q => q[0] === base)?.[1] ?? 'quarter'}</type>${'<dot/>'.repeat(dots)}${num !== base ? `<time-modification><actual-notes>${num / gcd(num, base)}</actual-notes><normal-notes>${base / gcd(num, base)}</normal-notes></time-modification>` : ''}<staff>${n.staff}</staff></note>`);
          notes.push(n);
        });
        t += it.dur;
      }
    }
    if (x.back || (x.volta?.stop)) o.push(`<barline location="right">${x.volta?.stop ? `<ending number="${x.volta.n}" type="stop"/>` : ''}${x.back ? '<repeat direction="backward"/>' : ''}</barline>`);
    o.push('</measure>');
  });
  return { notes, xml: `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${esc(title)}</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${o.join('')}</part></score-partwise>` };
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
