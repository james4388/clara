import { evenLight, gray, remap, resize } from './image.ts';
import type { Gray } from './image.ts';
import { TILE } from './nets.ts';
import type { Nets } from './nets.ts';
import { outline } from './staffs.ts';
import type { Track } from './staffs.ts';

/** The width at which pages are looked at: staff lines come out about 1 to 3 points thick. */
export const PAGE = 1920;

export type Back = (x: number, y: number) => [number, number];

/** Cuts the music out of a photo and turns it level, so that every page reaches the reader at about the same size. */
export function straighten(photo: Gray, tracks: Track[], scale: number): { page: Gray; back: Back } {
  if (!tracks.length) {
    const h = Math.round((photo.h * PAGE) / photo.w), k = photo.w / PAGE;
    return { page: evenLight(resize(photo, PAGE, h)), back: (x, y) => [x * k, y * k] };
  }
  const pts = tracks.map(outline), slope = pts.reduce((s, p) => s + Math.atan2(p[4][1] - p[0][1], p[4][0] - p[0][0]), 0) / pts.length, c = Math.cos(slope), s = Math.sin(slope);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const u = tracks.map(t => t.u).sort((a, b) => a - b)[tracks.length >> 1];
  for (const p of pts) for (const [x, y] of p) { const a = x * c + y * s, b = y * c - x * s; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  // Room for a line of music that the first look missed.
  x0 -= 9 * u; x1 += 8 * u; y0 -= 26 * u; y1 += 26 * u;
  const k = (x1 - x0) / PAGE, h = Math.min(4000, Math.round((y1 - y0) / k));
  const back: Back = (x, y) => { const a = x0 + x * k, b = y0 + y * k; return [(a * c - b * s) * scale, (a * s + b * c) * scale]; };
  const zoom = k * scale > 1.25 ? 2 : 1;
  let page = remap(photo, PAGE * zoom, h * zoom, (x, y, o) => { const p = back((x + 0.5) / zoom, (y + 0.5) / zoom); o[0] = Math.max(0, Math.min(photo.w - 1, p[0] - 0.5)); o[1] = Math.max(0, Math.min(photo.h - 1, p[1] - 0.5)); });
  if (zoom === 2) { const g = gray(PAGE, h), W = PAGE * 2; for (let y = 0; y < h; y++) for (let x = 0; x < PAGE; x++) { const i = 2 * y * W + 2 * x; g.d[y * PAGE + x] = (page.d[i] + page.d[i + 1] + page.d[i + W] + page.d[i + W + 1] + 2) >> 2; } page = g; }
  return { page: evenLight(page), back };
}

/** Marks lines, noteheads, stems, clefs and signs on a whole page. */
export async function markParts(page: Gray, nets: Nets, step: (done: number) => void = () => {}): Promise<Uint8Array> {
  const out = new Uint8Array(page.w * page.h), jobs: { x: number; y: number }[] = [], batch = 6;
  for (let y = 0; y < page.h; y += TILE) for (let x = 0; x < page.w; x += TILE) jobs.push({ x: Math.max(0, Math.min(x, page.w - TILE)), y: Math.max(0, Math.min(y, page.h - TILE)) });
  for (let k = 0; k < jobs.length; k += batch) {
    const part = jobs.slice(k, k + batch), t = new Uint8Array(part.length * TILE * TILE).fill(255);
    part.forEach((j, n) => { for (let r = 0; r < TILE && j.y + r < page.h; r++) t.set(page.d.subarray((j.y + r) * page.w + j.x, (j.y + r) * page.w + Math.min(page.w, j.x + TILE)), (n * TILE + r) * TILE); });
    const m = await nets.segment(t);
    part.forEach((j, n) => { for (let r = 0; r < TILE && j.y + r < page.h; r++) out.set(m.subarray((n * TILE + r) * TILE, (n * TILE + r) * TILE + Math.min(TILE, page.w - j.x)), (j.y + r) * page.w + j.x); });
    step(Math.min(1, (k + batch) / jobs.length));
  }
  return out;
}
