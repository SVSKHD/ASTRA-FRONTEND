# Astra Fitness (first release)

The Fitness tab is a Vue 3 implementation inside the existing workspace shell, not a fork or embed of the openGym React app. The exercise catalogue loads only when the Fitness tab is first opened; it is bundled with the app and makes no external network requests.

- Library: 897 exercise records, multi-term search, muscle/equipment/category filters, instructions, primary/secondary muscles and pagination.
- Workout: build and save a routine, load a routine, record actual sets (reps, optional kg, optional duration), remove mistyped sets, run a deadline-based rest timer.
- History: view sessions and actual logged volume/sets/duration, expand set details, delete a session with confirmation.
- Persistence: the existing Aureon workspace document sync uses a new namespace `astra-ws4.fitness`, one record per routine or completed session. No fitness details are sent to an AI provider. The active workout draft is in memory; app reload will lose unfinished sessions. Production saves are disabled until authenticated workspace storage is ready. Mock mode is explicitly labelled and is in-memory only.
- Visuals: no openGym exercise animation or still, no external image hotlinks, and no UI copied from openGym. Licensed demonstrations can be added later with an asset-level rights and provenance check. No exercise recommendations or training progression are automatically generated.

## Dataset provenance

Text-only snapshot of [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), upstream `dist/exercises.json`, blob SHA `3e3658bdf5c34292e233586df484f32dd450624c` (retrieved 2026-12-23). The upstream README expressly licenses JSON exercise data under The Unlicense, but warns that the photographs have uncertain copyright ownership. The snapshot removes all image paths and retains only identifiers, names, difficulty, equipment, muscles, category and instructions.

- [License](https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE.md)
- [Data and image license distinction](https://github.com/yuhonas/free-exercise-db#license--attribution)
- [openGym separate media licensing notice](https://github.com/DuarteSantos8/openGym/blob/main/NOTICE.md)

Review and pin the next upstream data revision before updating; preserve IDs so historical routines remain valid. Two upstream entries (Iron Cross and Side Jackknife) contain no instructions; Astra labels these as unavailable. The general instructions are an exercise reference, not personalized advice. Gym visual media shipped by openGym cannot be extracted, copied, embedded, or used to train/generate assets for Astra without its own license.
