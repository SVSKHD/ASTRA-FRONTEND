"""
Exercise motion clips for build.py: original keyframed movements, written as joint angles.

Angles are degrees. Conventions (the figure stands facing -Y, Z up):
  thigh   hip flexion, + = thigh forward            knee    knee flexion, + = heel towards the seat
  tilt    pelvis/trunk lean, + = chest forward       spine/chest  extra trunk flexion
  arm     shoulder flexion, + = arm forward, 180 = overhead (in the body's frame)
  abd     shoulder abduction, + = arm out to the side
  elbow   elbow flexion, + = hand towards the shoulder
  toe     ankle plantar flexion, + = heel up (feet otherwise stay flat)
Helpers turn these into each bone's local rotation and, with planted feet, move the hips so the
feet stay where they are. Every clip loops: the last key equals the first.

The 17 clips here were made for the exercise they map to; families.py adds the family clips and maps
every catalogue exercise. The viewer names the movement it plays.
"""
from __future__ import annotations

import math

FPS = 30
LT, LS = 0.42, 0.42  # thigh and shin length (build.py's skeleton)
FOOT = 0.16


def _dir(raw: float):
    r = math.radians(raw)
    return (math.sin(r), -math.cos(r))  # (y, z) of a bone that points down at rest


def pose(thigh=0.0, knee=0.0, tilt=0.0, spine=0.0, chest=0.0, arm=0.0, abd=0.0, elbow=0.0, toe=0.0,
         plant=True, head=None, legs=None, arms=None, hips_loc=None, arm_twist=0.0,
         contacts=None, solve_root=False, ik=None, wrist=0.0, bend=0.0, twist=0.0, hip_abd=0.0,
         floor=None, neck=None, hz=0.0, shrug=0.0):
    """One key pose. `legs`/`arms` override per side: {"L": {...}, "R": {...}}.

    contacts: [(bone, "head" | "tail", (x, y, z) | "rest")] points held in place by moving the hips
    (an axis given as None is free); `plant` holds both feet where they stand. solve_root also lets
    the whole body pivot about X (push-ups: the body angle follows the arms).
    ik: {"foot_L" | "hand_R" | ...: (x, y, z) | "rest"} puts that ankle / wrist on a fixed point by
    bending the limb above it (after the hips are placed)."""
    p: dict = {}
    trunk = tilt + spine + chest
    p["hips"] = [("X", tilt)]
    p["spine"] = [("X", spine)] + ([("Y", bend / 2)] if bend else []) + ([("Z", twist / 2)] if twist else [])
    p["chest"] = [("X", chest)] + ([("Y", bend / 2)] if bend else []) + ([("Z", twist / 2)] if twist else [])
    p["neck"] = [("X", -trunk * 0.35 if head is None else head)]
    p["head"] = [("X", -trunk * 0.25 if head is None else 0)]
    if neck:
        p["neck"] = [("X", neck.get("x", 0) * 0.5 + p["neck"][0][1]), ("Y", neck.get("y", 0) * 0.5)]
        p["head"] = [("X", neck.get("x", 0) * 0.5 + p["head"][0][1]), ("Y", neck.get("y", 0) * 0.5)]
    hip_dy = hip_dz = 0.0
    for s in ("L", "R"):
        lg = {"thigh": thigh, "knee": knee, "toe": toe, "abd": hip_abd, **((legs or {}).get(s, {}))}
        a_t = -lg["thigh"]                # thigh direction in the world (raw X)
        a_s = a_t + lg["knee"]            # shin direction in the world
        sd = -1 if s == "L" else 1
        p[f"thigh_{s}"] = [("X", a_t - tilt)] + ([("Y", sd * lg["abd"])] if lg["abd"] else [])
        p[f"shin_{s}"] = [("X", lg["knee"])]
        p[f"foot_{s}"] = [("X", -a_s + lg["toe"])]  # flat on the floor unless the heel is up
        if s == "L" and plant:  # hips follow the left leg (both legs match unless overridden)
            ty, tz = _dir(a_t)
            sy, sz = _dir(a_s)
            hip_dy = -(LS * sy + LT * ty)
            hip_dz = -(LS * (sz + 1) + LT * (tz + 1)) + FOOT * math.sin(math.radians(lg["toe"])) * 0.55
        ar = {"arm": arm, "abd": abd, "elbow": elbow, "twist": arm_twist, "wrist": wrist, "hz": hz, "shrug": shrug, **((arms or {}).get(s, {}))}
        if ar["arm"] == "hang":  # arms straight down to the floor whatever the trunk angle
            ar["arm"] = trunk
        elif isinstance(ar["arm"], tuple):  # ("hang", degrees): down plus a little forward
            ar["arm"] = trunk + ar["arm"][1]
        side = -1 if s == "L" else 1
        # twist first: rest arm hangs along Z, so a Z turn is a turn about the arm's own axis
        # (positive = external rotation, the forearm turns outwards)
        p[f"upperarm_{s}"] = ([("Z", -side * ar["twist"])] if ar["twist"] else []) + [("X", -ar["arm"]), ("Y", side * ar["abd"])] \
            + ([("Z", -side * ar["hz"])] if ar["hz"] else [])
        if ar["shrug"]:
            p[f"clavicle_{s}"] = [("Y", side * ar["shrug"])]
        p[f"forearm_{s}"] = [("X", -ar["elbow"])]
        p[f"hand_{s}"] = [("X", -ar["wrist"])] if ar["wrist"] else []  # + turns the fingers forwards
    p["hips_loc"] = hips_loc if hips_loc is not None else ((0.0, hip_dy, hip_dz) if plant else (0, 0, 0))
    if contacts is not None:
        p["_contacts"] = contacts
    elif plant:
        # both feet stay where they stand: the ankle, or the ball of the foot when the heel is up
        ends = {s: ("tail" if (legs or {}).get(s, {}).get("toe", toe) > 0 else "head") for s in ("L", "R")}
        p["_contacts"] = [(f"foot_{s}", ends[s], "rest") for s in ("L", "R")]
    p["_toe"] = {s: (legs or {}).get(s, {}).get("toe", toe) for s in ("L", "R")}  # for helpers that pin the feet
    if solve_root:
        p["_solve_root"] = True
    if floor is not None:
        p["_floor"] = floor if isinstance(floor, tuple) else (floor, None)
    if ik:
        p["_ik"] = ik
    return p


