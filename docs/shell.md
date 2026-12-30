# The bridge between the page and the shells

The app is one page, `dist/clara.html`. On iPad and Android a small shell shows it and lends it what a web page cannot have.
Both shells speak the same messages, so a new feature is normally written once, in `app/` or `engine/`.

| | iPad, `ios/Shell` | Android, `android/app` |
|---|---|---|
| Page to shell | `webkit.messageHandlers.clara.postMessage(message)` | `claraShell.post(JSON.stringify(message))` |
| Shell to page | `claraNative(message)` | `claraNative(message)` |
| The shell does itself | `midi mic save sound scanfiles` | `midi mic save scan`, as `claraShell.abilities()` says |

`app/src/platform.ts` is the only file in the page that knows which shell it is in. What a shell does not do itself, the page does
with web standards. That is how Android gets its piano sound from Web Audio, while iPad needs its own because Web Audio goes quiet
there as soon as the microphone is on.

## Page to shell: `{ cmd, ... }`

| cmd | With | Meaning |
|---|---|---|
| `hello` | | The page is ready. The shell answers with `hello` and `devices` |
| `bluetooth` | | Show the list of Bluetooth pianos |
| `midi.out` | `bytes`, one or more whole messages, at most 90 bytes | Send to every piano named in `devices`, one way in of each, at once and in one go |
| `mic.start`, `mic.stop` | | The shell asks for permission when needed and answers with `micState` |
| `share` | `name`, `data` (base64) | Give a file to the person |
| `awake` | `on` | Keep the screen on |
| `look` | `dark` | Colour behind the page |
| `leave` | | Android only: back was pressed on the first screen |
| `sound.load`, `sound.on`, `sound.off`, `sound.click`, `sound.quiet`, `sound.volume`, `sound.pedal` | | Only to a shell with `sound` |

Scanning, only to a shell with `scan` (it keeps the reader's files and runs them) or `scanfiles` (it only keeps them, and serves
them to the page as `scan/seg.zip`, `scan/enc.zip`, `scan/dec.zip` and `scan/ort.wasm.gz`):

| cmd | With | Meaning |
|---|---|---|
| `scan.state` | | Are the reader's files here? Answer: `scan` |
| `scan.get` | `files` (`name`, `url`, `bytes`, `sha256`) | Fetch what is missing. The page has asked the player first. Answers: `scanGet` |
| `scan.stop`, `scan.drop` | | Stop fetching; remove the files |
| `scan.segment` | `id`, `data` (base64) | Grey tiles of 320 by 320, one after the other. Answer: `scanDone` with `data` of the same size |
| `scan.read` | `id`, `data` (base64) | One line of music, 1280 by 256. Answer: `scanDone` with `t` and `at`, see `Tokens` in `scan/src/nets.ts` |
| `scan.rest` | | Drop any work and give the memory back |

A file input that takes images opens the camera, or the picture list.

## Shell to page: `{ type, ... }`

| type | With | Meaning |
|---|---|---|
| `hello` | `version`, `device`; from the iPad also `files`, `mid` | `files`: this install is registered for MIDI files. `mid`: the type the iPad gives a `.mid` file, normally `public.midi-audio` |
| `devices` | `inputs`, `outs` | Names of the connected pianos, and how many of them can be played by the app |
| `midi` | `d` (three bytes), `ago` (ms) | A key, pedal or other channel message, and how long ago it happened |
| `mic` | `rate`, `pcm` (base64, 16-bit, one channel) | A block of about 1,000 samples |
| `micState` | `state` (`on`, `off`, `denied`, `failed`), `headphones`, `error` | |
| `open` | `name`, `data` (base64), `left` | A song file handed over by another app. Without `data` it could not be read. `left` is how many of the same lot are still to come: one file opens as a song, several go into the list. A shell keeps these until the page has said `hello` |
| `scan` | `ready` | |
| `scanGet` | `got` (bytes), then `done` or `error` | |
| `scanDone` | `id`, and the answer or `error` | |
| `back` | | Android's back gesture: close the panel, or the screen, or answer `leave` |

A shell ignores commands it does not know, and the page ignores such messages, so either side can be newer than the other.
