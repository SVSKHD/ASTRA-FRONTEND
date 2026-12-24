"""
Astra Fitness 3D assets: an original rigged, muscle-segmented figure, shared equipment and
exercise motion clips, built from code in headless Blender (the `bpy` module) and exported as
glTF binaries. Nothing here comes from a third-party model or animation.

    python3.13 -m venv .venv && .venv/bin/pip install bpy==5.3.1
    .venv/bin/python tools/fitness3d/build.py public/fitness3d/v1          # everything
    .venv/bin/python tools/fitness3d/build.py out --preview squat           # PNG frames of one clip

Coordinates are Blender's (metres, Z up, the figure faces -Y); the glTF exporter converts to Y up
(the figure then faces +Z, towards a three.js camera on +Z).

Output:
  figure.glb                 armature + one skinned mesh per muscle region (`m_<muscle>_<side>`)
                             and neutral parts (`n_<part>`); every mesh carries extras.muscle
  clips/<clip>.glb           the same armature (no mesh) with one animation, plus empty
                             attachment points `eq_<equipment>` (parented to a bone, or to the
                             root for equipment that stays put)
  equipment/<name>.glb       a model whose origin is its grip / attachment point
  manifest.json              bones, regions, clips (duration, frames, equipment) for the registry
"""
from __future__ import annotations

import json
import math
import os
import sys

import bpy  # bpy first: the wheel registers bmesh on import
import bmesh  # noqa: E402
from mathutils import Matrix, Quaternion, Vector

from clips import FPS  # noqa: E402  (same folder)
from families import CAMERA, CLIPS, used_clips  # noqa: E402  (hand-made clips plus the generated families)

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "out")
PREVIEW = sys.argv[sys.argv.index("--preview") + 1] if "--preview" in sys.argv else None
# --shard k/n: build every n-th clip starting at k (parallel builds); shard 0 also builds the figure
SHARD = tuple(int(v) for v in sys.argv[sys.argv.index("--shard") + 1].split("/")) if "--shard" in sys.argv else (0, 1)

# ---------------------------------------------------------------- skeleton (rest pose, metres)
# name: (head, tail, parent)
BONES: dict[str, tuple[tuple[float, float, float], tuple[float, float, float], str | None]] = {
    "hips": ((0, 0, 0.94), (0, 0, 1.06), None),
    "spine": ((0, 0, 1.06), (0, 0, 1.22), "hips"),
    "chest": ((0, 0, 1.22), (0, 0, 1.42), "spine"),
    "neck": ((0, 0, 1.42), (0, 0, 1.52), "chest"),
    "head": ((0, 0, 1.52), (0, 0, 1.74), "neck"),
}
for s, x in (("L", 1), ("R", -1)):
    BONES |= {
        f"clavicle_{s}": ((0.03 * x, -0.01, 1.39), (0.17 * x, 0.0, 1.41), "chest"),
        f"upperarm_{s}": ((0.19 * x, 0.0, 1.40), (0.235 * x, 0.0, 1.125), f"clavicle_{s}"),
        f"forearm_{s}": ((0.235 * x, 0.0, 1.125), (0.255 * x, -0.02, 0.875), f"upperarm_{s}"),
        f"hand_{s}": ((0.255 * x, -0.02, 0.875), (0.26 * x, -0.025, 0.79), f"forearm_{s}"),
        f"thigh_{s}": ((0.095 * x, 0.0, 0.93), (0.105 * x, -0.005, 0.51), "hips"),
        f"shin_{s}": ((0.105 * x, -0.005, 0.51), (0.11 * x, 0.02, 0.09), f"thigh_{s}"),
        f"foot_{s}": ((0.11 * x, 0.02, 0.09), (0.115 * x, -0.13, 0.025), f"shin_{s}"),
    }

# props: free root bones, keyed per frame, that carry equipment held in both hands (a bar stays
# level between the hands) or stretched between two points (a cable). Unskinned.
PROPS = ("prop_0", "prop_1", "prop_2", "prop_3")
for _p in PROPS:
    BONES[_p] = ((0, 0, 0), (0, 0.1, 0), None)

MUSCLES = [
    "abdominals", "abductors", "adductors", "biceps", "calves", "chest", "forearms", "glutes", "hamstrings",
    "lats", "lower back", "middle back", "neck", "quadriceps", "shoulders", "traps", "triceps",
]
slug = lambda m: m.replace(" ", "_")  # noqa: E731


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()  # the factory reset freed them
    PARTS.clear()
    sc = bpy.context.scene
    sc.render.fps = FPS


def make_armature(name: str = "Figure") -> bpy.types.Object:
    arm = bpy.data.armatures.new(name + "Rig")
    obj = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    for bname, (h, t, parent) in BONES.items():
        b = arm.edit_bones.new(bname)
        b.head, b.tail = Vector(h), Vector(t)
        # a stable roll: every bone's Z axis faces the figure's front (-Y) or, for bones that
        # point forwards (feet), down
        b.align_roll(Vector((0, 0, -1)) if abs((Vector(t) - Vector(h)).normalized().y) > 0.7 else Vector((0, -1, 0)))
        if parent:
            b.parent = arm.edit_bones[parent]
            b.use_connect = (Vector(h) - Vector(BONES[parent][1])).length < 1e-4
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


# ---------------------------------------------------------------- body: ellipsoid parts
MATS: dict[str, bpy.types.Material] = {}


def mat(name: str, rgb: tuple[float, float, float], rough: float = 0.55, metal: float = 0.0) -> bpy.types.Material:
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    MATS[name] = m
    return m


