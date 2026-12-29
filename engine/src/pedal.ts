/**
 * Pedal marks: reading them as spans, and suggesting some when a song has none.
 *
 * The suggestion follows how pedalling is taught: hold while the harmony stays the
 * same and change as it moves, listen to the bass, and leave the pedal alone where
 * running notes or short detached ones would only blur.
 */
import { noteEnd } from './types.ts';
import type { Note, PedalEvent, Song } from './types.ts';
import { TempoMap, buildBars } from './time.ts';

export interface PedalSpan {
  /** Index of the press in song.pedals. */
  at: number;
  from: number;
  to: number;
  /** The foot lifts and presses again at once: the end of the span before is this press. */
  change: boolean;
}

/** Does this song know how far the sustain pedal was down, not only that it was? */
export const hasHalfPedal = (song: Song): boolean => song.pedalSource !== 'user' && song.pedalSource !== 'auto' && !!song.feet?.some(f => f.foot === 64);

/** Presses with their lifts. A lift followed at once by a press is one change of pedal. */
export function pedalSpans(song: Song): PedalSpan[] {
  const out: PedalSpan[] = [], tempo = new TempoMap(song.tempos, song.ppq);
  const end = Math.max(song.endTick, song.pedals.at(-1)?.tick ?? 0);
  let open: PedalSpan | null = null;
  song.pedals.forEach((p, i) => {
    if (p.down && !open) {
      const last = out[out.length - 1];
      open = { at: i, from: p.tick, to: end, change: !!last && tempo.toSec(p.tick) - tempo.toSec(last.to) < 0.4 && p.tick - last.to < song.ppq * 0.75 };
      out.push(open);
    } else if (!p.down && open) { open.to = Math.max(p.tick, open.from); open = null; }
  });
  return out.filter(s => s.to > s.from);
}

/** How long after the new harmony the foot goes down again, so the old one does not ring on. */
const lag = (song: Song, tempo: TempoMap, tick: number, room: number) => Math.max(1, Math.min(room * 0.3, song.ppq * 0.25, tempo.toTick(tempo.toSec(tick) + 0.14) - tick));

/** Writes spans back as events. Spans that touch become a change of pedal. */
export function setPedals(song: Song, spans: { from: number; to: number }[], source: 'user' | 'auto' = 'user'): void {
  const tempo = new TempoMap(song.tempos, song.ppq), part = song.notes.find(n => n.hand)?.part ?? 0;
  const list = spans.filter(s => s.to - s.from > 1).map(s => ({ ...s })).sort((a, b) => a.from - b.from), evs: PedalEvent[] = [];
  list.forEach((s, i) => {
    const prev = list[i - 1], next = list[i + 1];
    let from = Math.round(s.from), to = Math.round(next ? Math.min(s.to, next.from) : s.to);
    if (prev && from - Math.min(prev.to, s.from) < 2) from = Math.round(from + lag(song, tempo, from, to - from));
    if (to <= from) to = from + 1;
    evs.push({ tick: from, down: true, part }, { tick: to, down: false, part });
  });
  song.pedals = evs;
  song.pedalSource = evs.length || source === 'user' ? source : 'none';
}

export const pedalWeights = {
  /** Reward for a note the pedal keeps alive across a leap or a gap. */
  hold: 1, leap: 5,
  /** Price of a left hand that walks by steps: lines that should stay clear. */
  walk: 0.55,
  /** Prices for neighbours ringing together: a semitone, a whole tone, and the extra when they are low. */
  semi: 0.16, tone: 0.08, low: 1.7,
  /** A new bass note under the old harmony. */
  bass: 1.6,
  /** Every press costs a little, so the foot does not tap along. */
  press: 3.2, long: 4, staccato: 1.1,
  /** Playing without: a little better than a pointless pedal, but not worth stopping for one beat. */
  off: 0.32, open: 1.1,
  /** Presses like the first beat of a bar. */
  bar: 0.45,
  /** How much less high notes blur: 1 not at all, 0 the same as middle ones. */
  high: 0.4,
};

/**
 * The same prices for playing that was recorded without its pedal. Fitted to 53 concert performances: there the foot is down
 * most of the time and changes often, so this holds more and lets less blur. `near`: shortest time between two changes, s.
 */
