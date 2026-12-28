/** A first look at a photo, right after it is taken and before any reading: is it good enough, and if not, why. */
import { resize } from './image.ts';
import type { Gray } from './image.ts';
import { PART } from './nets.ts';
import { PAGE } from './page.ts';
import { findTracks } from './staffs.ts';
import type { Track } from './staffs.ts';

export interface Look {
  /** Staves seen, their distance between lines at reading size, tilt in degrees, how clear lines are against the paper (0 to 1), brightness of the paper. */
  staves: number; unit: number; /** The same distance on the photo itself. */ real: number; tilt: number; clear: number; bend: number; light: number; pixels: number;
  /** How crisp stems and bar lines are, for each staff, 0 to 1. Shows a shaken hand, which staff lines hide. */
  sharp: number[];
  /** What to tell the person, worst first. Nothing means it looks good. */
  notes: { what: 'none' | 'blur' | 'far' | 'tilt' | 'bend' | 'dark' | 'small'; bad: boolean }[];
}

export function lookAt(photo: Gray): { look: Look; tracks: Track[]; scale: number } {
  const p = resize(photo, PAGE, Math.round((photo.h * PAGE) / photo.w)), { w, h, d } = p, m = new Uint8Array(w * h);
  // Dark, thin and flat: a point darker than the paper a little above and below it.
  const reach = 5;
  for (let y = reach; y < h - reach; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = d[i], up = d[i - reach * w], down = d[i + reach * w], paper = up < down ? up : down;
    if (paper - v > Math.max(8, paper * 0.07)) m[i] = PART.line;
  }
  const ts = findTracks(m, w, h).filter(t => t.mid.length * 8 > 0.15 * w);
  let tilt = 0, bend = 0; const all: number[] = [];
  const hist = new Int32Array(256); for (let i = 0; i < d.length; i += 7) hist[d[i]]++;
  for (const t of ts) {
    const a = t.mid[0], z = t.mid.at(-1)!, k = (z - a) / (t.mid.length - 1); tilt += (Math.atan(k / 8) * 180) / Math.PI;
    bend = Math.max(bend, ...t.mid.map((y, i) => Math.abs(y - a - k * i) / t.u));
    for (let i = 2; i < t.mid.length - 2; i += 3) for (let l = -2; l <= 2; l++) {
      const x = (t.from + i) * 8 + 4, y = t.mid[i] + l * t.unit[i], g = y + (l < 2 ? 0.5 : -0.5) * t.unit[i];
      let lo = 255; for (let e = -2; e <= 2; e++) { const q = d[Math.round(y + e) * w + x]; if (q < lo) lo = q; }
      const hi = d[Math.round(g) * w + x]; if (hi >= lo) all.push((hi - lo) / Math.max(20, hi));
    }
  }
  all.sort((x, y) => x - y);
  const unit = ts.length ? ts.map(t => t.u).sort((a, b) => a - b)[ts.length >> 1] : 0, light = at(hist, 0.75), clear = all.length ? all[all.length >> 1] : 0;
  tilt = ts.length ? tilt / ts.length : 0;
  const look: Look = { staves: ts.length, unit, real: (unit * photo.w) / w, tilt, clear, bend, light, pixels: Math.min(photo.w, photo.h), sharp: ts.map(t => crisp(p, t)), notes: [] };
  look.notes = judge(look);
  return { look, tracks: ts, scale: photo.w / w };
}
/** The steepest changes from left to right between the staff lines, where stems and bar lines cross. */
function crisp(p: Gray, t: Track): number {
  const { w, d } = p, all: number[] = [];
  t.mid.forEach((mid, i) => { for (const l of [-1.5, -0.5, 0.5, 1.5]) {
    const r = Math.round(mid + l * t.unit[i]) * w, e = Math.max(1, Math.round(0.1 * t.unit[i]));
    for (let x = (t.from + i) * 8; x < (t.from + i + 1) * 8; x++) { const a = d[r + x - e], b = d[r + x + e]; all.push(Math.abs(a - b) / Math.max(a, b, 40)); }
  } });
  return all.sort((a, b) => a - b)[Math.floor(all.length * 0.995)] ?? 0;
}
/** Staves softer than this lose notes. */
export const SOFT = 0.3;
const at = (h: Int32Array, part: number) => { let sum = 0; for (const v of h) sum += v; let s = 0; for (let i = 0; i < 256; i++) { s += h[i]; if (s >= part * sum) return i; } return 255; };

/** Where reading gets worse, measured by blurring, shrinking, turning and darkening photos of pages with known notes. */
function judge(l: Look): Look['notes'] {
  const out: Look['notes'] = [], say = (what: Look['notes'][number]['what'], bad: boolean) => out.push({ what, bad });
  if (!l.staves) { say(l.light < 60 ? 'dark' : 'none', true); return out; }
  const low = Math.min(...l.sharp), mild = l.sharp.filter(v => v < 0.36).length;
  if (low < SOFT || l.clear < 0.09) say('blur', true); else if (mild || l.clear < 0.12) say('blur', false);
  if (l.real < 9) say(l.pixels < 1100 ? 'small' : 'far', l.real < 7);
  if (l.light < 70) say('dark', l.light < 45);
  if (l.bend > 3) say('bend', l.bend > 6);
  if (Math.abs(l.tilt) > 14) say('tilt', Math.abs(l.tilt) > 25);
  return out.sort((a, b) => Number(b.bad) - Number(a.bad));
}
