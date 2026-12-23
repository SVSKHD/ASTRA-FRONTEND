# Fitness module: licensing and data audit

Scope: read-only audit of `/home/claude/ref/free-exercise-db` (single commit `a304abf`, 2026-12-20, shallow clone) and `/home/claude/ref/openGym` (commit `1160bc00`). Nothing in either repo was modified. Upstream files were fetched read-only where noted. This is an engineering audit, not legal advice.

---

## 1. free-exercise-db licensing

### 1a. Code and exercise data (JSON): public domain, safe to use

- `LICENSE`: the full Unlicense text ("This is free and unencumbered software released into the public domain..."). It applies to the repository code (the Vue `site/`, `Makefile`, `schema.json`).
- `README.md:7`: "**Exercise Data (JSON):** Released into the public domain under The Unlicense, adapted and re-worked from the upstream project wrkout/exercises.json."
- `kaggle/dataset-metadata.json:5-8`: the Kaggle copy of the data is published as `"licenses": [{"name": "CC0-1.0"}]`, and its description says "Images are not included here."
- Upstream `wrkout/exercises.json` README (fetched): "Open Public Domain Exercise Dataset in JSON format". **It has no LICENSE file** (`LICENSE` returns 404), so its public-domain status rests on that README line only.

**Verdict:** `exercises/*.json` and `dist/exercises.json` can be used, changed and redistributed, including commercially, with no attribution required. We should still credit free-exercise-db and wrkout as a courtesy.

**Remaining doubt (low to medium):** neither repo says where the original instruction text came from. Upstream admits its images were scraped from the web (see 1b), and the instruction wording reads like a commercial exercise guide. So some text may have been copied. Mitigation: treat the text as a starting draft. Rewrite or edit the instructions over time (we have to clean them anyway, see section 2), and keep the `textSource` per exercise.

### 1b. Images (`exercises/<id>/0.jpg`, `1.jpg`): NOT cleared, do not redistribute

- `README.md:8`: "**Exercise Images:** These images were originally sourced from an upstream project Do not assume they are public domain; review copyright ownership before using them in commercial or public-facing projects, for more context or to contribute see the open issue at https://github.com/yuhonas/free-exercise-db/issues/13"
- `TODO.md:6`: "Unlicense covers the JSON only. Say the images come from upstream, which states they were 'scrapped off the internet' and advises against commercial use"
- `TODO.md` section 2, "Genuinely CC0 media (v2 headline)", plans to "Replace all existing images". The maintainer does not consider the current images clean.
- Upstream `wrkout/exercises.json/CONTRIBUTING.md:47` (fetched): "Currently all exercises have two images, these have been scrapped off the internet, therefore l do not own the copy right for these images and would advise against using them in comercial projects." Line 45 asks for "digital copyright free images".
- Issue #13 could not be fetched (GitHub API returned 403 through the proxy). Its content is unverified.
- The JPEGs have no EXIF/IPTC or copyright metadata (stripped, quality 70), so no rights holder can be found from the files.

**Verdict:** the images have **no licence**. Their copyright belongs to unknown third parties. Both the dataset maintainer and the original upstream author say not to use them in commercial or public-facing projects. Astra is deployed publicly at spasta.online, so we must **not** bundle, re-host, proxy or hotlink these images (hotlinking jsDelivr or raw.githubusercontent still displays them in our product). Hotlinking through imagekit, as the demo site does in `site/src/components/PhotoGallery.vue:57-62`, does not fix this either. Use them at most locally in development, and never in a deployed build.

---

## 2. Dataset facts (free-exercise-db)

**Counts:** 897 exercises, and `dist/exercises.json` matches the 897 `exercises/*.json` files one to one (no difference). The README still says "800+". 873 exercises have exactly 2 images and 24 have none. Every image path resolves to a real file.

