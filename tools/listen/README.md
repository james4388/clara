# How Clara learned to hear a piano

The listener (`engine/src/listen/`) is a small network that was trained here, from sound that was made here. Nothing of this
folder is needed to build or run Clara. It is here so that the listener can be made again, and made better.

| Step | File | What it does |
|---|---|---|
| 1 | `banks.py`, `other.py` | Cuts recorded piano notes (and other instruments, to be ignored) into banks |
| 2 | `noise.py`, `rooms.py` | Talking, household noise, knocks, and simulated rooms |
| 3 | `make.py <part> 0 <blocks> <folder>` | Plays pieces and random music on those pianos, puts them in rooms, talks over them, and keeps the spectra. 60 blocks are 20 hours |
| 4 | `train.py <name> '<settings>'` | Trains the network of `net.py` on the processor alone. Run one process per core with `RANK` and `WORLD_SIZE` |
| 5 | `pack.py` | Writes `engine/src/listen/weights.ts` |
| 6 | `test_sounds.py`, `score.py`, `look.py` | Test sounds with a piano, rooms, voices and noises that were kept out of the training, and the count of what was found and what was false |
| 7 | `practice.ts`, `practice_table.py` | The same test sounds through Clara's real practice modes, for any version of the listener |
| | `kernels.c`, `build-kernels.mjs` | The fast arithmetic, 2 KB of WebAssembly |
| | `dw.c` | The same for training: `clang -O3 -march=native -ffast-math -shared -fPIC -o dw.so dw.c` |

`paths.py` says where the sources and the results lie. Python needs numpy, scipy, soundfile, torch, pyroomacoustics and mido.

## Sources

Learned from (all may be used in open source and in apps that earn money):

- Pianos: Steinway B, two Kawai grands and a Yamaha upright from [VCSL](https://github.com/sgossner/VCSL) (CC0),
  [Upright Piano KW](https://github.com/freepats/upright-piano-KW) (CC0),
  [Splendid Grand Piano](https://github.com/sfzinstruments/SplendidGrandPiano) (public domain), Salamander Grand Piano V3 (CC BY 3.0),
  FluidR3 GM (MIT)
- Voices: the VCTK recordings (files `p###_*`) in [MS-SNSD](https://github.com/microsoft/MS-SNSD) (CC BY 4.0), and
  [Speech Commands](https://www.tensorflow.org/datasets/catalog/speech_commands) v0.02 (CC BY 4.0)
- Noise: the numbered Freesound recordings in MS-SNSD (CC0), Speech Commands' background noise (CC BY 4.0), VCSL's drums as knocks (CC0)
- Music: the scores of the [MuseTrainer library](https://github.com/musetrainer/library), and random music

Measured with, never learned from: [MAESTRO v3](https://magenta.tensorflow.org/datasets/maestro) (CC BY-NC-SA 4.0), the Knight upright of VCSL,
the test voices and noises of MS-SNSD, and [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC).
