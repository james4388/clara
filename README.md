# Clara

A piano practice app for iPad and Android. Notes fall onto a keyboard or show as sheet music, the music can wait for you or
follow your own speed, and the app hears your piano over Bluetooth, by cable or through the microphone. A photo of printed music becomes a song to practise.
58 lessons lead from the first note to concert playing in nine levels, and a coach listens to any song, or to a recording of you, and says what to work on.
A song that is too hard can be played in up to three easier versions, made from its own notes: a level 9 becomes a 7, a 5 and a 3 ([how, and how far to trust them](docs/easier.md)).
Perform can record each take, with the pedals, and the coach holds it against the piece.
The song list has a search that forgives accents and small slips of spelling, and stays quick with thousands of songs.
A moving 3D hand shows each way of playing, from pressing one key to octaves, at any speed and from any side.

![Falling notes over a keyboard, with note names on the notes and finger numbers on the keys](docs/pictures/falling-notes.jpg)

| Notes and sheet music together | Perform: the music follows you |
|---|---|
| ![Sheet music above falling notes](docs/pictures/notes-and-sheet.jpg) | ![Results after a piece, with the player's speed bar by bar](docs/pictures/perform.jpg) |

<img src="docs/pictures/phone.jpg" width="280" alt="Clara on a phone">

- **Try it now:** `npm install && npm run build && npm run serve`, then open the address it prints.
- **Put it on an iPad, phone or tablet:** [docs/install.md](docs/install.md)
- **Build something else on the engine:** [engine/README.md](engine/README.md)

## How it is put together

| Folder | What it is | Depends on |
|---|---|---|
| `engine/` | Files, hands, fingering, sheet layout, practice rules, coaching, editing, note listening | nothing |
| `app/` | The screens: song list, player, editor, lessons, settings, and the 3D hand (`motion.ts` moves it from any notes with fingers, `moves.ts` lists the movements) | `engine/`, VexFlow for drawing notes on staves |
| `lessons/` | The nine levels: texts, exercises and tunes as plain data, checked bar by bar by a test | `engine/` |
| `ios/Shell/` | A small Swift shell: Bluetooth and cable MIDI, microphone, piano sound, share sheet, files from other apps | the built page |
| `android/` | The same shell for Android, in Java: Bluetooth and cable MIDI, microphone, opening and saving files | the built page |
| `scan/` | Scanning sheet music. A part of its own, with [its own licence](scan/README.md), that can be deleted | hooks in `app/`, its result is MusicXML |
| `tools/` | Build, a local server, and the scripts that measured the engine | |

The app is one web page, `dist/clara.html`. Safari can run it as it is, with the microphone. The shell exists because
Safari has no access to MIDI pianos. A second one does the same on Android. Both speak the messages in
[docs/shell.md](docs/shell.md), so a feature is written once.

## Working on it

```
npm run check                      # types
npm test                           # engine, piano output and scanning tests
npm run build                      # dist/clara.html, also copied into ios/Shell/Resources
node tools/build.mjs --playground  # also dist/Clara.swiftpm.zip, for Swift Playground on an iPad
tools/build-android.sh             # dist/Clara.apk; needs no Android SDK, see the top of the file
node engine/examples/coach.ts      # the engine giving a lesson, with no screen at all
node tools/eval-easier.ts <folder>  # easier versions of every song in a folder, and how they came out
node tools/eval-coach.ts 40        # a player with known mistakes, to see whether the coach finds them
```

Needs Node 22.18 or later. Build before opening the Xcode project after changing `engine/` or `app/`.

## What has and has not been tested

Tested: the engine on real MIDI files and concert recordings; the song list and its search with 3,000 made-up songs; the screens at iPad and phone size in Chromium, and at iPad size in
WebKit (the engine inside Safari); the messages between page and shell with stand-ins for both shells; and the Android shell's
start, permissions, microphone, camera, files and back gesture in Robolectric, a pretend Android. Scanning: all of it on 40 phone
photos and 20 clean pages with known notes, the download and the Android reader's Java code on a computer, and the iPad's way of
reading in WebKit, from the same private address the iPad shell uses.

On a real iPad (iPadOS 18, from Xcode 27 and from Swift Playground) Clara runs, gets the right notes from a Bluetooth piano and plays songs on it.

Easier versions: 239 songs in numbers and a few dozen read through note by note, but no pianist has judged how they sound.

The lessons and the coach: every lesson opened and played by a simulated piano, the coach on simulated mistakes and on one real recording. The moving hand: a test checks that every finger reaches its key in all 22 movements, for both hands.

Not tested yet: the lessons with a real learner, the hand's shapes and movements by a piano teacher, the loop buttons and the wait between loops by a real player (tried with a simulated piano), recording the pedal of a real piano (tried with simulated pedal data), Perform with a real person playing (tried with recorded concert performances), the microphone in a real room, zooming with real fingers,
`android/` in Android Studio, and anything on a real Android phone. How long a page takes to scan on a phone or an iPad is not known yet.

Credits and licences: [THIRD_PARTY.md](THIRD_PARTY.md).