def loop(*keys: tuple[float, dict]) -> list[tuple[float, dict]]:
    return list(keys)


BAR_HANDS = {"model": "barbell", "between": ["hand_L", "hand_R"], "along": 0.05}
DB = [{"model": "dumbbell", "bone": "hand_L", "at": (0, 0.05, 0)}, {"model": "dumbbell", "bone": "hand_R", "at": (0, 0.05, 0)}]
SUPINE = [("X", -90)]  # lying on the back, head towards +Y
PRONE = [("X", 90)]    # face down

# bar racked on the upper back: arms out, elbows bent, hands by the shoulders
BACK_BAR = dict(arm=-20, abd=25, elbow=130, arm_twist=90)  # palms on the bar (fitted: within 2.5 cm)
STAND = pose()
# push-up / plank: toes on the floor at a fixed spot, wrists (or elbows) on the floor
PUSHUP_FLOOR = [("foot_L", "tail", (None, 1.45, 0.02)), ("foot_R", "tail", (None, 1.45, 0.02)),
                ("hand_L", "head", (None, None, 0.05)), ("hand_R", "head", (None, None, 0.05))]
BENCH_FEET = {"foot_L": (0.24, -0.42, 0.09), "foot_R": (-0.24, -0.42, 0.09)}
PLANK_FLOOR = [("foot_L", "tail", (None, 1.45, 0.02)), ("foot_R", "tail", (None, 1.45, 0.02)),
               ("forearm_L", "head", (None, None, 0.045)), ("forearm_R", "head", (None, None, 0.045))]
PULLUP_GRIP = [("hand_L", 0.5, (None, -0.03, 2.255)), ("hand_R", 0.5, (None, -0.03, 2.255))]
LUNGE_FEET = {"foot_L": (0.11, -0.26, 0.09), "foot_R": (-0.11, 0.40, 0.15)}
LUNGE_BACK = (-0.11, -0.07, 0.177)  # back ankle with the heel up 45° and the toes where they stood
CALF_BLOCK = [("foot_L", "tail", (None, -0.13, 0.125)), ("foot_R", "tail", (None, -0.13, 0.125))]
PUSHUP_HANDS = {"hand_L": (0.29, 0.0, 0.05), "hand_R": (-0.29, 0.0, 0.05)}  # then hold the wrists still

