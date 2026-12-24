"""
Movement families: one generated clip per distinct movement, so every catalogue exercise has a 3D
movement. The 17 hand-made clips in clips.py stay as they are; this module adds families (squat,
hinge, press, row, curl, raise, crunch, stretch, ...) built from the same pose() helper, and maps
every exercise in the catalogue to the clip that shows its movement most closely.

    python3 tools/fitness3d/families.py            # writes src/features/fitness/three/movements.json
    python3 tools/fitness3d/families.py --report   # how many exercises each clip shows

Rules (in order, first match wins) read the exercise name, equipment, category and primary
muscle from the catalogue; a fallback per body part makes sure nothing is left without a movement.
A clip shows a family's movement: the exercise's own muscles are highlighted from the catalogue,
and the viewer names the movement it plays when that differs from the exercise.
"""
from __future__ import annotations

import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from clips import (BACK_BAR, BAR_HANDS, BENCH_FEET, CLIPS as HAND, DB, PLANK_FLOOR, PRONE, PULLUP_GRIP,  # noqa: E402
                   PUSHUP_FLOOR, PUSHUP_HANDS, SUPINE, loop, pose)

CLIPS: dict[str, dict] = dict(HAND)
CAMERA: dict[str, tuple[int, int]] = {"squat": (35, 8), "air_squat": (35, 8), "rdl": (60, 8), "deadlift": (55, 8), "bench_press": (28, 24), "overhead_press": (35, 5), "db_shoulder_press": (30, 5), "barbell_row": (60, 10), "pullup": (150, 5), "barbell_curl": (40, 5), "db_curl": (40, 5), "pushdown": (75, 8), "lunge": (70, 8), "pushup": (60, 18), "plank": (60, 18), "calf_raise": (55, 5), "lateral_raise": (20, 5)}
TITLES: dict[str, str] = {}

# ------------------------------------------------------------------ helpers


def add(cid: str, title: str, keys, equipment=(), target=(0, 0, 0.95), camera=(35, 8), root=None, peak=None):
    assert cid not in CLIPS, cid
    spec = {"title": title, "keys": keys, "target": target}
    if equipment:
        spec["equipment"] = list(equipment)
    if root:
        spec["root"] = root
    if peak is not None:
        spec["peak"] = peak
    CLIPS[cid] = spec
    CAMERA[cid] = camera
    return cid


def rep(a: dict, b: dict, t: float = 2.4):
    """start → hardest point → start"""
    return loop((0, a), (t / 2, b), (t, a))


def alt(a: dict, left: dict, right: dict, t: float = 3.2):
    """alternating sides: start → left → start → right → start (peak = the left side)"""
    return loop((0, a), (t / 4, left), (t / 2, a), (3 * t / 4, right), (t, a))


def seq(*poses, t: float = 0.8):
    """several poses one after another, then back to the first"""
    return loop(*[(i * t, p) for i, p in enumerate(poses)], (len(poses) * t, poses[0]))


def both(**kw):
    return {"L": dict(kw), "R": dict(kw)}


def one(side: str, **kw):
    return {side: dict(kw)}


def mix(*dicts):
    out: dict = {}
    for d in dicts:
        for k, v in (d or {}).items():
            out[k] = {**out.get(k, {}), **v}
    return out


# ------------------------------------------------------------------ equipment

def eq_bar(model="barbell"):
    return {"model": model, "between": ["hand_L", "hand_R"], "along": 0.05}


EZ = eq_bar("ez_bar")
SHORT = eq_bar("short_bar")
PLATE2 = {"model": "plate", "between": ["hand_L", "hand_R"], "along": 0.06}
MB2 = {"model": "med_ball", "between": ["hand_L", "hand_R"], "along": 0.07}
STONE2 = {"model": "stone", "between": ["hand_L", "hand_R"], "along": 0.08}
TRAP = eq_bar("trap_bar")


def in_hand(model: str, side: str, at=(0, 0.05, 0), rot_z=0):
    return {"model": model, "bone": f"hand_{side}", "at": at, "rot_z": rot_z}


DB1 = [in_hand("dumbbell", "R")]
# a bar racked on the upper back, placed relative to the chest bone (so it sits right whatever the
# first frame's posture): 20.5 cm up the bone, 7.5 cm behind it
BAR_ON_BACK = {"model": "barbell", "bone": "chest", "at": (0, 0.205, -0.075)}
KB2 = [in_hand("kettlebell", "L"), in_hand("kettlebell", "R")]
KB1 = [in_hand("kettlebell", "R")]
KB_BOTH = [{"model": "kettlebell", "between": ["hand_L", "hand_R"], "along": 0.05}]  # one bell, both hands
DB_BOTH = [{"model": "dumbbell", "between": ["hand_L", "hand_R"], "along": 0.05}]


def bench(y=0.38, model="bench"):
    return {"model": model, "loc": (0, y, 0)}


SEAT_BENCH = {"model": "bench", "loc": (0, 0.5, 0)}          # flat bench behind the hips, lengthwise
UPRIGHT = {"model": "upright_bench", "loc": (0, -0.195, 0)}  # seat with a back rest
INCLINE = {"model": "incline_bench", "loc": (0, -0.21, 0)}
MACHINE = {"model": "machine", "loc": (0, -0.1, 0)}
STEP_BOX = {"model": "box", "loc": (0, -0.3, 0)}
BALL = {"model": "exercise_ball"}


def cable_stack(y: float, rot_z: float = 0):
    return {"model": "cable_stack", "loc": (0, y, 0), "rot_z": rot_z}


def cable_bar(pulley, handle=None):
    """a handle between both hands on a cable from a pulley; returns the equipment list"""
    return [handle or eq_bar("cable_handle"), {"model": "cable", "loc": pulley, "cable_to": 0}]


def cable_hand(pulley, side="R"):
    return {"model": "cable", "loc": pulley, "cable_to": f"hand_{side}"}


def band_hand(anchor, side="R"):
    return {"model": "band", "loc": anchor, "cable_to": f"hand_{side}"}


# ------------------------------------------------------------------ postures

SEAT_FEET = {"foot_L": (0.17, -0.46, 0.09), "foot_R": (-0.17, -0.46, 0.09)}
SEAT_H = 0.465  # bench pad top


def seated(h: float = SEAT_H, feet=SEAT_FEET, **kw):
    """sitting on a seat of height h, thighs level, feet flat on the floor"""
    kw.setdefault("thigh", 88)
    kw.setdefault("knee", 85)
    kw.setdefault("floor", (h, ["pelvis"]))
    kw.setdefault("ik", feet)
    return pose(plant=False, **kw)


def floor_sit(**kw):
    """sitting on the floor, legs out in front"""
    kw.setdefault("thigh", 88)
    kw.setdefault("floor", (0.0, None))
    return pose(plant=False, **kw)


LIE = {"rot": SUPINE, "loc": (0, 0.0, -0.8)}        # on the back, head towards +Y
FACE_DOWN = {"rot": PRONE, "loc": (0, 0.0, -0.8)}   # on the front, head towards -Y
BENCH_LIE = {"rot": SUPINE, "loc": (0, 0.05, -0.38)}


def lying(**kw):
    kw.setdefault("floor", (0.0, None))
    return pose(plant=False, **kw)


def on_bench(**kw):
    """lying on a flat bench, feet on the floor"""
    kw.setdefault("thigh", 20)
    kw.setdefault("knee", 90)
    kw.setdefault("floor", (SEAT_H, ["back", "pelvis"]))
    kw.setdefault("ik", BENCH_FEET)
    return pose(plant=False, **kw)


def kneeling(**kw):
    """tall kneeling: knees and shins on the floor"""
    kw.setdefault("knee", 90)
    kw.setdefault("toe", -20)
    kw.setdefault("floor", (0.0, ["knees", "shins", "feet"]))
    return pose(plant=False, **kw)


def all_fours(**kw):
    """hands and knees: trunk tipped forward until the shoulders sit over the hands (thighs and arms
    are given in the world, so 0 / "hang" is straight down)"""
    kw.setdefault("tilt", 74)
    kw.setdefault("knee", 90)
    kw.setdefault("arm", "hang")
    kw.setdefault("toe", -30)
    kw.setdefault("wrist", 80)
    kw.setdefault("floor", (0.0, ["knees", "hands"]))
    return pose(plant=False, **kw)


PUSHUP = {"rot": [("X", 75)], "loc": (0, 0.6, -0.45)}


def plank_top(free=(), **kw):
    """push-up top: hands and toes on the floor; `free` legs ("L", "R") leave the floor"""
    if free:
        kw.setdefault("contacts", [c for c in PUSHUP_FLOOR if c[0][-1] not in free or not c[0].startswith("foot")])
    kw.setdefault("arm", 75)
    kw.setdefault("abd", 12)
    kw.setdefault("toe", 45)
    kw.setdefault("wrist", 80)
    kw.setdefault("contacts", PUSHUP_FLOOR)
    kw.setdefault("ik", PUSHUP_HANDS)
    return pose(plant=False, solve_root=True, **kw)


def hanging(**kw):
    """hanging from a bar overhead"""
    kw.setdefault("arm", 175)
    kw.setdefault("abd", -8)
    kw.setdefault("elbow", 5)
    kw.setdefault("contacts", PULLUP_GRIP)
    return pose(plant=False, **kw)


PULLUP_BAR = {"model": "pullup_bar", "loc": (0, -0.03, 2.255)}


def wide(w: float = 0.24, **kw):
    """standing with the feet wider than the hips (sumo, plie, side lunge base)"""
    kw.setdefault("hip_abd", 12)
    return pose(plant=False, contacts=[("foot_L", "head", (None, 0.02, 0.09)), ("foot_R", "head", (None, 0.02, 0.09))],
                ik={"foot_L": (w, 0.02, 0.09), "foot_R": (-w, 0.02, 0.09)}, **kw)


def stand(**kw):
    return pose(**kw)


def pinned_feet(p: dict) -> dict:
    """IK targets that hold both ankles where a standing pose has them: on the floor, or raised
    with the heel when the pose is up on its toes"""
    out = {}
    for s, x in (("L", 0.11), ("R", -0.11)):
        toe = p.get("_toe", {}).get(s, 0)
        out[f"foot_{s}"] = "rest" if toe <= 0 else (x, 0.02, 0.09 + 0.155 * math.sin(math.radians(toe)))
    return out


def stand_pin(**kw):
    """standing (hips placed for the leg angles) with both ankles pinned where they stand: a key
    that a stepping or split foot can glide away from"""
    kw.setdefault("ik", {"foot_L": "rest", "foot_R": "rest"})
    return pose(**kw)


def split(front: str = "L", depth: float = 1.0, **kw):
    """split stance (front foot forward, back heel up); depth 0 = standing tall, 1 = back knee near the floor"""
    back = "R" if front == "L" else "L"
    xf = 0.11 if front == "L" else -0.11
    d = depth
    legs = {front: {"thigh": 35 + 45 * d, "knee": 30 + 55 * d}, back: {"thigh": -20 + 10 * d, "knee": 25 + 70 * d, "toe": 45}}
    hips = (0, -0.24 - 0.02 * d, -0.14 - 0.31 * d)
    return pose(plant=False, legs=mix(legs, kw.pop("legs", None)), hips_loc=hips,
                ik={f"foot_{front}": (xf, -0.6, 0.09), f"foot_{back}": (-xf, -0.07, 0.177)}, **kw)


# ================================================================== families
HANDS_HEAD = dict(arm=150, abd=55, elbow=145)          # fingers behind the head
CROSS_CHEST = dict(arm=60, abd=-10, elbow=130)         # arms folded on the chest

# ---- core, lying
CRUNCH_LEGS = dict(thigh=50, knee=100)
add("crunch", "Crunch", rep(lying(**CRUNCH_LEGS, **HANDS_HEAD), lying(**CRUNCH_LEGS, **HANDS_HEAD, spine=22, chest=18)),
    root=LIE, target=(0, 0.1, 0.3), camera=(75, 15))
add("situp", "Sit-up", rep(lying(**CRUNCH_LEGS, **CROSS_CHEST), lying(**CRUNCH_LEGS, **CROSS_CHEST, tilt=55, spine=15, chest=10, floor=(0, ["pelvis", "feet"])), t=2.6),
    root=LIE, target=(0, 0.1, 0.4), camera=(75, 12))

# ---- squats
SQ_DOWN = dict(thigh=98, knee=118, tilt=38)
FRONT_RACK = dict(arm=95, abd=12, elbow=150, arm_twist=40)
OVERHEAD = dict(arm=172, abd=50, elbow=2)
GOBLET = dict(arm=0, hz=-45, elbow=100)  # hands together at the sternum (fitted: 1.3 cm)
add("squat_front", "Front squat", rep(stand(**FRONT_RACK), stand(thigh=100, knee=125, tilt=22, **FRONT_RACK)), equipment=[BAR_HANDS], target=(0, 0, 0.95))
add("squat_overhead", "Overhead squat", rep(stand(**OVERHEAD), stand(thigh=98, knee=122, tilt=28, **OVERHEAD)), equipment=[BAR_HANDS], target=(0, 0, 1.1))
add("squat_goblet_kb", "Goblet squat (kettlebell)", rep(stand(**GOBLET), stand(thigh=100, knee=125, tilt=25, **GOBLET)), equipment=KB_BOTH, target=(0, 0, 0.95))
add("squat_goblet_db", "Goblet squat (dumbbell)", rep(stand(**GOBLET), stand(thigh=100, knee=125, tilt=25, **GOBLET)), equipment=DB_BOTH, target=(0, 0, 0.95))
add("squat_db", "Dumbbell squat", rep(stand(arm=2), stand(arm="hang", **SQ_DOWN)), equipment=DB, target=(0, 0, 0.9))
add("squat_kb_front", "Double kettlebell front squat", rep(stand(arm=25, abd=10, elbow=145), stand(thigh=100, knee=125, tilt=24, arm=25, abd=10, elbow=145)), equipment=KB2, target=(0, 0, 0.95))
add("squat_sumo_db", "Plie / sumo squat (one dumbbell)", rep(wide(0.3, hip_abd=16, arm=("hang", 12), abd=-9), wide(0.3, hip_abd=20, thigh=80, knee=100, tilt=12, arm=("hang", 12), abd=-9)), equipment=DB_BOTH, target=(0, 0, 0.85), camera=(20, 8))
add("squat_wide_bar", "Wide-stance barbell squat", rep(wide(0.3, hip_abd=14, **BACK_BAR), wide(0.3, hip_abd=20, thigh=90, knee=108, tilt=32, **BACK_BAR)),
    equipment=[BAR_ON_BACK], target=(0, 0, 0.95), camera=(25, 8))
add("squat_box", "Box squat", rep(stand(**BACK_BAR), stand(thigh=92, knee=100, tilt=40, **BACK_BAR)),
    equipment=[BAR_ON_BACK, {"model": "box", "loc": (0, 0.78, 0)}], target=(0, 0.1, 0.9), camera=(60, 8))
add("squat_bw_arms", "Squat to a bench / chair", rep(stand(arm=10), stand(thigh=90, knee=100, tilt=35, arm=90)),
    equipment=[{"model": "box", "loc": (0, 0.72, 0)}], target=(0, 0.1, 0.9), camera=(60, 8))
AIR = dict(plant=False, toe=40, hips_loc=(0, 0, 0.28), contacts=[])
add("jump_squat", "Jump squat", seq(stand(arm=10), stand(thigh=95, knee=115, tilt=35, arm=-30, elbow=10), pose(arm=80, elbow=10, **AIR),
                                    stand(thigh=60, knee=70, tilt=25, arm=20), t=0.5), target=(0, 0, 1.0), camera=(60, 8), peak=1.0)
add("jump_squat_bar", "Barbell jump squat", seq(stand(**BACK_BAR), stand(thigh=80, knee=90, tilt=30, **BACK_BAR), pose(**AIR, **BACK_BAR),
                                               stand(thigh=50, knee=60, tilt=20, **BACK_BAR), t=0.5),
    equipment=[BAR_ON_BACK], target=(0, 0, 1.05), camera=(60, 8), peak=1.0)
PISTOL_DOWN = dict(legs={"L": {"thigh": 112, "knee": 140}, "R": {"thigh": 80, "knee": 5}}, tilt=35, arm=90)
add("pistol", "Pistol squat (one leg)", rep(stand(legs=one("R", thigh=30, knee=5), arm=90, contacts=[("foot_L", "head", "rest")]),
                                           stand(contacts=[("foot_L", "head", "rest")], **PISTOL_DOWN), t=3.0), target=(0, -0.1, 0.8), camera=(75, 8))
add("sissy_squat", "Sissy squat", rep(stand(arm=60), stand(thigh=-25, knee=110, tilt=-30, toe=35, arm=70), t=2.6), target=(0, 0, 0.8), camera=(80, 8))

# ---- leg press, hack, machines (lower body)
LP_FEET = dict(legs=None)
LEG_PRESS = {"model": "leg_press", "loc": (0, 0, 0)}
FOOT_PLATE = {"model": "foot_plate", "between": ["foot_L", "foot_R"], "along": 0.06}
add("leg_press", "Leg press", rep(seated(0.38, feet={}, tilt=-55, thigh=125, knee=10, arm=-30, abd=25, elbow=10),
                                  seated(0.38, feet={}, tilt=-55, thigh=165, knee=115, arm=-30, abd=25, elbow=10)),
    equipment=[LEG_PRESS, FOOT_PLATE], target=(0, -0.3, 0.75), camera=(80, 15))
add("calf_press", "Calf press (leg press)", rep(seated(0.38, feet={}, tilt=-55, thigh=125, knee=5, toe=-15, arm=-30, abd=25, elbow=10),
                                              seated(0.38, feet={}, tilt=-55, thigh=125, knee=5, toe=35, arm=-30, abd=25, elbow=10), t=1.8),
    equipment=[LEG_PRESS], target=(0, -0.3, 0.75), camera=(80, 15))
add("leg_extension", "Leg extension (machine)", rep(seated(feet={}, knee=88, arm=-10, abd=20, elbow=20), seated(feet={}, knee=5, arm=-10, abd=20, elbow=20)),
    equipment=[MACHINE], target=(0, -0.1, 0.75), camera=(75, 8))
add("leg_extension_one", "Single-leg extension (machine)", rep(seated(feet={}, knee=88, arm=-10, abd=20, elbow=20), seated(feet={}, knee=88, legs=one("R", knee=5), arm=-10, abd=20, elbow=20)),
    equipment=[MACHINE], target=(0, -0.1, 0.75), camera=(60, 8))
add("leg_curl_seated", "Seated leg curl (machine)", rep(seated(feet={}, knee=5, arm=-10, abd=20, elbow=20), seated(feet={}, knee=100, arm=-10, abd=20, elbow=20)),
    equipment=[MACHINE], target=(0, -0.1, 0.75), camera=(75, 8))
PRONE_BENCH = {"rot": PRONE, "loc": (0, 0.0, -0.45)}
add("leg_curl_lying", "Lying leg curl", rep(pose(plant=False, arm=170, elbow=60, floor=(SEAT_H, ["back", "pelvis", "thighs"])),
                                          pose(plant=False, arm=170, elbow=60, knee=115, toe=-10, floor=(SEAT_H, ["back", "pelvis", "thighs"]))),
    root=PRONE_BENCH, equipment=[{"model": "bench", "loc": (0, -0.1, 0)}], target=(0, 0, 0.6), camera=(80, 15))
LEFT_FOOT = [("foot_L", "head", "rest")]
add("leg_curl_standing", "Standing leg curl", rep(stand(arm=70, elbow=30, tilt=10, contacts=LEFT_FOOT), stand(arm=70, elbow=30, tilt=10, legs=one("R", thigh=5, knee=110), contacts=LEFT_FOOT), t=2.2),
    target=(0, 0, 0.9), camera=(80, 8))
add("hip_adduction", "Hip adduction (machine)", rep(seated(feet={}, hip_abd=38, knee=88, arm=-10, abd=20, elbow=20), seated(feet={}, hip_abd=2, knee=88, arm=-10, abd=20, elbow=20)),
    equipment=[MACHINE], target=(0, -0.1, 0.75), camera=(10, 25))
add("hip_abduction", "Hip abduction (machine)", rep(seated(feet={}, hip_abd=2, knee=88, arm=-10, abd=20, elbow=20), seated(feet={}, hip_abd=38, knee=88, arm=-10, abd=20, elbow=20)),
    equipment=[MACHINE], target=(0, -0.1, 0.75), camera=(10, 25))
add("calf_raise_seated", "Seated calf raise", rep(seated(feet={"foot_L": (0.13, -0.42, 0.101), "foot_R": (-0.13, -0.42, 0.101)}, toe=-5, arm=40, elbow=50),
                                                   seated(feet={"foot_L": (0.13, -0.42, 0.16), "foot_R": (-0.13, -0.42, 0.16)}, toe=35, arm=40, elbow=50), t=1.8),
    equipment=[MACHINE], target=(0, -0.1, 0.6), camera=(70, 8))
add("calf_raise_bar", "Standing barbell calf raise", rep(stand(toe=0, **BACK_BAR), stand(toe=32, **BACK_BAR), t=1.8),
    equipment=[BAR_ON_BACK], target=(0, 0, 0.9), camera=(60, 5))
add("calf_raise_bw", "Standing calf raise", rep(stand(toe=0, arm=10), stand(toe=32, arm=10), t=1.8), target=(0, 0, 0.9), camera=(60, 5))
add("calf_raise_donkey", "Donkey calf raise", rep(stand(toe=0, tilt=80, thigh=5, arm="hang"), stand(toe=30, tilt=80, thigh=5, arm="hang"), t=1.8),
    target=(0, -0.2, 0.8), camera=(80, 8))

# ---- lunges, split squats, step-ups
FEET_REST = {"foot_L": "rest", "foot_R": "rest"}


def stand_ik(**kw):
    return pose(plant=False, ik=dict(FEET_REST), **kw)


def stepping(foot: str, at, hips=(0, -0.1, -0.03), **kw):
    """mid-step: one foot lifted on its way to `at`, the other planted"""
    other = "R" if foot == "L" else "L"
    legs = {foot: {"thigh": 40, "knee": 45}, other: {"thigh": -8, "knee": 10, "toe": 15}} if at[1] < 0 else \
           {foot: {"thigh": -15, "knee": 40}, other: {"thigh": 8, "knee": 10}}
    return pose(plant=False, legs=legs, hips_loc=hips, ik={f"foot_{foot}": at, f"foot_{other}": "rest"}, **kw)


def lunge_clip(cid, title, eq=(), **arms):
    keys = loop(
        (0, stand_ik(**arms)),
        (0.4, stepping("L", (0.11, -0.3, 0.2), **arms)),
        (0.8, split(depth=0, **arms)),
        (1.6, split(depth=1, **arms)),
        (2.4, split(depth=0, **arms)),
        (2.8, stepping("L", (0.11, -0.3, 0.2), **arms)),
        (3.2, stand_ik(**arms)))
    return add(cid, title, keys, equipment=eq, target=(0, -0.2, 0.8), camera=(70, 8), peak=1.6)


lunge_clip("lunge_bw", "Lunge (bodyweight)", arm=0, abd=18, elbow=100, arm_twist=-30)
lunge_clip("lunge_bar", "Barbell lunge", eq=[BAR_ON_BACK], **BACK_BAR)
lunge_clip("lunge_kb", "Kettlebell lunge", eq=KB2, arm=4)
add("split_squat_db", "Split squat (dumbbells)", rep(split(depth=0, arm=4), split(depth=1, arm=4)), equipment=DB, target=(0, -0.2, 0.8), camera=(70, 8))
add("split_squat_bar", "Split squat (barbell)", rep(split(depth=0, **BACK_BAR), split(depth=1, **BACK_BAR)),
    equipment=[BAR_ON_BACK], target=(0, -0.2, 0.8), camera=(70, 8))
add("split_squat_bw", "Split squat", rep(split(depth=0, arm=0, abd=18, elbow=100, arm_twist=-30), split(depth=1, arm=0, abd=18, elbow=100, arm_twist=-30)),
    target=(0, -0.2, 0.8), camera=(70, 8))


def rear(depth, **kw):
    """reverse lunge: the right foot steps back"""
    d = depth
    legs = {"L": {"thigh": 10 + 70 * d, "knee": 10 + 75 * d}, "R": {"thigh": -10 - 10 * d, "knee": 20 + 75 * d, "toe": 45}}
    return pose(plant=False, legs=legs, hips_loc=(0, 0.02 + 0.2 * d, -0.04 - 0.41 * d),
                ik={"foot_L": (0.11, 0.02, 0.09), "foot_R": (-0.11, 0.6, 0.177)}, **kw)


def rear_clip(cid, title, eq=(), low=None, **arms):
    back = (-0.11, 0.3, 0.2)
    keys = loop((0, stand_ik(**arms)), (0.4, stepping("R", back, hips=(0, 0.05, -0.03), **arms)), (0.8, rear(0.2, **arms)),
                (1.5, rear(1, **(low or arms))), (2.2, rear(0.2, **arms)), (2.6, stepping("R", back, hips=(0, 0.05, -0.03), **arms)), (3.0, stand_ik(**arms)))
    return add(cid, title, keys, equipment=eq, target=(0, 0.2, 0.8), camera=(70, 8), peak=1.5)


rear_clip("lunge_reverse_db", "Reverse lunge (dumbbells)", eq=DB, arm=4)
rear_clip("lunge_reverse_bw", "Reverse lunge", low=dict(arm=60, elbow=60), arm=0)
rear_clip("lunge_reverse_bar", "Reverse lunge (barbell)", eq=[BAR_ON_BACK], **BACK_BAR)


def side_lunge(d, **kw):
    return pose(plant=False, legs={"L": {"thigh": 75 * d, "knee": 95 * d, "abd": 22}, "R": {"thigh": 10 * d, "abd": 22}}, tilt=30 * d,
                hips_loc=(0.2 * d, -0.08 * d, -0.06 - 0.3 * d), ik={"foot_L": (0.42, 0.0, 0.09), "foot_R": (-0.42, 0.0, 0.09)}, **kw)


add("lunge_side", "Side lunge", rep(side_lunge(0, arm=40, elbow=80), side_lunge(1, arm=70, elbow=60), t=2.6), target=(0, 0, 0.75), camera=(10, 10))
add("lunge_side_bar", "Side lunge (barbell)", rep(side_lunge(0, **BACK_BAR), side_lunge(1, **BACK_BAR), t=2.6),
    equipment=[BAR_ON_BACK], target=(0, 0, 0.8), camera=(10, 10))
STEP_TOP = (0.11, -0.38, 0.54)


def step_up(cid, title, eq=(), knee_up=False, **arms):
    on = pose(plant=False, legs={"L": {"thigh": 85, "knee": 100}}, ik={"foot_L": STEP_TOP}, tilt=20, **arms)
    top_legs = {"R": {"thigh": 80, "knee": 95}} if knee_up else {"R": {"thigh": 5, "knee": 25, "toe": 20}}
    top = pose(plant=False, legs=top_legs, hips_loc=(0, -0.38, 0.43), ik={"foot_L": STEP_TOP}, **arms)
    keys = loop((0, stand_ik(**arms)), (0.3, stepping("L", (0.11, -0.3, 0.6), **arms)), (0.6, on), (1.5, top), (2.4, on),
                (2.7, stepping("L", (0.11, -0.3, 0.6), **arms)), (3.0, stand_ik(**arms)))
    return add(cid, title, keys, equipment=[{"model": "box", "loc": (0, -0.15, 0)}, *eq], target=(0, -0.2, 1.0), camera=(70, 8), peak=1.5)


step_up("step_up_db", "Step-up (dumbbells)", eq=DB, arm=4)
step_up("step_up_bar", "Step-up (barbell)", eq=[BAR_ON_BACK], **BACK_BAR)
step_up("step_up_knee", "Step-up with knee raise", knee_up=True, arm=20, elbow=80)

# ---- hinges
DL_LOW = dict(thigh=85, knee=95, tilt=55, arm="hang")
add("deadlift_db", "Dumbbell deadlift", rep(stand(arm=2), stand(thigh=80, knee=90, tilt=55, arm="hang")), equipment=DB, target=(0, 0, 0.75), camera=(55, 8))
add("deadlift_kb", "Kettlebell deadlift", rep(stand(arm=4, abd=-8), stand(thigh=85, knee=95, tilt=50, arm="hang", abd=-8)), equipment=KB_BOTH, target=(0, 0, 0.75), camera=(55, 8))
add("deadlift_trap", "Trap bar deadlift", rep(stand(arm=0, abd=6), stand(thigh=88, knee=100, tilt=40, arm="hang", abd=6)), equipment=[TRAP], target=(0, 0, 0.75), camera=(45, 10))
add("deadlift_sumo", "Sumo deadlift", rep(wide(0.34, hip_abd=18, arm=("hang", 0), abd=-4), wide(0.34, hip_abd=22, thigh=72, knee=92, tilt=45, arm="hang", abd=-4)),
    equipment=[BAR_HANDS], target=(0, 0, 0.75), camera=(30, 8))
add("rack_pull", "Rack pull", rep(stand(), stand(thigh=35, knee=30, tilt=45, arm="hang")), equipment=[BAR_HANDS], target=(0, 0, 0.85), camera=(55, 8))
add("stiff_leg_dl", "Stiff-legged deadlift", rep(stand(), stand(thigh=22, knee=8, tilt=82, arm="hang"), t=2.8), equipment=[BAR_HANDS], target=(0, 0, 0.8), camera=(70, 8))
add("stiff_leg_db", "Stiff-legged dumbbell deadlift", rep(stand(arm=2), stand(thigh=22, knee=8, tilt=82, arm="hang"), t=2.8), equipment=DB, target=(0, 0, 0.8), camera=(70, 8))
add("rdl_db", "Dumbbell Romanian deadlift", rep(stand(arm=2), stand(thigh=45, knee=35, tilt=65, arm="hang"), t=2.8), equipment=DB, target=(0, 0, 0.85), camera=(60, 8))
SL = [("foot_L", "head", "rest")]
add("single_leg_dl", "Single-leg deadlift", rep(stand(contacts=SL, arm=2, legs=one("R", thigh=-5, knee=20)),
                                                 stand(contacts=SL, tilt=82, arm="hang", legs={"L": {"thigh": 12, "knee": 18}, "R": {"thigh": -75, "knee": 5}}), t=3.0),
    equipment=KB1, target=(0, 0, 0.85), camera=(80, 8))
add("good_morning", "Good morning", rep(stand(**BACK_BAR), stand(thigh=25, knee=18, tilt=78, **BACK_BAR), t=2.8), equipment=[BAR_ON_BACK], target=(0, 0, 0.95), camera=(80, 8))
add("good_morning_seated", "Seated good morning", rep(seated(**BACK_BAR), seated(tilt=60, **BACK_BAR), t=2.8), equipment=[BAR_ON_BACK, SEAT_BENCH], target=(0, 0, 0.8), camera=(80, 8))
add("good_morning_band", "Band good morning", rep(stand(arm=-20, abd=25, elbow=130, arm_twist=90), stand(thigh=25, knee=18, tilt=78, arm=-20, abd=25, elbow=130, arm_twist=90), t=2.8),
    equipment=[band_hand((0.12, 0.02, 0.02), "L"), band_hand((-0.12, 0.02, 0.02), "R")], target=(0, 0, 0.95), camera=(80, 8))
SWING_LOW = dict(thigh=42, knee=38, tilt=62, arm=("hang", -25), abd=-6)
add("kb_swing", "Kettlebell swing", rep(stand(**SWING_LOW), stand(arm=92, abd=-6, elbow=0, toe=0), t=1.6), equipment=KB_BOTH, target=(0, 0, 0.95), camera=(80, 8))
add("kb_swing_one", "One-arm kettlebell swing", rep(stand(**SWING_LOW), stand(arms={"R": {"arm": 92, "elbow": 0, "abd": -6}, "L": {"arm": 10, "abd": 15}}), t=1.6),
    equipment=KB1, target=(0, 0, 0.95), camera=(80, 8))
add("pull_through", "Cable pull-through", rep(stand(arm=("hang", -20), abd=-6, contacts=None), stand(arm=("hang", -40), abd=-6, **{k: v for k, v in SWING_LOW.items() if k not in ("arm", "abd")})),
    equipment=cable_bar((0, 0.95, 0.15)) + [cable_stack(1.1, rot_z=180)], target=(0, 0.2, 0.8), camera=(80, 8))
GLUTE_FEET = {"foot_L": (0.15, -0.5, 0.09), "foot_R": (-0.15, -0.5, 0.09)}
GLUTE_FEET = {"foot_L": (0.15, -0.42, 0.09), "foot_R": (-0.15, -0.42, 0.09)}
add("hip_thrust", "Barbell hip thrust", rep(pose(plant=False, tilt=-45, thigh=115, knee=115, arm=10, abd=35, elbow=20, floor=(0.22, ["pelvis"]), ik=GLUTE_FEET),
                                           pose(plant=False, tilt=-88, thigh=88, knee=88, arm=10, abd=35, elbow=20, floor=(SEAT_H, ["back"]), ik=GLUTE_FEET)),
    equipment=[BAR_HANDS, {"model": "bench", "loc": (0, 0.47, 0), "rot_z": 90}], target=(0, 0, 0.55), camera=(80, 12))
add("glute_bridge", "Glute bridge", rep(lying(thigh=50, knee=100, arm=10, abd=10, ik={"foot_L": (0.15, -0.55, 0.09), "foot_R": (-0.15, -0.55, 0.09)}),
                                       lying(tilt=-28, thigh=12, knee=95, arm=10, abd=10, floor=(0.0, ["back", "head"]), ik={"foot_L": (0.15, -0.55, 0.09), "foot_R": (-0.15, -0.55, 0.09)})),
    root=LIE, target=(0, -0.2, 0.3), camera=(80, 12))
