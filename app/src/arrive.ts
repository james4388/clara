/** Song files that come from outside: another app, or dropped on the page. Nothing of the screen in here. */
import type { NativeMsg } from './platform.ts';

export interface Arrival { name: string; /** Null when the device could not read it. */ data: Uint8Array | null }
type OpenMsg = Extract<NativeMsg, { type: 'open' }>;

/** Files sent together are opened together. The shell says with each one how many are still to come. */
export class Arrivals {
  private got: Arrival[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private busy: Promise<void> = Promise.resolve();
  private readonly take: (files: Arrival[]) => Promise<void>;
  private readonly patience: number;
  /** `patience`: how long to wait for a slow one before going on with the rest. */
  constructor(take: (files: Arrival[]) => Promise<void>, patience = 3000) { this.take = take; this.patience = patience; }
  add(m: OpenMsg, decode: (s: string) => Uint8Array): void {
    this.got.push({ name: m.name, data: m.data === undefined ? null : decode(m.data) });
    clearTimeout(this.timer);
    if (m.left) this.timer = setTimeout(() => this.go(), this.patience); else this.go();
  }
  private go() { const files = this.got; this.got = []; if (files.length) this.busy = this.busy.then(() => this.take(files)).catch(() => {}); }
}

/** The song that was made from this very file, if it is still as it came. */
export function sameFile<T extends { data: Uint8Array }>(songs: T[], data: Uint8Array): T | undefined {
  return songs.find(s => s.data.length === data.length && s.data.every((x, i) => x === data[i]));
}
