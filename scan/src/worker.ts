/** Does the looking and reading away from the screen, so the app stays quick. Built into one piece of text by tools/build.mjs. */
import * as ort from 'onnxruntime-web/wasm';
import { fromRgba, lookAt, ortNets, readPage } from './index.ts';
import type { Gray, Nets, Tokens } from './index.ts';
import { unpack } from './files.ts';
import { outline } from './staffs.ts';

const post = (m: unknown, move: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, move);
const waiting = new Map<number, (v: never) => void>(); let next = 1;
/** Asks the page for something only it can reach: the device's own reader, or a file. */
const ask = <T>(what: string, data?: unknown): Promise<T> => new Promise(ok => { const id = next++; waiting.set(id, ok as (v: never) => void); post({ ask: what, id, data }); });

const native: Nets = { segment: t => ask<Uint8Array>('segment', t), read: s => ask<Tokens>('read', s) };
let own: Nets | null = null;
function web(): Nets {
  return own ??= ortNets(ort, async w => {
    if (!ort.env.wasm.wasmBinary) { ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmBinary = (await ask<Uint8Array>('file', 'wasm')).slice().buffer as ArrayBuffer; }
    return ort.InferenceSession.create(await unpack(await ask<Uint8Array>('file', w)), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }) as never;
  });
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data as { answer?: number; value?: never; error?: string; id: number; do: 'look' | 'read'; w: number; h: number; rgba: Uint8ClampedArray; how: 'native' | 'web' };
  if (m.answer) { const f = waiting.get(m.answer); waiting.delete(m.answer); if (m.error) post({ failed: m.error }); else f?.(m.value!); return; }
  try {
    const photo: Gray = fromRgba(m.w, m.h, m.rgba);
    if (m.do === 'look') { const { look, tracks, scale } = lookAt(photo); post({ id: m.id, value: { look, staves: tracks.map(t => outline(t).map(([x, y]) => [(x * scale) / m.w, (y * scale) / m.h])), reach: tracks.map(t => (2 * t.u * scale) / m.h) } }); return; }
    post({ id: m.id, value: await readPage(photo, m.how === 'native' ? native : web(), done => post({ id: m.id, done })) });
  } catch (x) { post({ id: m.id, error: (x as Error).message || 'Reading stopped.' }); }
};