add("glute_bridge_bar", "Barbell glute bridge", rep(lying(thigh=50, knee=100, arm=-10, abd=40, elbow=20, ik={"foot_L": (0.15, -0.55, 0.09), "foot_R": (-0.15, -0.55, 0.09)}),
                                                  lying(tilt=-28, thigh=12, knee=95, arm=-10, abd=40, elbow=20, floor=(0.0, ["back", "head"]), ik={"foot_L": (0.15, -0.55, 0.09), "foot_R": (-0.15, -0.55, 0.09)})),
    root=LIE, equipment=[BAR_HANDS], target=(0, -0.2, 0.3), camera=(80, 12))
add("glute_bridge_one", "Single-leg glute bridge", rep(lying(thigh=50, knee=100, legs=one("R", thigh=95, knee=20), ik={"foot_L": (0.15, -0.55, 0.09)}),
                                                      lying(tilt=-28, thigh=12, knee=95, legs=one("R", thigh=60, knee=10), floor=(0.0, ["back", "head"]), ik={"foot_L": (0.15, -0.55, 0.09)})),
    root=LIE, target=(0, -0.2, 0.3), camera=(80, 12))
add("glute_bridge_ball", "Hip bridge on a ball", rep(lying(thigh=60, knee=60, arm=10, abd=20), lying(tilt=-25, thigh=20, knee=40, arm=10, abd=20, floor=(0.0, ["back", "head"]))),
    root=LIE, equipment=[{"model": "exercise_ball", "loc": (0, -0.85, 0)}], target=(0, -0.3, 0.3), camera=(80, 12))
HYPER_LEGS = dict(floor=(0.55, ["thighs"]))
add("back_extension", "Back extension", rep(pose(plant=False, tilt=85, arm=60, abd=-10, elbow=130, **HYPER_LEGS), pose(plant=False, tilt=-8, arm=60, abd=-10, elbow=130, **HYPER_LEGS)),
    root={"rot": PRONE, "loc": (0, 0, -0.3)}, equipment=[{"model": "bench", "loc": (0, 0.72, 0.08)}], target=(0, 0, 0.6), camera=(80, 10))
add("reverse_hyper", "Reverse hyperextension", rep(pose(plant=False, thigh=85, arm=170, elbow=20, floor=(SEAT_H, ["back", "pelvis"])), pose(plant=False, thigh=-12, arm=170, elbow=20, floor=(SEAT_H, ["back", "pelvis"]))),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, equipment=[{"model": "bench", "loc": (0, -0.55, 0)}], target=(0, 0, 0.5), camera=(80, 10))
add("superman", "Superman", rep(lying(arm=170, abd=20), lying(arm=170, abd=20, tilt=-16, thigh=-16, floor=(0.0, ["pelvis", "thighs"])), t=2.6),
    root=FACE_DOWN, target=(0, 0, 0.2), camera=(80, 15))
add("glute_ham", "Glute-ham raise", rep(kneeling(arm=60, abd=-10, elbow=130), kneeling(thigh=70, tilt=78, arm=60, abd=-10, elbow=130), t=3.0),
    target=(0, -0.3, 0.5), camera=(80, 8))
add("kneeling_squat", "Kneeling squat", rep(kneeling(thigh=60, knee=150, tilt=-15, **BACK_BAR, floor=(0.0, ["knees", "shins", "feet"])), kneeling(**BACK_BAR)),
    equipment=[BAR_ON_BACK], target=(0, 0, 0.6), camera=(80, 8))

# ---- vertical presses
OHP_LOW = dict(arm=55, abd=30, elbow=150)
OHP_TOP = dict(arm=172, abd=10, elbow=4)
DBP_LOW = dict(arm=10, abd=85, elbow=95)
DBP_TOP = dict(arm=10, abd=168, elbow=8)
add("ohp_seated_bar", "Seated barbell press", rep(seated(**OHP_LOW), seated(**OHP_TOP)), equipment=[BAR_HANDS, UPRIGHT], target=(0, 0, 1.0))
add("ohp_seated_db", "Seated dumbbell press", rep(seated(**DBP_LOW), seated(**DBP_TOP)), equipment=[*DB, UPRIGHT], target=(0, 0, 1.0), camera=(30, 5))
add("ohp_machine", "Machine shoulder press", rep(seated(**DBP_LOW), seated(**DBP_TOP)), equipment=[MACHINE], target=(0, 0, 1.0), camera=(30, 5))
add("ohp_behind_neck", "Press behind the neck", rep(stand(**BACK_BAR), stand(arm=172, abd=30, elbow=4)), equipment=[BAR_HANDS], target=(0, 0, 1.15), camera=(140, 5))
add("ohp_db_one", "One-arm dumbbell press", rep(stand(arms={"R": DBP_LOW}), stand(arms={"R": DBP_TOP})), equipment=DB1, target=(0, 0, 1.15), camera=(20, 5))
add("ohp_db_alt", "Alternating dumbbell press", alt(stand(**DBP_LOW), stand(arms={"L": DBP_TOP, "R": DBP_LOW}), stand(arms={"L": DBP_LOW, "R": DBP_TOP})),
    equipment=DB, target=(0, 0, 1.15), camera=(20, 5))
add("ohp_neutral_db", "Palms-in dumbbell press", rep(stand(arm=80, abd=15, elbow=130), stand(arm=172, abd=8, elbow=6)), equipment=[in_hand("dumbbell", "L", rot_z=90), in_hand("dumbbell", "R", rot_z=90)],
    target=(0, 0, 1.15), camera=(40, 5))
add("ohp_kb_one", "One-arm kettlebell press", rep(stand(arms={"R": dict(arm=25, abd=10, elbow=145)}), stand(arms={"R": OHP_TOP})), equipment=KB1, target=(0, 0, 1.15), camera=(20, 5))
add("ohp_kb_two", "Double kettlebell press", rep(stand(arm=25, abd=10, elbow=145), stand(**OHP_TOP)), equipment=KB2, target=(0, 0, 1.15), camera=(20, 5))
add("ohp_kb_seated", "Seated kettlebell press", rep(seated(arm=25, abd=10, elbow=145), seated(**OHP_TOP)), equipment=[*KB2, UPRIGHT], target=(0, 0, 1.0), camera=(20, 5))
ARNOLD_LOW = dict(arm=85, abd=-5, elbow=140, arm_twist=-50)
add("arnold_press", "Arnold press", rep(stand(**ARNOLD_LOW), stand(arm=20, abd=160, elbow=8)), equipment=DB, target=(0, 0, 1.15), camera=(25, 5))
add("arnold_press_kb", "Kettlebell Arnold press", rep(stand(**ARNOLD_LOW), stand(arm=20, abd=160, elbow=8)), equipment=KB2, target=(0, 0, 1.15), camera=(25, 5))
add("push_press", "Push press", seq(stand(**FRONT_RACK), stand(thigh=25, knee=32, tilt=4, **FRONT_RACK), stand(toe=20, **OHP_TOP), stand(**OHP_TOP), t=0.6),
    equipment=[BAR_HANDS], target=(0, 0, 1.1), camera=(60, 5), peak=1.2)
add("push_press_kb", "Kettlebell push press", seq(stand(arm=25, abd=10, elbow=145), stand(thigh=25, knee=32, arm=25, abd=10, elbow=145), stand(toe=20, **OHP_TOP), stand(**OHP_TOP), t=0.6),
    equipment=KB2, target=(0, 0, 1.1), camera=(60, 5), peak=1.2)
add("push_press_behind", "Push press behind the neck", seq(stand(**BACK_BAR), stand(thigh=25, knee=32, **BACK_BAR), stand(toe=20, arm=172, abd=30, elbow=4), stand(arm=172, abd=30, elbow=4), t=0.6),
    equipment=[BAR_HANDS], target=(0, 0, 1.1), camera=(140, 5), peak=1.2)
add("press_band", "Band shoulder press", rep(stand(**DBP_LOW), stand(**DBP_TOP)),
    equipment=[band_hand((0.15, 0.0, 0.03), "L"), band_hand((-0.15, 0.0, 0.03), "R")], target=(0, 0, 1.1), camera=(25, 5))
add("press_cable", "Cable shoulder press", rep(stand(**DBP_LOW), stand(**DBP_TOP)),
    equipment=[cable_hand((0.55, 0.15, 0.15), "L"), cable_hand((-0.55, 0.15, 0.15), "R")], target=(0, 0, 1.1), camera=(25, 5))
add("handstand_pushup", "Handstand push-up", rep(pose(plant=False, arm=178, abd=20, elbow=2, contacts=[("hand_L", "head", (None, None, 0.04)), ("hand_R", "head", (None, None, 0.04))]),
                                              pose(plant=False, arm=165, abd=40, elbow=95, contacts=[("hand_L", "head", (None, None, 0.04)), ("hand_R", "head", (None, None, 0.04))])),
    root={"rot": [("X", 180)], "loc": (0, 0, 0)}, target=(0, 0, 1.0), camera=(70, 5))
add("landmine_press", "Landmine press", rep(stand(arms={"R": dict(arm=30, elbow=140)}), stand(arms={"R": dict(arm=120, abd=-8, elbow=8)}), t=2.2),
    equipment=[in_hand("short_bar", "R", rot_z=90)], target=(0, 0, 1.1), camera=(70, 8))
add("bradford_press", "Bradford press (front to back)", seq(stand(**FRONT_RACK), stand(arm=150, abd=30, elbow=60), stand(**BACK_BAR), stand(arm=150, abd=30, elbow=60), t=0.7),
    equipment=[BAR_HANDS], target=(0, 0, 1.15), camera=(70, 5))

