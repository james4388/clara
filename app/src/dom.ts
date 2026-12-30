type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown> & { class?: string };

/** Small element builder: h('button.big', { onclick }, 'Play'). */
export function h<K extends keyof HTMLElementTagNameMap = 'div'>(tag: K | `${K}.${string}`, props?: Props | Child | Child[], ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const [name, ...cls] = (tag as string).split('.');
  const el = document.createElement(name) as HTMLElementTagNameMap[K];
  if (cls.length) el.className = cls.join(' ');
  if (props !== null && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'class') el.classList.add(...String(v).split(' ').filter(Boolean));
      else if (k === 'style') el.style.cssText = String(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  } else kids.unshift(props as Child);
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}

const P: Record<string, string> = {
  camera: '<path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2.5h5L16 6.5h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.7" r="3.4"/>',
  turn: '<path d="M19 12a7 7 0 1 1-2.2-5.1M19 3.5v4h-4"/>',
  play: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  restart: '<path d="M6 5v14M19 6.2v11.6L9.5 12z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  loop: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>',
  metronome: '<path d="M9 3h6l4 18H5zM12 15l6-10M6.5 15h11"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  plug: '<path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.5V21"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5"/>',
  edit: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>',
  hand: '<path d="M7.5 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12V8.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-5-2.7L4 14a1.6 1.6 0 0 1 2.6-1.8z"/>',
  undo: '<path d="M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  save: '<path d="M12 4v11M7.5 11L12 15.5 16.5 11M5 20h14"/>', open: '<path d="M12 16V5M7.5 9L12 4.5 16.5 9M5 20h14"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.500 9.700l5.900-.8z" fill="currentColor" stroke="none"/>',
  takes: '<path d="M4 6.500h9M4 11.500h9M4 16.500h6"/><circle cx="17.500" cy="15.500" r="3.500" fill="currentColor" stroke="none"/>',
  record: '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  bookmark: '<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4.200L6 20V5a1 1 0 0 1 1-1z"/>', timer: '<circle cx="12" cy="13.500" r="7"/><path d="M12 13.500V9.500M9.500 3h5M12 3v3.500"/>',
  coach: '<path d="M4 6.500a2.500 2.500 0 0 1 2.500-2.500h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500z"/><path d="M9.500 12.500V8l5-1v4.500"/><circle cx="8.300" cy="12.500" r="1.200" fill="currentColor"/><circle cx="13.300" cy="11.500" r="1.200" fill="currentColor"/>',
  search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/>', book: '<path d="M12 6.500C10 5 7 4.500 4 4.500v13c3 0 6 .5 8 2 2-1.500 5-2 8-2v-13c-3 0-6 .5-8 2zM12 6.500v13"/>', next: '<path d="M9 5l7 7-7 7"/>',
  steps: '<path d="M4 19h5v-5h5V9h5V4"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l4.500 4.500L19 7.500"/>', more: '<circle cx="5" cy="12" r="1.600" fill="currentColor"/><circle cx="12" cy="12" r="1.600" fill="currentColor"/><circle cx="19" cy="12" r="1.600" fill="currentColor"/>',
};
export function icon(name: string, size = 22): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = P[name] ?? '';
  return s;
}

/** Which shape the screen has: a phone upright, a phone on its side, or anything roomier. Style rules and screens go by this. */
export type Shape = 'narrow' | 'short' | 'wide';
export const shape = (): Shape => (innerHeight < 520 && innerWidth > innerHeight ? 'short' : innerWidth < 600 ? 'narrow' : 'wide');
const shapes = new Set<() => void>();
export const onShape = (f: () => void) => { shapes.add(f); return () => shapes.delete(f); };
const reshape = () => { const s = shape(), d = document.documentElement.dataset; if (d.shape !== s) { d.shape = s; shapes.forEach(f => f()); } };
reshape(); addEventListener('resize', reshape);

/** Row of choices where one is on. A text like "Wait for me|Wait" has a shorter form for phones. */
export function segmented<T extends string>(label: string, options: [T, string][], value: T, change: (v: T) => void): HTMLElement & { set(v: T): void } {
  const box = h('div.seg', { role: 'group', 'aria-label': label }) as unknown as HTMLElement & { set(v: T): void };
  const btns = options.map(([v, text]) => h('button', { type: 'button', 'data-v': v, 'aria-label': text.split('|')[0], onclick: () => { box.set(v); change(v); } }, ...(text.includes('|') ? [h('span.lg', text.split('|')[0]), h('span.sm', text.split('|')[1])] : [text])));
  box.append(...btns);
  box.set = v => btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  box.set(value);
  return box;
}

export function toggleRow(text: string, value: boolean, change: (v: boolean) => void, hint = ''): HTMLElement {
  const i = h('input', { type: 'checkbox', role: 'switch' }); i.checked = value;
  i.addEventListener('change', () => change(i.checked));
  return h('label.row', h('span', text, hint ? h('small', hint) : null), i);
}

let toastBox: HTMLElement | null = null;
export function toast(text: string, ms = 3200): void {
  toastBox?.remove();
  const t = (toastBox = h('div.toast', { role: 'status' }, text));
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

/** A whole screen. `busy` says why it cannot be left just now without losing something, if so. */
export interface View { el: HTMLElement; leave(): void; busy?(): string }

/** Panel over the page. Returns a function that closes it. */
export function sheetPanel(title: string, body: Node[], onclose?: () => void): () => void {
  const close = () => { bg.remove(); onclose?.(); };
  const bg = h('div.scrim', { onclosepanel: close, onclick: (e: Event) => { if (e.target === bg) close(); } },
    h('section.panel', { role: 'dialog', 'aria-label': title }, h('header', h('h2', title), h('button.ib', { 'aria-label': 'Close', onclick: close }, icon('close'))), h('div.pbody', ...body)));
  document.body.append(bg);
  return close;
}