def ellipsoid(name: str, center: Vector, radii: tuple[float, float, float], axis: Vector | None = None,
              segs: int = 18, rings: int = 11) -> bpy.types.Object:
    """An ellipsoid with radii (x, along, z); `axis` turns its long (Y) axis to a direction."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    rot = Matrix.Identity(3)
    if axis is not None:
        rot = Vector((0, 1, 0)).rotation_difference(axis.normalized()).to_matrix()
    bmesh.ops.transform(bm, matrix=rot.to_4x4(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bone_point(bname: str, t: float) -> Vector:
    h, tl, _ = BONES[bname]
    return Vector(h).lerp(Vector(tl), t)


def bone_dir(bname: str) -> Vector:
    h, tl, _ = BONES[bname]
    return (Vector(tl) - Vector(h)).normalized()


PARTS: list[dict] = []


def part(name: str, muscle: str | None, obj: bpy.types.Object, weights) -> None:
    """weights: a bone name (rigid), or a function vertex->{bone: w}"""
    PARTS.append({"name": name, "muscle": muscle, "obj": obj, "weights": weights})


def limb(name: str, muscle: str | None, bname: str, t0: float, t1: float, r_side: float, r_depth: float,
         offset: tuple[float, float, float] = (0, 0, 0)) -> None:
    c = bone_point(bname, (t0 + t1) / 2) + Vector(offset)
    length = (bone_point(bname, t1) - bone_point(bname, t0)).length / 2
    o = ellipsoid(name, c, (r_side, length, r_depth), axis=bone_dir(bname))
    part(name, muscle, o, bname)


def blend_z(lo_bone: str, hi_bone: str, z0: float, z1: float):
    def f(v: Vector) -> dict[str, float]:
        w = min(1.0, max(0.0, (v.z - z0) / (z1 - z0)))
        return {lo_bone: 1 - w, hi_bone: w}
    return f


def build_body() -> None:
    # neutral core (under the muscles)
    part("n_pelvis", None, ellipsoid("n_pelvis", Vector((0, 0.005, 0.93)), (0.145, 0.1, 0.095)), blend_z("hips", "spine", 0.95, 1.05))
    part("n_waist", None, ellipsoid("n_waist", Vector((0, 0.0, 1.08)), (0.118, 0.088, 0.12)), blend_z("hips", "chest", 1.0, 1.2))
    part("n_ribcage", None, ellipsoid("n_ribcage", Vector((0, 0.005, 1.28)), (0.138, 0.098, 0.15)), blend_z("spine", "chest", 1.16, 1.3))
    part("n_head", None, ellipsoid("n_head", Vector((0, -0.005, 1.625)), (0.082, 0.095, 0.108)), "head")
    part("n_jaw", None, ellipsoid("n_jaw", Vector((0, -0.035, 1.555)), (0.06, 0.055, 0.045)), "head")
    part("m_neck", "neck", ellipsoid("m_neck", Vector((0, 0.0, 1.47)), (0.052, 0.05, 0.065)), blend_z("chest", "head", 1.42, 1.53))
    # torso muscles
    part("m_abdominals", "abdominals", ellipsoid("m_abdominals", Vector((0, -0.078, 1.085)), (0.072, 0.028, 0.125)), blend_z("hips", "chest", 1.0, 1.2))
    for s, x in (("L", 1), ("R", -1)):
        part(f"m_abdominals_obl_{s}", "abdominals", ellipsoid(f"m_abdominals_obl_{s}", Vector((0.1 * x, -0.035, 1.09)), (0.032, 0.05, 0.1)), blend_z("hips", "chest", 1.0, 1.2))
        part(f"m_chest_{s}", "chest", ellipsoid(f"m_chest_{s}", Vector((0.07 * x, -0.08, 1.335)), (0.085, 0.027, 0.058)), "chest")
        part(f"m_traps_{s}", "traps", ellipsoid(f"m_traps_{s}", Vector((0.075 * x, 0.035, 1.425)), (0.078, 0.042, 0.04)), "chest")
        part(f"m_lats_{s}", "lats", ellipsoid(f"m_lats_{s}", Vector((0.108 * x, 0.06, 1.24)), (0.052, 0.04, 0.125)), "chest")
        part(f"m_middle_back_{s}", "middle back", ellipsoid(f"m_middle_back_{s}", Vector((0.05 * x, 0.088, 1.3)), (0.045, 0.024, 0.075)), "chest")
        part(f"m_lower_back_{s}", "lower back", ellipsoid(f"m_lower_back_{s}", Vector((0.038 * x, 0.075, 1.07)), (0.036, 0.03, 0.095)), blend_z("hips", "chest", 1.0, 1.2))
        part(f"m_glutes_{s}", "glutes", ellipsoid(f"m_glutes_{s}", Vector((0.075 * x, 0.07, 0.9)), (0.082, 0.065, 0.088)), "hips")
        part(f"m_abductors_{s}", "abductors", ellipsoid(f"m_abductors_{s}", Vector((0.15 * x, 0.0, 0.9)), (0.034, 0.06, 0.068)), "hips")
        # arms
        part(f"m_shoulders_{s}", "shoulders", ellipsoid(f"m_shoulders_{s}", Vector((0.198 * x, 0.0, 1.37)), (0.058, 0.064, 0.07)), f"upperarm_{s}")
        limb(f"m_biceps_{s}", "biceps", f"upperarm_{s}", 0.25, 0.92, 0.036, 0.034, (0, -0.022, 0))
        limb(f"m_triceps_{s}", "triceps", f"upperarm_{s}", 0.18, 0.9, 0.038, 0.036, (0, 0.024, 0))
        limb(f"n_upperarm_{s}", None, f"upperarm_{s}", 0.1, 1.0, 0.036, 0.036)
        limb(f"m_forearms_{s}", "forearms", f"forearm_{s}", 0.04, 0.95, 0.037, 0.026)
        part(f"n_elbow_{s}", None, ellipsoid(f"n_elbow_{s}", bone_point(f"forearm_{s}", 0.0), (0.033, 0.033, 0.033)), lambda v, s=s: {f"upperarm_{s}": 0.5, f"forearm_{s}": 0.5})
        limb(f"n_hand_{s}", None, f"hand_{s}", -0.08, 1.0, 0.032, 0.02)
        # legs
        limb(f"m_quadriceps_{s}", "quadriceps", f"thigh_{s}", 0.1, 0.93, 0.062, 0.056, (0.004 * x, -0.024, 0))
        limb(f"m_hamstrings_{s}", "hamstrings", f"thigh_{s}", 0.16, 0.9, 0.052, 0.05, (0.002 * x, 0.03, 0))
        limb(f"m_adductors_{s}", "adductors", f"thigh_{s}", 0.08, 0.62, 0.04, 0.045, (-0.03 * x, 0.0, 0))
        part(f"n_knee_{s}", None, ellipsoid(f"n_knee_{s}", bone_point(f"shin_{s}", 0.0), (0.05, 0.05, 0.05)), lambda v, s=s: {f"thigh_{s}": 0.5, f"shin_{s}": 0.5})
        limb(f"m_calves_{s}", "calves", f"shin_{s}", 0.08, 0.62, 0.046, 0.048, (0, 0.026, 0))
        limb(f"n_shin_{s}", None, f"shin_{s}", 0.05, 1.0, 0.036, 0.036)
        limb(f"n_foot_{s}", None, f"foot_{s}", -0.05, 1.0, 0.042, 0.03)


def skin(rig: bpy.types.Object) -> None:
    skin_mat = mat("neutral", (0.62, 0.64, 0.68), rough=0.6)
    for p in PARTS:
        o = p["obj"]
        o.data.materials.append(skin_mat if not p["muscle"] else mat("muscle", (0.7, 0.62, 0.6), rough=0.5))
        groups: dict[str, bpy.types.VertexGroup] = {}
        for v in o.data.vertices:
            w = {p["weights"]: 1.0} if isinstance(p["weights"], str) else p["weights"](v.co)
            for b, val in w.items():
                if val <= 0:
                    continue
                g = groups.get(b) or o.vertex_groups.new(name=b)
                groups[b] = g
                g.add([v.index], val, "REPLACE")
        mod = o.modifiers.new("Armature", "ARMATURE")
        mod.object = rig
        o.parent = rig
        o["muscle"] = p["muscle"] or ""


# ---------------------------------------------------------------- equipment
def cylinder(name: str, r: float, depth: float, axis: str = "X", loc=(0, 0, 0), m: bpy.types.Material | None = None, verts: int = 28):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
    rot = {"X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Y": Matrix.Rotation(math.pi / 2, 4, "X"), "Z": Matrix.Identity(4)}[axis]
    bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if m:
        o.data.materials.append(m)
    return o


def box(name: str, size, loc=(0, 0, 0), m=None, bevel: float = 0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect="EDGES")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if m:
        o.data.materials.append(m)
    return o


def build_equipment(name: str) -> list[bpy.types.Object]:
    steel = mat("steel", (0.72, 0.74, 0.78), rough=0.28, metal=1.0)
    iron = mat("iron", (0.12, 0.12, 0.13), rough=0.45, metal=0.6)
    pad = mat("pad", (0.08, 0.08, 0.09), rough=0.75)
    frame = mat("frame", (0.22, 0.23, 0.25), rough=0.4, metal=0.8)
    out: list[bpy.types.Object] = []
    if name == "barbell":  # 2.2 m Olympic bar, origin at the bar's centre (between the hands)
        out.append(cylinder("bar", 0.0125, 2.2, "X", m=steel))
        for x in (-1, 1):
            out.append(cylinder(f"sleeve{x}", 0.025, 0.42, "X", (0.89 * x, 0, 0), steel))
            out.append(cylinder(f"plate{x}", 0.225, 0.05, "X", (0.74 * x, 0, 0), iron, 48))
            out.append(cylinder(f"collar{x}", 0.035, 0.03, "X", (0.70 * x, 0, 0), steel))
    elif name == "dumbbell":  # origin at the handle's centre (in the hand)
        out.append(cylinder("handle", 0.016, 0.14, "X", m=steel))
        for x in (-1, 1):
            out.append(cylinder(f"head{x}", 0.055, 0.075, "X", (0.105 * x, 0, 0), iron, 8))
    elif name == "bench":  # flat bench, origin on the floor under the pad's centre
        out.append(box("pad", (0.3, 1.2, 0.07), (0, 0, 0.43), pad, 0.015))
        out.append(box("rail", (0.08, 1.05, 0.06), (0, 0, 0.37), frame))
        for y in (-0.45, 0.45):
            out.append(box(f"leg{y}", (0.42, 0.06, 0.05), (0, y, 0.025), frame))
            out.append(box(f"post{y}", (0.06, 0.06, 0.34), (0, y, 0.2), frame))
    elif name == "pullup_bar":  # origin at the bar's centre
        out.append(cylinder("bar", 0.016, 1.3, "X", m=steel))
        for x in (-0.6, 0.6):
            out.append(box(f"upright{x}", (0.06, 0.06, 2.4), (x, 0.08, -1.0), frame))
    elif name == "cable_handle":  # straight pushdown bar, origin at its centre
        out.append(cylinder("bar", 0.014, 0.5, "X", m=steel))
        out.append(cylinder("clip", 0.012, 0.05, "Z", (0, 0, 0.025), steel, 12))
    elif name == "cable":  # unit length along +Y (stretched by its prop bone)
        out.append(cylinder("cable", 0.004, 1.0, "Y", (0, 0.5, 0), iron, 8))
    elif name == "cable_stack":  # the station; origin on the floor at the front face, tower towards -Y
        out.append(box("tower", (0.42, 0.3, 2.3), (0, -0.15, 1.15), frame, 0.01))
        for i in range(10):
            out.append(box(f"plate{i}", (0.26, 0.1, 0.035), (0, 0.06, 0.2 + i * 0.04), iron))
        out.append(box("arm", (0.1, 0.42, 0.08), (0, 0.21, 2.2), frame))
        out.append(cylinder("pulley", 0.045, 0.03, "X", (0, 0.42, 2.17), steel, 20))
        out.append(box("low_arm", (0.1, 0.16, 0.08), (0, 0.08, 0.15), frame))
        out.append(cylinder("low_pulley", 0.04, 0.03, "X", (0, 0.13, 0.15), steel, 20))
    elif name == "step":  # calf-raise block, origin on the floor at its centre
        out.append(box("block", (0.5, 0.3, 0.1), (0, 0, 0.05), pad, 0.01))
    elif name == "kettlebell":  # origin at the handle (in the hand); the bell hangs below
        out.append(sphere("bell", (0, 0, -0.13), (0.085, 0.085, 0.08), iron))
        out.append(cylinder("grip", 0.013, 0.12, "X", (0, 0, 0), iron, 12))
        for x in (-1, 1):
            out.append(cylinder(f"horn{x}", 0.012, 0.09, "Z", (0.06 * x, 0, -0.045), iron, 10))
    elif name == "ez_bar":  # 1.25 m curl bar with plates, origin at its centre
        out.append(cylinder("bar", 0.0125, 1.25, "X", m=steel))
        for x in (-1, 1):
            out.append(cylinder(f"plate{x}", 0.11, 0.035, "X", (0.5 * x, 0, 0), iron, 32))
    elif name == "short_bar":  # 1.2 m fixed bar (smith machine / landmine handle), origin at its centre
        out.append(cylinder("bar", 0.0125, 1.2, "X", m=steel))
    elif name == "plate":  # a weight plate held flat in both hands, origin at its centre
        out.append(cylinder("plate", 0.17, 0.04, "Y", m=iron, verts=40))
    elif name == "med_ball":  # medicine ball held in both hands, origin at its centre
        out.append(sphere("ball", (0, 0, 0), (0.12, 0.12, 0.12), mat("ball", (0.55, 0.16, 0.12), rough=0.8)))
    elif name == "exercise_ball":  # stability ball on the floor, origin under it
        out.append(sphere("ball", (0, 0, 0.32), (0.32, 0.32, 0.32), mat("ballb", (0.25, 0.42, 0.7), rough=0.5)))
    elif name == "foam_roller":  # on the floor across the body (along X), origin under it
        out.append(cylinder("roller", 0.075, 0.9, "X", (0, 0, 0.075), mat("foam", (0.2, 0.32, 0.45), rough=0.9), 24))
    elif name == "band":  # an elastic band, unit length along +Y (stretched by its prop bone)
        out.append(cylinder("band", 0.008, 1.0, "Y", (0, 0.5, 0), mat("bandm", (0.85, 0.3, 0.25), rough=0.7), 8))
    elif name == "upright_bench":  # seat with a back rest, origin on the floor under the seat's front
        out.append(box("seat", (0.32, 0.36, 0.07), (0, 0.18, 0.43), pad, 0.015))
        out.append(box("back", (0.32, 0.07, 0.62), (0, 0.38, 0.8), pad, 0.015))
        out.append(box("post", (0.06, 0.06, 0.4), (0, 0.2, 0.2), frame))
        out.append(box("foot", (0.45, 0.5, 0.05), (0, 0.2, 0.025), frame))
    elif name == "incline_bench":  # 45° back rest, origin on the floor under the seat's front
        out.append(box("seat", (0.32, 0.36, 0.07), (0, 0.18, 0.43), pad, 0.015))
        bk = box("back", (0.32, 0.07, 0.95), (0, 0, 0), pad, 0.015)
        bk.rotation_euler = (math.radians(-45), 0, 0)
        bk.location = (0, 0.62, 0.78)
        out.append(bk)
        out.append(box("post", (0.06, 0.06, 0.4), (0, 0.25, 0.2), frame))
        out.append(box("foot", (0.45, 0.9, 0.05), (0, 0.45, 0.025), frame))
    elif name == "decline_bench":  # pad sloping down towards the head (+Y), origin on the floor under the hips
        pd = box("pad", (0.3, 1.2, 0.07), (0, 0, 0), pad, 0.015)
        pd.rotation_euler = (math.radians(-20), 0, 0)
        pd.location = (0, 0.3, 0.42)
        out.append(pd)
        out.append(cylinder("roll", 0.05, 0.3, "X", (0, -0.45, 0.48), pad, 16))
        for y, h in ((-0.3, 0.55), (0.65, 0.2)):
            out.append(box(f"post{y}", (0.06, 0.06, h), (0, y, h / 2), frame))
    elif name == "preacher":  # angled arm pad on a seat, origin on the floor under the seat
        out.append(box("seat", (0.32, 0.32, 0.07), (0, 0, 0.5), pad, 0.015))
        ap = box("armpad", (0.42, 0.06, 0.34), (0, 0, 0), pad, 0.015)
        ap.rotation_euler = (math.radians(40), 0, 0)
        ap.location = (0, -0.36, 0.86)
        out.append(ap)
        out.append(box("post", (0.06, 0.06, 0.72), (0, -0.25, 0.36), frame))
        out.append(box("foot", (0.45, 0.6, 0.05), (0, -0.1, 0.025), frame))
    elif name == "dip_bars":  # parallel bars, origin on the floor between them
        for x in (-0.27, 0.27):
            out.append(cylinder(f"bar{x}", 0.02, 0.6, "Y", (x, 0, 1.2), steel))
            for y in (-0.25, 0.25):
                out.append(box(f"leg{x}{y}", (0.05, 0.05, 1.2), (x * 1.08, y, 0.6), frame))
    elif name == "box":  # plyo / step-up box, origin on the floor at its front-centre (box towards -Y)
        out.append(box("box", (0.6, 0.45, 0.45), (0, -0.225, 0.225), mat("wood", (0.55, 0.42, 0.28), rough=0.8), 0.01))
    elif name == "machine":  # generic selectorised machine: seat, back and weight stack, origin under the seat
        out.append(box("seat", (0.4, 0.4, 0.08), (0, 0.05, 0.45), pad, 0.015))
        out.append(box("back", (0.4, 0.08, 0.7), (0, 0.32, 0.85), pad, 0.015))
        out.append(box("frame", (0.08, 0.6, 0.06), (0, 0.15, 0.2), frame))
        out.append(box("tower", (0.36, 0.25, 1.9), (0, 0.65, 0.95), frame, 0.01))
        for i in range(8):
            out.append(box(f"plate{i}", (0.24, 0.1, 0.035), (0, 0.5, 0.2 + i * 0.04), iron))
    elif name == "leg_press":  # 45° sled, origin under the seat; the foot plate is a separate prop
        bk = box("back", (0.45, 0.08, 0.8), (0, 0, 0), pad, 0.015)
        bk.rotation_euler = (math.radians(-60), 0, 0)
        bk.location = (0, 0.42, 0.55)
        out.append(bk)
        out.append(box("seat", (0.45, 0.4, 0.07), (0, 0.05, 0.34), pad, 0.015))
        out.append(box("frame", (0.5, 1.9, 0.06), (0, -0.6, 0.12), frame))
    elif name == "foot_plate":  # leg press plate, origin at its centre (pushed by the feet)
        out.append(box("plate", (0.6, 0.05, 0.45), (0, 0, 0), frame, 0.01))
    elif name == "bike":  # stationary bike, origin on the floor under the saddle
        out.append(box("saddle", (0.16, 0.26, 0.05), (0, 0, 0.98), pad, 0.015))
        out.append(box("post", (0.05, 0.05, 0.6), (0, -0.05, 0.65), frame))
        out.append(box("frame", (0.08, 0.95, 0.08), (0, -0.4, 0.33), frame))
        out.append(cylinder("flywheel", 0.25, 0.06, "X", (0, -0.65, 0.4), iron, 32))
        out.append(box("stem", (0.05, 0.05, 0.75), (0, -0.85, 0.78), frame))
        out.append(cylinder("bars", 0.018, 0.5, "X", (0, -0.78, 1.15), steel))
        out.append(box("base", (0.5, 1.2, 0.05), (0, -0.4, 0.025), frame))
    elif name == "treadmill":  # deck, origin on the floor at the deck's centre
        out.append(box("deck", (0.7, 1.7, 0.1), (0, 0.2, 0.05), pad, 0.01))
        for x in (-0.38, 0.38):
            out.append(box(f"rail{x}", (0.05, 0.05, 1.1), (x, -0.55, 0.55), frame))
        out.append(box("console", (0.8, 0.25, 0.12), (0, -0.62, 1.15), frame))
    elif name == "rower":  # rowing machine, origin on the rail under the seat at the catch
        out.append(box("rail", (0.12, 2.2, 0.06), (0, 0.3, 0.3), frame))
        out.append(box("seat", (0.3, 0.3, 0.06), (0, 0.05, 0.36), pad, 0.015))
        out.append(cylinder("fan", 0.28, 0.2, "Y", (0, -0.9, 0.42), iron, 32))
        out.append(box("feet", (0.4, 0.1, 0.2), (0, -0.55, 0.3), frame))
    elif name == "sled":  # push sled, origin on the floor at its centre
        out.append(box("base", (0.6, 0.8, 0.08), (0, 0, 0.04), frame))
        for x in (-0.25, 0.25):
            out.append(box(f"post{x}", (0.05, 0.05, 1.0), (x, 0.3, 0.5), steel))
        out.append(cylinder("plates", 0.22, 0.2, "Z", (0, -0.1, 0.18), iron, 32))
    elif name == "tire":  # big tyre lying flat, origin on the floor at its centre
        out.append(cylinder("tire", 0.65, 0.35, "Z", (0, 0, 0.175), mat("rubber", (0.06, 0.06, 0.06), rough=0.9), 40))
    elif name == "stone":  # atlas stone held in both hands, origin at its centre
        out.append(sphere("stone", (0, 0, 0), (0.24, 0.24, 0.24), mat("stoneg", (0.5, 0.5, 0.48), rough=0.9)))
    elif name == "hammer":  # sledgehammer, origin at the grip, head along -Y... the handle points along +Y
        out.append(cylinder("handle", 0.016, 0.85, "Y", (0, 0.4, 0), mat("wood", (0.55, 0.42, 0.28), rough=0.8), 12))
        out.append(box("head", (0.08, 0.08, 0.2), (0, 0.84, 0), iron))
    elif name == "trap_bar":  # hexagonal bar, origin between the handles
        for x in (-0.3, 0.3):
            out.append(cylinder(f"rail{x}", 0.015, 0.75, "Y", (x, 0, 0), steel))
            out.append(cylinder(f"sleeve{x}", 0.025, 0.4, "X", (x * 1.9, 0, 0), steel))
            out.append(cylinder(f"plate{x}", 0.225, 0.05, "X", (x * 2.1, 0, 0), iron, 48))
        for y in (-0.37, 0.37):
            out.append(cylinder(f"end{y}", 0.015, 0.6, "X", (0, y, 0), steel))
    elif name == "rope":  # climbing rope hanging from 4 m, origin on the floor under it
        out.append(cylinder("rope", 0.019, 4.0, "Z", (0, 0, 2.0), mat("hemp", (0.62, 0.5, 0.32), rough=0.95), 12))
    elif name == "mat":  # exercise mat, origin at its centre on the floor
        out.append(box("mat", (0.6, 1.8, 0.01), (0, 0, 0.005), mat("matc", (0.3, 0.33, 0.38), rough=0.9)))
    return out


def sphere(name: str, loc, radii, m=None):
    o = ellipsoid(name, Vector(loc), radii, segs=20, rings=12)
    if m:
        o.data.materials.append(m)
    return o


# ---------------------------------------------------------------- animation
def rest_rot(rig: bpy.types.Object, bname: str) -> Matrix:
    return rig.data.bones[bname].matrix_local.to_3x3()


def joint_quat(rig: bpy.types.Object, bname: str, spec) -> Quaternion:
    """spec: [(axis, degrees), ...] about the body's axes (X left-right, Y back-front, Z up),
    applied in order, relative to the parent; converted to the bone's local rotation."""
    rw = Matrix.Identity(3)
    for axis, deg in spec:
        rw = Matrix.Rotation(math.radians(deg), 3, axis) @ rw
    rest = rest_rot(rig, bname)
    return (rest.inverted() @ rw @ rest).to_quaternion()