CLIPS: dict[str, dict] = {
    "squat": {
        "title": "Barbell back squat",
        "keys": loop((0, pose(**BACK_BAR)), (1.25, pose(thigh=98, knee=118, tilt=38, **BACK_BAR)), (2.5, pose(**BACK_BAR))),
        "equipment": [{"model": "barbell", "bone": "chest", "loc": (0, 0.075, 1.425)}],
        "target": (0, 0, 0.95),
    },
    "air_squat": {
        "title": "Bodyweight squat",
        "keys": loop((0, pose(arm=10)), (1.2, pose(thigh=100, knee=120, tilt=35, arm=95)), (2.4, pose(arm=10))),
        "target": (0, 0, 0.9),
    },
    "rdl": {
        "title": "Romanian deadlift",
        "keys": loop((0, pose()), (1.4, pose(thigh=45, knee=35, tilt=65, arm="hang")), (2.8, pose())),  # bar just below the knee, over mid-foot
        "equipment": [BAR_HANDS],
        "target": (0, 0, 0.85),
    },
    "deadlift": {
        "title": "Barbell deadlift",
        "keys": loop((0, pose(thigh=85, knee=95, tilt=55, arm="hang")), (1.3, pose()), (2.6, pose(thigh=85, knee=95, tilt=55, arm="hang"))),  # plates on the floor, bar over mid-foot
        "equipment": [BAR_HANDS],
        "target": (0, 0, 0.75),
    },
    "bench_press": {
        "title": "Barbell bench press",
        "root": {"rot": SUPINE, "loc": (0, 0.05, -0.38)},
        # grip about 1.5x shoulder width; the bar touches the lower chest; feet flat on the floor
        "keys": loop(
            (0, pose(plant=False, thigh=20, knee=90, arm=64, abd=70, elbow=5, ik=BENCH_FEET)),
            (1.3, pose(plant=False, thigh=20, knee=90, arm=-30, abd=50, elbow=120, ik=BENCH_FEET)),
            (2.6, pose(plant=False, thigh=20, knee=90, arm=64, abd=70, elbow=5, ik=BENCH_FEET)),
        ),
        "equipment": [BAR_HANDS, {"model": "bench", "loc": (0, 0.38, 0)}],
        "target": (0, 0.3, 0.7),
    },
    "overhead_press": {
        "title": "Standing overhead press",
        "keys": loop((0, pose(arm=55, abd=30, elbow=150)), (1.2, pose(arm=172, abd=10, elbow=4)), (2.4, pose(arm=55, abd=30, elbow=150))),
        "equipment": [BAR_HANDS],
        "target": (0, 0, 1.15),
    },
    "db_shoulder_press": {
        "title": "Dumbbell shoulder press",
        "keys": loop((0, pose(arm=10, abd=85, elbow=95)), (1.2, pose(arm=10, abd=168, elbow=8)), (2.4, pose(arm=10, abd=85, elbow=95))),
        "equipment": DB,
        "target": (0, 0, 1.15),
    },
    "barbell_row": {
        "title": "Bent-over barbell row",
        "keys": loop((0, pose(thigh=40, knee=28, tilt=52, arm=52)), (1.1, pose(thigh=40, knee=28, tilt=52, arm=-8, elbow=95)), (2.2, pose(thigh=40, knee=28, tilt=52, arm=52))),
        "equipment": [BAR_HANDS],
        "target": (0, 0, 0.9),
    },
    "pullup": {
        "title": "Pull-up",
        # hands hold the bar; the body hangs from them (hips placed by the hand contacts)
        "keys": loop(
            (0, pose(plant=False, arm=175, abd=-8, elbow=5, knee=25, contacts=PULLUP_GRIP)),
            (1.3, pose(plant=False, arm=20, abd=80, elbow=120, arm_twist=60, knee=25, contacts=PULLUP_GRIP)),
            (2.6, pose(plant=False, arm=175, abd=-8, elbow=5, knee=25, contacts=PULLUP_GRIP)),
        ),
        "equipment": [{"model": "pullup_bar", "loc": (0, -0.03, 2.255)}],
        "target": (0, 0, 1.5),
    },
    "barbell_curl": {
        "title": "Barbell curl",
        "keys": loop((0, pose(arm=4, elbow=6)), (1.1, pose(arm=10, elbow=138)), (2.2, pose(arm=4, elbow=6))),
        "equipment": [BAR_HANDS],
        "target": (0, 0, 1.05),
    },
    "db_curl": {
        "title": "Dumbbell curl",
        "keys": loop((0, pose(arm=4, elbow=6)), (1.1, pose(arm=10, elbow=138)), (2.2, pose(arm=4, elbow=6))),
        "equipment": DB,
        "target": (0, 0, 1.05),
    },
    "pushdown": {
        "title": "Cable triceps pushdown",
        "keys": loop((0, pose(tilt=12, arm=22, elbow=95)), (1.0, pose(tilt=12, arm=14, elbow=6)), (2.0, pose(tilt=12, arm=22, elbow=95))),
        "equipment": [{"model": "cable_handle", "between": ["hand_L", "hand_R"], "along": 0.05}, {"model": "cable", "loc": (0, -0.18, 2.17), "cable_to": 0}, {"model": "cable_stack", "loc": (0, -0.6, 0)}],
        "target": (0, -0.2, 1.1),
    },
    "lunge": {
        "title": "Dumbbell lunge",
        # step forward with the left leg, lower until the back knee nears the floor, push back
        "keys": loop(
            (0, pose(plant=False, arm=4, ik={"foot_L": "rest", "foot_R": "rest"})),
            (0.4, pose(plant=False, arm=4, legs={"L": {"thigh": 40, "knee": 45}, "R": {"thigh": -8, "knee": 10, "toe": 15}},
                       hips_loc=(0, -0.1, -0.03), ik={"foot_L": (0.11, -0.3, 0.2), "foot_R": (-0.11, 0.0, 0.11)})),
            (0.8, pose(plant=False, arm=4, legs={"L": {"thigh": 35, "knee": 30}, "R": {"thigh": -20, "knee": 25, "toe": 45}},
                       hips_loc=(0, -0.24, -0.14), ik={"foot_L": (0.11, -0.6, 0.09), "foot_R": LUNGE_BACK})),
            (1.6, pose(plant=False, arm=4, legs={"L": {"thigh": 80, "knee": 85}, "R": {"thigh": -10, "knee": 95, "toe": 45}},
                       hips_loc=(0, -0.26, -0.45), ik={"foot_L": (0.11, -0.6, 0.09), "foot_R": LUNGE_BACK})),
            (2.4, pose(plant=False, arm=4, legs={"L": {"thigh": 35, "knee": 30}, "R": {"thigh": -20, "knee": 25, "toe": 45}},
                       hips_loc=(0, -0.24, -0.14), ik={"foot_L": (0.11, -0.6, 0.09), "foot_R": LUNGE_BACK})),
            (2.8, pose(plant=False, arm=4, legs={"L": {"thigh": 40, "knee": 45}, "R": {"thigh": -8, "knee": 10, "toe": 15}},
                       hips_loc=(0, -0.1, -0.03), ik={"foot_L": (0.11, -0.3, 0.2), "foot_R": (-0.11, 0.0, 0.11)})),
            (3.2, pose(plant=False, arm=4, ik={"foot_L": "rest", "foot_R": "rest"})),
        ),
        "equipment": DB,
        "target": (0, -0.2, 0.8),
        "peak": 1.6,  # back knee near the floor
    },
    "pushup": {
        "title": "Push-up",
        "root": {"rot": [("X", 75)], "loc": (0, 0.6, -0.45)},
        # toes and wrists on the floor; the body angle follows the arms
        "keys": loop(
            (0, pose(plant=False, arm=75, abd=12, elbow=0, toe=45, wrist=80, contacts=PUSHUP_FLOOR, solve_root=True, ik=PUSHUP_HANDS)),
            (1.2, pose(plant=False, arm=25, abd=40, elbow=95, toe=45, wrist=80, contacts=PUSHUP_FLOOR, solve_root=True, ik=PUSHUP_HANDS)),
            (2.4, pose(plant=False, arm=75, abd=12, elbow=0, toe=45, wrist=80, contacts=PUSHUP_FLOOR, solve_root=True, ik=PUSHUP_HANDS)),
        ),
        "target": (0, 0.5, 0.35),
    },
    "plank": {
        "title": "Forearm plank (hold)",
        "root": {"rot": [("X", 80)], "loc": (0, 0.6, -0.6)},
        # forearms and toes on the floor; a slow breath is the only movement
        "keys": loop(
            (0, pose(plant=False, arm=88, elbow=90, toe=50, contacts=PLANK_FLOOR, solve_root=True)),
            (2.0, pose(plant=False, arm=88, elbow=90, toe=50, chest=1.5, contacts=PLANK_FLOOR, solve_root=True)),
            (4.0, pose(plant=False, arm=88, elbow=90, toe=50, contacts=PLANK_FLOOR, solve_root=True)),
        ),
        "target": (0, 0.5, 0.25),
    },
    "calf_raise": {
        "title": "Standing dumbbell calf raise",
        # balls of the feet on a low block, heels below it, rise onto the toes
        "keys": loop((0, pose(toe=-12, arm=4, contacts=CALF_BLOCK)), (0.9, pose(toe=32, arm=4, contacts=CALF_BLOCK)), (1.8, pose(toe=-12, arm=4, contacts=CALF_BLOCK))),
        "equipment": DB + [{"model": "step", "loc": (0, -0.17, 0)}],
        "target": (0, 0, 0.9),
    },
    "lateral_raise": {
        "title": "Dumbbell lateral raise",
        "keys": loop((0, pose(abd=8, elbow=14)), (1.1, pose(abd=86, elbow=14)), (2.2, pose(abd=8, elbow=14))),
        "equipment": DB,
        "target": (0, 0, 1.15),
    },
}
