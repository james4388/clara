import type { MeterEvent, Song, TempoEvent } from './types.ts';

/** Converts between ticks (musical time) and seconds at written tempo. */
export class TempoMap {
  private readonly ticks: number[] = [];
  private readonly secs: number[] = [];
  private readonly perTick: number[] = [];

  constructor(tempos: TempoEvent[], ppq: number) {
    const list = [...tempos].sort((a, b) => a.tick - b.tick);
    if (!list.length || list[0].tick > 0) list.unshift({ tick: 0, bpm: list[0]?.bpm ?? 120 });
    let sec = 0;
    for (let i = 0; i < list.length; i++) {
      if (i) sec += (list[i].tick - list[i - 1].tick) * this.perTick[this.perTick.length - 1];
      this.ticks.push(list[i].tick);
      this.secs.push(sec);
      this.perTick.push(60 / (Math.max(1, list[i].bpm) * ppq));
    }
  }

  private find(arr: number[], v: number): number {
    let lo = 0, hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (arr[mid] <= v) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  toSec(tick: number): number {
    const i = this.find(this.ticks, tick);
    return this.secs[i] + (tick - this.ticks[i]) * this.perTick[i];
  }

  toTick(sec: number): number {
    const i = this.find(this.secs, sec);
    return this.ticks[i] + (sec - this.secs[i]) / this.perTick[i];
  }

  bpmAt(tick: number, ppq: number): number {
    return 60 / (this.perTick[this.find(this.ticks, tick)] * ppq);
  }
}

export interface Bar {
  index: number;
  start: number;
  end: number;
  num: number;
  den: number;
  /** Length of one felt beat: a dotted quarter in 6/8, a quarter in 4/4. */
  beat: number;
}

/** Lays bars over the whole song from its time signatures. */
export function buildBars(meters: MeterEvent[], ppq: number, endTick: number): Bar[] {
  const list = [...meters].sort((a, b) => a.tick - b.tick);
  if (!list.length || list[0].tick > 0) list.unshift({ tick: 0, num: 4, den: 4 });
  const bars: Bar[] = [];
  for (let i = 0; i < list.length; i++) {
    const { num, den } = list[i];
    const stop = i + 1 < list.length ? list[i + 1].tick : Math.max(endTick, 1);
    const unit = (ppq * 4) / den;
    const len = Math.max(1, unit * num);
    const compound = den >= 8 && num % 3 === 0 && num > 3;
    const beat = compound ? unit * 3 : den === 8 && num === 3 ? unit * 3 : unit;
    for (let t = list[i].tick; t < stop; t += len) {
      const last = i + 1 < list.length;
      bars.push({ index: bars.length, start: t, end: last ? Math.min(t + len, stop) : t + len, num, den, beat });
    }
  }
  return bars;
}

export function barAt(bars: Bar[], tick: number): Bar {
  let lo = 0, hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid].start <= tick) lo = mid; else hi = mid - 1;
  }
  return bars[lo];
}

export function songTimes(song: Song) {
  return { tempo: new TempoMap(song.tempos, song.ppq), bars: buildBars(song.meters, song.ppq, song.endTick) };
}