def _ease(t: float) -> float:
    return 0.5 - 0.5 * math.cos(math.pi * t)  # slow in, slow out, like a controlled rep


def _end_point(pb, end) -> Vector:
    if end == "head":
        return pb.head
    if end == "tail":
        return pb.tail
    return pb.head.lerp(pb.tail, float(end))


def _contact_targets(rig: bpy.types.Object, pose: dict) -> list:
    out = []
    for bone, end, target in pose.get("_contacts", []):
        b = rig.data.bones[bone]
        rest = b.head_local if end == "head" else b.tail_local if end == "tail" else b.head_local.lerp(b.tail_local, float(end))
        out.append((bone, end, rest.copy() if target == "rest" else target))
    return out


def _ik_targets(rig, pose: dict) -> dict:
    out = {}
    for end, target in pose.get("_ik", {}).items():
        out[end] = rig.data.bones[end].head_local.copy() if target == "rest" else Vector(target)
    return out


def _apply(rig, quats: dict, loc: Vector, pivot: float) -> None:
    for name, q in quats.items():
        rig.pose.bones[name].rotation_quaternion = q
    hips = rig.pose.bones["hips"]
    if pivot:
        hips.rotation_quaternion = joint_quat(rig, "hips", [("X", pivot)]) @ quats["hips"]
    hips.location = rest_rot(rig, "hips").inverted() @ loc
    bpy.context.view_layer.update()


