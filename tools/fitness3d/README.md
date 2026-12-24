# tools/fitness3d: building the 3D figure, equipment and movements

Everything here is original: the figure, equipment and movements are built from code in headless
Blender. Docs: `docs/fitness/3d.md`; coverage: `docs/fitness/3d-coverage.md`.

## Setup

```sh
python3.13 -m venv ~/.venvs/bpy && ~/.venvs/bpy/bin/pip install bpy==5.3.1   # Blender as a module
python3 -m pip install pillow                                                # stills (WebP)
```

## Build

```sh
BPY=~/.venvs/bpy/bin/python tools/fitness3d/build.sh        # → public/fitness3d/v1 (JOBS=n processes, ≈30 min on 4 CPUs)
python3 tools/fitness3d/coverage.py                          # → docs/fitness/3d-coverage.md
```

`build.sh` writes the registry (`families.py` → `src/features/fitness/three/movements.json`), runs
`build.py` in parallel shards (glTF export, then stills), then `@gltf-transform/cli` (resample clips,
quantize everything; no WebAssembly decoder needed) and writes content hashes into `manifest.json`.
It builds only the clips the registry uses.

## Check movements by eye

```sh
~/.venvs/bpy/bin/python tools/fitness3d/build.py /tmp/prev --preview squat          # PNG frames, 3 angles
~/.venvs/bpy/bin/python tools/fitness3d/build.py /tmp/sheet --sheet squat,lunge     # quick start / peak / side
python3 tools/fitness3d/families.py --report                                       # clips and how many exercises each serves
```

## Add or change a movement

- `clips.py`: the pose helper and the 17 hand-made clips. `pose(...)` takes joint angles in degrees:
  `thigh`, `knee`, `tilt`, `spine`, `chest`, `bend` (side), `twist`, `hip_abd`, `arm` (flexion),
  `abd`, `hz` (horizontal swing), `arm_twist`, `elbow`, `wrist`, `toe`, `shrug`, `neck`; per side with
  `legs=` / `arms=`. Feet stay planted by default; `contacts=` holds points in place by moving the
  hips (`[]` = off the ground), `ik=` puts ankles / wrists on fixed points, `floor=(height, parts)`
  rests the lowest body part on the floor or a seat, `solve_root=True` lets the body pivot.
- `families.py`: posture helpers (`seated`, `on_bench`, `lying`, `kneeling`, `all_fours`,
  `plank_top`, `hanging`, `split`, `wide`), the family clips, and the mapping: `EXACT` (hand-made
  clips), `RULES` (first match on the lower-case name, optionally limited to an equipment type), and
  a fallback per body part, so every catalogue exercise maps to something.
- Check: `--sheet` renders, `three.test.ts` (every exercise mapped, every clip built, held points
  within 1 cm), the browser suite. Then build and run `coverage.py`.

Coordinates: Blender metres, Z up, the figure faces −Y. The glTF export is Y up, the figure facing +Z.
