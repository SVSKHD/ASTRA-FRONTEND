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
BPY=~/.venvs/bpy/bin/python tools/fitness3d/build.sh        # → public/fitness3d/v1 (≈1 min)
python3 tools/fitness3d/coverage.py                          # → docs/fitness/3d-coverage.md
```

`build.sh` runs `build.py` (glTF export and stills), then `@gltf-transform/cli` (resample clips,
quantize everything; no WebAssembly decoder needed) and writes content hashes into `manifest.json`.

## Check a movement by eye

```sh
~/.venvs/bpy/bin/python tools/fitness3d/build.py /tmp/prev --preview squat   # PNG frames, 3 angles
```

## Add a movement

1. In `clips.py`, add the clip: key poses with `pose(...)` (joint angles in degrees: `thigh`, `knee`,
   `tilt`, `spine`, `chest`, `arm` (flexion), `abd`, `arm_twist` (external rotation), `elbow`,
   `wrist`, `toe`; per side with `legs=` / `arms=`). Keep feet planted (default), or give
   `contacts=` (points the hips must keep in place), `ik=` (ankles / wrists on fixed points) and
   `solve_root=True` (body pivots, push-up style). Equipment: `BAR_HANDS` (level between the hands),
   `DB` (one per hand), `{"model": ..., "loc": ...}` (in the world), `{"model": "cable", "loc":
   pulley, "cable_to": i}`.
2. Preview it from three angles and compare with the exercise's written instructions; fix angles.
   For positions that must hit a target (bar on the floor, grip width), search the angles against
   the target rather than guessing.
3. Map it in `src/features/fitness/three/movements.json` **only** to catalogue exercises it shows
   exactly (equipment, stance, seated / standing, depth). Bump nothing else: the clip is a draft.
4. Build, run `coverage.py`, the unit tests (`three.test.ts`) and the browser suite. The movement
   appears in the app after someone reviews it in Fitness settings → 3D movements.

Coordinates: Blender metres, Z up, the figure faces −Y. The glTF export is Y up, the figure facing +Z.