def solve_contacts(rig, quats: dict, cons: list, loc: Vector, pivot: bool) -> tuple[Vector, float, float]:
    """Move the hips (and with `pivot`, tip the whole body about X) so every contact point sits on
    its target: least squares, Gauss-Newton on finite differences. Returns loc, angle, max error."""

    def resid(x):
        _apply(rig, quats, Vector(x[:3]), x[3] if pivot else 0.0)
        r = []
        for bone, end, tgt in cons:
            pb = rig.pose.bones[bone]
            pnt = rig.matrix_world @ _end_point(pb, end)
            r += [pnt[i] - tgt[i] for i in range(3) if tgt[i] is not None]
        return r

    x = [*loc, 0.0] if pivot else [*loc]
    n = len(x)
    for _ in range(15):
        r0 = resid(x)
        if max(abs(v) for v in r0) < 1e-4:
            break
        J = []
        for j in range(n):
            h = 1e-3 if j < 3 else 0.05
            xx = list(x)
            xx[j] += h
            J.append([(a - b) / h for a, b in zip(resid(xx), r0)])
        A = Matrix([[sum(J[i][k] * J[j][k] for k in range(len(r0))) + (1e-6 if i == j else 0) for j in range(n)] for i in range(n)])
        g = Vector([sum(J[i][k] * r0[k] for k in range(len(r0))) for i in range(n)])
        dx = A.inverted() @ g
        x = [x[i] - dx[i] for i in range(n)]
    err = max(abs(v) for v in resid(x))
    return Vector(x[:3]), (x[3] if pivot else 0.0), err