**Images:** 1,746 JPEGs, 98.67 MB in total. Smallest file 15.4 KB, median 54.7 KB, largest 919 KB. Formats: 1,386 progressive JPEGs at 850x567. The rest are 850x569 (125), 500x750 (63+6), 750x500 (50), 850x1275 (50), 646x969 (14), 850x478 (6), 567x850 (4) and a few others. sRGB, quality 70, no EXIF. 22 sets of byte-identical files hold 25 redundant copies, for example `90_90_Hamstring/0.jpg` = `Leg-Up_Hamstring_Stretch/0.jpg`, and `All_Fours_Quad_Stretch/0.jpg` = `Cat_Stretch/0.jpg` = `One_Half_Locust/0.jpg` = `Rear_Leg_Raises/0.jpg`.

### Schema (`schema.json`, draft-04)

All 11 fields are required: `id` (pattern `^[0-9a-zA-Z_-]+$`), `name`, `force`, `level`, `mechanic`, `equipment`, `primaryMuscles[]`, `secondaryMuscles[]`, `instructions[]`, `category`, `images[]`. No other keys appear in the data.

| Field | Allowed values |
|---|---|
| force | static, pull, push |
| level | beginner, intermediate, expert |
| mechanic | isolation, compound |
| equipment | medicine ball, dumbbell, body only, bands, kettlebells, foam roll, cable, machine, barbell, exercise ball, e-z curl bar, other |
| primary/secondaryMuscles | abdominals, abductors, adductors, biceps, calves, chest, forearms, glutes, hamstrings, lats, lower back, middle back, neck, quadriceps, shoulders, traps, triceps (17) |
| category | powerlifting, strength, stretching, cardio, olympic weightlifting, strongman, plyometrics |

### Distributions

- **Category:** strength 584, stretching 121, plyometrics 63, powerlifting 38, cardio 35, olympic weightlifting 35, strongman 21. There is **no "mobility" or "bodyweight" category**. The brief's mobility category has to be derived, for example from stretching plus some body-only items, and bodyweight comes from `equipment = body only`.
- **Level:** beginner 536, intermediate 303, expert 58.
- **Equipment:** body only 191, barbell 170, other 137, dumbbell 123, cable 81, machine 69, kettlebells 56, bands 20, medicine ball 17, exercise ball 13, foam roll 11, e-z curl bar 9.
- **Force:** push 406, pull 381, static 110. **Mechanic:** compound 547, isolation 350.
- **Primary muscles:** quadriceps 162, shoulders 130, abdominals 93, chest 85, hamstrings 81, triceps 73, biceps 53, lats 42, middle back 34, calves 28, lower back 26, forearms 25, glutes 23, traps 15, adductors 14, neck 8, abductors 8.
- **Secondary muscles:** glutes 225, shoulders 219, hamstrings 211, calves 200, triceps 151, lower back 105, forearms 94, traps 85, quadriceps 82, biceps 75, chest 66, middle back 66, abdominals 64, lats 56, adductors 41, abductors 35, neck 1.

### Data quality issues

1. **Empty instructions:** `Iron_Cross`, `Side_Jackknife`. Very short instructions: `Shoulder_Stretch`.
2. **No images (24):** mostly cardio and newer additions, such as `Burpees`, `Jumping_Jacks`, `High_Knees`, `Sprints`, `Swimming_*` (4), `Running_Outdoor`, `Walking_Outdoor`, `Rucking`, `Hiking`, `Assault_Runner`, `Fan_Bike`, `Kettlebell_Halo*`, `Shadow_Boxing`, `Shuttle_Runs`.
3. **Same muscle listed as primary and secondary (7):** for example `All_Fours_Quad_Stretch`, `Bent-Arm_Barbell_Pullover`, `Clean_and_Press`, `Hurdle_Hops`, `Kneeling_Hip_Flexor`.
4. **Multiple primary muscles are rare:** only `Barbell_Deadlift` (3) and `Kettlebell_Halo_With_Overhead_Extension` (2). Everything else has exactly 1, which oversimplifies compound lifts.
5. **Coarse "shoulders" category:** there is no front/side/rear deltoid split, and no obliques, hip flexors, serratus or tibialis. This limits how detailed the muscle map can be.
6. **Odd `force` values:** `force` is required, so stretches and cardio are forced into push/pull (cardio push 29, pull 6; stretching push 6, pull 20). `mechanic` is "compound" for every cardio item. We should map these to null in our own model.
7. **Overused `equipment = other`:** 137 items. There is no bench, pull-up bar or band subtype.
8. **Text formatting:** 4 instruction strings are missing a space after a full stop (for example "torso.This" in the README example). 4 exercises contain non-ASCII characters (`3_4_Sit-Up`, `Cable_Internal_Rotation`, `Pallof_Press`, `Skating`). Instruction counts range from 0 to 24 steps.
9. **No variation or alternative links,** no aliases, and no descriptions (only steps). Substitutions have to be derived from the same primary muscle with different equipment, and descriptions have to be written.
10. **IDs:** names and ids are unique (no duplicates). The ids are strings (`Air_Bike`), so use them as stable keys and add our own namespace (`fedb:Air_Bike`) to keep room for custom exercises.

