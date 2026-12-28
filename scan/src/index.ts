/**
 * Sheet music from photos. `lookAt` judges a photo at once, `readPage` reads one, `writeScore` joins pages into
 * MusicXML with the way back from every note and bar to its place on the photo.
 */
export { fromRgba } from './image.ts';
export type { Gray } from './image.ts';
export { SOFT, lookAt } from './look.ts';
export type { Look } from './look.ts';
export { ortNets } from './nets.ts';
export type { Nets, Ort, Tokens } from './nets.ts';
import type { Gray } from './image.ts';
import { lookAt } from './look.ts';
import { PART } from './nets.ts';
import type { Nets } from './nets.ts';
import { markParts, straighten } from './page.ts';
import type { Back } from './page.ts';
import { layOut, toMusicXml } from './score.ts';
import type { ScoreNote } from './score.ts';
import { barLineNear, cutOut, findTracks, groupRows } from './staffs.ts';
import type { Cut } from './staffs.ts';
import { agreeOnKeys, decode, heights, tidy } from './symbols.ts';
import type { Sym } from './symbols.ts';

type Point = [number, number];
/** One line of music as it was read. Places are parts of the photo's width and height, from 0 to 1. */
export interface Line { pair: boolean; t: number[]; at: number[]; /** The photo's points under a grid on the straightened line, for finding places again. */ grid: Grid }
/** `p` holds points for every `sx` across and `sy` down, row by row. */
interface Grid { nx: number; ny: number; sx: number; sy: number; p: number[] }
export interface PageRead { lines: Line[]; /** Other staves on the page, such as a singer's, that were left out. */ left: number }

export async function readPage(photo: Gray, nets: Nets, step: (done: number) => void = () => {}): Promise<PageRead> {
  const { tracks, scale } = lookAt(photo), { page, back } = straighten(photo, tracks, scale);
  step(0.03);
  const m = await markParts(page, nets, d => step(0.03 + 0.37 * d)), rows = groupRows(findTracks(m, page.w, page.h), m, page.w, page.h);
  const all = cutOut(rows, page, m), cuts = all.filter(c => c.pair || (rows[c.row].pair < 0 && c.part === 0)), lines: Line[] = [];
  for (const [i, c] of cuts.entries()) {
    const r = await nets.read(c.picture.d);
    const high = heights(r);
    for (let k = 0; k < r.t.length; k += 6) if (r.t[k] >= 4 && r.t[k] <= 9) r.at[k / 3] = barLineNear(c, r.at[k / 3]); else if (high[k / 6] === high[k / 6]) { r.at[k / 3 + 1] = (r.t[k + 5] > 2 ? c.bottom : c.top + 4 * c.unit) - (high[k / 6] * c.unit) / 2; ontoHead(r.at, k / 3, c, m, page); }
    lines.push({ pair: c.pair, t: [...r.t], at: [...r.at].map(v => Math.round(v * 10) / 10), grid: grid(c.back, back, photo) });
    step(0.4 + (0.6 * (i + 1)) / cuts.length);
  }
  return { lines, left: all.length - cuts.length };
}
/** The reader points roughly from left to right, and the pitch says how high. From there a note's place moves onto the notehead. */
function ontoHead(at: Float32Array, i: number, c: Cut, m: Uint8Array, page: Gray) {
  const p = c.back(at[i], at[i + 1]), q = c.back(at[i] + 1, at[i + 1]), k = Math.hypot(q[0] - p[0], q[1] - p[1]), u = c.unit * k; let [x, y] = p;
  for (let n = 0; n < 4; n++) {
    let sx = 0, sy = 0, sum = 0; const w = (n ? 0.8 : 1.4) * u, h = 0.45 * u;
    for (let Y = Math.max(0, Math.round(y - h)); Y <= Math.min(page.h - 1, y + h); Y++) for (let X = Math.max(0, Math.round(x - w)); X <= Math.min(page.w - 1, x + w); X++) if (m[Y * page.w + X] === PART.head) { sx += X; sy += Y; sum++; }
    if (sum < 0.1 * u * u) return; x = sx / sum; y = sy / sum;
  }
  at[i] += (x - p[0]) / k; at[i + 1] += (y - p[1]) / k;
}
function grid(cut: Back, page: Back, photo: Gray): Grid {
  const nx = 33, ny = 9, sx = 40, sy = 32, p: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = page(...cut(i * sx, j * sy)); p.push(Math.round((a[0] / photo.w) * 1e5) / 1e5, Math.round((a[1] / photo.h) * 1e5) / 1e5); }
  return { nx, ny, sx, sy, p };
}
function find(g: Grid, x: number, y: number): Point {
  const a = Math.max(0, Math.min(g.nx - 1.001, x / g.sx)), b = Math.max(0, Math.min(g.ny - 1.001, y / g.sy)), i = Math.floor(a), j = Math.floor(b), f = a - i, e = b - j, k = 2 * (j * g.nx + i), l = k + 2 * g.nx, q = g.p;
  const v = (o: number) => (q[k + o] * (1 - f) + q[k + 2 + o] * f) * (1 - e) + (q[l + o] * (1 - f) + q[l + 2 + o] * f) * e;
  return [v(0), v(1)];
}

/** Where a bar is on the photos, its four corners going round, and whether its lengths fail to add up. */
export interface ScanBar { page: number; corners: [Point, Point, Point, Point]; odd: boolean }
export interface Score { xml: string; /** Places of the notes n0, n1 and so on. */ notes: { page: number; at: Point; bar: number }[]; bars: ScanBar[] }

export function writeScore(pages: PageRead[], title: string): Score {
  const lines = pages.flatMap((p, page) => p.lines.map(l => ({ ...l, page })));
  const syms: Sym[] = agreeOnKeys(lines.map((l, row) => decode({ t: Int32Array.from(l.t), at: Float32Array.from(l.at) }, row, l.pair))).flat();
  if (!syms.some(s => s.r.startsWith('note'))) throw new Error('No notes were found on this picture.');
  const bars = layOut(tidy(syms)), { xml, notes } = toMusicXml(bars, title), barOf = new Map<ScoreNote, number>();
  bars.forEach((b, i) => { for (const n of b.notes) barOf.set(n, i); });
  return {
    xml, notes: notes.map(n => { const l = lines[n.sym.row]; return { page: l.page, at: find(l.grid, n.sym.x, n.sym.y), bar: barOf.get(n)! }; }),
    bars: bars.map(b => { const l = lines[b.row], x0 = b.x0, x1 = b.x1 > x0 ? b.x1 : Math.max(x0 + 40, ...b.notes.map(n => n.sym.x + 30)); return { page: l.page, odd: b.odd, corners: [find(l.grid, x0, 8), find(l.grid, x1, 8), find(l.grid, x1, 248), find(l.grid, x0, 248)] }; }),
  };
}