# ---- horizontal presses (bench, floor, machine, cable)
BP_TOP = dict(arm=64, abd=70, elbow=5)
BP_LOW = dict(arm=-30, abd=50, elbow=120)
CG_TOP = dict(arm=85, abd=20, elbow=5)
CG_LOW = dict(arm=-20, abd=18, elbow=125)
WG_TOP = dict(arm=55, abd=85, elbow=5)
WG_LOW = dict(arm=-25, abd=70, elbow=105)
DB_TOP = dict(arm=85, abd=25, elbow=5)
DB_LOW = dict(arm=-15, abd=65, elbow=110)
add("bench_close", "Close-grip bench press", rep(on_bench(**CG_TOP), on_bench(**CG_LOW)), root=BENCH_LIE, equipment=[BAR_HANDS, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("bench_wide", "Wide-grip bench press", rep(on_bench(**WG_TOP), on_bench(**WG_LOW)), root=BENCH_LIE, equipment=[BAR_HANDS, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("bench_db", "Dumbbell bench press", rep(on_bench(**DB_TOP), on_bench(**DB_LOW)), root=BENCH_LIE, equipment=[*DB, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("bench_db_neutral", "Neutral-grip dumbbell bench press", rep(on_bench(arm=88, abd=12, elbow=5), on_bench(arm=-15, abd=22, elbow=120)), root=BENCH_LIE,
    equipment=[in_hand("dumbbell", "L", rot_z=90), in_hand("dumbbell", "R", rot_z=90), bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("bench_db_one", "One-arm dumbbell bench press", rep(on_bench(arms={"R": DB_TOP, "L": dict(arm=0, abd=30)}), on_bench(arms={"R": DB_LOW, "L": dict(arm=0, abd=30)})), root=BENCH_LIE,
    equipment=[*DB1, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("bench_machine", "Machine chest press", rep(seated(arm=-10, abd=70, elbow=100), seated(arm=85, abd=15, elbow=5)), equipment=[MACHINE], target=(0, -0.1, 1.0), camera=(60, 10))
add("bench_bands", "Bench press with bands", rep(on_bench(**BP_TOP), on_bench(**BP_LOW)), root=BENCH_LIE,
    equipment=[BAR_HANDS, bench(), {"model": "band", "loc": (0.55, -0.05, 0.0), "cable_to": "hand_L"}, {"model": "band", "loc": (-0.55, -0.05, 0.0), "cable_to": "hand_R"}],
    target=(0, 0.3, 0.7), camera=(28, 24))
add("incline_bar", "Incline barbell bench press", rep(seated(tilt=-45, **BP_TOP), seated(tilt=-45, **BP_LOW)), equipment=[BAR_HANDS, INCLINE], target=(0, 0.2, 0.95), camera=(60, 12))
add("incline_db", "Incline dumbbell press", rep(seated(tilt=-45, **DB_TOP), seated(tilt=-45, **DB_LOW)), equipment=[*DB, INCLINE], target=(0, 0.2, 0.95), camera=(60, 12))
add("incline_db_neutral", "Incline press, palms in", rep(seated(tilt=-45, arm=88, abd=12, elbow=5), seated(tilt=-45, arm=-15, abd=22, elbow=120)),
    equipment=[in_hand("dumbbell", "L", rot_z=90), in_hand("dumbbell", "R", rot_z=90), INCLINE], target=(0, 0.2, 0.95), camera=(60, 12))
add("incline_machine", "Incline machine chest press", rep(seated(tilt=-30, arm=10, abd=60, elbow=100), seated(tilt=-30, arm=110, abd=15, elbow=5)), equipment=[MACHINE], target=(0, -0.1, 1.0), camera=(60, 10))
DECLINE = {"rot": [("X", -108)], "loc": (0, 0.0, -0.32)}
DEC_LEGS = dict(plant=False, thigh=18, knee=85)
add("decline_bar", "Decline barbell bench press", rep(pose(**DEC_LEGS, **BP_TOP), pose(**DEC_LEGS, **BP_LOW)), root=DECLINE,
    equipment=[BAR_HANDS, {"model": "decline_bench"}], target=(0, 0.3, 0.65), camera=(60, 15))
add("decline_db", "Decline dumbbell press", rep(pose(**DEC_LEGS, **DB_TOP), pose(**DEC_LEGS, **DB_LOW)), root=DECLINE,
    equipment=[*DB, {"model": "decline_bench"}], target=(0, 0.3, 0.65), camera=(60, 15))
add("floor_press", "Floor press", rep(lying(thigh=50, knee=100, **BP_TOP), lying(thigh=50, knee=100, arm=-5, abd=50, elbow=100)), root=LIE, equipment=[BAR_HANDS], target=(0, 0.2, 0.3), camera=(40, 20))
add("floor_press_db", "Dumbbell floor press", rep(lying(thigh=50, knee=100, **DB_TOP), lying(thigh=50, knee=100, arm=-5, abd=60, elbow=95)), root=LIE, equipment=DB, target=(0, 0.2, 0.3), camera=(40, 20))
add("floor_press_kb", "Kettlebell floor press", rep(lying(thigh=50, knee=100, arms={"R": DB_TOP, "L": dict(abd=40)}), lying(thigh=50, knee=100, arms={"R": dict(arm=-5, abd=60, elbow=95), "L": dict(abd=40)})),
    root=LIE, equipment=KB1, target=(0, 0.2, 0.3), camera=(40, 20))
add("chest_press_cable", "Standing cable chest press", rep(split(depth=0.1, arm=-10, abd=75, elbow=100), split(depth=0.1, arm=85, abd=10, elbow=5)),
    equipment=[cable_hand((0.55, 0.9, 1.25), "L"), cable_hand((-0.55, 0.9, 1.25), "R")], target=(0, 0, 1.0), camera=(60, 10))
add("chest_press_cable_incline", "Incline cable chest press", rep(seated(tilt=-45, **DB_LOW), seated(tilt=-45, **DB_TOP)),
    equipment=[INCLINE, cable_hand((0.55, 0.3, 0.2), "L"), cable_hand((-0.55, 0.3, 0.2), "R")], target=(0, 0.2, 0.95), camera=(60, 12))
add("svend_press", "Plate squeeze press", rep(stand(arm=40, hz=-50, elbow=110), stand(arm=88, hz=-12, elbow=8)), equipment=[PLATE2], target=(0, 0, 1.15), camera=(70, 5))

# ---- push-ups and dips
WIDE_HANDS = {"hand_L": (0.38, 0.0, 0.05), "hand_R": (-0.38, 0.0, 0.05)}
CLOSE_HANDS = {"hand_L": (0.12, 0.0, 0.05), "hand_R": (-0.12, 0.0, 0.05)}
add("pushup_wide", "Wide push-up", rep(plank_top(abd=52, ik=WIDE_HANDS), plank_top(arm=30, abd=66, elbow=90, ik=WIDE_HANDS)), root=PUSHUP, target=(0, 0.5, 0.35), camera=(60, 18))
add("pushup_close", "Close-grip push-up", rep(plank_top(abd=-5, ik=CLOSE_HANDS), plank_top(arm=20, abd=8, elbow=110, ik=CLOSE_HANDS)), root=PUSHUP, target=(0, 0.5, 0.35), camera=(60, 18))
FEET_UP = [("foot_L", "tail", (None, 1.45, 0.47)), ("foot_R", "tail", (None, 1.45, 0.47)), ("hand_L", "head", (None, None, 0.05)), ("hand_R", "head", (None, None, 0.05))]
add("pushup_decline", "Feet-elevated push-up", rep(plank_top(contacts=FEET_UP), plank_top(arm=25, abd=40, elbow=95, contacts=FEET_UP)),
    root={"rot": [("X", 95)], "loc": (0, 0.6, -0.3)}, equipment=[{"model": "box", "loc": (0, 1.62, 0)}], target=(0, 0.5, 0.45), camera=(65, 15))
HANDS_UP = [("foot_L", "tail", (None, 1.25, 0.02)), ("foot_R", "tail", (None, 1.25, 0.02)), ("hand_L", "head", (None, None, 0.5)), ("hand_R", "head", (None, None, 0.5))]
UP_HANDS = {"hand_L": (0.3, 0.0, 0.5), "hand_R": (-0.3, 0.0, 0.5)}
add("pushup_incline", "Incline push-up", rep(plank_top(contacts=HANDS_UP, ik=UP_HANDS), plank_top(arm=25, abd=40, elbow=95, contacts=HANDS_UP, ik=UP_HANDS)),
    root={"rot": [("X", 60)], "loc": (0, 0.5, -0.4)}, equipment=[{"model": "box", "loc": (0, 0.2, 0)}], target=(0, 0.5, 0.55), camera=(65, 12))
add("pushup_plyo", "Plyometric push-up", seq(plank_top(), plank_top(arm=25, abd=40, elbow=95), plank_top(arm=85, abd=15, elbow=0, ik={"hand_L": (0.29, 0.0, 0.2), "hand_R": (-0.29, 0.0, 0.2)}), t=0.5),
    root=PUSHUP, target=(0, 0.5, 0.35), camera=(60, 18), peak=1.0)
add("pushup_side_plank", "Push-up to side plank", seq(plank_top(), plank_top(arm=25, abd=40, elbow=95), plank_top(), plank_top(arms={"R": dict(arm=90, abd=90)}, ik={"hand_L": (0.29, 0.0, 0.05)}), t=0.7),
    root=PUSHUP, target=(0, 0.5, 0.35), camera=(60, 18), peak=2.1)
add("pushup_one_arm", "One-arm push-up", rep(plank_top(arms={"R": dict(arm=5, abd=0, elbow=90)}, ik={"hand_L": (0.2, 0.0, 0.05)}, contacts=PUSHUP_FLOOR[:3]),
                                          plank_top(arms={"L": dict(arm=30, abd=40, elbow=95), "R": dict(arm=5, abd=0, elbow=90)}, ik={"hand_L": (0.2, 0.0, 0.05)}, contacts=PUSHUP_FLOOR[:3])),
    root=PUSHUP, target=(0, 0.5, 0.35), camera=(60, 18))
DIP_GRIP = [("hand_L", "head", (None, 0.0, 1.24)), ("hand_R", "head", (None, 0.0, 1.24))]
DIP_HANDS = {"hand_L": (0.27, 0.0, 1.24), "hand_R": (-0.27, 0.0, 1.24)}
add("dips", "Dips (parallel bars)", rep(pose(plant=False, tilt=8, arm=-5, abd=10, elbow=2, thigh=10, knee=70, contacts=DIP_GRIP, ik=DIP_HANDS),
                                        pose(plant=False, tilt=14, arm=-55, abd=14, elbow=95, thigh=10, knee=70, contacts=DIP_GRIP, ik=DIP_HANDS)),
    equipment=[{"model": "dip_bars"}], target=(0, 0, 1.2), camera=(70, 5))
add("dips_chest", "Chest dips (forward lean)", rep(pose(plant=False, tilt=25, arm=10, abd=15, elbow=5, thigh=25, knee=80, contacts=DIP_GRIP, ik=DIP_HANDS),
                                                  pose(plant=False, tilt=35, arm=-40, abd=25, elbow=95, thigh=25, knee=80, contacts=DIP_GRIP, ik=DIP_HANDS)),
    equipment=[{"model": "dip_bars"}], target=(0, 0, 1.2), camera=(70, 5))
BENCH_DIP = [("hand_L", "head", (None, 0.32, 0.5)), ("hand_R", "head", (None, 0.32, 0.5))]
BENCH_DIP_IK = {"hand_L": (0.2, 0.32, 0.5), "hand_R": (-0.2, 0.32, 0.5), "foot_L": (0.12, -0.62, 0.09), "foot_R": (-0.12, -0.62, 0.09)}
add("bench_dips", "Bench dips", rep(pose(plant=False, tilt=0, thigh=85, knee=10, arm=-35, abd=8, elbow=2, contacts=BENCH_DIP, ik=BENCH_DIP_IK, wrist=-60),
                                    pose(plant=False, tilt=5, thigh=80, knee=20, arm=-75, abd=8, elbow=90, contacts=BENCH_DIP, ik=BENCH_DIP_IK, wrist=-60)),
    equipment=[{"model": "bench", "loc": (0, 0.42, 0), "rot_z": 90}], target=(0, 0, 0.65), camera=(75, 8))
add("dips_bench_weighted", "Weighted bench dip", rep(pose(plant=False, tilt=0, thigh=90, knee=0, arm=-35, abd=8, elbow=2, contacts=BENCH_DIP, ik={k: v for k, v in BENCH_DIP_IK.items() if k.startswith("hand")}, wrist=-60),
                                                    pose(plant=False, tilt=5, thigh=90, knee=0, arm=-75, abd=8, elbow=90, contacts=BENCH_DIP, ik={k: v for k, v in BENCH_DIP_IK.items() if k.startswith("hand")}, wrist=-60)),
    equipment=[{"model": "bench", "loc": (0, 0.42, 0), "rot_z": 90}, {"model": "bench", "loc": (0, -0.9, 0), "rot_z": 90}], target=(0, 0, 0.65), camera=(75, 8))
add("dip_machine", "Dip machine", rep(seated(arm=-5, abd=15, elbow=95), seated(arm=-15, abd=12, elbow=5)), equipment=[MACHINE], target=(0, -0.1, 1.0), camera=(60, 10))

# ---- flyes, pullovers, rear delts
add("fly_db", "Dumbbell flye", rep(on_bench(arm=90, hz=8, elbow=12), on_bench(arm=88, hz=78, elbow=22)), root=BENCH_LIE, equipment=[*DB, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("fly_db_one", "One-arm dumbbell flye", rep(on_bench(arms={"R": dict(arm=90, hz=8, elbow=12), "L": dict(abd=30)}), on_bench(arms={"R": dict(arm=88, hz=78, elbow=22), "L": dict(abd=30)})),
    root=BENCH_LIE, equipment=[*DB1, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
add("fly_incline", "Incline dumbbell flye", rep(seated(tilt=-45, arm=90, hz=8, elbow=12), seated(tilt=-45, arm=88, hz=78, elbow=22)), equipment=[*DB, INCLINE], target=(0, 0.2, 0.95), camera=(40, 12))
add("fly_decline", "Decline dumbbell flye", rep(pose(**DEC_LEGS, arm=90, hz=8, elbow=12), pose(**DEC_LEGS, arm=88, hz=78, elbow=22)), root=DECLINE,
    equipment=[*DB, {"model": "decline_bench"}], target=(0, 0.3, 0.65), camera=(40, 15))
add("fly_cable_flat", "Cable flye on a bench", rep(on_bench(arm=90, hz=8, elbow=12), on_bench(arm=88, hz=78, elbow=22)), root=BENCH_LIE,
    equipment=[bench(), cable_hand((0.9, 0.3, 0.15), "L"), cable_hand((-0.9, 0.3, 0.15), "R")], target=(0, 0.3, 0.7), camera=(28, 24))
add("fly_cable_incline", "Incline cable flye", rep(seated(tilt=-45, arm=88, hz=78, elbow=22), seated(tilt=-45, arm=90, hz=8, elbow=12)),
    equipment=[INCLINE, cable_hand((0.9, 0.2, 0.15), "L"), cable_hand((-0.9, 0.2, 0.15), "R")], target=(0, 0.2, 0.95), camera=(40, 12), peak=0)
add("crossover", "Cable crossover", rep(split(depth=0.1, tilt=15, arm=40, abd=75, elbow=15), split(depth=0.1, tilt=15, arm=55, abd=5, hz=-10, elbow=15)),
    equipment=[cable_hand((0.95, 0.05, 2.05), "L"), cable_hand((-0.95, 0.05, 2.05), "R")], target=(0, 0, 1.15), camera=(25, 10))
add("crossover_low", "Low cable crossover", rep(stand(arm=-5, abd=40, elbow=10), stand(arm=100, abd=0, hz=-12, elbow=10)),
    equipment=[cable_hand((0.95, 0.05, 0.15), "L"), cable_hand((-0.95, 0.05, 0.15), "R")], target=(0, 0, 1.1), camera=(25, 10))
add("crossover_one", "Single-arm cable crossover", rep(stand(arms={"R": dict(arm=40, abd=75, elbow=15)}), stand(arms={"R": dict(arm=55, abd=-10, hz=-20, elbow=15)})),
    equipment=[cable_hand((-0.95, 0.05, 2.05), "R")], target=(0, 0, 1.15), camera=(25, 10))
add("crossover_band", "Band crossover", rep(stand(arm=85, hz=75, elbow=10), stand(arm=88, hz=-8, elbow=10)),
    equipment=[band_hand((0.9, 0.5, 1.3), "L"), band_hand((-0.9, 0.5, 1.3), "R")], target=(0, 0, 1.15), camera=(25, 10))
add("pec_deck", "Pec deck (butterfly)", rep(seated(arm=85, hz=75, elbow=80), seated(arm=88, hz=-2, elbow=80)), equipment=[MACHINE], target=(0, -0.1, 1.05), camera=(20, 15))
add("iron_cross_cable", "Cable iron cross", rep(stand(arm=0, abd=85, elbow=5), stand(arm=0, abd=10, elbow=5)),
    equipment=[cable_hand((0.95, 0.0, 2.05), "L"), cable_hand((-0.95, 0.0, 2.05), "R")], target=(0, 0, 1.15), camera=(15, 8))
add("pullover_db", "Dumbbell pullover", rep(on_bench(arm=88, abd=-6, elbow=12), on_bench(arm=178, abd=-6, elbow=18)), root=BENCH_LIE, equipment=[*DB_BOTH, bench()], target=(0, 0.4, 0.7), camera=(75, 15))
add("pullover_bar", "Bent-arm barbell pullover", rep(on_bench(arm=88, abd=12, elbow=60), on_bench(arm=175, abd=12, elbow=75)), root=BENCH_LIE, equipment=[BAR_HANDS, bench()], target=(0, 0.4, 0.7), camera=(75, 15))
REAR_BENT = dict(thigh=30, knee=25, tilt=78)
add("rear_delt_raise", "Bent-over rear delt raise", rep(stand(**REAR_BENT, arm="hang", elbow=12), stand(**REAR_BENT, arm="hang", abd=82, elbow=12)), equipment=DB, target=(0, 0, 0.95), camera=(15, 15))
add("rear_delt_seated", "Seated bent-over rear delt raise", rep(seated(tilt=72, arm="hang", elbow=12), seated(tilt=72, arm="hang", abd=80, elbow=12)), equipment=[*DB, SEAT_BENCH], target=(0, 0, 0.8), camera=(15, 15))
add("rear_delt_lying", "Lying rear delt raise", rep(pose(plant=False, arm=90, elbow=10, floor=(SEAT_H, ["back", "pelvis"])), pose(plant=False, arm=90, hz=80, elbow=10, floor=(SEAT_H, ["back", "pelvis"]))),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, equipment=[*DB, {"model": "bench", "loc": (0, 0.05, 0)}], target=(0, 0, 0.6), camera=(15, 15))
add("rear_delt_cable", "Cable rear delt flye", rep(stand(arm=88, hz=-15, elbow=8), stand(arm=88, hz=80, elbow=8)),
    equipment=[cable_hand((-0.5, -0.9, 1.4), "L"), cable_hand((0.5, -0.9, 1.4), "R")], target=(0, 0, 1.15), camera=(160, 10))
add("rear_delt_machine", "Reverse machine flye", rep(seated(arm=88, hz=-5, elbow=8), seated(arm=88, hz=80, elbow=8)), equipment=[MACHINE], target=(0, -0.1, 1.05), camera=(160, 15))
add("band_pull_apart", "Band pull-apart", rep(stand(arm=90, hz=0, elbow=4), stand(arm=90, hz=82, elbow=4)), equipment=[{"model": "band", "span": ["hand_L", "hand_R"]}], target=(0, 0, 1.15), camera=(20, 10))
add("rear_delt_band", "Band rear flye", rep(stand(arm=88, hz=-15, elbow=8), stand(arm=88, hz=80, elbow=8)),
    equipment=[band_hand((-0.3, -0.8, 1.35), "L"), band_hand((0.3, -0.8, 1.35), "R")], target=(0, 0, 1.15), camera=(160, 10))

# ---- rows
ROW_BENT = dict(thigh=40, knee=28, tilt=52)
ROW_DOWN = dict(arm=52)
ROW_UP = dict(arm=-8, elbow=95)
add("row_db", "Bent-over dumbbell row", rep(stand(**ROW_BENT, **ROW_DOWN), stand(**ROW_BENT, **ROW_UP), t=2.2), equipment=DB, target=(0, 0, 0.9), camera=(60, 10))
add("row_db_neutral", "Bent-over row, palms in", rep(stand(**ROW_BENT, **ROW_DOWN), stand(**ROW_BENT, arm=-10, abd=-4, elbow=100), t=2.2),
    equipment=[in_hand("dumbbell", "L", rot_z=90), in_hand("dumbbell", "R", rot_z=90)], target=(0, 0, 0.9), camera=(60, 10))
add("row_kb", "Kettlebell row", rep(stand(**ROW_BENT, **ROW_DOWN), stand(**ROW_BENT, **ROW_UP), t=2.2), equipment=KB2, target=(0, 0, 0.9), camera=(60, 10))
add("row_kb_alt", "Alternating kettlebell row", alt(stand(**ROW_BENT, **ROW_DOWN), stand(**ROW_BENT, arms={"L": ROW_UP, "R": ROW_DOWN}), stand(**ROW_BENT, arms={"L": ROW_DOWN, "R": ROW_UP})),
    equipment=KB2, target=(0, 0, 0.9), camera=(60, 10))
add("row_reverse_grip", "Reverse-grip bent-over row", rep(stand(**ROW_BENT, arm=52, arm_twist=30), stand(**ROW_BENT, arm=-12, abd=-6, elbow=100, arm_twist=30), t=2.2),
    equipment=[BAR_HANDS], target=(0, 0, 0.9), camera=(60, 10))
ONE_ROW = dict(thigh=35, knee=30, tilt=78)
ONE_ROW_LEGS = {"L": {"thigh": 45, "knee": 45}, "R": {"thigh": 0, "knee": 5}}
ONE_ROW_FEET = {"foot_L": (0.2, -0.3, 0.09), "foot_R": (-0.14, 0.25, 0.09)}
add("row_one_arm", "One-arm dumbbell row", rep(pose(plant=False, tilt=75, legs=ONE_ROW_LEGS, hips_loc=(0, 0.1, -0.14), ik=ONE_ROW_FEET, arms={"L": dict(arm=80, elbow=8), "R": dict(arm=75)}),
                                               pose(plant=False, tilt=75, legs=ONE_ROW_LEGS, hips_loc=(0, 0.1, -0.14), ik=ONE_ROW_FEET, arms={"L": dict(arm=80, elbow=8), "R": dict(arm=-5, elbow=100)}), t=2.2),
    equipment=[*DB1, {"model": "bench", "loc": (0.3, -0.75, 0)}], target=(0, -0.2, 0.8), camera=(250, 10))
add("row_one_arm_kb", "One-arm kettlebell row", rep(pose(plant=False, tilt=75, legs=ONE_ROW_LEGS, hips_loc=(0, 0.1, -0.14), ik=ONE_ROW_FEET, arms={"L": dict(arm=80, elbow=8), "R": dict(arm=75)}),
                                                   pose(plant=False, tilt=75, legs=ONE_ROW_LEGS, hips_loc=(0, 0.1, -0.14), ik=ONE_ROW_FEET, arms={"L": dict(arm=80, elbow=8), "R": dict(arm=-5, elbow=100)}), t=2.2),
    equipment=KB1, target=(0, -0.2, 0.8), camera=(250, 10))
add("row_tbar", "T-bar row", rep(stand(**ROW_BENT, arm=50, abd=-8), stand(**ROW_BENT, arm=-10, abd=-12, elbow=105), t=2.2),
    equipment=[in_hand("short_bar", "R", rot_z=90), *DB_BOTH], target=(0, 0, 0.85), camera=(70, 10))
add("row_one_long_bar", "One-arm long bar row", rep(split(depth=0.3, tilt=60, arms={"R": dict(arm=60), "L": dict(arm=40, elbow=40)}), split(depth=0.3, tilt=60, arms={"R": dict(arm=-10, elbow=100), "L": dict(arm=40, elbow=40)}), t=2.2),
    equipment=[in_hand("short_bar", "R", rot_z=90)], target=(0, -0.2, 0.85), camera=(90, 10))
add("row_incline_db", "Chest-supported incline row", rep(pose(plant=False, tilt=45, arm=("hang", 0), floor=(0.0, ["feet"])), pose(plant=False, tilt=45, arm=-15, elbow=100, floor=(0.0, ["feet"]))),
    equipment=DB, target=(0, 0, 0.9), camera=(80, 10))
add("row_seated_cable", "Seated cable row", rep(floor_sit(thigh=80, knee=25, tilt=-5, arm=85, elbow=2), floor_sit(thigh=80, knee=25, tilt=-12, arm=-20, abd=-5, elbow=105)),
    equipment=cable_bar((0, -0.93, 0.15), eq_bar("cable_handle")) + [cable_stack(-1.06)], target=(0, -0.2, 0.55), camera=(80, 10))
add("row_seated_cable_one", "One-arm seated cable row", rep(floor_sit(thigh=80, knee=25, tilt=-5, arms={"R": dict(arm=85, elbow=2)}, twist=-15), floor_sit(thigh=80, knee=25, tilt=-10, arms={"R": dict(arm=-20, elbow=105)}, twist=15)),
    equipment=[cable_hand((-0.1, -0.93, 0.15), "R"), cable_stack(-1.06)], target=(0, -0.2, 0.55), camera=(80, 10))
add("row_high_cable", "Kneeling high-pulley row", rep(kneeling(arm=150, abd=10, elbow=5), kneeling(arm=20, abd=50, elbow=110)),
    equipment=cable_bar((0, -0.18, 2.17), eq_bar("cable_handle")) + [cable_stack(-0.6)], target=(0, -0.2, 0.9), camera=(75, 10))
add("row_inverted", "Inverted row", rep(pose(plant=False, arm=90, abd=30, elbow=3, contacts=[("hand_L", "head", (None, 0.15, 0.95)), ("hand_R", "head", (None, 0.15, 0.95)), ("foot_L", "head", (None, None, 0.09)), ("foot_R", "head", (None, None, 0.09))], solve_root=True),
                                        pose(plant=False, arm=15, abd=45, elbow=105, contacts=[("hand_L", "head", (None, 0.15, 0.95)), ("hand_R", "head", (None, 0.15, 0.95)), ("foot_L", "head", (None, None, 0.09)), ("foot_R", "head", (None, None, 0.09))], solve_root=True)),
    root={"rot": [("X", -70)], "loc": (0, 0.0, -0.5)}, equipment=[{"model": "short_bar", "loc": (0, 0.15, 0.95)}], target=(0, 0, 0.6), camera=(80, 10))
add("row_machine", "Machine row", rep(seated(tilt=10, arm=85, elbow=3), seated(tilt=5, arm=-15, abd=10, elbow=105)), equipment=[{"model": "machine", "loc": (0, -0.1, 0), "rot_z": 180}],
    target=(0, -0.1, 1.0), camera=(80, 10))
add("upright_row", "Upright row", rep(stand(arm=8, abd=-6, elbow=4), stand(arm=20, abd=78, elbow=120, arm_twist=-20), t=2.2), equipment=[BAR_HANDS], target=(0, 0, 1.15), camera=(30, 5))
add("upright_row_db", "Dumbbell upright row", rep(stand(arm=8, abd=-6, elbow=4), stand(arm=20, abd=78, elbow=120, arm_twist=-20), t=2.2), equipment=DB, target=(0, 0, 1.15), camera=(30, 5))
add("upright_row_one", "One-arm upright row", rep(stand(arms={"R": dict(arm=8, abd=-6, elbow=4)}), stand(arms={"R": dict(arm=20, abd=78, elbow=120, twist=-20)}), t=2.2), equipment=DB1, target=(0, 0, 1.15), camera=(30, 5))
add("upright_row_cable", "Cable upright row", rep(stand(arm=8, abd=-6, elbow=4), stand(arm=20, abd=78, elbow=120, arm_twist=-20), t=2.2),
    equipment=cable_bar((0, -0.58, 0.15)) + [cable_stack(-0.71)], target=(0, -0.1, 1.1), camera=(60, 5))
add("upright_row_band", "Band upright row", rep(stand(arm=8, abd=-6, elbow=4), stand(arm=20, abd=78, elbow=120, arm_twist=-20), t=2.2),
    equipment=[band_hand((0.12, 0.0, 0.03), "L"), band_hand((-0.12, 0.0, 0.03), "R")], target=(0, 0, 1.1), camera=(30, 5))
add("high_pull_kb", "Kettlebell sumo high pull", rep(wide(0.32, hip_abd=16, thigh=70, knee=85, tilt=40, arm="hang", abd=-6), wide(0.32, hip_abd=16, arm=20, abd=80, elbow=125)),
    equipment=KB_BOTH, target=(0, 0, 1.0), camera=(25, 5))
add("face_pull", "Face pull", rep(stand(arm=88, elbow=3), stand(arm=92, hz=70, elbow=105, arm_twist=50)),
    equipment=cable_bar((0, -0.75, 1.65), eq_bar("cable_handle")) + [cable_stack(-1.17)], target=(0, -0.2, 1.3), camera=(60, 15))
add("shrug", "Barbell shrug", rep(stand(arm=4, abd=-4), stand(arm=4, abd=-4, shrug=16), t=1.6), equipment=[BAR_HANDS], target=(0, 0, 1.2), camera=(30, 5))
add("shrug_db", "Dumbbell shrug", rep(stand(arm=0), stand(arm=0, shrug=16), t=1.6), equipment=DB, target=(0, 0, 1.2), camera=(30, 5))
add("shrug_behind", "Behind-the-back shrug", rep(stand(arm=-12, abd=-4), stand(arm=-12, abd=-4, shrug=16), t=1.6), equipment=[BAR_HANDS], target=(0, 0, 1.2), camera=(150, 5))
add("shrug_cable", "Cable shrug", rep(stand(arm=4, abd=-4), stand(arm=4, abd=-4, shrug=16), t=1.6), equipment=cable_bar((0, -0.58, 0.15)) + [cable_stack(-0.71)], target=(0, -0.1, 1.1), camera=(40, 5))
add("shrug_machine", "Machine shrug", rep(stand(arm=0), stand(arm=0, shrug=16), t=1.6), equipment=[MACHINE], target=(0, 0, 1.2), camera=(40, 5))
add("scap_pullup", "Scapular pull-up", rep(hanging(knee=25), hanging(knee=25, shrug=-12, elbow=8)), equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(150, 5))

# ---- vertical pulls
add("chinup", "Chin-up", rep(hanging(knee=25, abd=-14, arm_twist=-20), pose(plant=False, contacts=PULLUP_GRIP, knee=25, arm=10, abd=30, elbow=130)), equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(30, 5))
WIDE_GRIP = [("hand_L", 0.5, (None, -0.03, 2.255)), ("hand_R", 0.5, (None, -0.03, 2.255))]
add("pullup_wide", "Wide-grip pull-up", rep(hanging(contacts=WIDE_GRIP, abd=15, knee=25), pose(plant=False, contacts=WIDE_GRIP, arm=10, abd=95, elbow=100, arm_twist=60, knee=25)),
    equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(150, 5))
add("pullup_behind", "Wide-grip rear pull-up", rep(hanging(contacts=WIDE_GRIP, abd=15, knee=25), pose(plant=False, contacts=WIDE_GRIP, tilt=10, arm=-5, abd=95, elbow=110, arm_twist=60, knee=25)),
    equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(160, 5))
add("muscle_up", "Muscle-up", seq(hanging(knee=20), pose(plant=False, contacts=PULLUP_GRIP, arm=10, abd=60, elbow=120, knee=20, thigh=20),
                                   pose(plant=False, contacts=[("hand_L", "head", (None, -0.03, 2.26)), ("hand_R", "head", (None, -0.03, 2.26))], tilt=20, arm=-30, abd=15, elbow=95, knee=20, thigh=20),
                                   pose(plant=False, contacts=[("hand_L", "head", (None, -0.03, 2.26)), ("hand_R", "head", (None, -0.03, 2.26))], tilt=8, arm=-5, abd=12, elbow=3, knee=10), t=0.8),
    equipment=[PULLUP_BAR], target=(0, 0, 1.8), camera=(70, 5), peak=2.4)
TOP_R = [("hand_R", 0.5, (0.0, -0.14, 2.75))]
TOP_L = [("hand_L", 0.5, (0.0, -0.14, 2.75))]
add("rope_climb", "Rope climb", rep(pose(plant=False, contacts=TOP_R, arms={"L": dict(arm=60, abd=-10, elbow=100), "R": dict(arm=172, abd=-12, elbow=5)}, thigh=50, knee=70),
                                    pose(plant=False, contacts=TOP_L, arms={"R": dict(arm=60, abd=-10, elbow=100), "L": dict(arm=172, abd=-12, elbow=5)}, thigh=10, knee=20), t=1.6),
    equipment=[{"model": "rope", "loc": (0, -0.14, 0)}],
    target=(0, 0, 1.5), camera=(60, 5))
add("hang_one_arm", "One-arm hang", rep(pose(plant=False, contacts=[("hand_R", 0.5, (None, -0.03, 2.255))], arms={"R": dict(arm=175, elbow=4)}, knee=20),
                                       pose(plant=False, contacts=[("hand_R", 0.5, (None, -0.03, 2.255))], arms={"R": dict(arm=175, elbow=4), "L": dict(abd=20)}, knee=25), t=4.0),
    equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(30, 5))
PULLDOWN = cable_bar((0, -0.13, 2.17), eq_bar("short_bar")) + [cable_stack(-0.55)]
add("lat_pulldown", "Wide-grip lat pulldown", rep(seated(arm=170, abd=25, elbow=3), seated(tilt=-12, arm=10, abd=80, elbow=110, arm_twist=60)), equipment=PULLDOWN, target=(0, -0.1, 1.2), camera=(40, 8))
add("pulldown_behind", "Pulldown behind the neck", rep(seated(arm=170, abd=25, elbow=3), seated(tilt=10, arm=-10, abd=85, elbow=115, arm_twist=60)), equipment=PULLDOWN, target=(0, -0.1, 1.2), camera=(150, 8))
add("pulldown_close", "Close-grip pulldown", rep(seated(arm=172, abd=4, elbow=3), seated(tilt=-15, arm=-5, abd=10, elbow=120)),
    equipment=cable_bar((0, -0.13, 2.17), eq_bar("cable_handle")) + [cable_stack(-0.55)], target=(0, -0.1, 1.2), camera=(60, 8))
add("pulldown_underhand", "Underhand pulldown", rep(seated(arm=172, abd=8, elbow=3, arm_twist=-20), seated(tilt=-12, arm=-5, abd=20, elbow=125, arm_twist=-20)),
    equipment=PULLDOWN, target=(0, -0.1, 1.2), camera=(40, 8))
add("pulldown_one", "One-arm lat pulldown", rep(seated(arms={"R": dict(arm=170, abd=10, elbow=3)}), seated(arms={"R": dict(arm=0, abd=40, elbow=110)})),
    equipment=[cable_hand((-0.1, -0.13, 2.17), "R"), cable_stack(-0.55)], target=(0, -0.1, 1.2), camera=(40, 8))
add("straight_arm_pulldown", "Straight-arm pulldown", rep(stand(tilt=20, thigh=10, knee=10, arm=125, abd=8, elbow=6), stand(tilt=20, thigh=10, knee=10, arm=5, abd=8, elbow=6)),
    equipment=cable_bar((0, -0.18, 2.17), eq_bar("cable_handle")) + [cable_stack(-0.75)], target=(0, -0.2, 1.2), camera=(75, 8))
add("pulldown_kneeling_one", "Kneeling one-arm high-pulley row", rep(kneeling(arms={"R": dict(arm=160, elbow=5)}), kneeling(arms={"R": dict(arm=10, abd=30, elbow=115)})),
    equipment=[cable_hand((-0.1, -0.18, 2.17), "R"), cable_stack(-0.6)], target=(0, -0.2, 0.9), camera=(60, 8))
add("lever_row_iso", "Iso-lateral machine row", rep(seated(tilt=10, arms={"L": dict(arm=85), "R": dict(arm=85)}), seated(tilt=5, arms={"L": dict(arm=85), "R": dict(arm=-15, abd=10, elbow=105)})),
    equipment=[{"model": "machine", "loc": (0, -0.1, 0), "rot_z": 180}], target=(0, -0.1, 1.0), camera=(80, 10))

# ---- curls
CURL_DOWN = dict(arm=4, elbow=6)
CURL_UP = dict(arm=10, elbow=138)
HAMMER = [in_hand("dumbbell", "L", rot_z=90), in_hand("dumbbell", "R", rot_z=90)]
add("curl_ez", "EZ-bar curl", rep(stand(**CURL_DOWN), stand(**CURL_UP), t=2.2), equipment=[EZ], target=(0, 0, 1.05), camera=(40, 5))
add("curl_hammer", "Hammer curl", rep(stand(**CURL_DOWN), stand(**CURL_UP), t=2.2), equipment=HAMMER, target=(0, 0, 1.05), camera=(40, 5))
add("curl_alt", "Alternating dumbbell curl", alt(stand(**CURL_DOWN), stand(arms={"L": CURL_UP, "R": CURL_DOWN}), stand(arms={"L": CURL_DOWN, "R": CURL_UP})), equipment=DB, target=(0, 0, 1.05), camera=(40, 5))
add("curl_hammer_alt", "Alternating hammer curl", alt(stand(**CURL_DOWN), stand(arms={"L": CURL_UP, "R": CURL_DOWN}), stand(arms={"L": CURL_DOWN, "R": CURL_UP})), equipment=HAMMER, target=(0, 0, 1.05), camera=(40, 5))
add("curl_cross_hammer", "Cross-body hammer curl", alt(stand(**CURL_DOWN), stand(arms={"L": dict(arm=30, hz=-35, elbow=130), "R": CURL_DOWN}), stand(arms={"L": CURL_DOWN, "R": dict(arm=30, hz=-35, elbow=130)})),
    equipment=HAMMER, target=(0, 0, 1.05), camera=(20, 5))
add("curl_one_db", "One-arm dumbbell curl", rep(stand(**CURL_DOWN), stand(arms={"R": CURL_UP}), t=2.2), equipment=DB1, target=(0, 0, 1.05), camera=(40, 5))
add("curl_seated", "Seated dumbbell curl", rep(seated(**CURL_DOWN), seated(**CURL_UP), t=2.2), equipment=[*DB, SEAT_BENCH], target=(0, 0, 0.9), camera=(40, 5))
add("curl_incline", "Incline dumbbell curl", rep(seated(tilt=-45, arm=("hang", 0), elbow=5), seated(tilt=-45, arm=("hang", 0), elbow=135), t=2.4), equipment=[*DB, INCLINE], target=(0, 0.1, 0.9), camera=(70, 8))
add("curl_incline_hammer", "Incline hammer curl", rep(seated(tilt=-45, arm=("hang", 0), elbow=5), seated(tilt=-45, arm=("hang", 0), elbow=135), t=2.4), equipment=[*HAMMER, INCLINE], target=(0, 0.1, 0.9), camera=(70, 8))
add("curl_concentration", "Concentration curl", rep(seated(tilt=40, hip_abd=20, arms={"R": dict(arm=40, hz=-15, elbow=8), "L": dict(arm=40, elbow=60)}), seated(tilt=40, hip_abd=20, arms={"R": dict(arm=40, hz=-15, elbow=140), "L": dict(arm=40, elbow=60)}), t=2.2),
    equipment=[*DB1, SEAT_BENCH], target=(0, -0.1, 0.8), camera=(40, 10))
add("curl_concentration_standing", "Standing concentration curl", rep(stand(**ROW_BENT, arms={"R": dict(arm=52, elbow=5), "L": dict(arm=40, elbow=50)}), stand(**ROW_BENT, arms={"R": dict(arm=52, elbow=140), "L": dict(arm=40, elbow=50)}), t=2.2),
    equipment=DB1, target=(0, 0, 0.9), camera=(40, 10))
PREACHER = {"model": "preacher", "loc": (0, 0, 0)}
add("curl_preacher", "Preacher curl", rep(seated(0.535, arm=50, elbow=15, feet={"foot_L": (0.17, -0.4, 0.09), "foot_R": (-0.17, -0.4, 0.09)}), seated(0.535, arm=50, elbow=130, feet={"foot_L": (0.17, -0.4, 0.09), "foot_R": (-0.17, -0.4, 0.09)}), t=2.4),
    equipment=[BAR_HANDS, PREACHER], target=(0, -0.2, 1.0), camera=(70, 8))
add("curl_preacher_ez", "EZ-bar preacher curl", rep(seated(0.535, arm=50, elbow=15), seated(0.535, arm=50, elbow=130), t=2.4), equipment=[EZ, PREACHER], target=(0, -0.2, 1.0), camera=(70, 8))
add("curl_preacher_db", "Dumbbell preacher curl", rep(seated(0.535, arm=50, elbow=15), seated(0.535, arm=50, elbow=130), t=2.4), equipment=[*DB, PREACHER], target=(0, -0.2, 1.0), camera=(70, 8))
add("curl_preacher_one", "One-arm preacher curl", rep(seated(0.535, arms={"R": dict(arm=50, elbow=15)}), seated(0.535, arms={"R": dict(arm=50, elbow=130)}), t=2.4), equipment=[*DB1, PREACHER], target=(0, -0.2, 1.0), camera=(70, 8))
add("curl_preacher_machine", "Machine preacher curl", rep(seated(0.535, arm=50, elbow=15), seated(0.535, arm=50, elbow=130), t=2.4), equipment=[PREACHER], target=(0, -0.2, 1.0), camera=(70, 8))
add("curl_spider", "Spider curl", rep(pose(plant=False, tilt=45, arm=("hang", 0), elbow=5, floor=(0.0, ["feet"])), pose(plant=False, tilt=45, arm=("hang", 0), elbow=135, floor=(0.0, ["feet"])), t=2.2),
    equipment=[EZ], target=(0, 0, 0.9), camera=(80, 8))
add("curl_cable", "Cable curl", rep(stand(**CURL_DOWN), stand(**CURL_UP), t=2.2), equipment=cable_bar((0, -0.58, 0.15)) + [cable_stack(-0.71)], target=(0, -0.1, 1.0), camera=(60, 5))
add("curl_cable_one", "One-arm cable curl", rep(stand(**CURL_DOWN), stand(arms={"R": CURL_UP}), t=2.2), equipment=[cable_hand((-0.15, -0.58, 0.15), "R"), cable_stack(-0.71)], target=(0, -0.1, 1.0), camera=(60, 5))
add("curl_cable_rope", "Cable rope hammer curl", rep(stand(**CURL_DOWN), stand(**CURL_UP), t=2.2), equipment=cable_bar((0, -0.58, 0.15)) + [cable_stack(-0.71)], target=(0, -0.1, 1.0), camera=(60, 5))
add("curl_high_cable", "High cable curl", rep(stand(arm=0, abd=88, elbow=8), stand(arm=0, abd=88, elbow=120, arm_twist=80)),
    equipment=[cable_hand((0.95, 0.0, 1.95), "L"), cable_hand((-0.95, 0.0, 1.95), "R")], target=(0, 0, 1.3), camera=(15, 8))
add("curl_overhead_cable", "Overhead cable curl", rep(stand(arm=0, abd=88, elbow=8), stand(arm=0, abd=88, elbow=120, arm_twist=80)),
    equipment=[cable_hand((0.95, 0.0, 1.95), "L"), cable_hand((-0.95, 0.0, 1.95), "R")], target=(0, 0, 1.3), camera=(15, 8))
add("curl_lying_cable", "Lying cable curl", rep(lying(arm=90, elbow=5), lying(arm=90, elbow=130)), root=LIE, equipment=cable_bar((0, -1.0, 0.15)) + [cable_stack(-1.13)], target=(0, -0.2, 0.3), camera=(80, 15))
add("curl_lying_high", "Lying high-pulley curl", rep(lying(arm=170, elbow=5), lying(arm=170, elbow=130)), root=LIE, equipment=cable_bar((0, 1.2, 2.17)) + [cable_stack(1.62, rot_z=180)], target=(0, 0.3, 0.4), camera=(80, 15))
add("curl_lying_bench", "Lying high-bench barbell curl", rep(pose(plant=False, arm=("hang", 0), elbow=5, floor=(SEAT_H, ["back", "pelvis"])), pose(plant=False, arm=("hang", 0), elbow=135, floor=(SEAT_H, ["back", "pelvis"]))),
    root={"rot": PRONE, "loc": (0, 0, -0.3)}, equipment=[BAR_HANDS, {"model": "bench", "loc": (0, 0.35, 0)}], target=(0, 0, 0.6), camera=(80, 10))
add("curl_lying_supine", "Lying supine dumbbell curl", rep(on_bench(arm=-10, elbow=5), on_bench(arm=-10, elbow=135)), root=BENCH_LIE, equipment=[*DB, bench()], target=(0, 0.3, 0.6), camera=(70, 15))
add("curl_drag", "Drag curl", rep(stand(arm=4, elbow=6), stand(arm=-35, elbow=125), t=2.2), equipment=[BAR_HANDS], target=(0, 0, 1.05), camera=(70, 5))
add("curl_machine", "Machine biceps curl", rep(seated(0.535, arm=50, elbow=15), seated(0.535, arm=50, elbow=130), t=2.4), equipment=[MACHINE], target=(0, -0.2, 1.0), camera=(70, 8))
add("curl_band", "Band curl", rep(stand(**CURL_DOWN), stand(**CURL_UP), t=2.2), equipment=[{"model": "band", "loc": (0, -0.05, 0.03), "cable_to": "hand_L"}, {"model": "band", "loc": (0, -0.05, 0.03), "cable_to": "hand_R"}],
    target=(0, 0, 1.05), camera=(40, 5))
add("curl_plate", "Plate curl", rep(stand(arm=4, abd=-8, elbow=6), stand(arm=10, abd=-8, elbow=138), t=2.2), equipment=[PLATE2], target=(0, 0, 1.05), camera=(40, 5))
add("curl_biceps_stretch", "Biceps stretch", rep(stand(arm=-30, abd=10, elbow=0, arm_twist=-30), stand(arm=-40, abd=10, elbow=0, arm_twist=-40, chest=-5), t=4.0), target=(0, 0, 1.1), camera=(120, 5))

# ---- wrists, grip
add("wrist_curl_seated", "Seated wrist curl (palms up)", rep(seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=-40), seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=45), t=1.6),
    equipment=[BAR_HANDS, SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))
add("wrist_curl_seated_db", "Seated dumbbell wrist curl", rep(seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=-40), seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=45), t=1.6),
    equipment=[*DB, SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))
add("wrist_curl_reverse", "Seated reverse wrist curl (palms down)", rep(seated(tilt=30, arm=55, elbow=55, wrist=40), seated(tilt=30, arm=55, elbow=55, wrist=-40), t=1.6),
    equipment=[BAR_HANDS, SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))
add("wrist_curl_reverse_db", "Dumbbell reverse wrist curl", rep(seated(tilt=30, arm=55, elbow=55, wrist=40), seated(tilt=30, arm=55, elbow=55, wrist=-40), t=1.6),
    equipment=[*DB, SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))
add("wrist_curl_one", "One-arm seated wrist curl", rep(seated(tilt=30, arms={"R": dict(arm=55, elbow=55, twist=-60, wrist=-40)}), seated(tilt=30, arms={"R": dict(arm=55, elbow=55, twist=-60, wrist=45)}), t=1.6),
    equipment=[*DB1, SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))
add("wrist_curl_behind", "Behind-the-back wrist curl", rep(stand(arm=-10, abd=-4, wrist=-40), stand(arm=-10, abd=-4, wrist=50), t=1.6), equipment=[BAR_HANDS], target=(0, 0, 0.85), camera=(150, 5))
add("wrist_curl_cable", "Cable wrist curl", rep(seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=-40), seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=45), t=1.6),
    equipment=cable_bar((0, -0.75, 0.15)) + [cable_stack(-0.88), SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))
add("wrist_roller", "Wrist roller", alt(stand(arm=90, elbow=0), stand(arm=90, elbow=0, arms={"L": dict(wrist=50), "R": dict(wrist=-30)}), stand(arm=90, elbow=0, arms={"L": dict(wrist=-30), "R": dict(wrist=50)}), t=1.6),
    equipment=[SHORT], target=(0, -0.2, 1.3), camera=(60, 5))
add("wrist_rotation", "Forearm rotation (pronation / supination)", rep(seated(tilt=25, arm=50, elbow=60, arm_twist=-50), seated(tilt=25, arm=50, elbow=60, arm_twist=40), t=1.6),
    equipment=[*DB, SEAT_BENCH], target=(0, -0.2, 0.75), camera=(40, 15))
add("grip_hold", "Grip hold (plates / hand squeeze)", rep(stand(arm=2), stand(arm=2, shrug=2), t=4.0), equipment=[in_hand("plate", "L", at=(0, 0.06, 0), rot_z=90), in_hand("plate", "R", at=(0, 0.06, 0), rot_z=90)],
    target=(0, 0, 0.95), camera=(40, 5))
add("finger_curl", "Finger curl", rep(seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=-55), seated(tilt=30, arm=55, elbow=55, arm_twist=-60, wrist=20), t=1.6),
    equipment=[BAR_HANDS, SEAT_BENCH], target=(0, -0.2, 0.7), camera=(70, 15))

# ---- triceps
OH_DOWN = dict(arm=165, abd=-4, elbow=145)
OH_UP = dict(arm=172, abd=-4, elbow=8)
add("tri_overhead_db", "Overhead dumbbell triceps extension", rep(stand(**OH_DOWN), stand(**OH_UP), t=2.2), equipment=DB_BOTH, target=(0, 0, 1.3), camera=(70, 5))
add("tri_overhead_one", "One-arm overhead triceps extension", rep(stand(arms={"R": OH_DOWN}), stand(arms={"R": OH_UP}), t=2.2), equipment=DB1, target=(0, 0, 1.3), camera=(70, 5))
add("tri_overhead_seated", "Seated overhead triceps press", rep(seated(**OH_DOWN), seated(**OH_UP), t=2.2), equipment=[*DB_BOTH, UPRIGHT], target=(0, 0, 1.15), camera=(70, 5))
add("tri_overhead_bar", "Overhead barbell triceps extension", rep(stand(arm=165, abd=8, elbow=145), stand(arm=172, abd=8, elbow=8), t=2.2), equipment=[EZ], target=(0, 0, 1.3), camera=(70, 5))
add("tri_overhead_kb", "Kettlebell overhead triceps extension", rep(stand(**OH_DOWN), stand(**OH_UP), t=2.2), equipment=KB_BOTH, target=(0, 0, 1.3), camera=(70, 5))
add("tri_overhead_cable", "Cable overhead triceps extension (rope)", rep(split(depth=0.15, tilt=25, arm=150, abd=-4, elbow=140), split(depth=0.15, tilt=25, arm=160, abd=-4, elbow=8), t=2.2),
    equipment=cable_bar((0, 0.55, 0.15)) + [cable_stack(0.68, rot_z=180)], target=(0, -0.1, 1.2), camera=(80, 8))
add("tri_overhead_band", "Band overhead triceps extension", rep(stand(**OH_DOWN), stand(**OH_UP), t=2.0), equipment=[{"model": "band", "loc": (0, 0.15, 0.03), "cable_to": "hand_R"}], target=(0, 0, 1.3), camera=(70, 5))
add("tri_towel", "Towel triceps extension", rep(stand(arms={"R": OH_DOWN, "L": dict(arm=-20, elbow=120)}), stand(arms={"R": OH_UP, "L": dict(arm=-20, elbow=120)}), t=2.2), target=(0, 0, 1.3), camera=(110, 5))
SKULL_DOWN = dict(arm=105, abd=12, elbow=125)
SKULL_UP = dict(arm=88, abd=12, elbow=5)
add("skullcrusher", "Lying triceps extension (skull crusher)", rep(on_bench(**SKULL_UP), on_bench(**SKULL_DOWN)), root=BENCH_LIE, equipment=[EZ, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
add("skullcrusher_bar", "Lying barbell triceps extension", rep(on_bench(**SKULL_UP), on_bench(arm=120, abd=12, elbow=125)), root=BENCH_LIE, equipment=[BAR_HANDS, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
add("skullcrusher_db", "Lying dumbbell triceps extension", rep(on_bench(arm=88, abd=6, elbow=5), on_bench(arm=100, abd=6, elbow=125)), root=BENCH_LIE, equipment=[*HAMMER, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
add("skullcrusher_one", "One-arm lying triceps extension", rep(on_bench(arms={"R": dict(arm=88, hz=-20, elbow=5), "L": dict(abd=30)}), on_bench(arms={"R": dict(arm=95, hz=-20, elbow=125), "L": dict(abd=30)})), root=BENCH_LIE,
    equipment=[*DB1, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
add("skullcrusher_cable", "Lying cable triceps extension", rep(on_bench(**SKULL_UP), on_bench(**SKULL_DOWN)), root=BENCH_LIE,
    equipment=cable_bar((0, 1.25, 0.15)) + [bench(), cable_stack(1.38, rot_z=180)], target=(0, 0.3, 0.7), camera=(75, 15))
add("skullcrusher_incline", "Incline triceps extension", rep(seated(tilt=-45, arm=95, abd=10, elbow=5), seated(tilt=-45, arm=110, abd=10, elbow=125)), equipment=[EZ, INCLINE], target=(0, 0.2, 1.0), camera=(75, 10))
add("skullcrusher_decline", "Decline triceps extension", rep(pose(**DEC_LEGS, **SKULL_UP), pose(**DEC_LEGS, **SKULL_DOWN)), root=DECLINE, equipment=[EZ, {"model": "decline_bench"}], target=(0, 0.3, 0.65), camera=(75, 15))
add("jm_press", "JM press", rep(on_bench(**CG_TOP), on_bench(arm=40, abd=18, elbow=110)), root=BENCH_LIE, equipment=[BAR_HANDS, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
add("tate_press", "Tate press", rep(on_bench(arm=88, abd=20, elbow=5, arm_twist=-30), on_bench(arm=88, abd=40, elbow=110, arm_twist=-60)), root=BENCH_LIE, equipment=[*DB, bench()], target=(0, 0.3, 0.7), camera=(28, 24))
KICK = dict(thigh=30, knee=25, tilt=75)
add("kickback", "Triceps kickback", rep(stand(**KICK, arm=-5, elbow=100), stand(**KICK, arm=-12, elbow=5), t=2.0), equipment=DB, target=(0, 0, 0.95), camera=(80, 10))
add("kickback_one", "One-arm triceps kickback", rep(stand(**KICK, arms={"R": dict(arm=-5, elbow=100), "L": dict(arm=75, elbow=10)}), stand(**KICK, arms={"R": dict(arm=-12, elbow=5), "L": dict(arm=75, elbow=10)}), t=2.0),
    equipment=DB1, target=(0, 0, 0.95), camera=(260, 10))
add("kickback_seated", "Seated bent-over triceps extension", rep(seated(tilt=65, arm=-5, elbow=100), seated(tilt=65, arm=-12, elbow=5), t=2.0), equipment=[*DB, SEAT_BENCH], target=(0, 0, 0.8), camera=(80, 10))
add("pushdown_reverse", "Reverse-grip triceps pushdown", rep(stand(tilt=12, arm=22, elbow=95, arm_twist=-20), stand(tilt=12, arm=14, elbow=6, arm_twist=-20)),
    equipment=cable_bar((0, -0.18, 2.17)) + [cable_stack(-0.6)], target=(0, -0.2, 1.1), camera=(75, 8))
add("pushdown_one", "One-arm cable triceps extension", rep(stand(tilt=10, arms={"R": dict(arm=22, elbow=95)}), stand(tilt=10, arms={"R": dict(arm=14, elbow=6)})),
    equipment=[cable_hand((-0.1, -0.18, 2.17), "R"), cable_stack(-0.6)], target=(0, -0.2, 1.1), camera=(75, 8))
add("tri_kneeling_cable", "Kneeling cable triceps extension", rep(kneeling(tilt=30, thigh=30, arm=150, elbow=130), kneeling(tilt=30, thigh=30, arm=150, elbow=8)),
    equipment=cable_bar((0, 0.4, 2.17)) + [cable_stack(0.82, rot_z=180)], target=(0, -0.1, 0.9), camera=(80, 8))
add("tri_low_cable", "Low cable triceps extension", rep(stand(arm=165, abd=-4, elbow=145, tilt=-5), stand(arm=172, abd=-4, elbow=8, tilt=-5), t=2.2),
    equipment=cable_bar((0, 0.45, 0.15)) + [cable_stack(0.58, rot_z=180)], target=(0, 0, 1.2), camera=(80, 5))
add("tri_machine", "Triceps extension machine", rep(seated(arm=50, elbow=110), seated(arm=50, elbow=10)), equipment=[MACHINE], target=(0, -0.1, 1.0), camera=(70, 8))
UP_HANDS_CLOSE = {"hand_L": (0.12, 0.0, 0.5), "hand_R": (-0.12, 0.0, 0.5)}
add("tri_body_press", "Body triceps press (hands on a bench)", rep(plank_top(contacts=HANDS_UP, ik=UP_HANDS_CLOSE, abd=-4), plank_top(arm=20, abd=6, elbow=110, contacts=HANDS_UP, ik=UP_HANDS_CLOSE)),
    root={"rot": [("X", 60)], "loc": (0, 0.5, -0.4)}, equipment=[{"model": "box", "loc": (0, 0.2, 0)}], target=(0, 0.5, 0.55), camera=(70, 12))
add("tri_stretch", "Triceps stretch", rep(stand(arms={"R": dict(arm=170, abd=-5, elbow=150), "L": dict(arm=150, abd=-30, elbow=120)}), stand(arms={"R": dict(arm=175, abd=-10, elbow=155), "L": dict(arm=150, abd=-30, elbow=120)}, bend=6), t=4.0),
    target=(0, 0, 1.3), camera=(110, 5))
add("tri_side_stretch", "Triceps side stretch", rep(stand(arms={"R": dict(arm=90, hz=-70, elbow=10), "L": dict(arm=60, hz=-30, elbow=100)}), stand(arms={"R": dict(arm=90, hz=-85, elbow=10), "L": dict(arm=60, hz=-40, elbow=100)}), t=4.0),
    target=(0, 0, 1.25), camera=(20, 5))

# ---- shoulder raises and rotations
FR_DOWN = dict(arm=4, elbow=6)
FR_UP = dict(arm=92, elbow=6)
add("front_raise", "Front dumbbell raise", rep(stand(**FR_DOWN), stand(**FR_UP), t=2.2), equipment=DB, target=(0, 0, 1.15), camera=(70, 5))
add("front_raise_alt", "Alternating front raise", alt(stand(**FR_DOWN), stand(arms={"L": FR_UP, "R": FR_DOWN}), stand(arms={"L": FR_DOWN, "R": FR_UP})), equipment=DB, target=(0, 0, 1.15), camera=(70, 5))
add("front_raise_one_db", "Front raise, one dumbbell", rep(stand(arm=4, abd=-8, elbow=6), stand(arm=92, abd=-8, elbow=6), t=2.2), equipment=DB_BOTH, target=(0, 0, 1.15), camera=(70, 5))
add("front_raise_bar", "Front barbell raise", rep(stand(**FR_DOWN), stand(**FR_UP), t=2.2), equipment=[BAR_HANDS], target=(0, 0, 1.15), camera=(70, 5))
add("front_raise_overhead", "Front raise to overhead", rep(stand(**FR_DOWN), stand(arm=172, elbow=6), t=2.4), equipment=[BAR_HANDS], target=(0, 0, 1.25), camera=(70, 5))
add("front_raise_overhead_db", "Straight-arm raise above the head", rep(stand(**FR_DOWN), stand(arm=172, elbow=6), t=2.4), equipment=DB, target=(0, 0, 1.25), camera=(70, 5))
add("front_raise_plate", "Front plate raise", rep(stand(arm=4, abd=-8, elbow=6), stand(arm=92, abd=-8, elbow=6), t=2.2), equipment=[PLATE2], target=(0, 0, 1.15), camera=(70, 5))
add("front_raise_cable", "Front cable raise", rep(stand(**FR_DOWN), stand(**FR_UP), t=2.2), equipment=cable_bar((0, 0.45, 0.15)) + [cable_stack(0.58, rot_z=180)], target=(0, 0, 1.15), camera=(70, 5))
add("front_raise_incline", "Incline front raise", rep(seated(tilt=-45, arm=("hang", 0), elbow=5), seated(tilt=-45, arm=60, elbow=5), t=2.2), equipment=[*DB, INCLINE], target=(0, 0.1, 1.0), camera=(70, 8))
add("raise_lying_incline_bar", "Incline shoulder raise (barbell)", rep(on_bench(arm=88, abd=12, elbow=3), on_bench(arm=88, abd=12, elbow=3, shrug=-14)), root=BENCH_LIE, equipment=[BAR_HANDS, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
add("raise_lying_incline_db", "Incline shoulder raise (dumbbells)", rep(on_bench(arm=88, abd=12, elbow=3), on_bench(arm=88, abd=12, elbow=3, shrug=-14)), root=BENCH_LIE, equipment=[*DB, bench()], target=(0, 0.3, 0.7), camera=(75, 15))
LAT_DOWN = dict(abd=8, elbow=14)
LAT_UP = dict(abd=86, elbow=14)
add("lateral_raise_seated", "Seated side lateral raise", rep(seated(**LAT_DOWN), seated(**LAT_UP)), equipment=[*DB, SEAT_BENCH], target=(0, 0, 1.0), camera=(20, 5))
add("lateral_raise_one", "One-arm side lateral raise", rep(stand(arms={"R": LAT_DOWN}), stand(arms={"R": LAT_UP})), equipment=DB1, target=(0, 0, 1.15), camera=(20, 5))
add("lateral_raise_lying", "Lying one-arm lateral raise", rep(on_bench(arms={"R": dict(arm=0, hz=0, elbow=10)}), on_bench(arms={"R": dict(arm=88, elbow=10)})),
    root={"rot": [("Y", -90)], "loc": (0, 0, -0.62)}, equipment=[*DB1, {"model": "bench", "loc": (0, 0, 0), "rot_z": 90}], target=(0, 0, 0.7), camera=(15, 10))
add("lateral_raise_incline", "One-arm incline lateral raise", rep(stand(bend=30, arms={"R": dict(abd=-20, elbow=10)}), stand(bend=30, arms={"R": dict(abd=80, elbow=10)})), equipment=DB1, target=(0, 0, 1.15), camera=(20, 5))
add("lateral_raise_cable", "Cable lateral raise", rep(stand(arms={"R": dict(abd=-10, elbow=12)}), stand(arms={"R": dict(abd=86, elbow=12)})), equipment=[cable_hand((0.35, -0.05, 0.15), "R"), cable_stack(-0.06, rot_z=0) | {"loc": (0.48, 0.0, 0)}],
    target=(0, 0, 1.15), camera=(20, 5))
add("lateral_raise_band", "Band lateral raise", rep(stand(**LAT_DOWN), stand(**LAT_UP)), equipment=[band_hand((0.12, 0.0, 0.03), "L"), band_hand((-0.12, 0.0, 0.03), "R")], target=(0, 0, 1.15), camera=(20, 5))
add("lateral_raise_bent_cable", "Bent-over low-pulley lateral raise", rep(stand(**REAR_BENT, arms={"R": dict(arm="hang", hz=-20, elbow=10)}), stand(**REAR_BENT, arms={"R": dict(arm="hang", abd=80, elbow=10)})),
    equipment=[cable_hand((0.45, -0.25, 0.15), "R")], target=(0, 0, 0.95), camera=(15, 15))
add("lateral_to_front", "Side laterals to front raise", seq(stand(**LAT_DOWN), stand(**LAT_UP), stand(**LAT_DOWN), stand(arm=92, elbow=10), t=0.9), equipment=DB, target=(0, 0, 1.15), camera=(35, 5))
add("scaption", "Scaption (Y raise)", rep(stand(arm=4, elbow=6), stand(arm=90, abd=35, elbow=6), t=2.2), equipment=DB, target=(0, 0, 1.15), camera=(30, 5))
add("ext_rotation", "External rotation", rep(stand(arms={"R": dict(elbow=90, twist=-30)}), stand(arms={"R": dict(elbow=90, twist=70)}), t=2.0), equipment=[band_hand((0.6, -0.25, 1.0), "R")], target=(0, 0, 1.0), camera=(20, 15))
add("ext_rotation_db", "Lying external rotation", rep(pose(plant=False, legs=None, arms={"L": dict(abd=-10, elbow=90, twist=-30)}, floor=(0.0, None)), pose(plant=False, arms={"L": dict(abd=-10, elbow=90, twist=70)}, floor=(0.0, None))),
    root={"rot": [("Y", -90)], "loc": (0, 0, -0.75)}, equipment=[in_hand("dumbbell", "L")], target=(0, 0, 0.3), camera=(20, 25))
add("int_rotation", "Internal rotation", rep(stand(arms={"R": dict(elbow=90, twist=60)}), stand(arms={"R": dict(elbow=90, twist=-35)}), t=2.0), equipment=[band_hand((-0.6, -0.25, 1.0), "R")], target=(0, 0, 1.0), camera=(20, 15))
add("cuban_press", "Cuban press", seq(stand(arm=4, elbow=6), stand(arm=0, abd=88, elbow=90), stand(arm=0, abd=88, elbow=90, arm_twist=85), stand(arm=0, abd=165, elbow=8, arm_twist=85), t=0.7),
    equipment=DB, target=(0, 0, 1.2), camera=(25, 5), peak=2.1)
add("arm_circles", "Arm circles", seq(stand(abd=88, arm=12), stand(abd=100, arm=0), stand(abd=88, arm=-12), stand(abd=76, arm=0), t=0.3), target=(0, 0, 1.2), camera=(25, 5), peak=0.3)
add("shoulder_circles", "Shoulder circles", seq(stand(shrug=0), stand(shrug=12), stand(shrug=12, chest=-4), stand(shrug=0, chest=-4), t=0.5), target=(0, 0, 1.3), camera=(40, 5), peak=0.5)
add("elbow_circles", "Elbow circles", seq(stand(abd=88, elbow=120, arm=10), stand(abd=95, elbow=120), stand(abd=88, elbow=120, arm=-10), stand(abd=80, elbow=120), t=0.35), target=(0, 0, 1.25), camera=(25, 5), peak=0.35)
add("halo_kb", "Kettlebell halo", seq(stand(arm=20, hz=-40, elbow=125), stand(arm=150, abd=40, elbow=130, twist=-20), stand(arm=160, elbow=150), stand(arm=150, abd=40, elbow=130, twist=20), t=0.7),
    equipment=KB_BOTH, target=(0, 0, 1.35), camera=(30, 5), peak=1.4)
add("halo_kb_ext", "Kettlebell halo with overhead extension", seq(stand(arm=20, hz=-40, elbow=125), stand(arm=150, abd=20, elbow=140), stand(arm=172, elbow=8), stand(arm=150, abd=20, elbow=140), t=0.7),
    equipment=KB_BOTH, target=(0, 0, 1.35), camera=(60, 5), peak=1.4)
add("pirate_ships", "Kettlebell pirate ships", alt(wide(0.3, arm=90, hz=-10, elbow=5), wide(0.3, arm=90, hz=-10, elbow=5, twist=45), wide(0.3, arm=90, hz=-10, elbow=5, twist=-45)),
    equipment=KB_BOTH, target=(0, 0, 1.15), camera=(25, 5))
add("car_drivers", "Car drivers (plate)", alt(stand(arm=90, hz=-10, elbow=5), stand(arm=90, hz=-10, elbow=5, arms={"L": dict(arm=105)}, chest=0), stand(arm=90, hz=-10, elbow=5, arms={"R": dict(arm=105)})),
    equipment=[PLATE2], target=(0, 0, 1.2), camera=(25, 5))
add("crucifix", "Crucifix hold", rep(stand(abd=88, elbow=3), stand(abd=86, elbow=3, shrug=2), t=4.0), equipment=DB, target=(0, 0, 1.2), camera=(15, 5))
add("power_partials", "Power partials", rep(stand(abd=60, elbow=8), stand(abd=95, elbow=8), t=1.2), equipment=DB, target=(0, 0, 1.2), camera=(15, 5))

# ---- core
add("situp_34", "3/4 sit-up", rep(lying(**CRUNCH_LEGS, arm=30, elbow=10), lying(**CRUNCH_LEGS, arm=70, elbow=10, tilt=38, spine=15, chest=10, floor=(0, ["pelvis", "feet"])), t=2.4),
    root=LIE, target=(0, 0.1, 0.35), camera=(75, 12))
add("situp_overhead", "Crunch, hands overhead", rep(lying(**CRUNCH_LEGS, arm=175, elbow=3), lying(**CRUNCH_LEGS, arm=175, elbow=3, spine=22, chest=18)), root=LIE, target=(0, 0.1, 0.3), camera=(75, 15))
add("situp_jackknife", "Jackknife sit-up", rep(lying(arm=175, elbow=3), lying(tilt=55, spine=12, thigh=65, arm=95, elbow=3, floor=(0.0, ["pelvis"])), t=2.2), root=LIE, target=(0, 0.1, 0.35), camera=(80, 12))
add("situp_frog", "Frog sit-up", rep(lying(thigh=45, knee=110, hip_abd=35, **CROSS_CHEST), lying(thigh=45, knee=110, hip_abd=35, **CROSS_CHEST, tilt=55, spine=15, floor=(0, ["pelvis", "feet"])), t=2.4),
    root=LIE, target=(0, 0.1, 0.35), camera=(60, 15))
add("situp_press", "Press sit-up", rep(lying(**CRUNCH_LEGS, arm=60, abd=40, elbow=130), lying(**CRUNCH_LEGS, arm=170, abd=20, elbow=5, tilt=55, spine=15, floor=(0, ["pelvis", "feet"])), t=2.6),
    root=LIE, equipment=[BAR_HANDS], target=(0, 0.1, 0.45), camera=(70, 12))
add("situp_weighted", "Weighted crunch", rep(lying(**CRUNCH_LEGS, arm=40, hz=-40, elbow=110), lying(**CRUNCH_LEGS, arm=40, hz=-40, elbow=110, spine=22, chest=18)), root=LIE, equipment=[MB2], target=(0, 0.1, 0.3), camera=(75, 15))
add("crunch_legs_up", "Crunch, legs on a ball", rep(lying(thigh=90, knee=90, **HANDS_HEAD), lying(thigh=90, knee=90, **HANDS_HEAD, spine=24, chest=18)), root=LIE,
    equipment=[{"model": "exercise_ball", "loc": (0, -0.55, 0)}], target=(0, 0, 0.3), camera=(75, 15))
add("crunch_ball", "Exercise ball crunch", rep(pose(plant=False, tilt=-70, thigh=88, knee=88, spine=-15, **HANDS_HEAD, floor=(0.62, ["pelvis", "back"]), ik=SEAT_FEET),
                                                pose(plant=False, tilt=-40, thigh=88, knee=88, spine=10, chest=10, **HANDS_HEAD, floor=(0.62, ["pelvis"]), ik=SEAT_FEET)),
    equipment=[{"model": "exercise_ball", "loc": (0, 0.1, 0)}], target=(0, 0, 0.75), camera=(80, 10))
add("crunch_oblique", "Oblique crunch", rep(lying(**CRUNCH_LEGS, **HANDS_HEAD), lying(**CRUNCH_LEGS, **HANDS_HEAD, spine=15, chest=12, twist=28)), root=LIE, target=(0, 0.1, 0.3), camera=(60, 18))
add("crunch_oblique_floor", "Oblique crunch on the floor", rep(lying(thigh=50, knee=100, legs={"L": {"abd": -40}, "R": {"abd": 40}}, **HANDS_HEAD), lying(thigh=50, knee=100, legs={"L": {"abd": -40}, "R": {"abd": 40}}, **HANDS_HEAD, spine=10, chest=8, bend=20)),
    root=LIE, target=(0, 0.1, 0.3), camera=(60, 18))
add("crunch_cross", "Cross-body crunch", alt(lying(thigh=60, knee=80, **HANDS_HEAD), lying(legs={"L": {"thigh": 100, "knee": 90}, "R": {"thigh": 20, "knee": 10}}, **HANDS_HEAD, spine=15, chest=12, twist=-30),
                                              lying(legs={"R": {"thigh": 100, "knee": 90}, "L": {"thigh": 20, "knee": 10}}, **HANDS_HEAD, spine=15, chest=12, twist=30)), root=LIE, target=(0, 0, 0.3), camera=(70, 18))
add("bicycle", "Air bike (bicycle crunch)", alt(lying(thigh=60, knee=80, spine=12, **HANDS_HEAD), lying(legs={"L": {"thigh": 100, "knee": 95}, "R": {"thigh": 15, "knee": 5}}, **HANDS_HEAD, spine=15, chest=12, twist=-30),
                                                lying(legs={"R": {"thigh": 100, "knee": 95}, "L": {"thigh": 15, "knee": 5}}, **HANDS_HEAD, spine=15, chest=12, twist=30), t=1.8), root=LIE, target=(0, 0, 0.3), camera=(70, 18))
add("crunch_reverse", "Reverse crunch", rep(lying(thigh=80, knee=100, arm=10, abd=15), lying(thigh=135, knee=110, spine=8, arm=10, abd=15, floor=(0.0, ["back", "head", "hands"]))), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add("crunch_tuck", "Tuck crunch", rep(lying(thigh=90, knee=90, **HANDS_HEAD), lying(thigh=115, knee=110, spine=24, chest=18, **HANDS_HEAD, floor=(0.0, ["pelvis"]))), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add("crunch_cable", "Cable crunch", rep(kneeling(tilt=15, thigh=10, arm=150, abd=-5, elbow=150), kneeling(tilt=45, spine=30, chest=25, thigh=10, arm=150, abd=-5, elbow=150)),
    equipment=cable_bar((0, -0.18, 2.17), eq_bar("cable_handle")) + [cable_stack(-0.6)], target=(0, -0.2, 0.9), camera=(80, 8))
add("crunch_cable_twist", "Kneeling cable crunch with twists", alt(kneeling(tilt=15, thigh=10, arm=150, abd=-5, elbow=150), kneeling(tilt=40, spine=25, chest=20, twist=-25, thigh=10, arm=150, abd=-5, elbow=150),
                                                                    kneeling(tilt=40, spine=25, chest=20, twist=25, thigh=10, arm=150, abd=-5, elbow=150)),
    equipment=cable_bar((0, -0.18, 2.17), eq_bar("cable_handle")) + [cable_stack(-0.6)], target=(0, -0.2, 0.9), camera=(80, 8))
add("crunch_cable_standing", "Standing rope crunch", rep(stand(arm=150, abd=-5, elbow=150, thigh=10, knee=10), stand(tilt=30, spine=25, chest=20, thigh=20, knee=15, arm=150, abd=-5, elbow=150)),
    equipment=cable_bar((0, 0.4, 2.17), eq_bar("cable_handle")) + [cable_stack(0.82, rot_z=180)], target=(0, 0, 1.1), camera=(80, 8))
add("crunch_cable_seated", "Seated cable crunch", rep(seated(arm=150, abd=-5, elbow=150), seated(tilt=25, spine=20, chest=18, arm=150, abd=-5, elbow=150)),
    equipment=cable_bar((0, 0.45, 2.17), eq_bar("cable_handle")) + [cable_stack(0.87, rot_z=180), SEAT_BENCH | {"loc": (0, 0.5, 0)}], target=(0, 0, 0.9), camera=(80, 8))
add("crunch_machine", "Ab crunch machine", rep(seated(arm=150, abd=-5, elbow=150), seated(tilt=25, spine=20, chest=18, arm=150, abd=-5, elbow=150)), equipment=[MACHINE], target=(0, -0.1, 0.9), camera=(80, 8))
add("crunch_cable_reverse", "Cable reverse crunch", rep(lying(thigh=80, knee=100, arm=10, abd=15), lying(thigh=135, knee=110, spine=8, arm=10, abd=15, floor=(0.0, ["back", "head", "hands"]))), root=LIE,
    equipment=[{"model": "cable", "loc": (0, -1.0, 0.15), "cable_to": "foot_L"}, cable_stack(-1.13)], target=(0, -0.2, 0.3), camera=(80, 12))
add("leg_raise_lying", "Lying leg raise", rep(lying(arm=10, abd=15), lying(thigh=90, arm=10, abd=15), t=2.6), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add("leg_raise_bench", "Flat bench lying leg raise", rep(on_bench(ik={}, thigh=-5, knee=5, arm=170, elbow=60), on_bench(ik={}, thigh=90, knee=5, arm=170, elbow=60), t=2.6), root=BENCH_LIE,
    equipment=[bench(0.1)], target=(0, 0, 0.6), camera=(80, 10))
add("leg_pull_in", "Leg pull-in", rep(lying(tilt=30, floor=(0.0, ["pelvis", "hands"]), thigh=20, knee=10, arm=-30, elbow=30), lying(tilt=40, floor=(0.0, ["pelvis", "hands"]), thigh=115, knee=110, arm=-30, elbow=30)),
    root=LIE, target=(0, 0, 0.35), camera=(80, 10))
add("leg_pull_in_bench", "Seated leg tuck on a bench", rep(seated(feet={}, tilt=-30, thigh=30, knee=10, arm=-30, abd=20, elbow=10), seated(feet={}, tilt=-15, thigh=110, knee=110, arm=-30, abd=20, elbow=10)),
    equipment=[SEAT_BENCH], target=(0, 0, 0.75), camera=(80, 10))
add("leg_raise_hanging", "Hanging leg raise", rep(hanging(), hanging(thigh=100, knee=5, tilt=-10), t=2.6), equipment=[PULLUP_BAR], target=(0, 0, 1.4), camera=(70, 5))
add("knee_raise_hanging", "Hanging knee raise", rep(hanging(), hanging(thigh=110, knee=110), t=2.2), equipment=[PULLUP_BAR], target=(0, 0, 1.4), camera=(70, 5))
add("knee_raise_hanging_alt", "Alternating hanging knee raise", alt(hanging(), hanging(legs={"L": {"thigh": 110, "knee": 110}}), hanging(legs={"R": {"thigh": 110, "knee": 110}})), equipment=[PULLUP_BAR], target=(0, 0, 1.4), camera=(70, 5))
add("hanging_pike", "Hanging pike", rep(hanging(), hanging(thigh=150, knee=5, tilt=-60, floor=None), t=3.0), equipment=[PULLUP_BAR], target=(0, 0, 1.6), camera=(70, 5))
add("knee_raise_bars", "Knee raise on parallel bars", rep(pose(plant=False, tilt=0, arm=-5, abd=10, elbow=2, contacts=DIP_GRIP, ik=DIP_HANDS), pose(plant=False, tilt=0, arm=-5, abd=10, elbow=2, thigh=110, knee=110, contacts=DIP_GRIP, ik=DIP_HANDS)),
    equipment=[{"model": "dip_bars"}], target=(0, 0, 1.2), camera=(70, 5))
add("hip_raise_bent_knee", "Bent-knee hip raise", rep(lying(thigh=90, knee=90, arm=10, abd=15), lying(thigh=120, knee=90, arm=10, abd=15, floor=(0.0, ["back", "head", "hands"]))), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add("hip_raise_legs_up", "Hip raise, legs up (bottoms up)", rep(lying(thigh=90, knee=0, arm=10, abd=15), lying(thigh=110, knee=0, arm=10, abd=15, floor=(0.0, ["back", "head", "hands"]))), root=LIE, target=(0, 0, 0.4), camera=(80, 12))
add("flutter_kicks", "Flutter kicks", alt(lying(thigh=20, arm=10, abd=15), lying(legs={"L": {"thigh": 35}, "R": {"thigh": 10}}, arm=10, abd=15), lying(legs={"R": {"thigh": 35}, "L": {"thigh": 10}}, arm=10, abd=15), t=1.2),
    root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add("scissor_kick", "Scissor kick", alt(lying(thigh=25, arm=10, abd=15), lying(thigh=25, legs={"L": {"abd": 25}, "R": {"abd": 25}}, arm=10, abd=15), lying(thigh=25, legs={"L": {"abd": -8}, "R": {"abd": -8}}, arm=10, abd=15), t=1.4),
    root=LIE, target=(0, 0, 0.3), camera=(10, 40))
add("dead_bug", "Dead bug", alt(lying(thigh=90, knee=90, arm=90), lying(legs={"L": {"thigh": 15, "knee": 5}, "R": {"thigh": 90, "knee": 90}}, arms={"R": dict(arm=175), "L": dict(arm=90)}),
                               lying(legs={"R": {"thigh": 15, "knee": 5}, "L": {"thigh": 90, "knee": 90}}, arms={"L": dict(arm=175), "R": dict(arm=90)}), t=3.2), root=LIE, target=(0, 0, 0.3), camera=(80, 15))
add("heel_touchers", "Alternate heel touchers", alt(lying(thigh=50, knee=100, spine=15, chest=10, arm=10), lying(thigh=50, knee=100, spine=15, chest=10, arm=10, bend=18), lying(thigh=50, knee=100, spine=15, chest=10, arm=10, bend=-18), t=1.6),
    root=LIE, target=(0, 0, 0.3), camera=(20, 40))
add("toe_touchers", "Toe touchers", rep(lying(thigh=90, knee=0, arm=170), lying(thigh=90, knee=0, arm=100, spine=25, chest=20, floor=(0.0, ["pelvis"]))), root=LIE, target=(0, 0, 0.4), camera=(80, 12))
add("cocoons", "Cocoons", rep(lying(thigh=10, arm=175), lying(thigh=110, knee=110, tilt=40, spine=15, arm=60, floor=(0.0, ["pelvis"]))), root=LIE, target=(0, 0, 0.35), camera=(80, 12))
add("v_up_side", "Side jackknife", rep(pose(plant=False, arms={"R": dict(arm=150, elbow=130)}, floor=(0.0, None)), pose(plant=False, bend=-20, legs={"R": {"abd": 35}, "L": {"abd": 35}}, arms={"R": dict(arm=150, elbow=130)}, floor=(0.0, None))),
    root={"rot": [("Y", 90)], "loc": (0, 0, -0.75)}, target=(0, 0, 0.3), camera=(10, 20))
add("russian_twist", "Russian twist", alt(floor_sit(tilt=-40, thigh=50, knee=90, arm=40, hz=-40, elbow=90), floor_sit(tilt=-40, thigh=50, knee=90, arm=40, hz=-40, elbow=90, twist=45), floor_sit(tilt=-40, thigh=50, knee=90, arm=40, hz=-40, elbow=90, twist=-45), t=2.0),
    target=(0, -0.1, 0.45), camera=(25, 15))
add("russian_twist_ball", "Medicine ball full twist", alt(floor_sit(tilt=-40, thigh=50, knee=90, arm=45, hz=-40, elbow=80), floor_sit(tilt=-40, thigh=50, knee=90, arm=45, hz=-40, elbow=80, twist=45), floor_sit(tilt=-40, thigh=50, knee=90, arm=45, hz=-40, elbow=80, twist=-45), t=2.0),
    equipment=[MB2], target=(0, -0.1, 0.45), camera=(25, 15))
add("russian_twist_plate", "Plate twist", alt(floor_sit(tilt=-40, thigh=50, knee=90, arm=45, hz=-40, elbow=80), floor_sit(tilt=-40, thigh=50, knee=90, arm=45, hz=-40, elbow=80, twist=45), floor_sit(tilt=-40, thigh=50, knee=90, arm=45, hz=-40, elbow=80, twist=-45), t=2.0),
    equipment=[PLATE2], target=(0, -0.1, 0.45), camera=(25, 15))
add("twist_seated_bar", "Seated barbell twist", alt(seated(**BACK_BAR), seated(**BACK_BAR, twist=40), seated(**BACK_BAR, twist=-40), t=2.4), equipment=[BAR_ON_BACK, SEAT_BENCH], target=(0, 0, 0.9), camera=(20, 15))
add("twist_cable", "Cable Russian twist", alt(stand(arm=90, hz=-10, elbow=5, thigh=10, knee=10), stand(arm=90, hz=-10, elbow=5, thigh=10, knee=10, twist=50), stand(arm=90, hz=-10, elbow=5, thigh=10, knee=10, twist=-50), t=2.4),
    equipment=[cable_hand((0.9, -0.4, 1.2), "L"), cable_hand((0.9, -0.4, 1.2), "R")], target=(0, 0, 1.1), camera=(20, 10))
add("torso_rotation", "Torso rotation", alt(stand(arm=90, hz=-10, elbow=5), stand(arm=90, hz=-10, elbow=5, twist=50), stand(arm=90, hz=-10, elbow=5, twist=-50), t=2.4), target=(0, 0, 1.1), camera=(20, 10))
add("side_bend_db", "Dumbbell side bend", rep(stand(arms={"R": dict(arm=0), "L": dict(arm=150, abd=60, elbow=140)}), stand(bend=-25, arms={"R": dict(arm=0), "L": dict(arm=150, abd=60, elbow=140)}), t=2.2),
    equipment=DB1, target=(0, 0, 1.0), camera=(10, 5))
add("side_bend_bar", "Barbell side bend", rep(stand(**BACK_BAR), stand(bend=-22, **BACK_BAR), t=2.2), equipment=[BAR_ON_BACK], target=(0, 0, 1.05), camera=(10, 5))
add("side_bend_cable", "High-pulley cable side bend", rep(stand(arms={"L": dict(arm=0, abd=160, elbow=5)}), stand(bend=-25, arms={"L": dict(arm=0, abd=160, elbow=5)}), t=2.2),
    equipment=[cable_hand((0.35, 0.0, 2.17), "L")], target=(0, 0, 1.1), camera=(10, 5))
add("side_bend_ball", "Weighted ball side bend", rep(stand(arm=170, abd=0, elbow=10), stand(arm=170, abd=0, elbow=10, bend=-22), t=2.2), equipment=[MB2], target=(0, 0, 1.2), camera=(10, 5))
add("side_bend_stretch", "Standing lateral stretch", rep(stand(arms={"L": dict(arm=0, abd=170, elbow=5)}), stand(bend=-25, arms={"L": dict(arm=0, abd=170, elbow=5)}), t=4.0), target=(0, 0, 1.15), camera=(10, 5))
add("side_bend_overhead", "Overhead stretch", rep(stand(arm=175, elbow=3), stand(arm=178, elbow=3, toe=20, chest=-4), t=4.0), target=(0, 0, 1.25), camera=(35, 5))
add("side_bend_seated", "Seated overhead stretch", rep(floor_sit(thigh=60, knee=150, hip_abd=40, arm=175, elbow=3), floor_sit(thigh=60, knee=150, hip_abd=40, arm=175, elbow=3, bend=14), t=4.0), target=(0, 0, 0.6), camera=(20, 10))
SIDE_ON = {"rot": [("Y", -75)], "loc": (0, 0, -0.5)}
add("side_plank", "Side bridge (side plank)", rep(pose(plant=False, arms={"L": dict(arm=90, elbow=90), "R": dict(abd=0)}, bend=10, floor=(0.0, ["elbows", "feet"])),
                                                pose(plant=False, arms={"L": dict(arm=90, elbow=90), "R": dict(abd=0)}, bend=13, floor=(0.0, ["elbows", "feet"])), t=4.0),
    root=SIDE_ON, target=(0, 0, 0.4), camera=(10, 12))
add("ab_rollout", "Ab rollout (kneeling)", rep(kneeling(tilt=80, thigh=10, arm=("hang", 0), floor=(0.0, ["knees", "shins", "feet"])), kneeling(tilt=100, thigh=60, arm=178, floor=(0.0, ["knees", "shins", "feet"]))),
    equipment=[BAR_HANDS], target=(0, -0.3, 0.4), camera=(80, 10))
add("ab_rollout_standing", "Barbell ab rollout", rep(stand(tilt=95, thigh=0, arm="hang", contacts=[("foot_L", "head", "rest"), ("foot_R", "head", "rest")]), pose(contacts=[("foot_L", "tail", "rest"), ("foot_R", "tail", "rest")], tilt=75, thigh=60, toe=40, arm=170)),
    equipment=[BAR_HANDS], target=(0, -0.3, 0.5), camera=(80, 10))
add("ab_wheel_ball", "Exercise ball pull-in", rep(plank_top(toe=10, contacts=PUSHUP_FLOOR[2:]), plank_top(toe=10, thigh=110, knee=110, contacts=PUSHUP_FLOOR[2:])), root=PUSHUP, equipment=[{"model": "exercise_ball", "loc": (0, 1.3, 0)}], target=(0, 0.5, 0.4), camera=(70, 15))
add("ab_fallout", "Suspended fallout", rep(stand(tilt=30, arm=60, elbow=5, toe=30, contacts=[("foot_L", "tail", "rest"), ("foot_R", "tail", "rest")]), stand(tilt=55, arm=170, elbow=5, toe=40, contacts=[("foot_L", "tail", "rest"), ("foot_R", "tail", "rest")])),
    target=(0, -0.3, 1.0), camera=(80, 8))
add("mountain_climbers", "Mountain climbers", alt(plank_top(), plank_top(free="L", legs={"L": {"thigh": 95, "knee": 110}}), plank_top(free="R", legs={"R": {"thigh": 95, "knee": 110}}), t=1.0), root=PUSHUP, target=(0, 0.5, 0.35), camera=(70, 15))
add("spider_crawl", "Spider crawl", alt(plank_top(arm=40, abd=40, elbow=80), plank_top(free="L", arm=40, abd=40, elbow=80, legs={"L": {"thigh": 85, "knee": 110, "abd": 50}}), plank_top(free="R", arm=40, abd=40, elbow=80, legs={"R": {"thigh": 85, "knee": 110, "abd": 50}}), t=2.0),
    root=PUSHUP, target=(0, 0.5, 0.3), camera=(30, 30))
add("groiners", "Groiners", rep(plank_top(ik={}), plank_top(free="LR", ik={}, legs={"L": {"thigh": 110, "knee": 120, "abd": 30}, "R": {"thigh": 110, "knee": 120, "abd": 30}}, contacts=[c for c in PUSHUP_FLOOR if c[0].startswith("hand")] + [("foot_L", "tail", (None, None, 0.02)), ("foot_R", "tail", (None, None, 0.02))]), t=2.0),
    root=PUSHUP, target=(0, 0.5, 0.35), camera=(60, 15))
add("pallof_press", "Pallof press", rep(stand(thigh=12, knee=15, arm=20, hz=-40, elbow=115), stand(thigh=12, knee=15, arm=88, hz=-8, elbow=4)),
    equipment=[cable_hand((0.9, -0.05, 1.15), "L"), cable_hand((0.9, -0.05, 1.15), "R")], target=(0, 0, 1.1), camera=(25, 8))
add("pallof_rotation", "Pallof press with rotation", alt(stand(thigh=12, knee=15, arm=20, hz=-40, elbow=115), stand(thigh=12, knee=15, arm=88, hz=-8, elbow=4, twist=-30), stand(thigh=12, knee=15, arm=88, hz=-8, elbow=4, twist=10)),
    equipment=[cable_hand((0.9, -0.05, 1.15), "L"), cable_hand((0.9, -0.05, 1.15), "R")], target=(0, 0, 1.1), camera=(25, 8))
add("woodchop", "Standing cable wood chop", rep(stand(twist=50, arm=150, hz=-20, elbow=5, thigh=10, knee=10), stand(twist=-45, tilt=25, arm=35, hz=-20, elbow=5, thigh=35, knee=40)),
    equipment=[cable_hand((0.8, -0.2, 2.05), "L"), cable_hand((0.8, -0.2, 2.05), "R")], target=(0, 0, 1.1), camera=(20, 8))
add("cable_lift", "Standing cable lift", rep(stand(twist=-45, tilt=25, arm=35, hz=-20, elbow=5, thigh=35, knee=40), stand(twist=50, arm=150, hz=-20, elbow=5, thigh=10, knee=10)),
    equipment=[cable_hand((-0.8, -0.2, 0.15), "L"), cable_hand((-0.8, -0.2, 0.15), "R")], target=(0, 0, 1.1), camera=(20, 8))
add("judo_flip", "Cable judo flip", rep(stand(twist=40, arm=110, hz=-30, elbow=10, thigh=20, knee=20), stand(twist=-50, tilt=40, arm=60, hz=-20, elbow=10, thigh=40, knee=40)),
    equipment=[cable_hand((0.8, -0.2, 1.6), "L"), cable_hand((0.8, -0.2, 1.6), "R")], target=(0, 0, 1.05), camera=(20, 8))
add("landmine_180", "Landmine 180s", alt(stand(arm=95, hz=-25, elbow=10), stand(arm=70, hz=-25, elbow=10, twist=55, thigh=15, knee=20), stand(arm=70, hz=-25, elbow=10, twist=-55, thigh=15, knee=20), t=2.4),
    equipment=[SHORT], target=(0, 0, 1.1), camera=(25, 8))
add("windmill_kb", "Kettlebell windmill", rep(wide(0.3, hip_abd=15, arms={"R": dict(arm=0, abd=175, elbow=3)}), wide(0.3, hip_abd=15, tilt=50, bend=35, twist=-30, arms={"R": dict(arm=0, abd=175, elbow=3), "L": dict(arm=("hang", 0))}), t=3.0),
    equipment=KB1, target=(0, 0, 1.0), camera=(20, 8))
add("windmill_kb_double", "Double kettlebell windmill", rep(wide(0.3, hip_abd=15, arms={"R": dict(arm=0, abd=175, elbow=3)}), wide(0.3, hip_abd=15, tilt=50, bend=35, twist=-30, arms={"R": dict(arm=0, abd=175, elbow=3), "L": dict(arm=("hang", 0))}), t=3.0),
    equipment=KB2, target=(0, 0, 1.0), camera=(20, 8))
add("windmill", "Windmills", alt(wide(0.35, hip_abd=17, abd=88), wide(0.35, hip_abd=17, tilt=75, twist=-50, abd=88), wide(0.35, hip_abd=17, tilt=75, twist=50, abd=88), t=2.8), target=(0, 0, 1.0), camera=(20, 8))
add("bent_press", "Kettlebell bent press", rep(wide(0.3, hip_abd=15, arms={"R": dict(arm=25, abd=10, elbow=145)}), wide(0.3, hip_abd=15, tilt=45, bend=35, twist=-25, arms={"R": dict(arm=0, abd=175, elbow=3), "L": dict(arm=("hang", 0))}), t=3.0),
    equipment=KB1, target=(0, 0, 1.0), camera=(20, 8))
add("kb_figure8", "Kettlebell figure 8", alt(wide(0.32, **SWING_LOW), wide(0.32, **{**SWING_LOW, "twist": 25}), wide(0.32, **{**SWING_LOW, "twist": -25}), t=2.0), equipment=KB1, target=(0, 0, 0.8), camera=(30, 10))
add("kb_pass", "Kettlebell pass between the legs", alt(wide(0.32, **SWING_LOW), wide(0.32, **{**SWING_LOW, "twist": 20}), wide(0.32, **{**SWING_LOW, "twist": -20}), t=2.0), equipment=KB1, target=(0, 0, 0.8), camera=(70, 10))
add("vacuum", "Stomach vacuum", rep(stand(arm=10, abd=10), stand(arm=10, abd=10, chest=-2, spine=-2), t=4.0), target=(0, 0, 1.05), camera=(70, 5))
add("spell_caster", "Spell caster", alt(stand(arm=40, hz=-30, elbow=10), stand(arm=40, hz=-30, elbow=10, twist=40), stand(arm=40, hz=-30, elbow=10, twist=-40), t=2.0), equipment=DB, target=(0, 0, 1.0), camera=(20, 8))
add("otis_up", "Otis-up", rep(lying(**CRUNCH_LEGS, arm=150, elbow=5), lying(**CRUNCH_LEGS, arm=100, elbow=5, tilt=50, spine=15, floor=(0, ["pelvis", "feet"]))), root=LIE, equipment=[PLATE2], target=(0, 0.1, 0.4), camera=(75, 12))
add("lower_back_curl", "Lower back curl", rep(lying(arm=0, abd=20), lying(arm=0, abd=20, tilt=-25, floor=(0.0, ["pelvis", "thighs"])), t=2.4), root=FACE_DOWN, target=(0, 0, 0.2), camera=(80, 15))
add("gorilla_chin", "Gorilla chin / crunch", rep(hanging(knee=30), pose(plant=False, contacts=PULLUP_GRIP, knee=110, thigh=100, arm=10, abd=30, elbow=130)), equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(70, 5))
add("slam_ball", "Medicine ball slam", seq(stand(arm=170, elbow=10, toe=20), stand(arm=170, elbow=10, chest=-8, toe=25), stand(tilt=55, thigh=50, knee=55, arm=60, elbow=5), t=0.5),
    equipment=[MB2], target=(0, 0, 1.1), camera=(70, 8), peak=1.0)
add("slam_one", "One-arm medicine ball slam", seq(stand(arms={"R": dict(arm=170, elbow=10)}, toe=20), stand(arms={"R": dict(arm=170, elbow=10)}, chest=-8, toe=25), stand(tilt=55, thigh=50, knee=55, twist=-15, arms={"R": dict(arm=60, elbow=5)}), t=0.5),
    equipment=[in_hand("med_ball", "R", at=(0, 0.1, 0))], target=(0, 0, 1.1), camera=(70, 8), peak=1.0)

# ---- cardio and plyometrics (in place, cycles)
FEET_DOWN = (0.0, ["feet"])


def gait(lead: str, thigh_f, knee_f, thigh_b, knee_b, arm_f, arm_b, elbow=90, tilt=6, toe_b=25, lift=0.0, **kw):
    back = "R" if lead == "L" else "L"
    return pose(plant=False, tilt=tilt, legs={lead: {"thigh": thigh_f, "knee": knee_f}, back: {"thigh": thigh_b, "knee": knee_b, "toe": toe_b}},
                arms={lead: {"arm": arm_b, "elbow": elbow}, back: {"arm": arm_f, "elbow": elbow}}, floor=(lift, ["feet"]), **kw)


def walk0(**kw):
    """standing still, held up by the floor like the gait keys (no planted contacts)"""
    return pose(plant=False, floor=(0.0, ["feet"]), **kw)


def cycle(cid, title, a, b, t, eq=(), **kw):
    return add(cid, title, loop((0, a), (t / 2, b), (t, a)), equipment=eq, **kw)


RUN_A = gait("L", 50, 95, -25, 40, 45, -35, lift=0.03)
RUN_B = gait("R", 50, 95, -25, 40, 45, -35, lift=0.03)
cycle("run", "Running", RUN_A, RUN_B, 0.72, target=(0, 0, 0.95), camera=(80, 5))
cycle("sprint", "Sprinting", gait("L", 75, 110, -30, 60, 70, -50, tilt=14, lift=0.08), gait("R", 75, 110, -30, 60, 70, -50, tilt=14, lift=0.08), 0.56, target=(0, 0, 0.95), camera=(80, 5))
cycle("walk", "Walking", gait("L", 25, 10, -12, 20, 18, -18, elbow=10, tilt=2, toe_b=15), gait("R", 25, 10, -12, 20, 18, -18, elbow=10, tilt=2, toe_b=15), 1.2, target=(0, 0, 0.95), camera=(80, 5))
cycle("walk_treadmill", "Treadmill walking", gait("L", 25, 10, -12, 20, 18, -18, elbow=10, tilt=2, toe_b=15, lift=0.1), gait("R", 25, 10, -12, 20, 18, -18, elbow=10, tilt=2, toe_b=15, lift=0.1), 1.2,
      eq=[{"model": "treadmill"}], target=(0, 0, 1.0), camera=(80, 8))
cycle("run_treadmill", "Treadmill running", gait("L", 50, 95, -25, 40, 45, -35, lift=0.12), gait("R", 50, 95, -25, 40, 45, -35, lift=0.12), 0.72, eq=[{"model": "treadmill"}], target=(0, 0, 1.0), camera=(80, 8))
cycle("hike", "Hiking / rucking", gait("L", 35, 25, -12, 25, 20, -20, elbow=20, tilt=12, toe_b=15), gait("R", 35, 25, -12, 25, 20, -20, elbow=20, tilt=12, toe_b=15), 1.3, target=(0, 0, 0.95), camera=(80, 5))
cycle("high_knees", "High knees", gait("L", 95, 100, 0, 10, 60, -30, toe_b=30, lift=0.06), gait("R", 95, 100, 0, 10, 60, -30, toe_b=30, lift=0.06), 0.6, target=(0, 0, 0.95), camera=(70, 5))
cycle("butt_kicks", "Butt kicks", gait("L", 0, 130, 5, 10, 40, -30, toe_b=30, lift=0.05), gait("R", 0, 130, 5, 10, 40, -30, toe_b=30, lift=0.05), 0.6, target=(0, 0, 0.95), camera=(80, 5))
cycle("butt_kick_double", "Double-leg butt kick", stand(thigh=20, knee=40, tilt=15, arm=-30, elbow=30), pose(plant=False, knee=135, hips_loc=(0, 0, 0.35), arm=60, elbow=60, contacts=[]), 0.8, target=(0, 0, 1.1), camera=(80, 5))
cycle("step_mill", "Stair climber", gait("L", 60, 70, 10, 20, 15, -15, elbow=30, tilt=15, toe_b=0), gait("R", 60, 70, 10, 20, 15, -15, elbow=30, tilt=15, toe_b=0), 1.2, target=(0, 0, 0.95), camera=(80, 5))
cycle("elliptical", "Elliptical trainer", gait("L", 35, 35, -10, 15, 30, -20, elbow=60, tilt=4, toe_b=10, lift=0.2), gait("R", 35, 35, -10, 15, 30, -20, elbow=60, tilt=4, toe_b=10, lift=0.2), 1.1,
      target=(0, 0, 1.05), camera=(80, 5))
add("jumping_jacks", "Jumping jacks", rep(pose(plant=False, abd=10, floor=FEET_DOWN), pose(plant=False, abd=168, elbow=10, hip_abd=14, toe=15, floor=(0.04, ["feet"])), t=0.9), target=(0, 0, 1.0), camera=(15, 5))
add("star_jump", "Star jump", seq(stand(thigh=60, knee=75, tilt=30, arm=-20), pose(plant=False, abd=150, hip_abd=25, hips_loc=(0, 0, 0.35), contacts=[]), stand(thigh=40, knee=50, tilt=20, arm=20), t=0.5),
    target=(0, 0, 1.1), camera=(15, 5), peak=0.5)
add("tuck_jump", "Knee tuck jump", seq(stand(thigh=50, knee=60, tilt=25, arm=-20), pose(plant=False, thigh=110, knee=120, arm=60, elbow=60, hips_loc=(0, 0, 0.4), contacts=[]), stand(thigh=40, knee=50, tilt=20, arm=20), t=0.5),
    target=(0, 0, 1.1), camera=(75, 5), peak=0.5)
add("jump_rope", "Rope jumping", rep(pose(plant=False, toe=25, arm=10, abd=25, elbow=80, floor=(0.0, ["feet"])), pose(plant=False, toe=35, knee=12, thigh=6, arm=10, abd=25, elbow=80, wrist=30, floor=(0.06, ["feet"]))),
    target=(0, 0, 1.0), camera=(60, 5))
add("skip", "Fast skipping", alt(walk0(arm=10), gait("L", 80, 90, 0, 10, 60, -30, toe_b=30, lift=0.1), gait("R", 80, 90, 0, 10, 60, -30, toe_b=30, lift=0.1), t=1.0), target=(0, 0, 1.0), camera=(80, 5))
add("box_jump", "Box jump", seq(stand(arm=10), stand(thigh=70, knee=85, tilt=40, arm=-40), pose(plant=False, thigh=60, knee=90, tilt=20, arm=80, hips_loc=(0, -0.2, 0.3), contacts=[]),
                                pose(plant=False, thigh=70, knee=85, tilt=30, arm=60, hips_loc=(0, -0.38, 0.28), ik={"foot_L": (0.11, -0.38, 0.54), "foot_R": (-0.11, -0.38, 0.54)}),
                                pose(plant=False, arm=10, hips_loc=(0, -0.38, 0.45), ik={"foot_L": (0.11, -0.38, 0.54), "foot_R": (-0.11, -0.38, 0.54)}), t=0.55),
    equipment=[{"model": "box", "loc": (0, -0.15, 0)}], target=(0, -0.2, 1.1), camera=(75, 5), peak=1.1)
add("depth_jump", "Depth jump", seq(pose(plant=False, arm=10, hips_loc=(0, 0.38, 0.45), ik={"foot_L": (0.11, 0.38, 0.54), "foot_R": (-0.11, 0.38, 0.54)}),
                                    pose(plant=False, arm=-20, hips_loc=(0, 0.15, 0.2), contacts=[], legs=one("L", thigh=30, knee=40)), stand(thigh=75, knee=95, tilt=35, arm=-40),
                                    pose(plant=False, arm=170, hips_loc=(0, -0.1, 0.4), toe=30, contacts=[]), t=0.55),
    equipment=[{"model": "box", "loc": (0, 0.6, 0)}], target=(0, 0, 1.1), camera=(75, 5), peak=1.1)
add("broad_jump", "Standing long jump", seq(stand(arm=10), stand(thigh=75, knee=90, tilt=45, arm=-50), pose(plant=False, tilt=25, thigh=50, knee=40, arm=110, hips_loc=(0, -0.35, 0.3), contacts=[]),
                                           pose(plant=False, thigh=80, knee=95, tilt=35, arm=60, hips_loc=(0, -0.7, -0.3), ik={"foot_L": (0.11, -0.72, 0.09), "foot_R": (-0.11, -0.72, 0.09)}), t=0.55),
    target=(0, -0.35, 0.95), camera=(80, 5), peak=1.1)
add("lateral_hop", "Lateral hops", rep(pose(plant=False, legs=one("R", knee=80), thigh=30, knee=35, tilt=20, hips_loc=(0.25, 0, -0.08), ik={"foot_L": (0.36, 0.02, 0.09)}, arm=20, elbow=60),
                                        pose(plant=False, legs=one("L", knee=80), thigh=30, knee=35, tilt=20, hips_loc=(-0.25, 0, -0.08), ik={"foot_R": (-0.36, 0.02, 0.09)}, arm=20, elbow=60), t=1.0),
    target=(0, 0, 0.9), camera=(10, 5))
add("lateral_bound", "Lateral bound", rep(pose(plant=False, legs={"R": {"knee": 90, "thigh": -10}, "L": {"thigh": 60, "knee": 70, "abd": 15}}, tilt=30, hips_loc=(0.45, 0, -0.18), ik={"foot_L": (0.6, 0.02, 0.09)}, arm=40, elbow=60, twist=15),
                                          pose(plant=False, legs={"L": {"knee": 90, "thigh": -10}, "R": {"thigh": 60, "knee": 70, "abd": 15}}, tilt=30, hips_loc=(-0.45, 0, -0.18), ik={"foot_R": (-0.6, 0.02, 0.09)}, arm=40, elbow=60, twist=-15), t=1.4),
    target=(0, 0, 0.85), camera=(10, 5))
add("split_jump", "Split jump", seq(split(depth=1, arm=20, elbow=80), pose(plant=False, arm=60, elbow=60, hips_loc=(0, -0.1, 0.12), contacts=[], legs={"L": {"thigh": 30, "knee": 30}, "R": {"thigh": -10, "knee": 40}}),
                                    split(front="R", depth=1, arm=20, elbow=80), pose(plant=False, arm=60, elbow=60, hips_loc=(0, -0.1, 0.12), contacts=[], legs={"R": {"thigh": 30, "knee": 30}, "L": {"thigh": -10, "knee": 40}}), t=0.6),
    target=(0, -0.2, 0.9), camera=(80, 5))
add("burpee", "Burpee", seq(stand(arm=10), stand(thigh=110, knee=130, tilt=55, arm="hang", wrist=80), pose(plant=False, tilt=78, thigh=78, toe=45, arm="hang", wrist=80, floor=(0.0, ["hands", "feet"])),
                            stand(thigh=110, knee=130, tilt=55, arm="hang", wrist=80), pose(plant=False, arm=170, toe=40, hips_loc=(0, 0, 0.25), contacts=[]), t=0.6),
    target=(0, -0.2, 0.7), camera=(75, 8), peak=1.2)
add("inchworm", "Inchworm", seq(stand(), stand(tilt=110, thigh=0, arm="hang", wrist=70), pose(plant=False, tilt=95, thigh=75, toe=45, arm="hang", wrist=70, floor=(0.0, ["hands", "feet"])),
                                pose(plant=False, tilt=80, thigh=80, toe=45, arm=("hang", 20), wrist=70, floor=(0.0, ["hands", "feet"])), stand(tilt=110, thigh=0, arm="hang", wrist=70), t=1.0),
    target=(0, -0.3, 0.6), camera=(80, 8), peak=2.0)
add("bear_crawl", "Bear crawl", alt(all_fours(knee=100, thigh=10, floor=(0.0, ["hands", "feet"])), all_fours(knee=100, thigh=10, legs={"L": {"thigh": 40}}, arms={"R": dict(arm=("hang", 25))}, floor=(0.0, ["hands", "feet"])),
                                    all_fours(knee=100, thigh=10, legs={"R": {"thigh": 40}}, arms={"L": dict(arm=("hang", 25))}, floor=(0.0, ["hands", "feet"])), t=1.2), target=(0, -0.2, 0.5), camera=(80, 8))
add("skater", "Skating (lateral strides)", rep(pose(plant=False, legs={"R": {"knee": 60, "thigh": -30, "abd": 20}, "L": {"thigh": 70, "knee": 80}}, tilt=45, hips_loc=(0.3, 0, -0.2), ik={"foot_L": (0.42, 0.02, 0.09)}, arm=20, elbow=40, twist=20),
                                               pose(plant=False, legs={"L": {"knee": 60, "thigh": -30, "abd": 20}, "R": {"thigh": 70, "knee": 80}}, tilt=45, hips_loc=(-0.3, 0, -0.2), ik={"foot_R": (-0.42, 0.02, 0.09)}, arm=20, elbow=40, twist=-20), t=1.4),
    target=(0, 0, 0.85), camera=(10, 8))
add("shadow_boxing", "Shadow boxing", alt(stand(thigh=10, knee=15, arm=30, hz=-30, elbow=130), stand(thigh=10, knee=15, twist=-20, arms={"L": dict(arm=90, elbow=5), "R": dict(arm=30, hz=-30, elbow=130)}),
                                          stand(thigh=10, knee=15, twist=20, arms={"R": dict(arm=90, elbow=5), "L": dict(arm=30, hz=-30, elbow=130)}), t=1.2), target=(0, 0, 1.2), camera=(40, 5))
add("battle_ropes", "Battling ropes", alt(stand(thigh=45, knee=55, tilt=25, arm=40, elbow=40), stand(thigh=45, knee=55, tilt=25, arms={"L": dict(arm=80, elbow=30), "R": dict(arm=10, elbow=40)}),
                                          stand(thigh=45, knee=55, tilt=25, arms={"R": dict(arm=80, elbow=30), "L": dict(arm=10, elbow=40)}), t=0.8), target=(0, 0, 0.95), camera=(70, 8))
add("sledgehammer", "Sledgehammer swings", seq(split(depth=0.1, arm=170, abd=20, elbow=20, twist=20), split(depth=0.2, tilt=50, thigh=40, knee=40, arm=60, elbow=5), split(depth=0.1, arm=100, elbow=20), t=0.6),
    equipment=[in_hand("hammer", "R", rot_z=0)], target=(0, -0.2, 1.0), camera=(80, 8), peak=0.6)
add("bike", "Stationary bike", loop(*[(i * 0.25, pose(plant=False, tilt=30, arm=60, elbow=15, legs={"L": l, "R": r}, floor=(0.98, ["pelvis"])))
                                      for i, (l, r) in enumerate([({"thigh": 70, "knee": 110}, {"thigh": 25, "knee": 40}), ({"thigh": 55, "knee": 70, "toe": 10}, {"thigh": 45, "knee": 90}),
                                                                  ({"thigh": 25, "knee": 40}, {"thigh": 70, "knee": 110}), ({"thigh": 45, "knee": 90}, {"thigh": 55, "knee": 70, "toe": 10}),
                                                                  ({"thigh": 70, "knee": 110}, {"thigh": 25, "knee": 40})])][:4], (1.0, pose(plant=False, tilt=30, arm=60, elbow=15, legs={"L": {"thigh": 70, "knee": 110}, "R": {"thigh": 25, "knee": 40}}, floor=(0.98, ["pelvis"])))),
    equipment=[{"model": "bike", "loc": (0, 0.03, 0)}], target=(0, -0.2, 0.9), camera=(80, 8))
add("bike_recumbent", "Recumbent bike", loop(*[(i * 0.25, pose(plant=False, tilt=-30, arm=-10, abd=20, elbow=20, legs={"L": l, "R": r}, floor=(0.55, ["pelvis"])))
                                               for i, (l, r) in enumerate([({"thigh": 100, "knee": 100}, {"thigh": 80, "knee": 30}), ({"thigh": 95, "knee": 60}, {"thigh": 90, "knee": 80}),
                                                                           ({"thigh": 80, "knee": 30}, {"thigh": 100, "knee": 100}), ({"thigh": 90, "knee": 80}, {"thigh": 95, "knee": 60})])],
                                             (1.0, pose(plant=False, tilt=-30, arm=-10, abd=20, elbow=20, legs={"L": {"thigh": 100, "knee": 100}, "R": {"thigh": 80, "knee": 30}}, floor=(0.55, ["pelvis"])))),
    equipment=[UPRIGHT | {"loc": (0, 0.0, 0.05)}], target=(0, -0.2, 0.7), camera=(80, 8))
add("rower", "Rowing machine", loop((0, pose(plant=False, tilt=25, thigh=140, knee=130, arm=95, elbow=3, hips_loc=(0, 0.0, 0), floor=(0.39, ["pelvis"]))),
                                    (0.7, pose(plant=False, tilt=-20, thigh=95, knee=8, arm=-15, abd=10, elbow=105, hips_loc=(0, 0.45, 0), floor=(0.39, ["pelvis"]))),
                                    (1.0, pose(plant=False, tilt=-20, thigh=95, knee=8, arm=85, elbow=3, hips_loc=(0, 0.45, 0), floor=(0.39, ["pelvis"]))),
                                    (1.8, pose(plant=False, tilt=25, thigh=140, knee=130, arm=95, elbow=3, hips_loc=(0, 0.0, 0), floor=(0.39, ["pelvis"])))),
    equipment=[{"model": "rower", "loc": (0, 0.0, 0)}], target=(0, 0, 0.6), camera=(80, 8), peak=0.7)
add("swim_free", "Freestyle swimming", alt(pose(plant=False, arm=170, legs={"L": {"thigh": 8}, "R": {"thigh": -8}}), pose(plant=False, twist=20, arms={"L": dict(arm=170), "R": dict(arm=10, elbow=20)}, legs={"L": {"thigh": -8}, "R": {"thigh": 8}}),
                                           pose(plant=False, twist=-20, arms={"R": dict(arm=170), "L": dict(arm=10, elbow=20)}, legs={"L": {"thigh": 8}, "R": {"thigh": -8}}), t=1.6),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, target=(0, 0, 0.55), camera=(60, 20))
add("swim_back", "Backstroke", alt(pose(plant=False, arm=170, legs={"L": {"thigh": 8}, "R": {"thigh": -8}}), pose(plant=False, twist=-20, arms={"L": dict(arm=170), "R": dict(arm=0, abd=20)}, legs={"L": {"thigh": -8}, "R": {"thigh": 8}}),
                                   pose(plant=False, twist=20, arms={"R": dict(arm=170), "L": dict(arm=0, abd=20)}, legs={"L": {"thigh": 8}, "R": {"thigh": -8}}), t=1.6),
    root={"rot": SUPINE, "loc": (0, 0, -0.4)}, target=(0, 0, 0.55), camera=(60, 20))
add("swim_breast", "Breaststroke", seq(pose(plant=False, arm=175, elbow=3), pose(plant=False, arm=90, hz=60, elbow=40, chest=-10, thigh=20, knee=60, hip_abd=20), pose(plant=False, arm=60, hz=-20, elbow=120, thigh=40, knee=110, hip_abd=30), t=0.6),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, target=(0, 0, 0.55), camera=(40, 25))
add("swim_fly", "Butterfly swimming", seq(pose(plant=False, arm=175, elbow=3), pose(plant=False, arm=60, hz=40, elbow=40, chest=-10, thigh=-10, knee=20), pose(plant=False, arm=0, abd=20, elbow=10, thigh=15, knee=40), t=0.55),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, target=(0, 0, 0.55), camera=(40, 25))
add("swim_kick", "Kickboard swimming", alt(pose(plant=False, arm=175, elbow=3), pose(plant=False, arm=175, elbow=3, legs={"L": {"thigh": 15, "knee": 15}, "R": {"thigh": -10}}), pose(plant=False, arm=175, elbow=3, legs={"R": {"thigh": 15, "knee": 15}, "L": {"thigh": -10}}), t=0.8),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, target=(0, 0, 0.55), camera=(60, 20))
add("aqua_jog", "Aqua jogging", loop((0, gait("L", 60, 90, -20, 50, 45, -35, tilt=10, lift=0.4)), (0.6, gait("R", 60, 90, -20, 50, 45, -35, tilt=10, lift=0.4)), (1.2, gait("L", 60, 90, -20, 50, 45, -35, tilt=10, lift=0.4))),
    target=(0, 0, 1.2), camera=(80, 5))
add("sled_push", "Sled push", alt(gait("L", 60, 70, -40, 20, 100, 100, elbow=30, tilt=50, toe_b=40), gait("L", 70, 80, -45, 15, 100, 100, elbow=30, tilt=50, toe_b=40), gait("R", 70, 80, -45, 15, 100, 100, elbow=30, tilt=50, toe_b=40), t=1.2),
    equipment=[{"model": "sled", "loc": (0, -0.95, 0)}], target=(0, -0.3, 0.8), camera=(80, 8))
add("sled_drag", "Sled drag", alt(gait("L", 45, 50, -25, 30, 0, 0, elbow=10, tilt=25), gait("L", 55, 60, -30, 25, 0, 0, elbow=10, tilt=25), gait("R", 55, 60, -30, 25, 0, 0, elbow=10, tilt=25), t=1.4),
    equipment=[{"model": "sled", "loc": (0, 1.6, 0)}, {"model": "band", "loc": (0, 1.3, 0.15), "cable_to": "hand_L"}, {"model": "band", "loc": (0, 1.3, 0.15), "cable_to": "hand_R"}], target=(0, 0.4, 0.8), camera=(80, 8))
add("sled_backward", "Sled backward walk", alt(gait("L", 50, 70, 0, 40, 90, 90, elbow=5, tilt=-5), gait("L", 60, 80, -10, 30, 90, 90, elbow=5, tilt=-5), gait("R", 60, 80, -10, 30, 90, 90, elbow=5, tilt=-5), t=1.4),
    equipment=[{"model": "sled", "loc": (0, -1.7, 0)}, {"model": "band", "loc": (0, -1.4, 0.2), "cable_to": "hand_L"}, {"model": "band", "loc": (0, -1.4, 0.2), "cable_to": "hand_R"}], target=(0, -0.4, 0.9), camera=(80, 8))
add("sled_row", "Sled row", rep(split(depth=0.4, tilt=20, arm=80, elbow=3), split(depth=0.4, tilt=5, arm=-15, abd=10, elbow=105)),
    equipment=[{"model": "sled", "loc": (0, -2.0, 0)}, {"model": "band", "loc": (0, -1.7, 0.2), "cable_to": "hand_L"}, {"model": "band", "loc": (0, -1.7, 0.2), "cable_to": "hand_R"}], target=(0, -0.4, 0.9), camera=(80, 8))
add("sled_reverse_fly", "Sled reverse flye", rep(split(depth=0.3, tilt=15, arm=88, hz=-5, elbow=8), split(depth=0.3, tilt=15, arm=88, hz=80, elbow=8)),
    equipment=[{"model": "sled", "loc": (0, -2.0, 0)}, {"model": "band", "loc": (0, -1.7, 0.2), "cable_to": "hand_L"}, {"model": "band", "loc": (0, -1.7, 0.2), "cable_to": "hand_R"}], target=(0, -0.4, 0.9), camera=(20, 8))
add("sled_press", "Forward drag with press", alt(gait("L", 45, 50, -25, 30, 30, 30, elbow=120, tilt=15), gait("L", 55, 60, -30, 25, 90, 90, elbow=5, tilt=15), gait("R", 55, 60, -30, 25, 90, 90, elbow=5, tilt=15), t=1.6),
    equipment=[{"model": "sled", "loc": (0, 1.8, 0)}, {"model": "band", "loc": (0, 1.5, 0.2), "cable_to": "hand_L"}, {"model": "band", "loc": (0, 1.5, 0.2), "cable_to": "hand_R"}], target=(0, 0.4, 0.9), camera=(80, 8))
add("sled_overhead_ext", "Sled overhead triceps extension", rep(split(depth=0.3, tilt=-10, arm=160, elbow=130), split(depth=0.3, tilt=-10, arm=165, elbow=8)),
    equipment=[{"model": "sled", "loc": (0, 2.0, 0)}, {"model": "band", "loc": (0, 1.7, 0.2), "cable_to": "hand_L"}, {"model": "band", "loc": (0, 1.7, 0.2), "cable_to": "hand_R"}], target=(0, 0.4, 1.0), camera=(80, 8))
add("prowler", "Prowler sprint", alt(gait("L", 70, 80, -45, 20, 100, 100, elbow=10, tilt=55, toe_b=45), gait("L", 80, 90, -50, 15, 100, 100, elbow=10, tilt=55, toe_b=45, lift=0.03), gait("R", 80, 90, -50, 15, 100, 100, elbow=10, tilt=55, toe_b=45, lift=0.03), t=0.9),
    equipment=[{"model": "sled", "loc": (0, -1.0, 0)}], target=(0, -0.3, 0.8), camera=(80, 8))
add("drill_wall", "Linear acceleration wall drill", alt(pose(plant=False, tilt=50, thigh=50, toe=45, arm=95, elbow=5, floor=(0.0, ["feet"])), pose(plant=False, tilt=50, thigh=50, toe=45, arm=95, elbow=5, legs={"L": {"thigh": 120, "knee": 110}}, floor=(0.0, ["feet"])),
                                                        pose(plant=False, tilt=50, thigh=50, toe=45, arm=95, elbow=5, legs={"R": {"thigh": 120, "knee": 110}}, floor=(0.0, ["feet"])), t=0.8),
    target=(0, -0.3, 0.9), camera=(80, 5))
add("drill_start", "Sprint start (3-point stance)", seq(pose(plant=False, tilt=80, legs={"L": {"thigh": 80, "knee": 100}, "R": {"thigh": 20, "knee": 70, "toe": 45}}, arms={"R": dict(arm="hang", wrist=70), "L": dict(arm=-30, elbow=20)}, floor=(0.0, ["feet", "hands"])),
                                                       gait("R", 80, 100, -30, 40, 60, -50, tilt=45), gait("L", 75, 100, -30, 40, 60, -50, tilt=30), t=0.6),
    target=(0, -0.3, 0.8), camera=(80, 5), peak=0.6)
add("kneeling_arm_drill", "Kneeling arm drill", alt(kneeling(arm=20, elbow=90), kneeling(arms={"L": dict(arm=70, elbow=90), "R": dict(arm=-40, elbow=90)}), kneeling(arms={"R": dict(arm=70, elbow=90), "L": dict(arm=-40, elbow=90)}), t=0.8),
    target=(0, 0, 0.7), camera=(80, 5))
add("claw_drill", "Moving claw drill", alt(walk0(arm=20, elbow=60), gait("L", 80, 100, 0, 10, 40, -30, toe_b=30), gait("L", 40, 20, -10, 10, 40, -30, toe_b=30), t=1.0), target=(0, 0, 0.95), camera=(80, 5))
add("hurdle_hop", "Hurdle / cone hops", seq(stand(thigh=50, knee=60, tilt=25, arm=-20), pose(plant=False, thigh=80, knee=100, arm=40, hips_loc=(0, -0.25, 0.3), contacts=[]),
                                            pose(plant=False, thigh=50, knee=60, tilt=25, arm=-20, hips_loc=(0, -0.52, -0.16), ik={"foot_L": (0.11, -0.5, 0.09), "foot_R": (-0.11, -0.5, 0.09)}), t=0.5),
    equipment=[{"model": "step", "loc": (0, -0.25, 0)}], target=(0, -0.25, 0.9), camera=(80, 5), peak=0.5)
add("single_leg_hop", "Single-leg hop", seq(stand(contacts=SL, legs=one("R", thigh=30, knee=80), thigh=30, knee=35, tilt=15, arm=-20), pose(plant=False, legs={"R": {"thigh": 30, "knee": 80}, "L": {"thigh": 20, "knee": 30}}, arm=40, hips_loc=(0, -0.1, 0.2), contacts=[]),
                                            stand(contacts=SL, legs=one("R", thigh=30, knee=80), thigh=30, knee=35, tilt=15, arm=-20), t=0.45),
    target=(0, 0, 0.95), camera=(80, 5), peak=0.45)
add("bench_sprint", "Bench sprint (alternating step-ups)", alt(stand_ik(arm=10), pose(plant=False, legs={"L": {"thigh": 85, "knee": 100}}, ik={"foot_L": STEP_TOP, "foot_R": "rest"}, tilt=20, arms={"R": dict(arm=40, elbow=80), "L": dict(arm=-30, elbow=80)}),
                                                               pose(plant=False, legs={"R": {"thigh": 85, "knee": 100}}, ik={"foot_R": (-0.11, -0.38, 0.54), "foot_L": "rest"}, tilt=20, arms={"L": dict(arm=40, elbow=80), "R": dict(arm=-30, elbow=80)}), t=0.9),
    equipment=[{"model": "box", "loc": (0, -0.15, 0)}], target=(0, -0.2, 0.9), camera=(75, 5))

# ---- olympic lifts
OH_TOP = OHP_TOP  # press lockout
FLOOR_BAR = dict(thigh=85, knee=95, tilt=55, arm="hang")
HANG_BAR = dict(thigh=30, knee=25, tilt=40, arm="hang")
BELOW_KNEE = dict(thigh=55, knee=50, tilt=50, arm="hang")
EXTEND = dict(toe=30, shrug=12, arm=4, tilt=-5)
SNATCH_FLOOR = dict(thigh=88, knee=100, tilt=55, arm="hang", abd=32)
SNATCH_EXT = dict(toe=30, shrug=12, arm=4, abd=32, tilt=-5)
RACK_SQ = dict(thigh=100, knee=125, tilt=22, **FRONT_RACK)
RACK_POWER = dict(thigh=55, knee=65, tilt=18, **FRONT_RACK)
OH_SQ = dict(thigh=98, knee=122, tilt=28, **OVERHEAD)
OH_POWER = dict(thigh=55, knee=65, tilt=15, **OVERHEAD)
HIGH_PULL = dict(toe=25, shrug=10, arm=20, abd=78, elbow=110, arm_twist=-20)


def lift(cid, title, *poses, eq=(BAR_HANDS,), t=0.6, peak=None, cam=(65, 6)):
    if any("_ik" in p and p.get("_contacts") is None for p in poses):  # a split / stepping key
        def pin(p):
            q = {**p, "_ik": pinned_feet(p)}
            if any(v > 0 for v in p.get("_toe", {}).values()):
                q.pop("_contacts", None)  # up on the toes: the raised ankles are held instead
            return q
        poses = tuple((pin(p) if "_ik" not in p and p.get("_contacts") else p) for p in poses)
    keys = seq(*poses, t=t)
    return add(cid, title, keys, equipment=list(eq), target=(0, 0, 1.0), camera=cam, peak=peak if peak is not None else t * 2)


lift("clean", "Clean (squat clean)", stand(**FLOOR_BAR), stand(**BELOW_KNEE), stand(**EXTEND), stand(**RACK_SQ), stand(**FRONT_RACK), peak=1.8)
lift("power_clean", "Power clean", stand(**FLOOR_BAR), stand(**BELOW_KNEE), stand(**EXTEND), stand(**RACK_POWER), stand(**FRONT_RACK), peak=1.8)
lift("hang_clean", "Hang clean", stand(**HANG_BAR), stand(**EXTEND), stand(**RACK_SQ), stand(**FRONT_RACK), peak=1.2)
lift("hang_power_clean", "Hang power clean", stand(**HANG_BAR), stand(**EXTEND), stand(**RACK_POWER), stand(**FRONT_RACK), peak=1.2)
lift("hang_clean_low", "Hang clean below the knees", stand(**BELOW_KNEE), stand(**EXTEND), stand(**RACK_SQ), stand(**FRONT_RACK), peak=1.2)
lift("clean_pull", "Clean pull", stand(**FLOOR_BAR), stand(**BELOW_KNEE), stand(**EXTEND), stand(toe=10), peak=1.2)
lift("clean_deadlift", "Clean deadlift", stand(**FLOOR_BAR), stand(**BELOW_KNEE), stand(), t=0.9, peak=0)
lift("high_pull", "High pull", stand(**FLOOR_BAR), stand(**BELOW_KNEE), stand(**HIGH_PULL), stand(), peak=1.2)
lift("clean_shrug", "Clean shrug", stand(**HANG_BAR), stand(**EXTEND), t=0.7, peak=0.7)
lift("snatch", "Snatch", stand(**SNATCH_FLOOR), stand(**{**BELOW_KNEE, "abd": 32}), stand(**SNATCH_EXT), stand(**OH_SQ), stand(**OVERHEAD), peak=1.8)
lift("power_snatch", "Power snatch", stand(**SNATCH_FLOOR), stand(**{**BELOW_KNEE, "abd": 32}), stand(**SNATCH_EXT), stand(**OH_POWER), stand(**OVERHEAD), peak=1.8)
lift("hang_snatch", "Hang snatch", stand(**{**HANG_BAR, "abd": 32}), stand(**SNATCH_EXT), stand(**OH_SQ), stand(**OVERHEAD), peak=1.2)
lift("muscle_snatch", "Muscle snatch", stand(**{**HANG_BAR, "abd": 32}), stand(**SNATCH_EXT), stand(arm=20, abd=90, elbow=100, arm_twist=60, toe=10), stand(**OVERHEAD), peak=1.8)
lift("snatch_pull", "Snatch pull", stand(**SNATCH_FLOOR), stand(**{**BELOW_KNEE, "abd": 32}), stand(**SNATCH_EXT), stand(abd=32), peak=1.2)
lift("snatch_deadlift", "Snatch deadlift", stand(**SNATCH_FLOOR), stand(**{**BELOW_KNEE, "abd": 32}), stand(abd=32), t=0.9, peak=0)
lift("snatch_shrug", "Snatch shrug", stand(**{**HANG_BAR, "abd": 32}), stand(**SNATCH_EXT), t=0.7, peak=0.7)
lift("snatch_balance", "Snatch balance", stand(**BACK_BAR), stand(thigh=25, knee=30, **BACK_BAR), stand(**OH_SQ), stand(**OVERHEAD), peak=1.2)
lift("split_snatch", "Split snatch", stand(**SNATCH_FLOOR), stand(**SNATCH_EXT), split(depth=0.8, **OVERHEAD), stand(**OVERHEAD), peak=1.2)
lift("split_clean", "Split clean", stand(**FLOOR_BAR), stand(**EXTEND), split(depth=0.8, **FRONT_RACK), stand(**FRONT_RACK), peak=1.2)
JERK_DIP = dict(thigh=25, knee=32, tilt=4, **FRONT_RACK)
lift("jerk_split", "Split jerk", stand(**FRONT_RACK), stand(**JERK_DIP), split(depth=0.6, **OH_TOP), stand(**OH_TOP), peak=1.2)
lift("jerk_power", "Power jerk", stand(**FRONT_RACK), stand(**JERK_DIP), stand(thigh=45, knee=55, tilt=8, **OH_TOP), stand(**OH_TOP), peak=1.2)
lift("jerk_squat", "Squat jerk", stand(**FRONT_RACK), stand(**JERK_DIP), stand(thigh=98, knee=122, tilt=20, **OH_TOP), stand(**OH_TOP), peak=1.2)
lift("jerk_dip", "Jerk dip squat", stand(**FRONT_RACK), stand(**JERK_DIP), t=0.7, peak=0.7)
lift("jerk_balance", "Jerk balance", split(depth=0.3, **FRONT_RACK), split(depth=0.6, **OH_TOP), t=0.8, peak=0.8)
lift("clean_jerk", "Clean and jerk", stand(**FLOOR_BAR), stand(**EXTEND), stand(**RACK_SQ), stand(**FRONT_RACK), stand(**JERK_DIP), split(depth=0.6, **OH_TOP), stand(**OH_TOP), t=0.6, peak=3.0)
lift("clean_press", "Clean and press", stand(**FLOOR_BAR), stand(**EXTEND), stand(**RACK_POWER), stand(**FRONT_RACK), stand(**OH_TOP), t=0.7, peak=2.8)
lift("rack_delivery", "Rack delivery", stand(**EXTEND), stand(**RACK_POWER), t=0.7, peak=0.7)
lift("frankenstein_squat", "Frankenstein squat", stand(arm=90, elbow=3), stand(thigh=100, knee=125, tilt=20, arm=90, elbow=3), t=1.2, peak=1.2)
lift("db_clean", "Dumbbell clean", stand(**FLOOR_BAR), stand(**EXTEND), stand(thigh=55, knee=65, arm=25, abd=10, elbow=145), stand(arm=25, abd=10, elbow=145), eq=DB, peak=1.2)
lift("db_snatch", "Dumbbell snatch / vertical swing", stand(**FLOOR_BAR), stand(**EXTEND), stand(**OH_TOP), t=0.6, eq=DB_BOTH, peak=1.2)
KB_RACK = dict(arm=25, abd=10, elbow=145)
lift("kb_clean", "Kettlebell clean", stand(**SWING_LOW), stand(toe=10, arm=20, elbow=60), stand(**KB_RACK), stand(arm=0), eq=KB1, peak=1.2)
lift("kb_clean_two", "Double kettlebell clean", stand(**SWING_LOW), stand(toe=10, arm=20, elbow=60), stand(**KB_RACK), stand(arm=0), eq=KB2, peak=1.2)
lift("kb_snatch", "Kettlebell snatch", stand(**SWING_LOW), stand(toe=10, arm=70, elbow=40), stand(**OH_TOP), stand(arm=60, elbow=60), eq=KB1, peak=1.2)
lift("kb_snatch_two", "Double kettlebell snatch", stand(**SWING_LOW), stand(toe=10, arm=70, elbow=40), stand(**OH_TOP), stand(arm=60, elbow=60), eq=KB2, peak=1.2)
lift("kb_split_snatch", "Kettlebell split snatch", stand(**SWING_LOW), stand(toe=10, arm=70, elbow=40), split(depth=0.7, arms={"R": OH_TOP}), stand(arm=60, elbow=60), eq=KB1, peak=1.2)
lift("kb_jerk", "Kettlebell jerk", stand(**KB_RACK), stand(thigh=25, knee=32, **KB_RACK), stand(thigh=35, knee=45, **OH_TOP), stand(**OH_TOP), eq=KB2, peak=1.2)
lift("kb_jerk_one", "One-arm kettlebell jerk", stand(arms={"R": KB_RACK}), stand(thigh=25, knee=32, arms={"R": KB_RACK}), stand(thigh=35, knee=45, arms={"R": OH_TOP}), stand(arms={"R": OH_TOP}), eq=KB1, peak=1.2)
lift("kb_split_jerk", "One-arm kettlebell split jerk", stand(arms={"R": KB_RACK}), stand(thigh=25, knee=32, arms={"R": KB_RACK}), split(depth=0.6, arms={"R": OH_TOP}), stand(arms={"R": OH_TOP}), eq=KB1, peak=1.2)
lift("kb_push_press_one", "One-arm kettlebell push press", stand(arms={"R": KB_RACK}), stand(thigh=25, knee=32, arms={"R": KB_RACK}), stand(toe=20, arms={"R": OH_TOP}), stand(arms={"R": OH_TOP}), eq=KB1, peak=1.2)
lift("kb_clean_jerk", "One-arm kettlebell clean and jerk", stand(**SWING_LOW), stand(arms={"R": KB_RACK}), stand(thigh=25, knee=32, arms={"R": KB_RACK}), stand(arms={"R": OH_TOP}), eq=KB1, peak=1.8)
lift("kb_thruster", "Kettlebell thruster", stand(**KB_RACK), stand(thigh=100, knee=125, tilt=24, **KB_RACK), stand(**OH_TOP), t=0.8, eq=KB2, peak=0.8)
lift("thruster", "Thruster", stand(**FRONT_RACK), stand(**RACK_SQ), stand(**OH_TOP), t=0.8, peak=0.8)
lift("kb_hang_clean_alt", "Alternating kettlebell hang clean", stand(**HANG_BAR), stand(arms={"L": KB_RACK, "R": dict(arm=0)}), stand(**HANG_BAR), stand(arms={"R": KB_RACK, "L": dict(arm=0)}), eq=KB2, peak=0.6)
lift("kb_side_press", "Kettlebell side press", stand(arms={"R": KB_RACK}), stand(bend=15, arms={"R": OH_TOP}), t=1.0, eq=KB1, peak=1.0)
lift("kb_seesaw", "Kettlebell seesaw press", stand(arms={"L": OH_TOP, "R": KB_RACK}), stand(arms={"R": OH_TOP, "L": KB_RACK}), t=1.0, eq=KB2, peak=1.0)
lift("kb_para_press", "Kettlebell para press", stand(arms={"R": dict(arm=10, abd=85, elbow=100)}), stand(arms={"R": OH_TOP}), t=1.0, eq=KB1, peak=1.0)
lift("kb_lunge_pass", "Lunge pass-through", split(depth=1, arms={"R": dict(arm=0)}), stand_ik(arms={"R": dict(arm=0)}), split(depth=1, arms={"L": dict(arm=0)}), stand_ik(arms={"L": dict(arm=0)}), t=0.8, eq=KB1, peak=0)
lift("tgu", "Turkish get-up", lying(arms={"R": dict(arm=90, elbow=3), "L": dict(abd=40)}, legs=one("R", thigh=45, knee=100)),
     pose(plant=False, tilt=-50, arms={"R": dict(arm=130, elbow=3), "L": dict(arm=-30, abd=40, elbow=80)}, legs={"R": {"thigh": 45, "knee": 100}, "L": {"thigh": 88}}, floor=(0.0, None)),
     pose(plant=False, tilt=-30, arms={"R": dict(arm=150, elbow=3), "L": dict(arm=-40, abd=30)}, legs={"R": {"thigh": 50, "knee": 100}, "L": {"thigh": 88}}, floor=(0.0, ["pelvis", "hands", "feet"])),
     pose(plant=False, arms={"R": OH_TOP}, legs={"R": {"thigh": 85, "knee": 90}, "L": {"thigh": -10, "knee": 95, "toe": 40}}, floor=(0.0, ["knees", "feet"])),
     stand_ik(arms={"R": OH_TOP}), t=1.0, eq=KB1, peak=3.0, cam=(70, 10))

# ---- strongman, carries
add("carry", "Farmer's walk", alt(walk0(arm=0), gait("L", 25, 15, -10, 20, 0, 0, elbow=0, tilt=2, toe_b=15), gait("R", 25, 15, -10, 20, 0, 0, elbow=0, tilt=2, toe_b=15), t=1.2),
    equipment=[in_hand("dumbbell", "L", rot_z=90), in_hand("dumbbell", "R", rot_z=90)], target=(0, 0, 0.95), camera=(60, 5))
add("carry_yoke", "Yoke walk", alt(walk0(**BACK_BAR), gait("L", 25, 25, -10, 25, 0, 0, tilt=8, toe_b=15, **{k: v for k, v in BACK_BAR.items() if k != "arm"}),
                                   gait("R", 25, 25, -10, 25, 0, 0, tilt=8, toe_b=15, **{k: v for k, v in BACK_BAR.items() if k != "arm"}), t=1.2),
    equipment=[BAR_ON_BACK], target=(0, 0, 1.0), camera=(60, 5))
add("carry_front", "Zercher / front carry (sandbag, keg)", alt(walk0(arm=40, hz=-40, elbow=110), gait("L", 25, 25, -10, 25, 40, 40, elbow=110, tilt=-4, toe_b=15, hz=-40), gait("R", 25, 25, -10, 25, 40, 40, elbow=110, tilt=-4, toe_b=15, hz=-40), t=1.2),
    equipment=[STONE2], target=(0, 0, 1.0), camera=(60, 5))
add("carry_overhead", "Overhead walk", alt(walk0(**OH_TOP), gait("L", 25, 15, -10, 20, 172, 172, elbow=4, tilt=0, toe_b=15), gait("R", 25, 15, -10, 20, 172, 172, elbow=4, tilt=0, toe_b=15), t=1.2),
    equipment=[BAR_HANDS], target=(0, 0, 1.1), camera=(60, 5))
add("atlas_stone", "Atlas stone load", seq(stand(thigh=105, knee=125, tilt=50, arm=60, hz=-40, elbow=80), stand(thigh=60, knee=70, tilt=20, arm=40, hz=-40, elbow=110), stand(toe=15, arm=60, hz=-40, elbow=110), t=0.8),
    equipment=[STONE2], target=(0, 0, 0.9), camera=(75, 8), peak=0.8)
add("tire_flip", "Tire flip", seq(stand_pin(thigh=100, knee=110, tilt=60, arm=("hang", 20), elbow=10), stand_pin(thigh=40, knee=40, tilt=40, arm=60, elbow=30), split(depth=0.3, arm=90, elbow=5, tilt=15), t=0.8),
    equipment=[{"model": "tire", "loc": (0, -0.85, 0)}], target=(0, -0.3, 0.8), camera=(75, 10), peak=0.8)
add("log_lift", "Log lift", seq(stand(**FLOOR_BAR), stand(arm=60, elbow=110, hz=-10), stand(**FRONT_RACK), stand(**JERK_DIP), stand(**OH_TOP), t=0.7), equipment=[BAR_HANDS], target=(0, 0, 1.1), camera=(65, 6), peak=2.8)
add("circus_bell", "Circus bell", seq(stand(arms={"R": dict(arm=0)}), stand(arms={"R": KB_RACK}), stand(thigh=25, knee=32, arms={"R": KB_RACK}), stand(arms={"R": OH_TOP}), t=0.7), equipment=DB1, target=(0, 0, 1.1), camera=(25, 6), peak=2.1)
add("conans_wheel", "Conan's wheel", alt(walk0(arm=40, hz=-40, elbow=110), gait("L", 25, 25, -10, 25, 40, 40, elbow=110, tilt=-4, toe_b=15, hz=-40), gait("R", 25, 25, -10, 25, 40, 40, elbow=110, tilt=-4, toe_b=15, hz=-40), t=1.4),
    equipment=[BAR_HANDS], target=(0, 0, 1.0), camera=(40, 8))
add("power_stairs", "Power stairs", seq(stand_pin(thigh=60, knee=70, tilt=30, arm="hang"), pose(plant=False, legs={"L": {"thigh": 85, "knee": 100}}, ik={"foot_L": STEP_TOP}, tilt=25, arm="hang"),
                                        pose(plant=False, hips_loc=(0, -0.38, 0.43), ik={"foot_L": STEP_TOP}, arm=0, legs={"R": {"thigh": 60, "knee": 90}}), t=0.8),
    equipment=[{"model": "box", "loc": (0, -0.15, 0)}, *DB_BOTH], target=(0, -0.2, 1.0), camera=(75, 5), peak=1.6)
add("rickshaw", "Rickshaw deadlift / carry", rep(stand(thigh=85, knee=95, tilt=40, arm="hang"), stand(arm=0)), equipment=[in_hand("short_bar", "L", rot_z=90), in_hand("short_bar", "R", rot_z=90)], target=(0, 0, 0.8), camera=(55, 8))
add("deadlift_side", "One-arm side deadlift", rep(stand(arms={"R": dict(arm=0)}), stand(thigh=85, knee=95, tilt=30, bend=-10, arms={"R": dict(arm="hang")})), equipment=[in_hand("barbell", "R", rot_z=90)], target=(0, 0, 0.8), camera=(20, 8))

# ---- stretches (held: the clip is a slow breath in the position, reached from a neutral start)
def hold(cid, title, start, held, t=4.0, **kw):
    """ease into the stretch, hold it with a small breath, ease out"""
    breath = {**held}
    keys = loop((0, start), (1.2, held), (t - 1.2, held), (t, start))
    return add(cid, title, keys, peak=1.2, **kw)


STAND0 = stand()
add_h = hold
add_h("st_hamstring_seated", "Seated hamstring stretch", floor_sit(arm=40, elbow=10), floor_sit(tilt=55, spine=10, arm=70, elbow=5), target=(0, -0.2, 0.4), camera=(80, 10))
add_h("st_hamstring_one", "Seated one-leg hamstring stretch", floor_sit(legs=one("L", thigh=60, knee=140, abd=30), arm=30), floor_sit(legs=one("L", thigh=60, knee=140, abd=30), tilt=50, spine=10, arm=70, elbow=5),
      target=(0, -0.2, 0.4), camera=(60, 15))
add_h("st_straddle", "The straddle", floor_sit(hip_abd=40, arm=40), floor_sit(hip_abd=42, tilt=50, spine=10, arm=80, elbow=5), target=(0, -0.2, 0.4), camera=(20, 25))
add_h("st_toe_touch", "Standing toe touch", STAND0, stand(tilt=110, thigh=0, knee=3, arm="hang"), target=(0, -0.1, 0.8), camera=(80, 5))
add_h("st_hamstring_standing", "Standing hamstring and calf stretch", stand_ik(), pose(plant=False, legs={"L": {"thigh": 25, "knee": 0, "toe": -30}, "R": {"thigh": 5, "knee": 25}}, tilt=55, arm="hang",
                                                                                         hips_loc=(0, 0.12, -0.17), ik={"foot_R": "rest", "foot_L": (0.11, -0.45, 0.13)}), target=(0, -0.2, 0.8), camera=(80, 5))
add_h("st_leg_up_hamstring", "Leg-up hamstring stretch", lying(arm=10), lying(legs=one("L", thigh=85, knee=3), arms={"L": dict(arm=80, elbow=20), "R": dict(arm=80, elbow=20)}), root=LIE, target=(0, -0.2, 0.4), camera=(80, 12))
add_h("st_9090_hamstring", "90/90 hamstring", lying(thigh=90, knee=90, arm=80, elbow=60), lying(legs=one("L", thigh=90, knee=10), thigh=90, knee=90, arm=80, elbow=60), root=LIE, target=(0, -0.2, 0.4), camera=(80, 12))
add_h("st_runner", "Runner's stretch", stand_ik(), pose(plant=False, legs={"L": {"thigh": 55, "knee": 30}, "R": {"thigh": -35, "knee": 0, "toe": 30}}, tilt=70, arm="hang", hips_loc=(0, 0.1, -0.25),
                                                       ik={"foot_L": (0.11, -0.35, 0.09)}), target=(0, -0.1, 0.6), camera=(80, 5))
add_h("st_calf_wall", "Calf stretch against the wall", stand_ik(arm=90, elbow=20), pose(plant=False, legs={"L": {"thigh": 40, "knee": 45}, "R": {"thigh": -25, "knee": 0}}, tilt=25, arm=100, elbow=25, hips_loc=(0, -0.05, -0.12),
                                                                                           ik={"foot_L": (0.11, -0.45, 0.09), "foot_R": (-0.11, 0.35, 0.09)}), target=(0, -0.2, 0.9), camera=(80, 5))
add_h("st_calf_soleus", "Soleus and Achilles stretch", stand_ik(arm=90, elbow=20), pose(plant=False, legs={"L": {"thigh": 40, "knee": 45}, "R": {"thigh": 10, "knee": 40}}, tilt=15, arm=100, elbow=25, hips_loc=(0, -0.1, -0.1),
                                                                                         ik={"foot_L": (0.11, -0.4, 0.09), "foot_R": (-0.11, 0.25, 0.09)}), target=(0, -0.1, 0.85), camera=(80, 5))
add_h("st_calf_seated", "Seated calf stretch", floor_sit(arm=40), floor_sit(tilt=40, arm=70, elbow=5, toe=-25), target=(0, -0.2, 0.4), camera=(80, 10))
add_h("st_quad_standing", "Standing quad stretch", stand(contacts=SL), stand(contacts=SL, legs=one("R", thigh=-15, knee=150), arms={"R": dict(arm=-40, elbow=20), "L": dict(abd=40)}), target=(0, 0, 0.95), camera=(80, 5))
add_h("st_quad_elevated", "Standing elevated quad stretch", stand(contacts=SL, arm=10), stand(contacts=SL, legs={"R": {"thigh": -50, "knee": 110}}, tilt=5, arm=10), equipment=[{"model": "bench", "loc": (0, 0.6, 0), "rot_z": 90}],
      target=(0, 0.2, 0.8), camera=(80, 5))
add_h("st_quad_lying", "Lying prone quad stretch", lying(arm=150, abd=30), lying(legs=one("R", knee=145), arms={"R": dict(arm=-30, elbow=20), "L": dict(arm=150, abd=30)}), root=FACE_DOWN, target=(0, 0, 0.25), camera=(80, 15))
add_h("st_quad_side", "Side-lying quad stretch", pose(plant=False, arms={"L": dict(arm=150, elbow=100)}, floor=(0.0, None)), pose(plant=False, legs=one("R", thigh=-15, knee=145), arms={"R": dict(arm=-30, elbow=20), "L": dict(arm=150, elbow=100)}, floor=(0.0, None)),
      root={"rot": [("Y", 90)], "loc": (0, 0, -0.75)}, target=(0, 0, 0.3), camera=(10, 25))
add_h("st_quad_all4", "All-fours quad stretch", all_fours(), all_fours(legs=one("R", thigh=-30, knee=140), arms={"R": dict(arm=-30, elbow=20)}), target=(0, -0.2, 0.45), camera=(80, 10))
add_h("st_hip_flexor", "Kneeling hip flexor stretch", pose(plant=False, legs={"L": {"thigh": 85, "knee": 90}, "R": {"thigh": 0, "knee": 90, "toe": -20}}, floor=(0.0, ["knees", "feet"]), arm=10),
      pose(plant=False, legs={"L": {"thigh": 75, "knee": 100}, "R": {"thigh": -25, "knee": 80, "toe": -20}}, tilt=-5, floor=(0.0, ["knees", "feet"]), arm=10), target=(0, -0.2, 0.6), camera=(80, 8))
add_h("st_hip_flexor_standing", "Standing hip flexor stretch", stand_ik(), split(depth=0.6, tilt=-6, arm=10), target=(0, -0.2, 0.8), camera=(80, 5))
add_h("st_looking_up", "Looking at the ceiling (quad and hip stretch)", kneeling(arm=10), kneeling(tilt=-30, thigh=-20, arm=-40, elbow=10, neck={"x": -40}), target=(0, 0, 0.6), camera=(80, 8))
add_h("st_locust", "One-half locust", lying(arm=170), lying(legs=one("R", thigh=-25, knee=30), arm=170, tilt=-10, floor=(0.0, ["pelvis", "thighs"])), root=FACE_DOWN, target=(0, 0, 0.25), camera=(80, 15))
add_h("st_groin_seated", "Seated groin stretch (butterfly)", floor_sit(thigh=60, knee=140, hip_abd=30, arm=40, elbow=60), floor_sit(thigh=60, knee=150, hip_abd=55, tilt=30, arm=50, elbow=60),
      target=(0, -0.1, 0.4), camera=(15, 20))
add_h("st_groin_lying", "Lying bent-leg groin stretch", lying(thigh=60, knee=120, arm=10, abd=20), lying(thigh=60, knee=130, hip_abd=55, arm=10, abd=20), root=LIE, target=(0, 0, 0.3), camera=(15, 40))
add_h("st_groin_side", "Side-lying groin stretch", pose(plant=False, arms={"L": dict(arm=150, elbow=100)}, floor=(0.0, None)), pose(plant=False, legs=one("R", abd=50, thigh=20), arms={"L": dict(arm=150, elbow=100)}, floor=(0.0, None)),
      root={"rot": [("Y", 90)], "loc": (0, 0, -0.75)}, target=(0, 0, 0.3), camera=(10, 25))
add_h("st_groin_wide", "Adductor / groin stretch", wide(0.42, hip_abd=22, arm=10), side_lunge(1, arm=90, elbow=10), target=(0, 0, 0.75), camera=(10, 10))
add_h("st_glute_lying", "Lying glute stretch", lying(thigh=50, knee=100), lying(legs={"L": {"thigh": 100, "knee": 100}, "R": {"thigh": 80, "knee": 110, "abd": 50}}, arm=70, elbow=60), root=LIE, target=(0, -0.1, 0.35), camera=(60, 20))
add_h("st_glute_seated", "Seated glute stretch", floor_sit(arm=-30, abd=20), floor_sit(legs={"R": {"thigh": 100, "knee": 120, "abd": -20}}, twist=-25, arm=-30, abd=20), target=(0, 0, 0.45), camera=(30, 15))
add_h("st_knee_chest", "Knee to chest", lying(arm=10), lying(legs=one("R", thigh=130, knee=130), arm=60, elbow=90), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add_h("st_hug_knees", "Hug knees to chest", lying(arm=10), lying(thigh=135, knee=135, arm=60, elbow=90, spine=10), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add_h("st_knee_across", "Knee across the body", lying(arm=0, abd=80), lying(legs=one("R", thigh=90, knee=90, abd=-40), twist=-30, arm=0, abd=80), root=LIE, target=(0, 0, 0.3), camera=(30, 35))
add_h("st_ankle_knee", "Ankle on the knee", lying(thigh=50, knee=100), lying(legs={"L": {"thigh": 80, "knee": 90}, "R": {"thigh": 60, "knee": 110, "abd": 50}}), root=LIE, target=(0, -0.1, 0.35), camera=(60, 20))
add_h("st_childs_pose", "Child's pose", kneeling(arm=10), kneeling(thigh=110, knee=150, tilt=115, arm=180, elbow=3, floor=(0.0, ["knees", "shins", "feet", "hands"])), target=(0, -0.2, 0.35), camera=(80, 10))
add_h("st_cat", "Cat stretch", all_fours(), all_fours(spine=-18, chest=-12, neck={"x": 20}), target=(0, -0.2, 0.45), camera=(80, 10))
add_h("st_cat_cow", "Cat-cow", all_fours(spine=-15, chest=-10), all_fours(spine=15, chest=10, neck={"x": -15}), target=(0, -0.2, 0.45), camera=(80, 10))
add_h("st_spinal_twist", "Seated spinal twist", floor_sit(arm=-20, abd=20), floor_sit(legs=one("R", thigh=110, knee=120, abd=-15), twist=-45, arms={"L": dict(arm=40, hz=-50, elbow=60), "R": dict(arm=-40, abd=10)}),
      target=(0, 0, 0.45), camera=(20, 15))
add_h("st_spinal_lying", "Lying spinal stretch", lying(thigh=90, knee=90, arm=0, abd=85), lying(thigh=80, knee=90, legs={"L": {"abd": -50}, "R": {"abd": 50}}, arm=0, abd=85), root=LIE, target=(0, 0, 0.3), camera=(15, 40))
add_h("st_lower_back_chair", "Seated lower back stretch", seated(arm=10), seated(tilt=75, spine=10, arm="hang"), equipment=[UPRIGHT], target=(0, -0.1, 0.7), camera=(80, 8))
add_h("st_pelvic_tilt", "Pelvic tilt", lying(thigh=50, knee=100, arm=10), lying(thigh=50, knee=100, arm=10, tilt=-8, spine=-4), root=LIE, target=(0, 0, 0.3), camera=(80, 12))
add_h("st_pelvic_standing", "Standing pelvic tilt", stand(thigh=10, knee=12), stand(thigh=20, knee=15, tilt=-8, spine=4), target=(0, 0, 1.0), camera=(80, 5))
add_h("st_upper_back", "Upper back stretch", STAND0, stand(arm=90, hz=-15, elbow=5, spine=10, chest=12, neck={"x": 20}), target=(0, 0, 1.2), camera=(60, 5))
add_h("st_middle_back", "Middle back stretch (twist)", stand(arm=40, abd=30, elbow=100), stand(twist=-45, arm=40, abd=30, elbow=100), target=(0, 0, 1.1), camera=(20, 8))
add_h("st_lat_overhead", "Overhead lat stretch", STAND0, stand(bend=-20, arms={"L": dict(arm=175, abd=-10, elbow=5), "R": dict(arm=160, abd=-20, elbow=60)}), target=(0, 0, 1.25), camera=(10, 5))
add_h("st_lat_wall", "One arm against the wall", STAND0, stand(tilt=30, arms={"R": dict(arm=150, elbow=5)}, twist=-15), target=(0, 0, 1.15), camera=(70, 5))
add_h("st_lat_side_lying", "Side-lying floor stretch", pose(plant=False, arms={"L": dict(arm=150, elbow=100)}, floor=(0.0, None)), pose(plant=False, arm=175, bend=12, floor=(0.0, None)),
      root={"rot": [("Y", 90)], "loc": (0, 0, -0.75)}, target=(0, 0, 0.3), camera=(10, 25))
add_h("st_lat_hang", "One-handed hang", pose(plant=False, contacts=[("hand_R", 0.5, (None, -0.03, 2.255))], arms={"R": dict(arm=175, elbow=4), "L": dict(abd=10)}, knee=20), pose(plant=False, contacts=[("hand_R", 0.5, (None, -0.03, 2.255))], arms={"R": dict(arm=178, elbow=2), "L": dict(abd=20)}, knee=20), equipment=[PULLUP_BAR], target=(0, 0, 1.5), camera=(30, 5))
add_h("st_lat_chair", "Seated lat stretch", seated(arm=10), seated(tilt=70, arm=175, elbow=3), equipment=[UPRIGHT], target=(0, -0.1, 0.7), camera=(80, 8))
add_h("st_chest", "Chest and front of shoulder stretch", STAND0, stand(arm=-20, abd=40, elbow=5, chest=-6, shrug=-4), target=(0, 0, 1.15), camera=(120, 5))
add_h("st_chest_behind_head", "Behind-head chest stretch", stand(**HANDS_HEAD), stand(arm=150, abd=75, elbow=145, chest=-8), target=(0, 0, 1.25), camera=(60, 5))
add_h("st_chest_dynamic", "Dynamic chest stretch", stand(arm=90, hz=-10), stand(arm=90, hz=95, chest=-5), target=(0, 0, 1.2), camera=(20, 10), t=2.4)
add_h("st_chest_ball", "Chest stretch on a stability ball", kneeling(arm=90), kneeling(tilt=80, thigh=50, arms={"R": dict(arm=90, hz=60)}, arm=("hang", 0), floor=(0.0, ["knees", "shins", "feet"])),
      equipment=[{"model": "exercise_ball", "loc": (-0.55, -0.4, 0)}], target=(0, -0.2, 0.5), camera=(30, 20))
add_h("st_elbows_back", "Elbows back", stand(**HANDS_HEAD), stand(arm=-20, abd=35, elbow=100, chest=-6), target=(0, 0, 1.15), camera=(120, 5))
add_h("st_shoulder_cross", "Shoulder stretch (cross-body)", STAND0, stand(arms={"R": dict(arm=90, hz=-70, elbow=5), "L": dict(arm=60, hz=-40, elbow=100)}), target=(0, 0, 1.2), camera=(20, 5))
add_h("st_shoulder_front", "Seated front deltoid stretch", floor_sit(arm=-40, abd=20, elbow=5), floor_sit(arm=-60, abd=15, elbow=5, chest=-8), target=(0, 0, 0.5), camera=(80, 10))
add_h("st_shoulder_round", "Round-the-world shoulder stretch", stand(arm=-20, abd=-5, elbow=3), stand(arm=170, abd=40, elbow=3), target=(0, 0, 1.2), camera=(60, 5), t=3.0)
add_h("st_shoulder_raise", "Shoulder raise", STAND0, stand(shrug=15), target=(0, 0, 1.3), camera=(30, 5), t=2.0)
add_h("st_upward", "Upward stretch", STAND0, stand(arm=178, elbow=3, toe=25, chest=-4), target=(0, 0, 1.3), camera=(35, 5))
add_h("st_wrist_pull", "Side wrist pull", STAND0, stand(bend=18, arms={"L": dict(arm=175, abd=-15, elbow=10), "R": dict(arm=160, abd=-30, elbow=70)}), target=(0, 0, 1.25), camera=(10, 5))
add_h("st_chair_upper", "Chair upper-body stretch", seated(arm=-30, abd=20), seated(arm=-50, abd=20, elbow=3, chest=-8), equipment=[UPRIGHT], target=(0, 0, 0.9), camera=(120, 8))
add_h("st_forearm_kneeling", "Kneeling forearm stretch", all_fours(), all_fours(wrist=110, tilt=60), target=(0, -0.2, 0.45), camera=(80, 10))
add_h("st_biceps_seated", "Seated biceps stretch", floor_sit(arm=-40, abd=20, elbow=3), floor_sit(arm=-55, abd=20, elbow=3, wrist=-40, tilt=-15), target=(0, 0, 0.5), camera=(120, 10))
add_h("st_neck_side", "Side neck stretch", STAND0, stand(neck={"y": -35}), target=(0, 0, 1.4), camera=(10, 5))
add_h("st_chin_chest", "Chin to chest stretch", STAND0, stand(neck={"x": 40}, **HANDS_HEAD), target=(0, 0, 1.4), camera=(70, 5))
add_h("st_hug_ball", "Hug a ball", kneeling(arm=60), kneeling(thigh=60, knee=120, tilt=80, spine=15, arm=60, hz=-30, elbow=60, floor=(0.0, ["knees", "shins", "feet"])),
      equipment=[{"model": "exercise_ball", "loc": (0, -0.55, 0)}], target=(0, -0.3, 0.45), camera=(80, 10))
add_h("st_pyramid", "Pyramid (ball)", pose(plant=False, tilt=70, thigh=0, arm=("hang", 0), floor=(0.0, ["feet"])), pose(plant=False, tilt=90, thigh=0, arm=("hang", 40), floor=(0.0, ["feet"])),
      equipment=[{"model": "exercise_ball", "loc": (0, -0.55, 0)}], target=(0, -0.3, 0.6), camera=(80, 10))
add_h("st_iron_cross", "Iron crosses (lying leg cross)", lying(arm=0, abd=85), lying(legs=one("R", thigh=80, abd=-60), twist=-30, arm=0, abd=85), root=LIE, target=(0, 0, 0.3), camera=(20, 40))
add_h("st_upper_back_leg", "Upper back-leg grab", floor_sit(thigh=80, knee=40, arm=40), floor_sit(thigh=80, knee=40, tilt=50, spine=20, arm=60, elbow=30), target=(0, -0.1, 0.4), camera=(80, 10))
add_h("st_chair_leg", "Leg extended on a chair", stand_ik(), pose(plant=False, legs={"L": {"thigh": 85, "knee": 0}}, ik={"foot_R": "rest", "foot_L": (0.11, -0.75, 0.55)}, tilt=40, arm=60),
      equipment=[{"model": "box", "loc": (0, -0.55, 0)}], target=(0, -0.3, 0.8), camera=(80, 5))
add_h("st_it_band", "IT band and glute stretch", stand(contacts=SL), stand(contacts=SL, legs={"R": {"abd": -15, "thigh": -5}}, bend=15, arms={"L": dict(arm=175, abd=-10)}), target=(0, 0, 1.0), camera=(10, 5))
add_h("st_lying_crossover", "Lying crossover", lying(arm=0, abd=85), lying(legs=one("R", thigh=60, knee=60, abd=-50), twist=-35, arm=0, abd=85), root=LIE, target=(0, 0, 0.3), camera=(20, 40))
add_h("st_peroneals", "Peroneals stretch", floor_sit(arm=40), floor_sit(tilt=30, legs=one("R", toe=-20), arm=70, elbow=10), target=(0, -0.2, 0.4), camera=(60, 15))
add_h("st_world_greatest", "World's greatest stretch", split(depth=0.8, arm=10), split(depth=0.9, tilt=40, twist=40, arms={"R": dict(arm="hang"), "L": dict(arm=170, abd=40)}), target=(0, -0.2, 0.7), camera=(40, 15))
add_h("st_reverse_lunge_twist", "Reverse lunge with torso rotation", stand_ik(arm=90, hz=-10), rear(1, arm=90, hz=-10, twist=40), target=(0, 0.2, 0.8), camera=(40, 10), t=3.0)
add_h("st_sit_squat", "Sit squat (deep squat hold)", STAND0, stand(thigh=120, knee=150, tilt=40, arm=60, elbow=60), target=(0, 0, 0.6), camera=(60, 8))

# ---- dynamic mobility circles
add("circles_hip", "Standing hip circles", seq(stand(contacts=SL, arm=50, abd=30, elbow=90), stand(contacts=SL, legs=one("R", thigh=60, knee=90), arm=50, abd=30, elbow=90),
                                               stand(contacts=SL, legs=one("R", thigh=40, knee=90, abd=45), arm=50, abd=30, elbow=90), stand(contacts=SL, legs=one("R", thigh=-10, knee=90, abd=30), arm=50, abd=30, elbow=90), t=0.7),
    target=(0, 0, 0.9), camera=(30, 10), peak=0.7)
add("circles_hip_prone", "Hip circles (prone)", seq(all_fours(), all_fours(legs=one("R", thigh=60)), all_fours(legs=one("R", thigh=30, abd=45)), all_fours(legs=one("R", thigh=-20, abd=20)), t=0.7),
    target=(0, -0.2, 0.45), camera=(30, 15), peak=0.7)
add("circles_ankle", "Ankle circles", seq(seated(feet={}, legs=one("R", thigh=90, knee=20, toe=20)), seated(feet={}, legs=one("R", thigh=90, knee=20, toe=-20)), t=0.6), equipment=[SEAT_BENCH], target=(0, -0.2, 0.6), camera=(70, 10), peak=0.6)
add("circles_knee", "Knee circles", seq(stand_pin(thigh=20, knee=40, tilt=40, arm=("hang", 0)), stand_pin(thigh=20, knee=40, tilt=40, arm=("hang", 0), legs=both(abd=10)), stand_pin(thigh=10, knee=20, tilt=40, arm=("hang", 0)),
                                        stand_pin(thigh=20, knee=40, tilt=40, arm=("hang", 0), legs=both(abd=-6)), t=0.6), target=(0, 0, 0.8), camera=(30, 10), peak=0.6)
add("circles_wrist", "Wrist circles", seq(stand(arm=90, elbow=40, wrist=40), stand(arm=90, elbow=40, wrist=-40), t=0.6), target=(0, -0.2, 1.2), camera=(60, 5), peak=0.6)
add("leg_swing_front", "Front leg raises (swings)", rep(stand(contacts=SL, legs=one("R", thigh=-20), abd=60), stand(contacts=SL, legs=one("R", thigh=80), abd=60), t=1.4), target=(0, 0, 0.95), camera=(80, 5))
add("leg_swing_rear", "Rear leg raises", rep(all_fours(), all_fours(legs=one("R", thigh=-60, knee=10))), target=(0, -0.2, 0.5), camera=(80, 10))
add("leg_raise_side", "Side-lying leg raise", rep(pose(plant=False, arms={"L": dict(arm=150, elbow=100)}, floor=(0.0, None)), pose(plant=False, legs=one("R", abd=40), arms={"L": dict(arm=150, elbow=100)}, floor=(0.0, None)), t=2.2),
    root={"rot": [("Y", 90)], "loc": (0, 0, -0.75)}, target=(0, 0, 0.3), camera=(10, 25))
add("leg_lift_standing", "Standing leg lift (kickback)", rep(stand(contacts=SL, arm=60, elbow=30), stand(contacts=SL, tilt=15, legs=one("R", thigh=-40, knee=5), arm=60, elbow=30), t=2.0), target=(0, 0, 0.95), camera=(80, 5))
add("glute_kickback", "Glute kickback (all fours)", rep(all_fours(), all_fours(legs=one("R", thigh=-45, knee=40))), target=(0, -0.2, 0.5), camera=(80, 10))
add("kickback_cable", "One-legged cable kickback", rep(stand(contacts=SL, tilt=20, arm=80, elbow=20), stand(contacts=SL, tilt=20, legs=one("R", thigh=-45, knee=5), arm=80, elbow=20), t=2.0),
    equipment=[{"model": "cable", "loc": (0, -0.62, 0.15), "cable_to": "foot_R"}, cable_stack(-0.75)], target=(0, 0, 0.9), camera=(80, 5))
add("hip_extension_band", "Hip extension with band", rep(all_fours(), all_fours(legs=one("R", thigh=-45, knee=10))), equipment=[{"model": "band", "loc": (-0.1, -0.5, 0.05), "cable_to": "hand_L"}], target=(0, -0.2, 0.5), camera=(80, 10))
add("hip_adduction_cable", "Cable hip adduction", rep(stand(contacts=SL, legs=one("R", abd=30), arm=0, abd=40), stand(contacts=SL, legs=one("R", abd=-15), arm=0, abd=40), t=2.0),
    equipment=[cable_stack(-0.2) | {"loc": (-0.85, 0.0, 0), "rot_z": -90}], target=(0, 0, 0.9), camera=(10, 5))
add("hip_flexion_band", "Hip flexion with band", rep(stand(contacts=SL, arm=0, abd=30), stand(contacts=SL, legs=one("R", thigh=60, knee=60), arm=0, abd=30), t=2.0), target=(0, 0, 0.9), camera=(80, 5))
add("monster_walk", "Monster walk (band)", alt(wide(0.2, thigh=40, knee=45, tilt=20, arm=40, elbow=60), pose(plant=False, thigh=40, knee=45, tilt=20, hip_abd=18, arm=40, elbow=60, hips_loc=(0.08, 0, -0.08), ik={"foot_L": (0.42, 0.02, 0.09), "foot_R": (-0.2, 0.02, 0.09)}),
                                                pose(plant=False, thigh=40, knee=45, tilt=20, hip_abd=8, arm=40, elbow=60, hips_loc=(0.2, 0, -0.08), ik={"foot_L": (0.42, 0.02, 0.09), "foot_R": (0.1, 0.02, 0.09)}), t=1.6),
    target=(0, 0, 0.85), camera=(10, 8))
add("balance_board", "Balance board", alt(stand(arm=10, abd=40), stand(arm=10, abd=40, bend=4, thigh=10, knee=12), stand(arm=10, abd=40, bend=-4, thigh=10, knee=12), t=2.4), equipment=[{"model": "step"}], target=(0, 0, 0.95), camera=(20, 5))

# ---- self-myofascial release (foam roller): slow rolls along the muscle
ROLL = {"model": "foam_roller"}


def roll(cid, title, a, b, root=None, **kw):
    return add(cid, title, loop((0, a), (1.6, b), (3.2, a)), equipment=[ROLL], root=root, **kw)


ROLL_H = 0.15
roll("smr_quads", "Quadriceps roll", pose(plant=False, arm=90, elbow=90, hips_loc=(0, -0.25, 0), floor=(ROLL_H, ["thighs"])), pose(plant=False, arm=90, elbow=90, hips_loc=(0, 0.1, 0), floor=(ROLL_H, ["knees"])),
     root=FACE_DOWN, target=(0, 0, 0.3), camera=(80, 12))
roll("smr_hamstrings", "Hamstring roll", floor_sit(tilt=-30, arm=-30, elbow=5, hips_loc=(0, 0.25, 0), floor=(ROLL_H, ["thighs"])), floor_sit(tilt=-30, arm=-30, elbow=5, hips_loc=(0, -0.05, 0), floor=(ROLL_H, ["knees"])),
     target=(0, 0, 0.35), camera=(80, 12))
roll("smr_calves", "Calf roll", floor_sit(tilt=-30, arm=-30, elbow=5, hips_loc=(0, 0.55, 0), floor=(ROLL_H, ["shins"])), floor_sit(tilt=-30, arm=-30, elbow=5, hips_loc=(0, 0.35, 0), floor=(ROLL_H, ["shins"])),
     target=(0, 0.2, 0.3), camera=(80, 12))
roll("smr_glutes", "Glute / piriformis roll", floor_sit(thigh=60, knee=90, tilt=-35, legs=one("R", thigh=80, knee=100, abd=40), arm=-30, elbow=5, hips_loc=(0, 0.05, 0), floor=(ROLL_H, ["pelvis"])),
     floor_sit(thigh=60, knee=90, tilt=-35, legs=one("R", thigh=80, knee=100, abd=40), arm=-30, elbow=5, hips_loc=(0, -0.08, 0), floor=(ROLL_H, ["pelvis"])), target=(0, 0, 0.4), camera=(60, 12))
roll("smr_back", "Upper back roll", lying(thigh=50, knee=100, **CROSS_CHEST, hips_loc=(0, -0.1, 0), floor=(ROLL_H, ["back"])), lying(thigh=50, knee=100, **CROSS_CHEST, hips_loc=(0, -0.3, 0), floor=(ROLL_H, ["back"])),
     root=LIE, target=(0, 0, 0.35), camera=(80, 12))
roll("smr_lower_back", "Lower back roll", lying(thigh=50, knee=100, **CROSS_CHEST, hips_loc=(0, -0.0, 0), floor=(ROLL_H, ["back", "pelvis"])), lying(thigh=50, knee=100, **CROSS_CHEST, hips_loc=(0, -0.12, 0), floor=(ROLL_H, ["back", "pelvis"])),
     root=LIE, target=(0, 0, 0.35), camera=(80, 12))
roll("smr_side", "IT band / lat roll", pose(plant=False, arms={"L": dict(arm=90, elbow=90)}, hips_loc=(0, 0, 0.0), floor=(ROLL_H, ["thighs"])), pose(plant=False, arms={"L": dict(arm=90, elbow=90)}, hips_loc=(0, 0.25, 0), floor=(ROLL_H, ["thighs"])),
     root={"rot": [("Y", 90)], "loc": (0, 0, -0.7)}, target=(0, 0, 0.3), camera=(10, 25))
roll("smr_lats", "Latissimus dorsi roll", pose(plant=False, arms={"L": dict(arm=175, elbow=10)}, hips_loc=(0, 0.0, 0), floor=(ROLL_H, ["back"])), pose(plant=False, arms={"L": dict(arm=175, elbow=10)}, hips_loc=(0, -0.2, 0), floor=(ROLL_H, ["back"])),
     root={"rot": [("Y", 90)], "loc": (0, 0, -0.7)}, target=(0, 0, 0.3), camera=(10, 25))
roll("smr_adductor", "Adductor roll", pose(plant=False, legs=one("L", thigh=70, knee=90, abd=45), arm=90, elbow=90, floor=(ROLL_H, ["thighs"])), pose(plant=False, legs=one("L", thigh=70, knee=90, abd=45), arm=90, elbow=90, hips_loc=(-0.12, 0, 0), floor=(ROLL_H, ["thighs"])),
     root=FACE_DOWN, target=(0, 0, 0.3), camera=(20, 25))
roll("smr_arm", "Arm roll (brachialis / forearm)", kneeling(arms={"R": dict(arm=90, elbow=5)}, tilt=60, thigh=50, floor=(0.0, ["knees", "shins", "feet"])), kneeling(arms={"R": dict(arm=80, elbow=5)}, tilt=65, thigh=55, floor=(0.0, ["knees", "shins", "feet"])),
     target=(0, -0.2, 0.4), camera=(30, 20))
roll("smr_foot", "Foot roll", seated(feet={"foot_L": (0.17, -0.46, 0.09), "foot_R": (-0.17, -0.40, 0.17)}), seated(feet={"foot_L": (0.17, -0.46, 0.09), "foot_R": (-0.17, -0.55, 0.17)}),
     target=(0, -0.2, 0.6), camera=(60, 10))
roll("smr_neck", "Neck roll", lying(thigh=50, knee=100, arm=10, abd=20, floor=(ROLL_H, ["head"])), lying(thigh=50, knee=100, arm=10, abd=20, neck={"y": 20}, floor=(ROLL_H, ["head"])),
     root=LIE, target=(0, 0.3, 0.3), camera=(60, 20))

# ---- neck
add("neck_iso_front", "Isometric neck (front and back)", rep(stand(**HANDS_HEAD), stand(**HANDS_HEAD, neck={"x": 10}), t=3.0), target=(0, 0, 1.4), camera=(70, 5))
add("neck_iso_side", "Isometric neck (sides)", rep(stand(arms={"R": dict(arm=150, abd=40, elbow=150)}), stand(arms={"R": dict(arm=150, abd=40, elbow=150)}, neck={"y": -10}), t=3.0), target=(0, 0, 1.4), camera=(10, 5))
add("neck_plate_prone", "Lying face-down plate neck resistance", rep(pose(plant=False, arm=-10, abd=20, neck={"x": 30}, floor=(SEAT_H, ["back", "pelvis"])), pose(plant=False, arm=-10, abd=20, neck={"x": -25}, floor=(SEAT_H, ["back", "pelvis"]))),
    root={"rot": PRONE, "loc": (0, 0, -0.4)}, equipment=[{"model": "bench", "loc": (0, 0.42, 0)}], target=(0, -0.3, 0.6), camera=(80, 10))
add("neck_plate_supine", "Lying face-up plate neck resistance", rep(on_bench(neck={"x": -25}, arm=-10, abd=20), on_bench(neck={"x": 30}, arm=-10, abd=20)), root={"rot": SUPINE, "loc": (0, -0.2, -0.38)},
    equipment=[bench(0.25)], target=(0, 0.4, 0.6), camera=(80, 10))
add("neck_harness", "Seated head harness neck resistance", rep(seated(tilt=20, neck={"x": 35}, arm=40, elbow=60), seated(tilt=20, neck={"x": -15}, arm=40, elbow=60)), equipment=[SEAT_BENCH], target=(0, 0, 1.1), camera=(80, 8))


# ================================================================== mapping: catalogue → clip
# Rules are tried in order; the first whose pattern matches the exercise name (lower case) and
# whose equipment set (if given) contains the exercise's equipment wins. EXACT names exceptions.
B, D, K, C, M, BW, O, BD, EZB = "barbell", "dumbbell", "kettlebells", "cable", "machine", "body only", "other", "bands", "e-z curl bar"

EXACT: dict[str, str] = {
    # the hand-made clips (each checked against its exercise's written technique)
    "Barbell_Squat": "squat",
    "Bodyweight_Squat": "air_squat",
    "Romanian_Deadlift": "rdl",
    "Barbell_Deadlift": "deadlift",
    "Barbell_Bench_Press_-_Medium_Grip": "bench_press",
    "Standing_Military_Press": "overhead_press",
    "Standing_Dumbbell_Press": "db_shoulder_press",
    "Bent_Over_Barbell_Row": "barbell_row",
    "Pullups": "pullup",
    "Barbell_Curl": "barbell_curl",
    "Dumbbell_Bicep_Curl": "db_curl",
    "Triceps_Pushdown": "pushdown",
    "Dumbbell_Lunges": "lunge",
    "Pushups": "pushup",
    "Plank": "plank",
    "Standing_Dumbbell_Calf_Raise": "calf_raise",
    "Side_Lateral_Raise": "lateral_raise",
}

RULES: list[tuple[str, object, str]] = [
    # ---- stretches & mobility first (names are specific)
    (r"-smr|smr$", None, "smr"),
    (r"^90/90 hamstring", None, "st_9090_hamstring"),
    (r"leg-up hamstring|^lying hamstring", None, "st_leg_up_hamstring"),
    (r"hamstring stretch|seated hamstring$|seated floor hamstring|^hamstring stretch", None, "st_hamstring_seated"),
    (r"seated hamstring and calf", None, "st_hamstring_one"),
    (r"standing hamstring and calf|standing gastrocnemius", None, "st_hamstring_standing"),
    (r"leg-up hamstring", None, "st_leg_up_hamstring"),
    (r"the straddle|intermediate groin", None, "st_straddle"),
    (r"standing toe touches", None, "st_toe_touch"),
    (r"runner's stretch", None, "st_runner"),
    (r"calf stretch (elbows|hands) against wall", None, "st_calf_wall"),
    (r"soleus and achilles|posterior tibialis", None, "st_calf_soleus"),
    (r"seated calf stretch", None, "st_calf_seated"),
    (r"peroneals stretch", None, "st_peroneals"),
    (r"^quad stretch", None, "st_quad_standing"),
    (r"standing elevated quad", None, "st_quad_elevated"),
    (r"lying prone quadriceps|on-your-back quad", None, "st_quad_lying"),
    (r"on your side quad", None, "st_quad_side"),
    (r"all fours quad", None, "st_quad_all4"),
    (r"kneeling hip flexor|intermediate hip flexor", None, "st_hip_flexor"),
    (r"standing hip flexors", None, "st_hip_flexor_standing"),
    (r"looking at ceiling", None, "st_looking_up"),
    (r"one half locust", None, "st_locust"),
    (r"groin and back stretch", None, "st_groin_seated"),
    (r"lying bent leg groin", None, "st_groin_lying"),
    (r"side lying groin", None, "st_groin_side"),
    (r"^adductor/groin", None, "st_groin_wide"),
    (r"^lying glute", None, "st_glute_lying"),
    (r"^seated glute", None, "st_glute_seated"),
    (r"one knee to chest", None, "st_knee_chest"),
    (r"hug knees to chest", None, "st_hug_knees"),
    (r"knee across the body", None, "st_knee_across"),
    (r"ankle on the knee", None, "st_ankle_knee"),
    (r"child's pose", None, "st_childs_pose"),
    (r"^cat stretch", None, "st_cat"),
    (r"seated spinal twist", None, "st_spinal_twist"),
    (r"spinal stretch", None, "st_spinal_lying"),
    (r"chair lower back", None, "st_lower_back_chair"),
    (r"pelvic tilt into bridge", None, "glute_bridge"),
    (r"standing pelvic tilt", None, "st_pelvic_standing"),
    (r"upper back stretch", None, "st_upper_back"),
    (r"middle back stretch", None, "st_middle_back"),
    (r"^overhead lat", None, "st_lat_overhead"),
    (r"one arm against wall", None, "st_lat_wall"),
    (r"side-lying floor stretch", None, "st_lat_side_lying"),
    (r"one handed hang", None, "st_lat_hang"),
    (r"dynamic back stretch", None, "st_middle_back"),
    (r"chest and front of shoulder", None, "st_chest"),
    (r"behind head chest", None, "st_chest_behind_head"),
    (r"dynamic chest stretch", None, "st_chest_dynamic"),
    (r"chest stretch on stability ball", None, "st_chest_ball"),
    (r"^elbows back", None, "st_elbows_back"),
    (r"^shoulder stretch", None, "st_shoulder_cross"),
    (r"seated front deltoid", None, "st_shoulder_front"),
    (r"round the world shoulder", None, "st_shoulder_round"),
    (r"^shoulder raise", None, "st_shoulder_raise"),
    (r"^upward stretch", None, "st_upward"),
    (r"side wrist pull", None, "st_wrist_pull"),
    (r"chair upper body", None, "st_chair_upper"),
    (r"kneeling forearm stretch", None, "st_forearm_kneeling"),
    (r"^seated biceps", None, "st_biceps_seated"),
    (r"standing biceps stretch", None, "curl_biceps_stretch"),
    (r"side neck stretch", None, "st_neck_side"),
    (r"chin to chest", None, "st_chin_chest"),
    (r"hug a ball", None, "st_hug_ball"),
    (r"^pyramid", None, "st_pyramid"),
    (r"iron crosses \(stretch\)", None, "st_iron_cross"),
    (r"upper back-leg grab", None, "st_upper_back_leg"),
    (r"chair leg extended", None, "st_chair_leg"),
    (r"it band and glute", None, "st_it_band"),
    (r"lying crossover", None, "st_lying_crossover"),
    (r"world's greatest", None, "st_world_greatest"),
    (r"reverse lunge with torso rotation", None, "st_reverse_lunge_twist"),
    (r"^sit squats", None, "st_sit_squat"),
    (r"^overhead triceps$|^triceps stretch", None, "tri_stretch"),
    (r"tricep side stretch", None, "tri_side_stretch"),
    (r"standing lateral stretch", None, "side_bend_stretch"),
    (r"^seated overhead stretch", None, "side_bend_seated"),
    (r"^overhead stretch", None, "side_bend_overhead"),
    (r"stomach vacuum", None, "vacuum"),
    (r"^inchworm", None, "inchworm"),
    (r"^groiners", None, "groiners"),
    (r"arm circles", None, "arm_circles"),
    (r"shoulder circles", None, "shoulder_circles"),
    (r"elbow circles", None, "elbow_circles"),
    (r"standing hip circles", None, "circles_hip"),
    (r"hip circles \(prone\)", None, "circles_hip_prone"),
    (r"ankle circles", None, "circles_ankle"),
    (r"knee circles", None, "circles_knee"),
    (r"wrist circles", None, "circles_wrist"),
    (r"front leg raises", None, "leg_swing_front"),
    (r"rear leg raises", None, "leg_swing_rear"),
    (r"^side leg raises", None, "leg_raise_side"),
    (r"^windmills", None, "windmill"),
    (r"^torso rotation", None, "torso_rotation"),
    (r"^toe touchers", None, "toe_touchers"),
    (r"^scissor kick", None, "scissor_kick"),
    (r"lower back curl", None, "lower_back_curl"),
    (r"^superman", None, "superman"),
    (r"balance board", None, "balance_board"),
    # ---- neck
    (r"isometric neck exercise - front", None, "neck_iso_front"),
    (r"isometric neck exercise - sides", None, "neck_iso_side"),
    (r"lying face down plate neck", None, "neck_plate_prone"),
    (r"lying face up plate neck", None, "neck_plate_supine"),
    (r"head harness", None, "neck_harness"),
    # ---- cardio / conditioning
    (r"^running, treadmill|^jogging, treadmill", None, "run_treadmill"),
    (r"^walking, treadmill", None, "walk_treadmill"),
    (r"^running, outdoor|trail running|^jogging", None, "run"),
    (r"^walking, outdoor", None, "walk"),
    (r"^hiking|^rucking", None, "hike"),
    (r"sprints|shuttle run|^hill sprint|assault runner|lunge sprint|single-cone sprint|side hop-sprint", None, "sprint"),
    (r"prowler", None, "prowler"),
    (r"aqua jogging", None, "aqua_jog"),
    (r"recumbent bike", None, "bike_recumbent"),
    (r"^bicycling|fan bike", None, "bike"),
    (r"rowing, stationary|rowing, on water", None, "rower"),
    (r"elliptical", None, "elliptical"),
    (r"stairmaster|step mill", None, "step_mill"),
    (r"swimming, freestyle", None, "swim_free"),
    (r"swimming, backstroke", None, "swim_back"),
    (r"swimming, breaststroke", None, "swim_breast"),
    (r"swimming, butterfly", None, "swim_fly"),
    (r"kickboard", None, "swim_kick"),
    (r"^skating", None, "skater"),
    (r"shadow boxing", None, "shadow_boxing"),
    (r"battling ropes", None, "battle_ropes"),
    (r"sledgehammer", None, "sledgehammer"),
    (r"jumping jacks", None, "jumping_jacks"),
    (r"^star jump", None, "star_jump"),
    (r"knee tuck jump|rocket jump", None, "tuck_jump"),
    (r"rope jumping", None, "jump_rope"),
    (r"fast skipping|^box skip", None, "skip"),
    (r"high knees", None, "high_knees"),
    (r"double leg butt kick", None, "butt_kick_double"),
    (r"butt kicks|single leg butt kick", None, "butt_kicks"),
    (r"^burpees", None, "burpee"),
    (r"mountain climbers", None, "mountain_climbers"),
    (r"spider crawl", None, "spider_crawl"),
    (r"bear crawl", None, "bear_crawl"),
    (r"depth jump|drop push", None, "depth_jump"),
    (r"box jump|bench jump|dumbbell seated box jump|quick leap", None, "box_jump"),
    (r"long jump|standing long|^frog hops", None, "broad_jump"),
    (r"lateral box jump|lateral cone hops|side to side box shuffle|single-leg lateral hop", None, "lateral_hop"),
    (r"lateral bound|alternate leg diagonal bound|carioca", None, "lateral_bound"),
    (r"split jump|scissors jump|alternating split squat jumps|stride jump", None, "split_jump"),
    (r"hurdle hops|cone hops", None, "hurdle_hop"),
    (r"single-leg hop|single leg push-off", None, "single_leg_hop"),
    (r"bench sprint", None, "bench_sprint"),
    (r"wall drill", None, "drill_wall"),
    (r"3-part start", None, "drill_start"),
    (r"kneeling arm drill", None, "kneeling_arm_drill"),
    (r"moving claw", None, "claw_drill"),
    (r"freehand jump squat|weighted jump squat|kneeling jump squat", None, "jump_squat"),
    (r"sled push", None, "sled_push"),
    (r"sled drag|backward drag", None, "sled_drag"),
    (r"sled overhead backward", None, "sled_backward"),
    (r"sled row", None, "sled_row"),
    (r"sled reverse flye", None, "sled_reverse_fly"),
    (r"forward drag with press", None, "sled_press"),
    (r"sled overhead triceps", None, "sled_overhead_ext"),
    # ---- strongman
    (r"farmer's walk|rickshaw carry", None, "carry"),
    (r"yoke walk", None, "carry_yoke"),
    (r"atlas stone|keg load|sandbag load", None, "atlas_stone"),
    (r"tire flip", None, "tire_flip"),
    (r"log lift", None, "log_lift"),
    (r"circus bell", None, "circus_bell"),
    (r"conan's wheel", None, "conans_wheel"),
    (r"power stairs", None, "power_stairs"),
    (r"rickshaw deadlift", None, "rickshaw"),
    (r"car deadlift|axle deadlift", None, "deadlift"),
    (r"one-arm side deadlift", None, "deadlift_side"),
    # ---- olympic
    (r"clean and jerk", {K}, "kb_clean_jerk"),
    (r"clean and jerk", None, "clean_jerk"),
    (r"clean and press", None, "clean_press"),
    (r"^power clean from blocks|^clean from blocks", None, "hang_power_clean"),
    (r"power clean|smith machine hang power clean", None, "power_clean"),
    (r"hang clean - below", None, "hang_clean_low"),
    (r"alternating hang clean|double kettlebell alternating hang clean", None, "kb_hang_clean_alt"),
    (r"kettlebell .*clean|bottoms-up clean|open palm kettlebell clean|kettlebell dead clean|kettlebell hang clean", {K}, "kb_clean"),
    (r"two-arm kettlebell clean", None, "kb_clean_two"),
    (r"dumbbell clean", None, "db_clean"),
    (r"^hang clean", None, "hang_clean"),
    (r"clean pull", None, "clean_pull"),
    (r"clean deadlift", None, "clean_deadlift"),
    (r"clean shrug", None, "clean_shrug"),
    (r"split clean", None, "split_clean"),
    (r"^clean$", None, "clean"),
    (r"power snatch", None, "power_snatch"),
    (r"hang snatch", None, "hang_snatch"),
    (r"muscle snatch", None, "muscle_snatch"),
    (r"snatch pull", None, "snatch_pull"),
    (r"snatch deadlift", None, "snatch_deadlift"),
    (r"snatch shrug", None, "snatch_shrug"),
    (r"snatch balance", None, "snatch_balance"),
    (r"split snatch", {K}, "kb_split_snatch"),
    (r"split snatch", None, "split_snatch"),
    (r"double kettlebell snatch", None, "kb_snatch_two"),
    (r"kettlebell snatch", None, "kb_snatch"),
    (r"snatch from blocks", None, "power_snatch"),
    (r"^snatch$", None, "snatch"),
    (r"vertical swing", None, "db_snatch"),
    (r"split jerk", {K}, "kb_split_jerk"),
    (r"split jerk", None, "jerk_split"),
    (r"power jerk", None, "jerk_power"),
    (r"squat jerk", None, "jerk_squat"),
    (r"jerk dip squat", None, "jerk_dip"),
    (r"jerk balance", None, "jerk_balance"),
    (r"one-arm kettlebell jerk", None, "kb_jerk_one"),
    (r"kettlebell jerk", None, "kb_jerk"),
    (r"rack delivery", None, "rack_delivery"),
    (r"frankenstein", None, "frankenstein_squat"),
    (r"heaving snatch balance", None, "snatch_balance"),
    (r"kettlebell thruster", None, "kb_thruster"),
    (r"turkish get-up", None, "tgu"),
    (r"lunge pass through", None, "kb_lunge_pass"),
    (r"one-arm kettlebell push press", None, "kb_push_press_one"),
    (r"double kettlebell push press", None, "push_press_kb"),
    (r"push press - behind", None, "push_press_behind"),
    (r"push press", None, "push_press"),
    (r"military press to the side", None, "kb_side_press"),
    (r"seesaw press", None, "kb_seesaw"),
    (r"para press", None, "kb_para_press"),
    (r"kettlebell figure 8", None, "kb_figure8"),
    (r"pass between the legs", None, "kb_pass"),
    (r"kettlebell pirate", None, "pirate_ships"),
    (r"kettlebell halo with", None, "halo_kb_ext"),
    (r"kettlebell halo", None, "halo_kb"),
    (r"double kettlebell windmill", None, "windmill_kb_double"),
    (r"kettlebell windmill", None, "windmill_kb"),
    (r"^bent press", None, "bent_press"),
    (r"kettlebell sumo high pull", None, "high_pull_kb"),
    (r"kettlebell one-legged deadlift", None, "single_leg_dl"),
    (r"one-arm kettlebell swings", None, "kb_swing_one"),
    (r"kettlebell swing", None, "kb_swing"),
    (r"kettlebell.*row|renegade row", None, "row_kb_alt"),
    # ---- core
    (r"3/4 sit-up", None, "situp_34"),
    (r"jackknife sit-up|^janda sit-up", None, "situp_jackknife"),
    (r"frog sit-ups", None, "situp_frog"),
    (r"press sit-up", None, "situp_press"),
    (r"^butt-ups", None, "plank"),
    (r"weighted sit-ups|^sit-up$|decline .*sit", None, "situp"),
    (r"crunch - hands overhead", None, "situp_overhead"),
    (r"crunch - legs on exercise ball", None, "crunch_legs_up"),
    (r"exercise ball crunch", None, "crunch_ball"),
    (r"weighted crunches", None, "situp_weighted"),
    (r"decline oblique crunch|^oblique crunches$", None, "crunch_oblique"),
    (r"oblique crunches - on the floor", None, "crunch_oblique_floor"),
    (r"cross-body crunch|elbow to knee", None, "crunch_cross"),
    (r"air bike", None, "bicycle"),
    (r"cable reverse crunch", None, "crunch_cable_reverse"),
    (r"reverse crunch", None, "crunch_reverse"),
    (r"tuck crunch", None, "crunch_tuck"),
    (r"kneeling cable crunch with", None, "crunch_cable_twist"),
    (r"bosu ball cable crunch", None, "crunch_cable_twist"),
    (r"standing rope crunch", None, "crunch_cable_standing"),
    (r"cable seated crunch", None, "crunch_cable_seated"),
    (r"ab crunch machine", None, "crunch_machine"),
    (r"cable crunch|rope crunch", None, "crunch_cable"),
    (r"^crunches|decline crunch", None, "crunch"),
    (r"flat bench lying leg raise", None, "leg_raise_bench"),
    (r"seated flat bench leg pull-in|seated leg tucks", None, "leg_pull_in_bench"),
    (r"leg pull-in|flat bench leg pull-in", None, "leg_pull_in"),
    (r"exercise ball pull-in", None, "ab_wheel_ball"),
    (r"hanging pike", None, "hanging_pike"),
    (r"alternating hanging knee", None, "knee_raise_hanging_alt"),
    (r"hanging leg raise", None, "leg_raise_hanging"),
    (r"knee/hip raise on parallel", None, "knee_raise_bars"),
    (r"gorilla chin", None, "gorilla_chin"),
    (r"bent-knee hip raise", None, "hip_raise_bent_knee"),
    (r"bottoms up$|smith machine hip raise", None, "hip_raise_legs_up"),
    (r"flutter kicks", None, "flutter_kicks"),
    (r"dead bug", None, "dead_bug"),
    (r"heel touchers", None, "heel_touchers"),
    (r"^cocoons", None, "cocoons"),
    (r"side jackknife", None, "v_up_side"),
    (r"medicine ball full twist", None, "russian_twist_ball"),
    (r"plate twist", None, "russian_twist_plate"),
    (r"cable russian twists", None, "twist_cable"),
    (r"russian twist", None, "russian_twist"),
    (r"seated barbell twist", None, "twist_seated_bar"),
    (r"barbell side bend", None, "side_bend_bar"),
    (r"one-arm high-pulley cable side bends", None, "side_bend_cable"),
    (r"weighted ball side bend", None, "side_bend_ball"),
    (r"dumbbell side bend", None, "side_bend_db"),
    (r"side bridge|push up to side plank", None, "side_plank"),
    (r"barbell rollout from bench|barbell ab rollout$", None, "ab_rollout_standing"),
    (r"ab roller|ab rollout - on knees", None, "ab_rollout"),
    (r"suspended fallout", None, "ab_fallout"),
    (r"suspended reverse crunch", None, "crunch_reverse"),
    (r"pallof press with rotation", None, "pallof_rotation"),
    (r"pallof press", None, "pallof_press"),
    (r"wood chop", None, "woodchop"),
    (r"standing cable lift", None, "cable_lift"),
    (r"judo flip", None, "judo_flip"),
    (r"landmine 180", None, "landmine_180"),
    (r"spell caster", None, "spell_caster"),
    (r"otis-up", None, "otis_up"),
    (r"one-arm medicine ball slam", None, "slam_one"),
    (r"overhead slam", None, "slam_ball"),
    # ---- medicine ball throws
    (r"chest push|chest pass|heavy bag thrust|return push|supine chest throw", None, "throw_chest"),
    (r"overhead throw|catch and overhead", None, "throw_overhead"),
    (r"backward medicine ball throw|scoop throw", None, "throw_scoop"),
    (r"incline push-up depth jump|plyo push-up|plyo kettlebell pushups", None, "pushup_plyo"),
    (r"isometric chest squeezes", None, "svend_press"),
    (r"isometric wipers", None, "pushup_wide"),
]
RULES += [
    (r"barbell side split squat", None, "lunge_side_bar"),
    (r"smith single-leg split squat", None, "split_squat_bar"),
    (r"suspended split squat", None, "split_squat_bw"),
    (r"kneeling squat", None, "kneeling_squat"),
    (r"single-leg high box squat", None, "pistol"),
    (r"hack squat|lying machine squat", {M}, "squat_machine"),
    (r"barbell hack squat", None, "squat_hack_bar"),
    (r"squats - with bands|weighted squat", None, "air_squat"),
    (r"london bridges", None, "rope_climb"),
    (r"calf-machine shoulder shrug", None, "shrug_machine"),
    (r"pullover", None, "pullover_bar"),
    (r"front incline dumbbell raise", None, "front_raise_incline"),
    (r"single dumbbell raise", None, "front_raise_one_db"),
    (r"alternating kettlebell press", None, "ohp_kb_alt"),
    (r"^cable chest press|standing cable chest press", None, "chest_press_cable"),
    (r"smith machine bench press", None, "bench_press"),
    (r"cable deadlifts", None, "deadlift_cable"),
    (r"leverage deadlift", None, "deadlift_trap"),
    (r"prone manual hamstring", None, "leg_curl_lying"),
    (r"ball leg curl", None, "glute_bridge_ball"),
    (r"shotgun row", None, "row_seated_cable_one"),
    # ---- strength: squats
    (r"one-arm overhead kettlebell squats", None, "squat_overhead"),
    (r"overhead squat", None, "squat_overhead"),
    (r"front squats with two kettlebells", None, "squat_kb_front"),
    (r"goblet squat", {K}, "squat_goblet_kb"),
    (r"goblet squat", None, "squat_goblet_db"),
    (r"front barbell squat|front squat|zercher", None, "squat_front"),
    (r"plie dumbbell squat", None, "squat_sumo_db"),
    (r"wide stance barbell squat|jefferson squat", None, "squat_wide_bar"),
    (r"box squat|squat to a bench|^chair squat", {B, M, O}, "squat_box"),
    (r"squat to a bench", {D}, "squat_bw_arms"),
    (r"pistol squat|single-leg high box squat|one leg barbell squat", None, "pistol"),
    (r"sissy squat", None, "sissy_squat"),
    (r"dumbbell squat$", None, "squat_db"),
    (r"bodyweight squat|^speed squats|olympic squat|narrow stance squats|smith machine squat|squat with|reverse band (box|power) squat|speed box squat|barbell full squat|^barbell squat$", {BW}, "air_squat"),
    (r"squat", {B, M, BD, O}, "squat"),
    (r"kneeling squat", None, "kneeling_squat"),
    # ---- leg machines
    (r"calf press|calf raise on the leg press|calf press on the leg press", None, "calf_press"),
    (r"leg press", None, "leg_press"),
    (r"single-leg leg extension", None, "leg_extension_one"),
    (r"leg extension", None, "leg_extension"),
    (r"lying leg curl|ball leg curl|platform hamstring slides", None, "leg_curl_lying"),
    (r"seated leg curl|seated band hamstring curl", None, "leg_curl_seated"),
    (r"standing leg curl|prone manual hamstring", None, "leg_curl_standing"),
    (r"thigh adductor|band hip adductions", None, "hip_adduction"),
    (r"cable hip adduction", None, "hip_adduction_cable"),
    (r"thigh abductor", None, "hip_abduction"),
    (r"monster walk", None, "monster_walk"),
    (r"hip flexion with band", None, "hip_flexion_band"),
    (r"glute ham raise|natural glute ham|floor glute-ham", None, "glute_ham"),
    (r"reverse hyperextension", None, "reverse_hyper"),
    (r"hyperextension|weighted ball hyperextension", None, "back_extension"),
    # ---- calves
    (r"seated calf raise|dumbbell seated one-leg calf|barbell seated calf", None, "calf_raise_seated"),
    (r"donkey calf", None, "calf_raise_donkey"),
    (r"standing barbell calf|smith machine (reverse )?calf|rocking standing calf|standing calf raises", None, "calf_raise_bar"),
    (r"calf raises - with bands", None, "calf_raise_bw"),
    (r"calf raise on a dumbbell", None, "calf_raise"),
    # ---- lunges, step-ups
    (r"step-up with knee raise", None, "step_up_knee"),
    (r"barbell step ups", None, "step_up_bar"),
    (r"step ups|step-up", None, "step_up_db"),
    (r"barbell side split squat", None, "lunge_side_bar"),
    (r"side lunge|lateral lunge", None, "lunge_side"),
    (r"dumbbell rear lunge", None, "lunge_reverse_db"),
    (r"elevated back lunge", None, "lunge_reverse_bar"),
    (r"reverse lunge", None, "lunge_reverse_bw"),
    (r"barbell (walking )?lunge", None, "lunge_bar"),
    (r"bodyweight walking lunge", None, "lunge_bw"),
    (r"lunge", {K}, "lunge_kb"),
    (r"lunge", {D}, "lunge"),
    (r"lunge", None, "lunge_bw"),
    (r"split squat with dumbbells", None, "split_squat_db"),
    (r"smith single-leg split squat|split squat", {B, M}, "split_squat_bar"),
    (r"split squat", None, "split_squat_bw"),
    # ---- hinges
    (r"stiff-legged dumbbell", None, "stiff_leg_db"),
    (r"stiff-legged|smith machine stiff|stiff leg barbell good|wide stance stiff legs", None, "stiff_leg_dl"),
    (r"romanian deadlift from deficit", None, "rdl"),
    (r"romanian deadlift", None, "rdl"),
    (r"sumo deadlift|reverse band sumo", None, "deadlift_sumo"),
    (r"trap bar", None, "deadlift_trap"),
    (r"rack pull|good morning off pins", None, "rack_pull"),
    (r"seated good morning", None, "good_morning_seated"),
    (r"band good morning", None, "good_morning_band"),
    (r"good morning", None, "good_morning"),
    (r"cable deadlifts|leverage deadlift", None, "deadlift_db"),
    (r"deadlift", {D}, "deadlift_db"),
    (r"deadlift", {K}, "deadlift_kb"),
    (r"deadlift", None, "deadlift"),
    (r"pull through", None, "pull_through"),
    (r"hip thrust", None, "hip_thrust"),
    (r"barbell glute bridge|hip lift with band", None, "glute_bridge_bar"),
    (r"single leg glute bridge", None, "glute_bridge_one"),
    (r"physioball hip bridge", None, "glute_bridge_ball"),
    (r"butt lift|bridge", None, "glute_bridge"),
    (r"glute kickback|downward facing balance", None, "glute_kickback"),
    (r"one-legged cable kickback", None, "kickback_cable"),
    (r"hip extension with bands", None, "hip_extension_band"),
    (r"^leg lift", None, "leg_lift_standing"),
]
RULES += [
    # ---- presses
    (r"handstand push", None, "handstand_pushup"),
    (r"arnold", {K}, "arnold_press_kb"),
    (r"arnold", None, "arnold_press"),
    (r"bradford|rocky press", None, "bradford_press"),
    (r"press behind neck|behind the neck press", None, "ohp_behind_neck"),
    (r"seated barbell military|barbell shoulder press|anti-gravity", None, "ohp_seated_bar"),
    (r"seated dumbbell press|dumbbell shoulder press", None, "ohp_seated_db"),
    (r"kettlebell seated press", None, "ohp_kb_seated"),
    (r"machine shoulder|leverage shoulder|smith machine overhead", None, "ohp_machine"),
    (r"one-arm shoulder press|standing palm-in one-arm", None, "ohp_db_one"),
    (r"standing palms-in dumbbell press", None, "ohp_neutral_db"),
    (r"alternating deltoid raise", None, "front_raise_alt"),
    (r"alternating (dumbbell press|kettlebell press)|see-saw press|standing alternating dumbbell press", None, "ohp_db_alt"),
    (r"two-arm kettlebell military", None, "ohp_kb_two"),
    (r"kettlebell press", None, "ohp_kb_one"),
    (r"shoulder press - with bands", None, "press_band"),
    (r"cable shoulder press", None, "press_cable"),
    (r"landmine linear jammer|single-arm linear jammer", None, "landmine_press"),
    (r"neck press|guillotine", None, "bench_wide"),
    (r"close-grip push-up off|push-ups - close|close triceps position|incline push-up close", None, "pushup_close"),
    (r"incline push-up", None, "pushup_incline"),
    (r"decline push-up|feet elevated|feet on an exercise ball", None, "pushup_decline"),
    (r"push-up wide|pushups \(close and wide", None, "pushup_wide"),
    (r"single-arm push-up", None, "pushup_one_arm"),
    (r"clock push-up|suspended push-up", None, "pushup"),
    (r"body tricep press|body-up", None, "tri_body_press"),
    (r"dips - chest", None, "dips_chest"),
    (r"bench dips", None, "bench_dips"),
    (r"weighted bench dip", None, "dips_bench_weighted"),
    (r"dip machine", None, "dip_machine"),
    (r"dips|parallel bar dip|ring dips", None, "dips"),
    (r"decline .*flye", None, "fly_decline"),
    (r"decline dumbbell triceps|decline ez bar triceps|decline close-grip bench to skull", None, "skullcrusher_decline"),
    (r"decline (smith|barbell)|smith machine decline", None, "decline_bar"),
    (r"decline dumbbell bench", None, "decline_db"),
    (r"leverage decline", None, "decline_bar"),
    (r"incline cable flye", None, "fly_cable_incline"),
    (r"incline cable chest press", None, "chest_press_cable_incline"),
    (r"incline dumbbell flye", None, "fly_incline"),
    (r"incline dumbbell bench with palms|hammer grip incline", None, "incline_db_neutral"),
    (r"incline dumbbell press", None, "incline_db"),
    (r"leverage incline", None, "incline_machine"),
    (r"incline bench press|smith machine incline", None, "incline_bar"),
    (r"close-grip (barbell|ez-bar) (bench )?press|smith machine close-grip|close-grip dumbbell press|^jm press", None, "jm_press"),
    (r"wide-grip barbell bench|wide-grip decline", None, "bench_wide"),
    (r"one arm dumbbell bench", None, "bench_db_one"),
    (r"neutral grip", None, "bench_db_neutral"),
    (r"dumbbell bench press", None, "bench_db"),
    (r"bench press - with bands|reverse band bench|bench press with chains|chain press", None, "bench_bands"),
    (r"machine bench|leverage chest press|cable chest press$", {M, C}, "bench_machine"),
    (r"standing cable chest press", None, "chest_press_cable"),
    (r"floor press with chains|^floor press|one arm floor press", {B}, "floor_press"),
    (r"dumbbell floor press", None, "floor_press_db"),
    (r"floor press", {K}, "floor_press_kb"),
    (r"bench press|board press|pin presses|smith machine bench|reverse triceps bench", None, "bench_press"),
    (r"svend press", None, "svend_press"),
    (r"one-arm flat bench dumbbell flye", None, "fly_db_one"),
    (r"flat bench cable flye", None, "fly_cable_flat"),
    (r"dumbbell flyes|bodyweight flyes", None, "fly_db"),
    (r"around the worlds", None, "fly_db"),
    (r"low cable crossover", None, "crossover_low"),
    (r"single-arm cable crossover", None, "crossover_one"),
    (r"cross over - with bands", None, "crossover_band"),
    (r"cable crossover", None, "crossover"),
    (r"cable iron cross", None, "iron_cross_cable"),
    (r"butterfly", {M}, "pec_deck"),
    (r"straight-arm dumbbell pullover|bent-arm dumbbell pullover", None, "pullover_db"),
    (r"pullover", None, "pullover_bar"),
    (r"front raise and pullover", None, "pullover_bar"),
    # ---- rows & pulls
    (r"reverse grip bent-over rows", None, "row_reverse_grip"),
    (r"bent over two-dumbbell row with palms", None, "row_db_neutral"),
    (r"bent over two-dumbbell row", None, "row_db"),
    (r"one-arm dumbbell row", None, "row_one_arm"),
    (r"one-arm kettlebell row", None, "row_one_arm_kb"),
    (r"two-arm kettlebell row", None, "row_kb"),
    (r"one-arm long bar row|bent over one-arm long bar", None, "row_one_long_bar"),
    (r"t-bar row|lying t-bar|two-arm long bar row", None, "row_tbar"),
    (r"dumbbell incline row|incline bench pull|lying cambered|straight bar bench mid rows", None, "row_incline_db"),
    (r"seated one-arm cable", None, "row_seated_cable_one"),
    (r"seated cable rows|elevated cable rows|low pulley row to neck|cable rope rear-delt rows", None, "row_seated_cable"),
    (r"kneeling single-arm high pulley", None, "pulldown_kneeling_one"),
    (r"kneeling high pulley row", None, "row_high_cable"),
    (r"inverted row|bodyweight mid row|suspended row", None, "row_inverted"),
    (r"leverage high row|shotgun row", None, "row_machine"),
    (r"leverage iso row", None, "lever_row_iso"),
    (r"smith machine bent over row|bent over barbell row|barbell rear delt row", None, "barbell_row"),
    (r"upright row - with bands", None, "upright_row_band"),
    (r"upright cable row", None, "upright_row_cable"),
    (r"one-arm upright row", None, "upright_row_one"),
    (r"dumbbell upright row", None, "upright_row_db"),
    (r"upright (barbell )?row|smith machine upright", None, "upright_row"),
    (r"face pull", None, "face_pull"),
    (r"barbell shrug behind|smith machine behind the back shrug", None, "shrug_behind"),
    (r"cable shrug", None, "shrug_cable"),
    (r"calf-machine shoulder shrug|leverage shrug", None, "shrug_machine"),
    (r"dumbbell shrug|middle back shrug", None, "shrug_db"),
    (r"shrug", None, "shrug"),
    (r"scapular pull-up", None, "scap_pullup"),
    (r"chin-up|mixed grip chin|v-bar pullup|gironda|side to side chins|one arm chin", None, "chinup"),
    (r"wide-grip rear pull-up", None, "pullup_behind"),
    (r"weighted pull ups|band assisted|rocky pull-ups", None, "pullup"),
    (r"muscle up", None, "muscle_up"),
    (r"rope climb", None, "rope_climb"),
    (r"pulldown behind", None, "pulldown_behind"),
    (r"one arm lat pulldown", None, "pulldown_one"),
    (r"underhand cable pulldowns", None, "pulldown_underhand"),
    (r"close-grip front lat|v-bar pulldown", None, "pulldown_close"),
    (r"straight-arm pulldown|rope straight-arm|cable incline pushdown", None, "straight_arm_pulldown"),
    (r"lat pulldown", None, "lat_pulldown"),
    (r"london bridges", None, "rope_climb"),
    (r"bent-arm barbell pullover", None, "pullover_bar"),
]
RULES += [
    # ---- arms
    (r"alternate hammer curl", None, "curl_hammer_alt"),
    (r"cross body hammer", None, "curl_cross_hammer"),
    (r"incline hammer", None, "curl_incline_hammer"),
    (r"preacher hammer", None, "curl_preacher_db"),
    (r"cable hammer curls", None, "curl_cable_rope"),
    (r"hammer curls", None, "curl_hammer"),
    (r"alternate incline dumbbell curl|incline dumbbell curl|incline inner biceps|flexor incline", None, "curl_incline"),
    (r"dumbbell prone incline curl|spider curl|standing one-arm dumbbell curl over incline", None, "curl_spider"),
    (r"concentration curl|seated close-grip concentration", {D}, "curl_concentration"),
    (r"standing concentration curl", None, "curl_concentration_standing"),
    (r"seated close-grip concentration", None, "curl_concentration"),
    (r"one arm dumbbell preacher", None, "curl_preacher_one"),
    (r"two-arm dumbbell preacher|zottman preacher", None, "curl_preacher_db"),
    (r"machine preacher|cable preacher", None, "curl_preacher_machine"),
    (r"reverse barbell preacher", None, "curl_preacher_ez"),
    (r"preacher curl", None, "curl_preacher"),
    (r"lying close-grip bar curl on high pulley", None, "curl_lying_high"),
    (r"lying cable curl", None, "curl_lying_cable"),
    (r"lying high bench barbell curl|barbell curls lying against an incline", None, "curl_lying_bench"),
    (r"lying supine dumbbell curl", None, "curl_lying_supine"),
    (r"high cable curls", None, "curl_high_cable"),
    (r"overhead cable curl", None, "curl_overhead_cable"),
    (r"standing one-arm cable curl", None, "curl_cable_one"),
    (r"cable curl|reverse cable curl", None, "curl_cable"),
    (r"drag curl", None, "curl_drag"),
    (r"machine bicep curl", None, "curl_machine"),
    (r"ez-bar curl with band", None, "curl_ez"),
    (r"ez-bar curl|close-grip ez bar curl", None, "curl_ez"),
    (r"reverse plate curls", None, "curl_plate"),
    (r"seated dumbbell (inner biceps )?curl", None, "curl_seated"),
    (r"dumbbell alternate bicep curl", None, "curl_alt"),
    (r"zottman curl|standing dumbbell reverse curl|standing inner-biceps|dumbbell bicep curl", None, "db_curl"),
    (r"barbell curl|reverse barbell curl|wide-grip standing barbell|close-grip standing barbell", None, "barbell_curl"),
    (r"palms-up barbell wrist curl over|seated palm-up barbell wrist|seated two-arm palms-up low-pulley", None, "wrist_curl_seated"),
    (r"palms-up dumbbell wrist curl over|seated dumbbell palms-up", None, "wrist_curl_seated_db"),
    (r"seated one-arm dumbbell palms", None, "wrist_curl_one"),
    (r"palms-down dumbbell|seated dumbbell palms-down", None, "wrist_curl_reverse_db"),
    (r"palms-down wrist curl|seated palms-down barbell", None, "wrist_curl_reverse"),
    (r"behind the back wrist curl", None, "wrist_curl_behind"),
    (r"cable wrist curl", None, "wrist_curl_cable"),
    (r"wrist roller", None, "wrist_roller"),
    (r"wrist rotations with straight bar", None, "wrist_roller"),
    (r"lying pronation|lying supination", None, "wrist_rotation"),
    (r"finger curls", None, "finger_curl"),
    (r"plate pinch|hand squeeze", None, "grip_hold"),
    # ---- triceps
    (r"reverse grip triceps pushdown", None, "pushdown_reverse"),
    (r"triceps pushdown", None, "pushdown"),
    (r"standing low-pulley one-arm triceps|cable one arm tricep", None, "pushdown_one"),
    (r"kneeling cable triceps", None, "tri_kneeling_cable"),
    (r"low cable triceps", None, "tri_low_cable"),
    (r"triceps overhead extension with rope|cable rope overhead", None, "tri_overhead_cable"),
    (r"cable lying triceps", None, "skullcrusher_cable"),
    (r"cable incline triceps", None, "skullcrusher_incline"),
    (r"incline barbell triceps", None, "skullcrusher_incline"),
    (r"decline dumbbell triceps|decline ez bar triceps|decline close-grip bench to skull", None, "skullcrusher_decline"),
    (r"skullcrusher|lying triceps press|lying close-grip barbell triceps press to chin", None, "skullcrusher"),
    (r"lying close-grip barbell triceps extension behind|band skull crusher", None, "skullcrusher_bar"),
    (r"lying dumbbell tricep|dumbbell tricep extension -pronated", None, "skullcrusher_db"),
    (r"one arm (pronated|supinated) dumbbell triceps", None, "skullcrusher_one"),
    (r"tate press", None, "tate_press"),
    (r"seated bent-over one-arm", None, "kickback_one"),
    (r"seated bent-over two-arm", None, "kickback_seated"),
    (r"standing bent-over one-arm|tricep dumbbell kickback", None, "kickback_one" if False else "kickback"),
    (r"standing bent-over two-arm", None, "kickback"),
    (r"kettlebell overhead triceps", None, "tri_overhead_kb"),
    (r"standing overhead barbell triceps|chain handle extension", None, "tri_overhead_bar"),
    (r"seated triceps press", None, "tri_overhead_seated"),
    (r"one-arm (dumbbell )?triceps extension|dumbbell one-arm triceps", None, "tri_overhead_one"),
    (r"standing dumbbell triceps extension", None, "tri_overhead_db"),
    (r"speed band overhead triceps", None, "tri_overhead_band"),
    (r"standing towel triceps", None, "tri_towel"),
    (r"machine triceps extension", None, "tri_machine"),
    # ---- shoulder raises & rotations
    (r"side laterals to front raise", None, "lateral_to_front"),
    (r"front two-dumbbell raise|front dumbbell raise|dumbbell raise$", None, "front_raise"),
    (r"alternating deltoid raise", None, "front_raise_alt"),
    (r"single dumbbell raise", None, "front_raise_one_db"),
    (r"front incline dumbbell raise", None, "front_raise_incline"),
    (r"front plate raise", None, "front_raise_plate"),
    (r"front cable raise|standing low-pulley deltoid raise", None, "front_raise_cable"),
    (r"standing front barbell raise over head|straight raises on incline", None, "front_raise_overhead"),
    (r"straight-arm front delt raise above head", None, "front_raise_overhead_db"),
    (r"incline shoulder raise|smith incline shoulder raise", {B}, "raise_lying_incline_bar"),
    (r"incline shoulder raise", None, "raise_lying_incline_db"),
    (r"seated side lateral|cable seated lateral", None, "lateral_raise_seated"),
    (r"one-arm side laterals", None, "lateral_raise_one"),
    (r"lying one-arm lateral|dumbbell lying one-arm rear lateral", None, "lateral_raise_lying"),
    (r"one-arm incline lateral", None, "lateral_raise_incline"),
    (r"lateral raise - with bands", None, "lateral_raise_band"),
    (r"bent over low-pulley side lateral", None, "lateral_raise_bent_cable"),
    (r"dumbbell scaption", None, "scaption"),
    (r"external rotation with (band|cable)|^external rotation", {BD, C}, "ext_rotation"),
    (r"^external rotation", None, "ext_rotation_db"),
    (r"internal rotation", None, "int_rotation"),
    (r"cuban press", None, "cuban_press"),
    (r"bent over dumbbell rear delt raise|seated bent-over rear delt", None, "rear_delt_seated"),
    (r"dumbbell lying rear lateral|lying rear delt raise", None, "rear_delt_lying"),
    (r"reverse flyes with external|reverse flyes$", None, "rear_delt_raise"),
    (r"cable rear delt fly", None, "rear_delt_cable"),
    (r"reverse machine flyes", None, "rear_delt_machine"),
    (r"back flyes - with bands", None, "rear_delt_band"),
    (r"band pull apart", None, "band_pull_apart"),
    (r"iron cross$|^crucifix", None, "crucifix"),
    (r"power partials", None, "power_partials"),
    (r"car drivers", None, "car_drivers"),
]
add("squat_machine", "Hack squat (machine)", rep(stand(tilt=-10, **BACK_BAR), stand(thigh=100, knee=120, tilt=5, **BACK_BAR), t=2.6), equipment=[{"model": "machine", "loc": (0, 0.25, 0), "rot_z": 180}],
    target=(0, 0, 0.9), camera=(70, 8))
add("squat_hack_bar", "Barbell hack squat (bar behind the legs)", rep(stand(arm=("hang", -12)), stand(thigh=95, knee=115, tilt=20, arm=("hang", -30))), equipment=[BAR_HANDS], target=(0, 0, 0.8), camera=(70, 8))
add("ohp_kb_alt", "Alternating kettlebell press", alt(stand(**KB_RACK), stand(arms={"L": OH_TOP, "R": KB_RACK}), stand(arms={"L": KB_RACK, "R": OH_TOP})), equipment=KB2, target=(0, 0, 1.15), camera=(20, 5))
add("deadlift_cable", "Cable deadlift", rep(stand(arm=4, abd=-4), stand(thigh=80, knee=90, tilt=50, arm="hang", abd=-4)), equipment=cable_bar((0, -0.58, 0.15)) + [cable_stack(-0.71)],
    target=(0, -0.1, 0.8), camera=(60, 8))
# medicine ball throws (referenced above)
add("throw_chest", "Medicine ball chest pass", seq(split(depth=0.2, arm=10, abd=20, elbow=130), split(depth=0.3, tilt=20, arm=90, elbow=3), t=0.6), equipment=[MB2], target=(0, -0.1, 1.1), camera=(70, 8), peak=0.6)
add("throw_overhead", "Medicine ball overhead throw", seq(stand(arm=170, elbow=60, chest=-8), stand(arm=110, elbow=5, tilt=15, toe=15), t=0.6), equipment=[MB2], target=(0, 0, 1.3), camera=(70, 8), peak=0.6)
add("throw_scoop", "Medicine ball scoop throw", seq(stand(thigh=80, knee=95, tilt=50, arm="hang"), stand(arm=150, elbow=5, toe=25, chest=-8), t=0.6), equipment=[MB2], target=(0, 0, 1.0), camera=(70, 8), peak=0.6)

# fallbacks by primary muscle, then category (every exercise gets a movement)
FALLBACK = {
    "abdominals": "crunch", "obliques": "crunch_oblique", "quadriceps": "air_squat", "hamstrings": "rdl", "glutes": "glute_bridge", "calves": "calf_raise_bw",
    "chest": "pushup", "shoulders": "db_shoulder_press", "triceps": "pushdown", "biceps": "db_curl", "lats": "pullup", "middle back": "row_db",
    "lower back": "back_extension", "traps": "shrug_db", "forearms": "wrist_curl_seated_db", "neck": "neck_iso_front", "adductors": "hip_adduction",
    "abductors": "hip_abduction",
}
SMR = {"quadriceps": "smr_quads", "adductors": "smr_adductor", "hamstrings": "smr_hamstrings", "calves": "smr_calves", "glutes": "smr_glutes", "abductors": "smr_side",
       "lats": "smr_lats", "middle back": "smr_back", "lower back": "smr_lower_back", "biceps": "smr_arm", "neck": "smr_neck", "forearms": "smr_arm"}


def clip_for(ex: dict) -> tuple[str, str]:
    """(clip, how): how = "exact" (hand-made for this exercise), "rule" or "fallback" """
    if ex["id"] in EXACT:
        return EXACT[ex["id"]], "exact"
    name = ex["n"].lower()
    if ex["e"] == "foam roll":
        name += "-smr"
    for pat, eqs, clip in RULES:
        if re.search(pat, name) and (eqs is None or ex["e"] in eqs):
            if clip == "smr":
                if "foot" in name or "anterior tibialis" in name or "peroneals" in name:
                    return ("smr_foot" if "foot" in name else "smr_calves"), "rule"
                return SMR.get(ex["p"][0], "smr_back"), "rule"
            return clip, "rule"
    return FALLBACK.get(ex["p"][0] if ex["p"] else "", "air_squat"), "fallback"


def catalogue() -> list[dict]:
    app = os.path.join(os.path.dirname(__file__), "..", "..")
    return json.load(open(os.path.join(app, "src/features/fitness/data/exercises.json")))["items"]


def mapping() -> dict[str, tuple[str, str]]:
    out = {}
    for ex in catalogue():
        clip, how = clip_for(ex)
        assert clip in CLIPS, (ex["id"], clip)
        out[ex["id"]] = (clip, how)
    return out


def used_clips() -> list[str]:
    return sorted({c for c, _ in mapping().values()})


def write_registry() -> str:
    """src/features/fitness/three/movements.json: every catalogue exercise → its clip, and each
    used clip's default camera. Loaded lazily by the viewer (not in the main bundle)."""
    app = os.path.join(os.path.dirname(__file__), "..", "..")
    m = mapping()
    out = {
        "version": 2,
        "assets": "fitness3d/v1/",
        "note": "Generated by tools/fitness3d/families.py; do not edit by hand. Exercise id → clip; clip → default camera [azimuth, elevation]. "
                "Muscles always come from the exercise's catalogue entry, never from the clip.",
        "clips": {c: list(CAMERA.get(c, (35, 8))) for c in used_clips()},
        "exercises": {e: c for e, (c, _) in sorted(m.items())},
    }
    path = os.path.join(app, "src/features/fitness/three/movements.json")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    return path


if __name__ == "__main__":
    if "--report" in sys.argv:
        import collections
        m = mapping()
        by = collections.Counter(c for c, _ in m.values())
        print(f"{len(m)} exercises, {len(by)} clips;", collections.Counter(h for _, h in m.values()))
        for c, n in by.most_common(15):
            print(f"  {n:3d}  {c}")
    else:
        print("wrote", write_registry())
