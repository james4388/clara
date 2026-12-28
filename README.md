# Fallboard

A piano practice app for iPad. Notes fall onto a keyboard or show as sheet music, the music can wait for you, and the app
hears your piano over Bluetooth, by cable or through the microphone.

- **Try it now:** `npm install && npm run build && npm run serve`, then open the address it prints.
- **Put it on an iPad:** [docs/install.md](docs/install.md)
- **Build something else on the engine:** [engine/README.md](engine/README.md)

## How it is put together

| Folder | What it is | Depends on |
|---|---|---|
| `engine/` | Files, hands, fingering, sheet layout, practice rules, coaching, editing, note listening | nothing |
| `app/` | The screens: song list, player, editor, settings | `engine/`, VexFlow for drawing notes on staves |
| `ios/Shell/` | A small Swift shell: Bluetooth and cable MIDI, microphone, piano sound, share sheet | the built page |
| `tools/` | Build, a local server, and the scripts that measured the engine | |

The app is one web page, `dist/fallboard.html`. Safari can run it as it is, with the microphone. The shell exists because
Safari has no access to MIDI pianos.

## Working on it

```
npm run check                      # types
npm test                           # engine tests
npm run build                      # dist/fallboard.html, also copied into ios/Shell/Resources
node tools/build.mjs --playground  # also dist/Fallboard.swiftpm.zip, for Swift Playground on an iPad
node engine/examples/coach.ts      # the engine giving a lesson, with no screen at all
```

Needs Node 22.18 or later. Build before opening the Xcode project after changing `engine/` or `app/`.

## What has and has not been tested

Tested: the engine on real MIDI files and concert recordings, the screens at iPad size in Chromium and in WebKit (the engine
inside Safari), and the messages between page and shell with a stand-in for the shell.

Not tested yet: the Swift shell has never been compiled, and nothing has run on a real iPad with a real piano.

Credits and licences: [THIRD_PARTY.md](THIRD_PARTY.md).