# body surface, roughly, as spheres on bones (rest-pose centre, radius): what touches the floor or a
# seat when the figure lies, kneels or sits. Named groups for `floor=(height, [names])`.
SURFACE: dict[str, list[tuple[str, tuple[float, float, float], float]]] = {
    "pelvis": [("hips", (0, 0.03, 0.92), 0.11)],
    "back": [("spine", (0, 0.02, 1.1), 0.115), ("chest", (0, 0.01, 1.28), 0.135), ("chest", (0.1, 0.04, 1.36), 0.09), ("chest", (-0.1, 0.04, 1.36), 0.09)],
    "head": [("head", (0, 0, 1.63), 0.1)],
    "elbows": [("forearm_L", (0.235, 0.0, 1.125), 0.04), ("forearm_R", (-0.235, 0.0, 1.125), 0.04)],
    "hands": [("hand_L", (0.258, -0.022, 0.83), 0.035), ("hand_R", (-0.258, -0.022, 0.83), 0.035)],
    "thighs": [("thigh_L", (0.1, 0.0, 0.72), 0.075), ("thigh_R", (-0.1, 0.0, 0.72), 0.075)],
    "knees": [("shin_L", (0.105, -0.005, 0.51), 0.055), ("shin_R", (-0.105, -0.005, 0.51), 0.055)],
    "shins": [("shin_L", (0.108, 0.01, 0.3), 0.05), ("shin_R", (-0.108, 0.01, 0.3), 0.05)],
    "feet": [("foot_L", (0.11, 0.03, 0.05), 0.05), ("foot_R", (-0.11, 0.03, 0.05), 0.05),
             ("foot_L", (0.115, -0.13, 0.025), 0.025), ("foot_R", (-0.115, -0.13, 0.025), 0.025)],
}


