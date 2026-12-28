# What Clara is built on

| Part | Used for | Licence |
|---|---|---|
| [VexFlow](https://github.com/vexflow/vexflow) | Drawing sheet music | MIT |
| Bravura, Academico (inside VexFlow) | Music and text fonts | SIL Open Font License 1.1 |
| Salamander Grand Piano V3 by Alexander Holm | The app's piano sound (`app/samples`), and training the note listener | CC BY 3.0, credit shown in the app's settings |
| [homr](https://github.com/liebharc/homr) | `scan/` follows parts of its code | AGPL-3.0 with homr's app permission: that folder's source is offered with the app, credit in the app's settings |
| homr model weights by the homr contributors | The sheet reader, fetched by the app after the player agrees, not in this repository | CC BY-SA 4.0, credit in the app's settings |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) 1.22.0 for Android, 1.31.1 for the page | Running the sheet reader | MIT |
| FluidR3 GM | Training the note listener only, not shipped | MIT |

The engine (`engine/`) has no dependencies. Without the `scan` folder the homr and ONNX Runtime lines fall away.

Songs in `app/songs` and `app/src/songs.ts` are public-domain compositions. The note data of the five longer pieces was
converted from the MuseTrainer library, which describes itself as a public-domain MusicXML library; fingerings and
layout were not kept.

Test material that is **not** in this repository: ASAP (CC BY-NC-SA) for hand splitting and notation, MAESTRO v3
(CC BY-NC-SA) for the listener, homr-photo-pages (test part,
CC BY-NC-SA) for scanning, and fingered MuseTrainer scores for fingering. They were used to measure results, never
to train anything that ships.