---

## 3. openGym media and catalogue

openGym's code is AGPL-3.0 (`LICENSE`, `NOTICE.md:3-4`, `README.md:384-387`). We will not reuse it. The app-store and Garmin exceptions in `NOTICE.md` apply only to the author's own builds.

| Asset | Location / volume | Stated source and licence | Can Astra reuse it? |
|---|---|---|---|
| Exercise stills | `catalogue/media/still/<id>.webp`, 6,554 files, 47 MB, max 180 px | "© Aliaksandr Makatserchyk, Gym visual, gymvisual.com ... provided strictly for use within the openGym application. Third parties have no rights to reuse, extract, or integrate" (`catalogue/media/NOTICE.md:6`, `NOTICE.md:50-67`) | **No. Restricted.** It also bans feeding the media "to train, prompt or feed any AI system" (`NOTICE.md:66-67`). |
| Exercise animations | `catalogue/media/clip/<id>.mp4`, 6,554 files, 170 MB | Same Gym visual licence | **No. Restricted.** A commercial licence is available only from gymvisual.com. |
| Exercise text, 1,322 entries with `"textSource": "exercisedb"` | `catalogue/exercises/*.json` | Names, muscles and instructions from ExerciseDB v1 (AscendAPI, exercisedb.dev), received through `hasaneyldrm/exercises-dataset` under **MIT** (`NOTICE.md:69-79`) | Not from openGym, because the entries are mixed with AGPL edits. If wanted, take the data straight from `hasaneyldrm/exercises-dataset` and verify its MIT claim and the AscendAPI terms first. |
| Exercise text, 4,310 entries with `"textSource": "opengym"`, plus every description, muscle-map correction and translation (`catalogue/i18n/*`) | `catalogue/` | openGym's own text, **AGPL-3.0** (`NOTICE.md:76-79`) | **No.** Copyleft would apply. Do not copy names, descriptions or steps. |
| Body-map SVG geometry | `frontend/src/lib/body-paths.js` (94 KB) | Converted from MuscleMap by Melih Colpan, **MIT** (`NOTICE.md:17-22`) | Not the openGym file (AGPL wrapper). The upstream MuscleMap source is MIT and reusable (see section 4). |
| Branding, screenshots, banner, README hero, badges | `assets/`, `website/brand/kit/`, `frontend/resources/icons` | openGym's own | **No.** These are openGym brand and UI. Do not reproduce them. |

Third-party sources named in the repo:
- **Gym visual** (Aliaksandr Makatserchyk): proprietary, licensed for openGym only.
- **ExerciseDB v1 / AscendAPI** via **hasaneyldrm/exercises-dataset:** MIT, according to openGym.
- **MuscleMap** (melihcolpan): MIT. I fetched the upstream `LICENSE`, which reads "MIT License, Copyright (c) 2026 Melih Colpan".
- **wger:** mentioned only as an import source in `docs/DATA_IMPORTS.md:107`, with no data taken. From general knowledge, wger code is AGPL, its exercise data is CC-BY-SA and its images carry mixed per-image licences. This is not verified in the repo.
- **MuscleWiki:** not mentioned anywhere.
- **free-exercise-db / yuhonas:** not mentioned anywhere.

