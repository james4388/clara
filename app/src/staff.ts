/** One or a few notes on a staff, large, for lessons. */
import { Accidental, Beam, Formatter, Renderer, Stave, StaveConnector, StaveNote, Voice, VoiceMode } from 'vexflow/bravura';
import { emptySong, spell, writeLine } from '../../engine/src/index.ts';
import { palette } from './app.ts';

const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'], VALUES: [number, string, number][] = [[4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.25, '16', 0]];

/** Notes in the notation of `writeLine`, one entry per place. Both staves show, so that every note has its home. */
export function staffPicture(notes: string[], fifths = 0, scale = 1.5): HTMLElement {
  const el = document.createElement('div'); el.className = 'staffpic';
  const each = notes.map(t => { const s = emptySong(); writeLine(s, 'R', t.includes(':') ? t : `${t}:1`); return s.notes; });
  const all = each.flat(), hi = Math.max(...all.map(n => n.pitch)), lo = Math.min(...all.map(n => n.pitch)), up = Math.max(0, Math.ceil((hi - 79) / 2)) * 5, down = Math.max(0, Math.ceil((41 - lo) / 2)) * 5;
  const ink = palette().ink, w = Math.max(150, 90 + Math.abs(fifths) * 9 + notes.length * 40), top = 6 + up, gap = 66, H = top + gap + 88 + down;
  const r = new Renderer(el, Renderer.Backends.SVG); r.resize(w * scale, H * scale); const pic = el.querySelector('svg')!; for (const x of [el, pic]) x.style.width = x.style.height = '';
  const ctx = r.getContext(); ctx.scale(scale, scale); ctx.setFillStyle(ink); ctx.setStrokeStyle(ink);
  const staves = (['treble', 'bass'] as const).map((clef, i) => { const st = new Stave(12, top + i * gap - 14, w - 18); st.addClef(clef); if (fifths) st.addKeySignature(KEYS[fifths + 7]); st.setStyle({ strokeStyle: ink, fillStyle: ink }); st.setContext(ctx).draw(); return st; });
  new StaveConnector(staves[0], staves[1]).setType('brace').setContext(ctx).draw(); new StaveConnector(staves[0], staves[1]).setType('singleLeft').setContext(ctx).draw();
  const start = Math.max(...staves.map(s => s.getNoteStartX())); staves.forEach(s => s.setNoteStartX(start));
  const voices = (['treble', 'bass'] as const).map((clef, i) => {
    const vs = each.map(ns => {
      // Middle C and up on the upper staff, the rest below.
      const here = ns.filter(n => (n.pitch >= 60) === (i === 0)), q = ns[0].dur / 480, [, dur, dots] = VALUES.find(v => Math.abs(v[0] - q) < 0.01) ?? VALUES[4];
      const keys = here.sort((a, b) => a.pitch - b.pitch).map(n => { const s = spell(n.pitch, fifths); return `${s.step.toLowerCase()}${s.alter > 0 ? '#' : s.alter < 0 ? 'b' : ''}/${s.octave}`; });
      const n = new StaveNote({ keys: keys.length ? keys : [clef === 'treble' ? 'b/4' : 'd/3'], duration: dur + (keys.length ? '' : 'r'), dots, clef, autoStem: true }); n.setStyle({ fillStyle: keys.length ? ink : 'transparent', strokeStyle: keys.length ? ink : 'transparent' });
      return n;
    });
    const v = new Voice({ numBeats: 4, beatValue: 4 }).setMode(VoiceMode.SOFT); v.addTickables(vs); Accidental.applyAccidentals([v], KEYS[fifths + 7]); return { v, vs };
  });
  const f = new Formatter(); voices.forEach(x => f.joinVoices([x.v])); f.format(voices.map(x => x.v), Math.max(40, w - start - 40));
  voices.forEach((x, i) => { const beams = Beam.generateBeams(x.vs.filter(n => !n.isRest())); x.v.draw(ctx, staves[i]); beams.forEach(b => { b.setStyle({ fillStyle: ink, strokeStyle: ink }); b.setContext(ctx).draw(); }); });
  return el;
}