export const FREE: Record<string, number> = { near: 0.25, hold: 1.8, long: 0.8, off: 0.65, press: 0.3, staccato: 0, open: 1.2, gain: 0.75, bass: 0.55, semi: 1, tone: 0.5, few: 0.01 };
/** Do the notes ignore the beat? Then they were recorded, not written. */
function playedFreely(notes: Note[], ppq: number): boolean {
  let off = 0;
  for (const n of notes) { const s = n.start % ppq, near = (g: number) => Math.abs(s - Math.round(s / g) * g); if (Math.min(near(ppq / 8), near(ppq / 6)) > ppq / 64) off++; }
  return off > notes.length * 0.35;
}

interface Slot { from: number; to: number; notes: number[] }

/** Works out where to hold the pedal. Leaves marks that came with the song, or from the player, alone. */
export function autoPedal(song: Song, w = pedalWeights): void {
  if (song.pedalSource === 'user' || (song.pedals.length && song.pedalSource !== 'auto')) return;
  setPedals(song, suggestPedal(song, w), 'auto');
}

export function suggestPedal(song: Song, w = pedalWeights): { from: number; to: number }[] {
  const notes = song.notes.filter(n => n.hand);
  if (notes.length < 4) return [];
  const tempo = new TempoMap(song.tempos, song.ppq), bars = buildBars(song.meters, song.ppq, song.endTick), eps = song.ppq / 12;
  // Places where the foot may move: every felt beat, and halves of long ones.
  const slots: Slot[] = [];
  const free = playedFreely(notes, song.ppq);
  if (free) w = { ...w, ...FREE };
  if (free) {
    // Recorded playing has no beats to go by. The foot changes with the notes, soonest where the bass moves.
    let last = -Infinity;
    for (const n of notes) { const gap = tempo.toSec(n.start) - last; if (gap < FREE.near) continue; if (slots.length) slots[slots.length - 1].to = n.start; slots.push({ from: n.start, to: Math.max(n.start + 1, song.endTick), notes: [] }); last = tempo.toSec(n.start); }
  } else for (const b of bars) {
    const step = b.beat > song.ppq * 1.9 && tempo.toSec(b.start + b.beat) - tempo.toSec(b.start) > 1.1 ? b.beat / 2 : b.beat;
    for (let t = b.start; t < b.end - 1; t += step) slots.push({ from: t, to: Math.min(b.end, t + step), notes: [] });
  }
  const barStart = new Set(free ? [] : bars.map(b => b.start));
  { let s = 0; notes.forEach((n, i) => { while (s + 1 < slots.length && slots[s].to <= n.start + eps) s++; slots[s].notes.push(i); }); }

  // What each note gains from the pedal: its hand has to leave it before the next note of that hand arrives.
  const gain = new Float64Array(notes.length), quick = new Uint8Array(notes.length);
  for (const hand of ['L', 'R'] as const) {
    const idx: number[] = []; notes.forEach((n, i) => { if (n.hand === hand) idx.push(i); });
    idx.forEach((i, k) => {
      const n = notes[i];
      let j = k + 1; while (j < idx.length && notes[idx[j]].start <= n.start + eps) j++;
      const m = j < idx.length ? notes[idx[j]] : null;
      const rest = m ? m.start - noteEnd(n) : 0, d = m ? Math.abs(m.pitch - n.pitch) : 0;
      const sec = tempo.toSec(noteEnd(n)) - tempo.toSec(n.start);
      // Written short on purpose: a rest longer than the note after it.
      quick[i] = m && rest > (noteEnd(n) - n.start) * 0.9 && sec < 0.22 ? 1 : 0;
      gain[i] = quick[i] ? 0 : (d >= w.leap ? 1 : d >= 3 ? 0.45 : 0) * (hand === 'L' ? 1 : 0.55) + (rest > eps && rest < song.ppq * 2 ? 0.3 : 0) - (hand === 'L' && m && d && d <= 2 && rest < song.ppq ? w.walk : 0);
    });
  }

  // Best plan by dynamic programming: each stretch is either held or left open.
  const N = slots.length, best = new Float64Array(N + 1), back = new Int32Array(N + 1), held = new Uint8Array(N + 1);
  for (let j = 1; j <= N; j++) best[j] = -Infinity;
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j <= Math.min(N, i + 32); j++) { const v = best[i] + w.off * (j - i) - w.open; if (v > best[j]) { best[j] = v; back[j] = i; held[j] = 0; } }
    const ring: Note[] = []; let score = -w.press + (barStart.has(slots[i].from) ? w.bar : 0), low = 999, sounded = 0;
    const t0 = tempo.toSec(slots[i].from);
    // Notes still held by the fingers when the foot goes down ring on too.
    for (let j = i; j < N && j < i + 24; j++) {
      const s = slots[j];
      if (j > i && barStart.has(s.from)) score -= w.long;
      if (free && j > i && tempo.toSec(s.from) - t0 > FREE.hold) score -= FREE.long;
      for (const k of s.notes) {
        const n = notes[k]; sounded++;
        score += (free ? FREE.gain : 0) + gain[k] * w.hold - quick[k] * w.staccato;
        let clash = 0; const air = 1 - w.high * Math.max(0, Math.min(1, (n.pitch - 62) / 18));
        for (const o of ring) {
          const d = Math.abs(o.pitch - n.pitch); if (!d) continue;
          const lowish = Math.max(0, Math.min(1, (64 - Math.min(o.pitch, n.pitch)) / 20));
          if (d === 1) clash += w.semi * (1 + lowish * w.low); else if (d === 2) clash += w.tone * (1 + lowish * w.low);
          else if (d === 11 || d === 13) clash += w.semi * 0.3;
        }
        score -= Math.min(clash, 4) * air;
        if (n.pitch < low - 0.5 && low < 60 && !ring.some(o => (o.pitch - n.pitch) % 12 === 0)) score -= w.bass;
        low = Math.min(low, n.pitch);
        ring.push(n);
      }
      if (!sounded) break;
      const sec = tempo.toSec(s.to) - t0;
      if (sec > 9) break;
      if (best[i] + score > best[j + 1]) { best[j + 1] = best[i] + score; back[j + 1] = i; held[j + 1] = 1; }
      if (score < -12) break;
    }
  }
  const out: { from: number; to: number }[] = [];
  for (let j = N; j > 0; j = back[j]) if (held[j]) out.push({ from: slots[back[j]].from, to: Math.min(slots[j - 1].to, song.endTick) });
  out.reverse();
  // Nothing new sounds between two spans: keep holding, then change.
  for (let i = 0; i + 1 < out.length; i++) if (out[i + 1].from - out[i].to < song.ppq * 4 && !notes.some(n => n.start >= out[i].to - eps && n.start < out[i + 1].from - eps)) out[i].to = out[i + 1].from;
  // A piece that wants it only here and there is better without.
  const total = out.reduce((a, s) => a + s.to - s.from, 0);
  return total < song.endTick * (free ? FREE.few : 0.12) ? [] : out;
}

const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
/** Presses that ran many harmonies together. `usual` presses are how this player pedals elsewhere. */
export function blurs(feet: [number, number][], keys: { t: number; pitch: number; vel: number }[]): { from: number; to: number; changes: number }[] {
  const usual = middle(feet.map(f => f[1] - f[0]));
  return feet.filter(([a, b]) => b - a > Math.max(5, usual * 4)).map(([a, b]) => {
    // Second by second: does the new second share its notes with the one before?
    let last: Float64Array | null = null, changes = 0;
    for (let t = a; t < b; t++) { const c = new Float64Array(12); let n = 0; for (const k of keys) if (k.t >= t && k.t < t + 1 && k.vel >= 20) { c[k.pitch % 12] += k.vel; n++; } if (n < 2) continue; if (last) { let x = 0, y = 0, z = 0; for (let i = 0; i < 12; i++) { x += c[i] * last[i]; y += c[i] ** 2; z += last[i] ** 2; } if (x / Math.sqrt(y * z) < 0.75) changes++; } last = c; }
    return { from: a, to: b, changes };
  }).filter(x => x.changes >= 4);
}