def lowest(rig, groups) -> float:
    z = 9.0
    for g in groups or SURFACE:
        for bone, c, r in SURFACE[g]:
            pb = rig.pose.bones[bone]
            p = rig.matrix_world @ pb.matrix @ rig.data.bones[bone].matrix_local.inverted() @ Vector(c)
            z = min(z, p.z - r)
    return z


CHAINS = {"foot": ("thigh", "shin"), "hand": ("upperarm", "forearm")}


def _turn_bone(pb, cur: Vector, new: Vector) -> None:
    rot = cur.rotation_difference(new).to_matrix().to_4x4()
    h = pb.matrix.translation.copy()
    pb.matrix = Matrix.Translation(h) @ rot @ Matrix.Translation(-h) @ pb.matrix
    bpy.context.view_layer.update()


def ik_two_bone(rig, end: str, target) -> float:
    """Put the end bone's head (ankle, wrist) on `target` by turning the two bones above it in the
    plane they already bend in; the end bone keeps its orientation (a flat foot stays flat).
    Returns the distance left over (non-zero only when the target is out of reach)."""
    kind, side = end.split("_")
    a_name, b_name = (f"{n}_{side}" for n in CHAINS[kind])
    pa, pbb, pe = rig.pose.bones[a_name], rig.pose.bones[b_name], rig.pose.bones[end]
    # an ankle put at floor height gets a flat foot; otherwise the end bone keeps its posed angle
    keep = rig.data.bones[end].matrix_local.to_3x3() if kind == "foot" and Vector(target).z <= 0.1 else pe.matrix.to_3x3()
    H, K0, E0 = pa.head.copy(), pbb.head.copy(), pe.head.copy()
    la, lb = (K0 - H).length, (E0 - K0).length
    T = Vector(target)
    d = max(abs(la - lb) + 1e-4, min((T - H).length, la + lb - 1e-4))
    u = (T - H).normalized()
    pole = (K0 - H) - u * (K0 - H).dot(u)
    if pole.length < 1e-6:
        pole = Vector((0, -1, 0)) if kind == "foot" else Vector((0, 1, 0))
    v = pole.normalized()
    ang = math.acos(max(-1.0, min(1.0, (la * la + d * d - lb * lb) / (2 * la * d))))
    K = H + la * (math.cos(ang) * u + math.sin(ang) * v)
    _turn_bone(pa, K0 - H, K - H)
    _turn_bone(pbb, pe.head - pbb.head, (H + u * d) - pbb.head)
    pe.matrix = Matrix.Translation(pe.head) @ keep.to_4x4()
    bpy.context.view_layer.update()
    return (pe.head - T).length


def _grip(rig, bone: str, along: float) -> Vector:
    return rig.matrix_world @ rig.pose.bones[bone].matrix @ Vector((0, along, 0))


def prop_plan(spec: dict) -> dict[int, str]:
    """equipment index -> prop bone, for equipment that moves with both hands or stretches."""
    plan, free = {}, list(PROPS)
    for i, eq in enumerate(spec.get("equipment", [])):
        if eq.get("between") or eq.get("cable_to") is not None or eq.get("span"):
            plan[i] = free.pop(0)
    return plan


def _place_props(rig, spec: dict) -> None:
    eqs = spec.get("equipment", [])
    for i, prop in prop_plan(spec).items():
        eq = eqs[i]
        pb = rig.pose.bones[prop]
        rest = rig.data.bones[prop].matrix_local.to_3x3()
        if eq.get("between"):
            a, b = (_grip(rig, n, eq.get("along", 0.05)) for n in eq["between"])
            x = (a - b).normalized()  # from the right hand to the left: the bar's +X at rest
            y = Vector((0, 0, 1)).cross(x).normalized()
            z = x.cross(y)
            m3 = Matrix((x, y, z)).transposed()
            pb.matrix = Matrix.Translation((a + b) / 2) @ (m3 @ rest).to_4x4()
        else:  # a cable from a fixed pulley to the middle of another prop's equipment
            src = Vector(eq["loc"]) if not eq.get("span") else _grip(rig, eq["span"][0], 0.05)
            if eq.get("span"):  # a band stretched from one hand to the other
                dst = _grip(rig, eq["span"][1], 0.05)
            elif isinstance(eq["cable_to"], str):  # straight to one hand (a single handle)
                dst = _grip(rig, eq["cable_to"], 0.05)
            else:
                other = eqs[eq["cable_to"]]
                dst = sum((_grip(rig, n, other.get("along", 0.05)) for n in other["between"]), Vector()) / 2
            dvec = dst - src
            rot = Vector((0, 1, 0)).rotation_difference(dvec.normalized()).to_matrix()
            m3 = rot @ Matrix.Diagonal((1.0, dvec.length, 1.0))
            pb.matrix = Matrix.Translation(src) @ (m3 @ rest).to_4x4()
        bpy.context.view_layer.update()


BAKE_STEP = 2  # frames between baked keys (contacts are solved on every one)


