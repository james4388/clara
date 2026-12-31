# What Clara is built on

| Part | Used for | Licence |
|---|---|---|
| [VexFlow](https://github.com/vexflow/vexflow) | Drawing sheet music | MIT |
| Bravura, Academico (inside VexFlow) | Music and text fonts | SIL Open Font License 1.1 |
| Salamander Grand Piano V3 by Alexander Holm | The app's piano sound (`app/samples`), and training the note listener | CC BY 3.0, credit shown in the app's settings |
| [homr](https://github.com/liebharc/homr) | `scan/` follows parts of its code | AGPL-3.0 with homr's app permission: that folder's source is offered with the app, credit in the app's settings |
| homr model weights by the homr contributors | The sheet reader, fetched by the app after the player agrees, not in this repository | CC BY-SA 4.0, credit in the app's settings |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) 1.22.0 for Android, 1.31.1 for the page | Running the sheet reader | MIT |
| Generic hand from the [WebXR input profiles](https://www.npmjs.com/package/@webxr-input-profiles/assets) 1.0.20 | The 3D hand in the lessons (`app/src/handdata.ts`, made by `tools/make-hand.py`) | MIT, copyright 2019 Amazon, notice below |
| FluidR3 GM | Training the note listener only, not shipped | MIT |
| [VCSL](https://github.com/sgossner/VCSL), [Upright Piano KW](https://github.com/freepats/upright-piano-KW), [Splendid Grand Piano](https://github.com/sfzinstruments/SplendidGrandPiano) | Pianos and knocks for training the note listener, not shipped | CC0, CC0, public domain |
| VCTK recordings by the CSTR, University of Edinburgh, as found in [MS-SNSD](https://github.com/microsoft/MS-SNSD) | Voices the note listener learned to ignore, not shipped | CC BY 4.0 |
| [Speech Commands](https://arxiv.org/abs/1804.03209) v0.02 by Pete Warden, Google | Voices and noise the note listener learned to ignore, not shipped | CC BY 4.0 |
| Freesound recordings in MS-SNSD (its numbered noise files) | Household noise the note listener learned to ignore, not shipped | CC0 |

The engine (`engine/`) has no dependencies. Without the `scan` folder the homr and ONNX Runtime lines fall away.

Lessons in `lessons/` are Clara's own words and exercises. The tunes in them that are not Clara's are traditional (Hot Cross Buns, Mary
Had a Little Lamb, When the Saints Go Marching In, Amazing Grace, Greensleeves) or by Beethoven and Petzold, and in the public domain.
The arrangements are Clara's.

Songs in `app/songs` and `app/src/songs.ts` are public-domain compositions. The note data of the five longer pieces was
converted from the MuseTrainer library, which describes itself as a public-domain MusicXML library; fingerings and
layout were not kept.

Test material that is **not** in this repository: ASAP (CC BY-NC-SA) for hand splitting and notation, MAESTRO v3
(CC BY-NC-SA) and ESC-50 (CC BY-NC) for the listener, homr-photo-pages (test part,
CC BY-NC-SA) for scanning, and fingered MuseTrainer scores for fingering. They were used to measure results, never
to train anything that ships.

## Notice for the 3D hand

> MIT License
>
> Copyright (c) 2019 Amazon
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is furnished
> to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice (including the next
> paragraph) shall be included in all copies or substantial portions of the
> Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
> FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS
> OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
> WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF
> OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
