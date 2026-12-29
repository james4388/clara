/** Finding songs in the library by what somebody types. No screen in here. */

/** What a song can be found by. `also` holds words that are not on its card, such as "recording". */
export interface Findable { title: string; composer: string; also?: string; level?: number | null }

const LETTERS: Record<string, string> = { đ: 'd', ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', ı: 'i', '♯': ' sharp ', '♭': ' flat ' };
/** Lower case, no accents, no punctuation, and a gap between letters and numbers: "Gymnopédie No.1" becomes "gymnopedie no 1". */
export function plain(text: string): string {
  return text.toLowerCase().replace(/\b([a-g])#/g, '$1 sharp ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đßøæœłı♯♭]/g, c => LETTERS[c])
    .replace(/['’`]/g, '').replace(/(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, '$&\u0020').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export interface Query { words: string[]; level: number | null; /** The last word may still be on its way. */ open: boolean }
/** "bach level 3" asks for the word and the level. The word "level" alone says nothing yet. */
export function readQuery(text: string): Query {
  const words = plain(text).split(' ').filter(Boolean); let level: number | null = null;
  for (let i = words.length - 1; i >= 0; i--) if (words[i] === 'level') { if (/^[1-9]$/.test(words[i + 1] ?? '')) level = Number(words.splice(i, 2)[1]); else if (i === words.length - 1) words.splice(i, 1); }
  return { words, level, open: !/[\s\p{P}]$/u.test(text) };
}

/** The words of a text. "J. S. Bach" also counts as "js". */
const wordsOf = (text: string) => { const p = plain(text), run = p.match(/\b\p{L}(?: \p{L}\b)+/gu) ?? []; return [...p.split(' '), ...run.map(r => r.replace(/ /g, ''))]; };

interface Entry<T> { item: T; title: string[]; rest: string[]; all: string }
/** How well a word fits a list of words: 3 the whole word, 2 its start, 1 somewhere inside, 0 not at all. */
function fit(word: string, among: string[], open: boolean): number {
  const number = /^\p{N}/u.test(word); let best = 0;
  for (const w of among) {
    if (w === word) return 3;
    // "No. 2" is not "No. 28", unless the 8 may still come. A digit in the middle of a number is chance.
    if (number ? open && w.startsWith(word) : w.startsWith(word)) best = 2; else if (!number && !best && word.length > 1 && w.includes(word)) best = 1;
  }
  return best;
}
/** Letters to change until `word` is the start of `other`. */
function slips(word: string, other: string): number {
  let row = Array.from({ length: other.length + 1 }, (_, i) => i);
  for (let i = 1; i <= word.length; i++) { const next = [i]; for (let j = 1; j <= other.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (word[i - 1] === other[j - 1] ? 0 : 1)); row = next; }
  return Math.min(...row);
}
const allowed = (word: string) => (/^\p{N}/u.test(word) || word.length < 4 ? 0 : word.length < 7 ? 1 : 2);

export interface Found<T> { items: T[]; /** Nothing fits as typed; these are spelled nearly the same. */ close: boolean }

export class SongIndex<T> {
  private readonly entries: Entry<T>[];
  private readonly level: (t: T) => number | null;
  /** `level` is asked at each search, because levels change and arrive late. */
  constructor(items: T[], read: (t: T) => Findable, level: (t: T) => number | null = t => read(t).level ?? null) {
    this.level = level;
    this.entries = items.map(item => { const f = read(item), rest = wordsOf(`${f.composer ?? ''} ${f.also ?? ''}`); return { item, title: wordsOf(f.title), rest, all: plain(f.title) }; });
  }
  /** Every word has to be there, in any order. The best fits come first; equal ones keep the order they came in. */
  find(text: string): Found<T> {
    const q = readQuery(text), whole = q.words.join(' '), on = (e: Entry<T>) => q.level === null || Math.round(this.level(e.item) ?? 0) === q.level;
    if (!q.words.length) return { items: this.entries.filter(on).map(e => e.item), close: false };
    const good: { e: Entry<T>; score: number }[] = [];
    for (const e of this.entries) {
      if (!on(e)) continue;
      let score = e.all === whole ? 100 : e.all.startsWith(whole) ? 50 : 0, ok = true;
      for (const [i, w] of q.words.entries()) { const open = q.open && i === q.words.length - 1, s = Math.max(fit(w, e.title, open) * 2, fit(w, e.rest, open) * 2 - 1); if (s <= 0) { ok = false; break; } score += s; }
      if (ok) good.push({ e, score });
    }
    if (good.length) return { items: good.sort((a, b) => b.score - a.score).map(x => x.e.item), close: false };
    if (!q.words.some(allowed)) return { items: [], close: false };
    const near: { e: Entry<T>; off: number }[] = [];
    for (const e of this.entries) {
      if (!on(e)) continue;
      const words = [...e.title, ...e.rest]; let off = 0;
      for (const [i, w] of q.words.entries()) { if (fit(w, words, q.open && i === q.words.length - 1)) continue; const n = allowed(w) ? Math.min(...words.map(x => slips(w, x))) : Infinity; if (n > allowed(w)) { off = Infinity; break; } off += n; }
      if (off < Infinity) near.push({ e, off });
    }
    return { items: near.sort((a, b) => a.off - b.off).map(x => x.e.item), close: near.length > 0 };
  }
}
