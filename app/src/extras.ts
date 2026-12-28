/** Parts of the app that a build can leave out. The app asks for them here and works without them. */
import type { Song } from '../../engine/src/index.ts';
import type { OpenSong } from './library.ts';

/** Something shown above the note editor that follows it, such as the photo a song was scanned from. */
export interface EditorGuide {
  el: HTMLElement;
  /** Words for the editor's title bar. */
  title: string;
  start(editor: GuidedEditor): void;
  /** Notes were edited, or others were picked. */
  changed(picked: number[]): void;
  leave(): void;
}
export interface GuidedEditor { song: Song; pick(ids: number[]): void; goTo(tick: number): void; play(from: number, to: number): void }

export interface ScanPart {
  /** The way in from the song list. */
  button(open: (view: { el: HTMLElement; leave(): void }) => void, back: () => void, check: (s: OpenSong) => void): HTMLElement;
  guide(songId: string): Promise<EditorGuide | null>;
  /** A song was removed, or saved under another name. */
  forget(songId: string): void;
  /** Credits for the settings screen. */
  credits(): HTMLElement;
}