---

## 4. Anatomy muscle maps

- **free-exercise-db:** no body maps. The only SVGs are `site/src/assets/placeholder.svg` and `site/public/safari-pinned-tab.svg`.
- **openGym:** `frontend/src/lib/body-paths.js` has 4 views (male/female × front/back) from MuscleMap (MIT). We must not copy openGym's converted file.
- **Option A (recommended): draw our own original front/back SVG** in Astra's Liquid Glass style. That gives zero licence risk, matching tokens and theming, and full control over hit-targets and accessibility labels. Fallback option: take the paths from **upstream MuscleMap (MIT)** directly, keep its copyright and licence text in our NOTICE, and record our conversion in the asset register.

Regions needed to cover the dataset's 17-value muscle list. Each SVG region needs an `id` matching the enum and an `aria-label`.

| Enum value | Front view | Back view |
|---|---|---|
| neck | sternocleidomastoid / anterior neck | posterior neck (could share with upper traps) |
| traps | upper trapezius (shoulder-line sliver) | upper + middle trapezius |
| shoulders | anterior + lateral deltoid | posterior deltoid |
| chest | pectoralis major (L/R) | – |
| biceps | biceps brachii (L/R) | – |
| triceps | – (optional lateral sliver) | triceps brachii (L/R) |
| forearms | forearm flexors | forearm extensors |
| abdominals | rectus abdominis + obliques (one region, or split into sub-paths) | – |
| lats | lateral sliver under the arm | latissimus dorsi |
| middle back | – | rhomboids / mid-back |
| lower back | – | erector spinae (lumbar) |
| glutes | – | gluteus maximus/medius |
| abductors | hip abductor / TFL (outer hip) | gluteus medius area (outer hip) |
| adductors | inner thigh | inner thigh (posterior view) |
| quadriceps | quadriceps (L/R) | – |
| hamstrings | – | hamstrings (L/R) |
| calves | – (optional tibialis region for future use) | gastrocnemius / soleus |

Also draw non-interactive silhouette parts (head, hands, knees, feet). Optionally add sub-regions now (front/side/rear deltoid, obliques, hip flexors, tibialis, serratus) for custom exercises and future data. Without data they roll up to their parent enum value.

---

## 5. 3D human models and animations

**Every licence below comes from general knowledge (training data, not checked live). Each must be verified at the source URL, and the licence page archived, before anything is downloaded or shipped.**

| Source | Licence (as generally known) | Attribution | Exercise animations? | Status |
|---|---|---|---|---|
| **Quaternius** packs (Ultimate Animated Character, Universal Animation Library) | CC0 1.0 | None required | Generic locomotion, idle, some fitness-adjacent moves (jumping jacks, push-up, sit-up exist in some packs). No barbell lifts. | **Clearly safe (CC0)** if verified |
| **Kenney** character assets | CC0 1.0 | None | Low-poly; few or no exercise clips | **Clearly safe (CC0)**, limited use |
| **MakeHuman / MPFB2** (Blender) | Exported models CC0. The tool itself is AGPL/GPL, but the output is CC0 by explicit exception. Some community assets (skins, clothes) carry other licences. | None for output, but check each add-on asset | None. We would animate ourselves (rigged armature). | **Safe (CC0)** with base assets only; review any extra assets |
| **Mixamo** (Adobe) characters + animations | Adobe/Mixamo terms: royalty-free use in projects, but **redistributing the raw files as assets is prohibited**. Use inside a compiled app/game is allowed. An Adobe ID is required. | Not required | Many fitness clips (push-ups, squats, burpees, jumping jacks, sit-ups); limited barbell or machine work | **Needs review.** Shipping web-downloadable GLB files may count as redistribution. Ask legal/terms first. |
| **Ready Player Me** avatars | Proprietary terms; the company and service changed hands/shut down in 2025-2026 according to general knowledge | Per terms | No exercise library | **Avoid / needs review** (service availability is uncertain) |
| **CMU Graphics Lab Motion Capture DB** | Free to use, including commercially (its FAQ says so). No formal CC licence. | Credit requested | Some exercise-like mocap (stretches, jumping jacks, squats) as BVH/ASF | **Probably safe, needs review** of the FAQ wording |
| **Sketchfab models tagged CC0 / CC-BY** | Per model: CC0, CC-BY 4.0, or CC-BY-NC/ND (not usable) | CC-BY: attribution required | Occasionally | **Per-asset review.** Only CC0/CC-BY, never NC/ND. |
| **Poly Haven** | CC0 | None | Environments, HDRIs and props only. No humans. | Safe, but not relevant for figures |
| **Rokoko / ActorCore / Truebones / Unity/Unreal store packs** | Commercial EULAs, usually "no standalone redistribution" | Per EULA | Yes (fitness packs exist) | **Needs purchase + legal review** |
| **Gym visual, MuscleWiki, ExerciseDB GIFs, wrkout.xyz** | Proprietary | – | Yes | **Do not use** without a paid licence |

