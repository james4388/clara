# What Fallboard is built on

| Part | Used for | Licence |
|---|---|---|
| [VexFlow](https://github.com/vexflow/vexflow) | Drawing sheet music | MIT |
| Bravura, Academico (inside VexFlow) | Music and text fonts | SIL Open Font License 1.1 |
| Salamander Grand Piano V3 by Alexander Holm | The app's piano sound (`app/samples`), and training the note listener | CC BY 3.0, credit shown in the app's settings |
| FluidR3 GM | Training the note listener only, not shipped | MIT |

The engine (`engine/`) has no dependencies.

Songs in `app/songs` and `app/src/songs.ts` are public-domain compositions. The note data of the five longer pieces was
converted from the MuseTrainer library, which describes itself as a public-domain MusicXML library; fingerings and
layout were not kept.

Test material that is **not** in this repository: ASAP (CC BY-NC-SA) for hand splitting and notation, MAESTRO v3
(CC BY-NC-SA) for the listener, and fingered MuseTrainer scores for fingering. They were used to measure results, never
to train anything that ships.
