# Scanning sheet music

Turns photos of printed piano music into MusicXML, with the way back from every note and bar to its place on the photo.
This folder is a part of its own: the app reaches it only through `#scan` (`app/src/extras.ts` says what it expects), and
the engine knows nothing of it. Delete the folder and everything still builds, without the button.
On Android the internet permission goes with it (`tools/build-android.sh` drops it; in Android Studio remove the marked line).
On iPad also delete `ios/Shell/ScanBox.swift`, the lines marked `scan` in `WebScreen.swift` and `ort.wasm.gz`.

## How a photo becomes a song

1. **Look** (`look.ts`), at once after the photo is taken, about a third of a second. Finds the staves with plain image
   work, no network, and judges blur (staff by staff), size, light, bend and tilt. The screen offers a retake.
2. **Straighten** (`page.ts`). Cuts out the part with music, turns it level, evens the light, 1,920 points wide.
3. **Mark** (`nets.ts`, network 1). Which points are staff lines, noteheads, stems, clefs or signs.
4. **Find staves** (`staffs.ts`). Follows the lines in narrow slices, pairs treble and bass, and draws each line of music
   straight on 1,280 by 256 points. Tilt, curl and perspective end here.
5. **Read** (`nets.ts`, networks 2 and 3). A picture of a line of music becomes a row of symbols.
6. **Write** (`symbols.ts`, `score.ts`). Works out when each note starts, repairs bars that do not add up where only one
   repair fits, and marks the bars that need a look. The result is MusicXML, which the engine reads like any other file.

`ui/` holds the screens: taking photos, the download question, and the photo beside the note editor.
`src/worker.ts` keeps steps 1 to 5 off the main thread.

The networks run in the shell on Android (`android/`, ONNX Runtime 1.22.0 for Android), and in the page on iPad
(ONNX Runtime Web, one thread). Both give the same answers. Their three files are fetched once from homr's releases, 89 MB,
after the player says yes, and checked against the fingerprints in `src/files.ts`. Photos never leave the device.

To try it in a browser: put the three files as `seg.zip`, `enc.zip` and `dec.zip` in a folder, then
`npm run build && SCAN_FILES=that/folder npm run serve`.

## How well it reads

Notes with the right pitch and the right moment, measured in December 2026 against the real notes:

| Pages | Typical page | All notes | Worst page |
|---|---|---|---|
| 20 clean printed pages | 100% | 99% | 90% |
| 40 phone photos of 8 of those pages | 99% | 96% | 33% |

- 37 of the 40 photos reached 90%. The other three (33%, 82%, 87%) are shaken, and the blur warning named exactly those three.
- Two in five wrong bars are marked as odd. The others hold a wrong note whose bar still adds up. About as many right bars are marked.
- The repairs and the blur limit were tuned while looking at these same pages, so new pages may do a little worse.
- Not read: fingerings, pedal marks, tempo, loudness, lyrics, handwriting.
- Speed on a computer: about 85 to 110 seconds a page inside the page, on one thread. Not measured on a phone or an iPad.

## Licence

Parts of this folder follow code of [homr](https://github.com/liebharc/homr): the symbol list, the shape of the pictures it
reads, and the clean-up in `symbols.ts` and `score.ts`. This whole folder is therefore under AGPL-3.0 (`LICENSE`) with homr's
app permission (`LICENSE_EXCEPTION.md`), which lets the rest of the app keep a licence of its own. When the app is given to
others, this folder's source has to be offered with it, and the credit on the settings screen has to stay.

The networks' files are not in this repository. They are the homr model weights by the homr contributors,
<https://github.com/liebharc/homr>, licensed under CC BY-SA 4.0. homr's own notes leave one question open for commercial use:
two of the networks started from ImageNet weights. Its author asks not to be sent licence questions by email.

Test photos and their notes (homr-photo-pages, CC BY-NC-SA) were used to measure only. They are not here and trained nothing.