Practical recommendation: a stylised mannequin (MakeHuman/MPFB2 CC0 or Quaternius CC0), with **our own keyframed poses** (start/end pose per exercise, like free-exercise-db's 2-frame model), rendered as either:
1. pre-rendered still WebP pairs (cheapest, lazy-loaded), or
2. a small pose JSON with a three.js renderer loaded on demand only on the detail screen, with no idle animation loop.

Both are fully owned or CC0. This matches free-exercise-db's own v2 plan (`TODO.md` sections 2-3: "Blender mannequin plus a render script", "CC0 keyframe/pose JSON per exercise"). Until then, ship **no photo media**. Use the muscle map plus a neutral placeholder.

---

## 6. Asset licensing record and what to ship

### Record format

Keep `src/modules/fitness/assets/LICENSES.json` (machine-readable) and generate a human-readable `NOTICE-fitness.md` from it. Add a CI check that fails when a shipped asset has no record, or has a licence outside the allowlist (`CC0-1.0`, `Unlicense`, `MIT`, `CC-BY-4.0`, `Astra-original`).

```json
{
  "id": "fedb-data-v1",
  "kind": "dataset | image | animation | model | svg | font",
  "files": ["src/modules/fitness/data/exercises.json"],
  "sourceUrl": "https://github.com/yuhonas/free-exercise-db",
  "sourceVersion": "commit a304abf (2026-12-20)",
  "author": "yuhonas & contributors; upstream Ollie Jennings (wrkout/exercises.json)",
  "licence": "Unlicense",
  "licenceUrl": "https://unlicense.org",
  "licenceEvidence": "README.md:7; LICENSE; archived copy docs/licences/fedb-README-2026-12-22.md",
  "modifications": "Images field removed; instructions cleaned; force/mechanic nulled for cardio/stretch; ids prefixed fedb:",
  "attributionText": "Exercise data adapted from free-exercise-db (Unlicense) and wrkout/exercises.json (public domain).",
  "attributionRequired": false,
  "commercialUse": true,
  "redistribution": true,
  "reviewedBy": "",
  "reviewedOn": "2026-12-22",
  "notes": "Text provenance upstream undocumented; rewrite planned."
}
```

The same columns can be kept as a table: id | kind | files | source URL | version | author | licence | licence URL | evidence | modifications | attribution text | required? | commercial? | reviewer/date | notes.

### Ship / do not ship

**Ship:**
- free-exercise-db JSON (897 exercises). Clean it, remove the `images` field, and credit the source.
- Our own original front/back muscle-map SVG, or MuscleMap (MIT) taken from upstream with its notice.
- Our own written descriptions, variations and alternatives.
- User-created custom exercises.
- Later: CC0 mannequin renders (MakeHuman or Quaternius) after source verification.

**Do not ship:**
- free-exercise-db images (no licence, scraped).
- Any openGym code, text, media or SVG file (AGPL or Gym visual).
- Gym visual, MuscleWiki or ExerciseDB GIF media.
- Mixamo or Ready Player Me assets, unless legal review clears them.
- Any CC-BY-NC or ND asset.