def build_clip(rig: bpy.types.Object, cid: str, spec: dict) -> dict:
    """Key poses are joint rotations; frames in between are eased (cosine) and baked every
    BAKE_STEP frames so contact points (feet, hands) stay planted through the whole movement."""
    sc = bpy.context.scene
    act = bpy.data.actions.new(cid)
    rig.animation_data_create()
    rig.animation_data.action = act
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
    root = spec.get("root", {})  # whole-figure placement (lying, hanging), applied to hips
    keys = []
    for t, pose in spec["keys"]:
        quats = {}
        for pb in rig.pose.bones:
            spec_b = pose.get(pb.name, [])
            if pb.name == "hips" and root.get("rot"):
                spec_b = spec_b + root["rot"]  # the whole-body orientation is applied last (outermost)
            quats[pb.name] = joint_quat(rig, pb.name, spec_b)
        loc = Vector(root.get("loc", (0, 0, 0))) + Vector(pose.get("hips_loc", (0, 0, 0)))
        keys.append({"f": round(t * FPS), "quats": quats, "loc": loc, "cons": _contact_targets(rig, pose),
                     "pivot": bool(pose.get("_solve_root")), "ik": _ik_targets(rig, pose), "floor": pose.get("_floor"),
                     "air": pose.get("_contacts", None) == []})  # an explicit empty contact list: off the ground
    worst = 0.0
    last = keys[-1]["f"]
    frames = sorted(set(range(0, last + 1, BAKE_STEP)) | {k["f"] for k in keys})
    for f in frames:
        i = max(j for j, k in enumerate(keys) if k["f"] <= f)
        a, b = keys[i], keys[min(i + 1, len(keys) - 1)]
        t = 0.0 if b["f"] == a["f"] else _ease((f - a["f"]) / (b["f"] - a["f"]))
        quats = {n: a["quats"][n].slerp(b["quats"][n], t) for n in a["quats"]}
        loc = a["loc"].lerp(b["loc"], t)
        # IK targets present in both keys glide between them (a stepping foot); others switch midway
        ik = {e: (a["ik"][e].lerp(b["ik"][e], t) if e in b["ik"] else a["ik"][e]) for e in a["ik"]} if t < 0.5 else \
             {e: (a["ik"][e].lerp(b["ik"][e], t) if e in a["ik"] else b["ik"][e]) for e in b["ik"]}
        # contacts hold the body where its planted points are; between a grounded key and an
        # airborne one (a jump) they let go. A contact on a limb end that also has an IK target
        # follows that target, so the hips come along with a stepping foot.
        # a point is held through a transition only if both keys hold it (a foot that lifts off or
        # lands is free in between)
        held = {bone for bone, _, _ in b["cons"]} & {bone for bone, _, _ in a["cons"]}
        if t == 0.0:  # on a key: exactly that key's contacts
            cons = a["cons"]
        else:
            cons = [] if a["air"] or b["air"] else [c for c in (a["cons"] if t < 0.5 else b["cons"]) if c[0] in held]
        cons = [(bone, end, tuple(None if c is None else ik[bone][i] for i, c in enumerate(tg)) if (bone in ik and end == "head") else tg)
                for bone, end, tg in cons]
        pivot = 0.0
        if cons:
            loc, pivot, _ = solve_contacts(rig, quats, cons, loc, a["pivot"] or b["pivot"])
        _apply(rig, quats, loc, pivot)
        fl = a["floor"] if t < 0.5 or b["floor"] is None else b["floor"]
        if fl is not None:  # rest the lowest part of the body on the floor / seat
            h0, groups = fl
            loc = loc + Vector((0, 0, h0 - lowest(rig, groups)))
            _apply(rig, quats, loc, pivot)
        # limb ends on fixed points; a point out of reach moves the body towards it (it sinks or
        # leans a little further) and the limbs reach again
        for _ in range(6):
            gaps = []
            for end, tgt in ik.items():
                ik_two_bone(rig, end, tgt)
                gap = Vector(tgt) - rig.pose.bones[end].head
                if gap.length > 0.002:
                    gaps.append(gap)
            if not gaps:
                break
            loc = loc + sum(gaps, Vector()) / len(gaps)
            _apply(rig, quats, loc, pivot)
        for end, tgt in ik.items():
            miss = ik_two_bone(rig, end, tgt)
            if miss > 0.01 and os.environ.get("F3D_DEBUG"):
                print(f"  {cid} f{f} {end}: {miss * 100:.1f} cm out of reach")
            worst = max(worst, miss)
        # how far each held point ended up from where it is held (after the limbs reached)
        for bone, end, tgt in cons:
            pnt = rig.matrix_world @ _end_point(rig.pose.bones[bone], end)
            drift = math.sqrt(sum((pnt[i] - tgt[i]) ** 2 for i in range(3) if tgt[i] is not None))
            if drift > 0.01 and os.environ.get("F3D_DEBUG"):
                print(f"  {cid} f{f} {bone}.{end}: {drift * 100:.1f} cm off")
            worst = max(worst, drift)
        _place_props(rig, spec)
        for pb in rig.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f)
        rig.pose.bones["hips"].keyframe_insert("location", frame=f)
        for prop in prop_plan(spec).values():
            rig.pose.bones[prop].keyframe_insert("location", frame=f)
            rig.pose.bones[prop].keyframe_insert("scale", frame=f)
    for fc in _fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    sc.frame_start, sc.frame_end = 0, last
    return {"frames": last, "duration": last / FPS, "contact_error_cm": round(worst * 100, 2)}


def _fcurves(act):
    if hasattr(act, "fcurves"):
        return list(act.fcurves)
    out = []  # layered actions (Blender 4.4+)
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for bag in strip.channelbags:
                out += list(bag.fcurves)
    return out


def add_attach_points(rig: bpy.types.Object, spec: dict) -> list[dict]:
    """Empties named eq_<equipment>_<n> where each piece of equipment sits: on a prop bone (held in
    both hands, a cable), on a bone (a dumbbell in the hand, a bar on the back) or in the world.
    The viewer copies each empty's transform under the figure's bone of the same name."""
    out = []
    sc = bpy.context.scene
    sc.frame_set(0)
    bpy.context.view_layer.update()
    plan = prop_plan(spec)
    for i, eq in enumerate(spec.get("equipment", [])):
        e = bpy.data.objects.new(f"eq_{eq['model']}_{i}", None)
        sc.collection.objects.link(e)
        turn = Matrix.Rotation(math.radians(eq.get("rot_z", 0)), 4, "Z")
        bone = plan.get(i) or eq.get("bone")
        if i in plan:
            pb = rig.pose.bones[bone]
            rest = rig.data.bones[bone].matrix_local.to_3x3().to_4x4()
            world = rig.matrix_world @ pb.matrix @ rest.inverted()
        elif eq.get("at"):
            world = Matrix.Translation(rig.matrix_world @ rig.pose.bones[bone].matrix @ Vector(eq["at"])) @ turn
        else:
            world = Matrix.Translation(Vector(eq.get("loc", (0, 0, 0)))) @ turn
        if bone:
            e.parent = rig
            e.parent_type = "BONE"
            e.parent_bone = bone
        e.matrix_world = world
        out.append({"model": eq["model"], "node": e.name, "bone": bone})
    return out


def export(path: str, objs: list[bpy.types.Object], animations: bool) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=animations, export_skins=True, export_texcoords=False, export_extras=True, export_materials="EXPORT",
        export_animation_mode="ACTIONS" if animations else "ACTIVE_ACTIONS", export_def_bones=False,
        export_anim_single_armature=True, export_force_sampling=True, export_optimize_animation_size=True,
    )


def preview(cid: str) -> None:
    """A few PNG frames of one clip, to check the movement by eye (Cycles on the CPU)."""
    reset()
    rig = make_armature()
    build_body()
    skin(rig)
    meta = build_clip(rig, cid, CLIPS[cid])
    sc = bpy.context.scene
    for eq in add_attach_points(rig, CLIPS[cid]):
        for o in build_equipment(eq["model"]):
            o.parent = bpy.data.objects[eq["node"]]
            o.matrix_parent_inverse = Matrix.Identity(4)
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    light.data.energy = 3.5
    light.rotation_euler = (math.radians(50), 0, math.radians(30))
    sc.collection.objects.link(light)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sc.world = world
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 12
    sc.cycles.device = "CPU"
    sc.render.resolution_x, sc.render.resolution_y = 360, 360
    target = Vector(CLIPS[cid].get("target", (0, 0, 0.95)))
    os.makedirs(OUT, exist_ok=True)
    views = (("q", Vector((2.3, -2.3, 0))), ("side", Vector((3.2, 0, 0))), ("front", Vector((0, -3.2, 0))))
    n = int(os.environ.get("F3D_FRAMES", "3"))
    for view, d in views:
        cam.location = target + d + Vector((0, 0, 0.25))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        for k in range(n):
            f = round(meta["frames"] * k / (2 * max(n - 1, 1)))  # first half of the loop: start → peak
            sc.frame_set(f)
            sc.render.filepath = os.path.join(OUT, f"{cid}-{view}-{k}.png")
            bpy.ops.render.render(write_still=True)


