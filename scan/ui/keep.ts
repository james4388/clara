/** Photos of scanned songs and where each note and bar is on them, kept on the device beside the song. */
export interface Kept {
  id: string; photos: Blob[];
  /** Start, pitch, page, and place on the photo (parts of its width and height). */
  notes: [number, number, number, number, number][];
  bars: { tick: number; len: number; page: number; corners: [number, number][]; odd: boolean; ok?: boolean }[];
}
const mem = new Map<string, Kept>();
let open: Promise<IDBDatabase> | null = null;
const db = () => (open ??= new Promise((ok, no) => { const r = indexedDB.open('clara-scans', 1); r.onupgradeneeded = () => r.result.createObjectStore('scans', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { const d = await db(); return new Promise((ok, no) => { const r = f(d.transaction('scans', mode).objectStore('scans')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
export async function keep(k: Kept): Promise<void> { mem.set(k.id, k); try { await tx('readwrite', s => s.put(k)); } catch { /* this visit only */ } }
export async function kept(id: string): Promise<Kept | null> { const m = mem.get(id); if (m) return m; try { return (await tx('readonly', s => s.get(id) as IDBRequest<Kept | undefined>)) ?? null; } catch { return null; } }
export async function drop(id: string): Promise<void> { mem.delete(id); try { await tx('readwrite', s => s.delete(id)); } catch { /* nothing kept */ } }
