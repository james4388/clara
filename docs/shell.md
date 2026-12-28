# The bridge between the page and the shells

The app is one page, `dist/clara.html`. On iPad and Android a small shell shows it and lends it what a web page cannot have.
Both shells speak the same messages, so a new feature is normally written once, in `app/` or `engine/`.

| | iPad, `ios/Shell` | Android, `android/app` |
|---|---|---|
| Page to shell | `webkit.messageHandlers.clara.postMessage(message)` | `claraShell.post(JSON.stringify(message))` |
| Shell to page | `claraNative(message)` | `claraNative(message)` |
| The shell does itself | `midi mic save sound` | `midi mic save`, as `claraShell.abilities()` says |

`app/src/platform.ts` is the only file in the page that knows which shell it is in. What a shell does not do itself, the page does
with web standards. That is how Android gets its piano sound from Web Audio, while iPad needs its own because Web Audio goes quiet
there as soon as the microphone is on.

## Page to shell: `{ cmd, ... }`

| cmd | With | Meaning |
|---|---|---|
| `hello` | | The page is ready. The shell answers with `hello` and `devices` |
| `bluetooth` | | Show the list of Bluetooth pianos |
| `midi.out` | `bytes` | Send to every connected piano |
| `mic.start`, `mic.stop` | | The shell asks for permission when needed and answers with `micState` |
| `share` | `name`, `data` (base64) | Give a file to the person |
| `awake` | `on` | Keep the screen on |
| `look` | `dark` | Colour behind the page |
| `leave` | | Android only: back was pressed on the first screen |
| `sound.load`, `sound.on`, `sound.off`, `sound.click`, `sound.quiet`, `sound.volume`, `sound.pedal` | | Only to a shell with `sound` |

## Shell to page: `{ type, ... }`

| type | With | Meaning |
|---|---|---|
| `hello` | `version`, `device` | |
| `devices` | `inputs` | Names of the connected pianos |
| `midi` | `d` (three bytes), `ago` (ms) | A key, pedal or other channel message, and how long ago it happened |
| `mic` | `rate`, `pcm` (base64, 16-bit, one channel) | A block of about 1,000 samples |
| `micState` | `state` (`on`, `off`, `denied`, `failed`), `headphones`, `error` | |
| `open` | `name`, `data` (base64) | A song file handed over by another app |
| `back` | | Android's back gesture: close the panel, or the screen, or answer `leave` |

A shell ignores commands it does not know, and the page ignores such messages, so either side can be newer than the other.