def stills(out: str) -> None:
    """The no-WebGL fallback: one image per movement (start and hardest point, side by side), from
    the movement's own camera angle. Neutral figure: a family movement serves several exercises
    with different muscles, so the muscles are listed next to it instead. Transparent background."""
    os.makedirs(out, exist_ok=True)
    k, n = SHARD
    for cid in used_clips()[k::n]:
        reset()
        rig = make_armature()
        build_body()
        skin(rig)
        spec = CLIPS[cid]
        build_clip(rig, cid, spec)
        for eq in add_attach_points(rig, spec):
            for o in build_equipment(eq["model"]):
                o.parent = bpy.data.objects[eq["node"]]
                o.matrix_parent_inverse = Matrix.Identity(4)
        sc = bpy.context.scene
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        cam.data.lens = 50
        sc.collection.objects.link(cam)
        sc.camera = cam
        for name, energy, rot in (("key", 3.2, (50, 0, 35)), ("fill", 1.2, (60, 0, -120))):
            light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
            light.data.energy = energy
            light.rotation_euler = tuple(math.radians(a) for a in rot)
            sc.collection.objects.link(light)
        world = bpy.data.worlds.new("w")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
        sc.world = world
        sc.render.engine = "CYCLES"
        sc.cycles.samples = 16
        sc.cycles.device = "CPU"
        sc.render.film_transparent = True
        sc.render.resolution_x, sc.render.resolution_y = 300, 360
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGBA"
        az, el = (math.radians(a) for a in CAMERA.get(cid, (35, 8)))
        target = Vector(spec.get("target", (0, 0, 0.95)))
        d = 3.6
        cam.location = target + Vector((d * math.sin(az) * math.cos(el), -d * math.cos(az) * math.cos(el), d * math.sin(el)))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        frames = [0, round(spec.get("peak", spec["keys"][1][0]) * FPS)]
        for i, f in enumerate(frames):
            sc.frame_set(f)
            sc.render.filepath = os.path.join(out, f".{cid}-{i}.png")
            bpy.ops.render.render(write_still=True)
    print("stills ->", out)


def sheet(out: str, cids: list[str]) -> None:
    """Quick look (Workbench, no lighting setup): start and peak of each clip from its camera, plus a
    side view of the peak, as PNGs <clip>.png in `out`. For checking many generated movements."""
    from families import CAMERA
    os.makedirs(out, exist_ok=True)
    for cid in cids:
        spec = CLIPS[cid]
        reset()
        rig = make_armature()
        build_body()
        skin(rig)
        meta = build_clip(rig, cid, spec)
        for eq in add_attach_points(rig, spec):
            for o in build_equipment(eq["model"]):
                o.parent = bpy.data.objects[eq["node"]]
                o.matrix_parent_inverse = Matrix.Identity(4)
        floor = box("floor", (4, 4, 0.002), (0, 0, -0.001), mat("floorm", (0.85, 0.85, 0.85)))
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"  # (Workbench needs a GPU)
        sc.cycles.samples = 6
        sc.cycles.use_denoising = False
        sc.cycles.device = "CPU"
        sc.cycles.max_bounces = 2
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        sun.data.energy = 3.5
        sun.rotation_euler = (math.radians(40), 0, math.radians(30))
        sc.collection.objects.link(sun)
        world = bpy.data.worlds.new("w")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
        sc.world = world
        sc.render.resolution_x, sc.render.resolution_y = int(os.environ.get("SHEET_W", 260)), int(os.environ.get("SHEET_H", 300))
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        cam.data.lens = 48
        sc.collection.objects.link(cam)
        sc.camera = cam
        target = Vector(spec.get("target", (0, 0, 0.95)))
        peak = round(spec.get("peak", spec["keys"][1][0]) * FPS)
        a0, e0 = CAMERA.get(cid, (35, 8))
        shots = [(0, a0, e0), (peak, a0, e0), (peak, a0 + 90, 10)]
        pick = [int(v) for v in os.environ.get("SHEET_SHOTS", "0,1,2").split(",")]
        for k, (f, az, el) in enumerate(shots):
            if k not in pick:
                continue
            az, el = math.radians(az), math.radians(el)
            d = 3.6
            cam.location = target + Vector((d * math.sin(az) * math.cos(el), -d * math.cos(az) * math.cos(el), d * math.sin(el)))
            cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
            sc.frame_set(f)
            sc.render.filepath = os.path.join(out, f".{cid}-{k}.png")
            bpy.ops.render.render(write_still=True)
        print(f"SHEET {cid} frames={meta['frames']} err={meta['contact_error_cm']}")


def main() -> None:
    if "--sheet" in sys.argv:
        ids = sys.argv[sys.argv.index("--sheet") + 1]
        return sheet(OUT, list(CLIPS) if ids == "all" else ids.split(","))
    if PREVIEW:
        return preview(PREVIEW)
    if "--stills" in sys.argv:
        return stills(OUT)
    k, n = SHARD
    manifest: dict = {"version": 2, "fps": FPS, "bones": list(BONES), "muscles": MUSCLES, "regions": {}, "clips": {}, "equipment": []}
    ids = used_clips()
    if k == 0:  # figure and equipment
        reset()
        rig = make_armature()
        build_body()
        skin(rig)
        manifest["regions"] = {p["name"]: p["muscle"] for p in PARTS}
        export(os.path.join(OUT, "figure.glb"), [rig, *[p["obj"] for p in PARTS]], animations=False)
        names = sorted({e["model"] for c in ids for e in CLIPS[c].get("equipment", [])})
        for nm in names:
            reset()
            objs = build_equipment(nm)
            export(os.path.join(OUT, "equipment", f"{nm}.glb"), objs, animations=False)
        manifest["equipment"] = names
    # clips (armature + attachment empties only)
    for cid in ids[k::n]:
        spec = CLIPS[cid]
        reset()
        rig = make_armature()
        meta = build_clip(rig, cid, spec)
        points = add_attach_points(rig, spec)
        export(os.path.join(OUT, "clips", f"{cid}.glb"), [rig, *[bpy.data.objects[p["node"]] for p in points]], animations=True)
        tx, ty, tz = spec.get("target", (0, 0, 0.95))
        # camera look-at point in glTF / three.js axes (Y up, the figure faces +Z)
        manifest["clips"][cid] = {**meta, "equipment": points, "target": [tx, tz, -ty], "title": spec["title"],
                                  "peak": spec.get("peak", spec["keys"][1][0])}  # the hardest point of the rep, for a paused poster
    part = "manifest.json" if n == 1 else f"manifest.part{k}.json"
    with open(os.path.join(OUT, part), "w") as f:
        json.dump(manifest, f, indent=1)
    print("built", len(manifest["clips"]), "clips ->", OUT)


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(__file__))
    main()
