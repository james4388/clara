/** The sheet reader as the screens see it: is it here, fetch it, look at a photo, read a page. */
import { can, fromB64, native, onNative, toB64 } from '../../app/src/platform.ts';
import { DATA } from '../../app/src/app.ts';
import { FILES } from '../src/files.ts';
import type { Look, PageRead, Tokens } from '../src/index.ts';

/** What came of looking at a photo: staves as lines of points, in parts of its width and height. */
export interface Seen { look: Look; staves: [number, number][][]; reach: number[] }

/** `device` runs the networks itself (Android), `page` runs them here with files the shell keeps (iPad), or files beside the page while developing. */
const how: 'device' | 'page' | null = can('scan') ? 'device' : can('scanfiles') || location.hostname === 'localhost' ? 'page' : null;
export const possible = how !== null;

type Msg = { type: 'scan'; ready: boolean } | { type: 'scanGet'; got: number; done?: boolean; error?: string } | { type: 'scanDone'; id: number; data?: string; t?: number[]; at?: number[]; error?: string };
const listen = (f: (m: Msg) => void) => onNative(m => f(m as unknown as Msg));

let known: boolean | null = null;
export async function ready(): Promise<boolean> {
  if (!how) return false;
  if (known) return true;
  if (!can('scan') && !can('scanfiles')) { known = await fetch('scan/seg.zip', { method: 'HEAD' }).then(r => r.ok, () => false); return known; }
  return new Promise(ok => { const off = listen(m => { if (m.type === 'scan') { off(); ok(known = m.ready); } }); native('scan.state'); });
}
/** Fetches the reader's files. Returns a way to stop. */
export function get(step: (got: number) => void, end: (error?: string) => void): () => void {
  const off = listen(m => { if (m.type !== 'scanGet') return; if (m.done) { off(); known = true; end(); } else if (m.error) { off(); end(m.error); } else step(m.got); });
  native('scan.get', { files: FILES });
  return () => { off(); native('scan.stop'); };
}
export function remove(): void { native('scan.drop'); known = false; }

async function file(name: string): Promise<Uint8Array> {
  const r = await fetch(name === 'wasm' ? 'scan/ort.wasm.gz' : `scan/${name}.zip`); if (!r.ok) throw new Error('The sheet reader could not be opened.');
  if (name !== 'wasm') return new Uint8Array(await r.arrayBuffer());
  const b = new Uint8Array(await r.arrayBuffer());
  return b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : b;
}

let worker: Worker | null = null, count = 1;
const jobs = new Map<number, { ok(v: unknown): void; no(e: Error): void; step?(d: number): void }>();
const asked = new Map<number, number>();
function start(): Worker {
  if (worker) return worker;
  const url = URL.createObjectURL(new Blob([DATA.scanWorker ?? ''], { type: 'text/javascript' }));
  const w = worker = new Worker(url);
  w.onmessage = async e => {
    const m = e.data as { ask?: string; id: number; data?: unknown; value?: unknown; error?: string; done?: number; failed?: string };
    if (m.ask === 'file') { try { const v = await file(m.data as string); w.postMessage({ answer: m.id, value: v }, [v.buffer]); } catch (x) { stop((x as Error).message); } return; }
    if (m.ask) { asked.set(m.id, m.id); native(m.ask === 'segment' ? 'scan.segment' : 'scan.read', { id: m.id, data: toB64(m.data as Uint8Array) }); return; }
    if (m.failed) { stop(m.failed); return; }
    const j = jobs.get(m.id); if (!j) return;
    if (m.done !== undefined) { j.step?.(m.done); return; }
    jobs.delete(m.id); if (m.error) j.no(new Error(m.error)); else j.ok(m.value);
  };
  w.onerror = () => stop('Reading stopped. There may not be enough free memory.');
  return w;
}
listen(m => {
  if (m.type !== 'scanDone' || !asked.delete(m.id)) return;
  if (m.error) { stop(m.error); return; }
  const value: Uint8Array | Tokens = m.data !== undefined ? fromB64(m.data) : { t: Int32Array.from(m.t ?? []), at: Float32Array.from(m.at ?? []) };
  worker?.postMessage({ answer: m.id, value });
});
/** Ends whatever is going on and gives the memory back. */
export function stop(why = ''): void {
  worker?.terminate(); worker = null; asked.clear(); if (can('scan')) native('scan.rest');
  const all = [...jobs.values()]; jobs.clear(); for (const j of all) j.no(new Error(why));
}
const run = <T>(what: 'look' | 'read', p: ImageData, step?: (d: number) => void) => new Promise<T>((ok, no) => {
  const id = count++; jobs.set(id, { ok: ok as (v: unknown) => void, no, step });
  start().postMessage({ id, do: what, w: p.width, h: p.height, rgba: p.data, how: how === 'device' ? 'native' : 'web' }, [p.data.buffer]);
});
export const look = (p: ImageData) => run<Seen>('look', p);
export const read = (p: ImageData, step: (d: number) => void) => run<PageRead>('read', p, step);
