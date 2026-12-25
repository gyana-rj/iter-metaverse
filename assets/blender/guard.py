"""Builds the campus guards on the student's skeleton and exports guard.glb: two shirts, a peaked cap, grey hair, moustache and glasses to mix.

Run it:  blender --background --python assets/blender/guard.py

The game tints the shirt (cloth), trousers (jeans), skin, cap, and brows with moustache.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
import student  # noqa: E402
from smooth import BROW, CAP, CLOTH, FIXED, SKIN, bump, loft, oval, surface, tube  # noqa: E402
from student import BACK, DOWN, HEAD, OUT, SHOULDER, arm_weights, spine_weights  # noqa: E402

NAME = "GUARD"
MAX_NEAR, MAX_FAR, MAX_BYTES = 6_500, 1_300, 420_000
NAVY, BLACK, WHITE, GOLD, STEEL = "#1c2440", "#15161a", "#f1efe8", "#d2a63c", "#c9cdd2"

# A tucked-in shirt instead of a hoodie: the same rows, slimmer, and drawn in at the belt.
student.TORSO = [
    (0.880, 0.139, 0.104, 0.004, 0, 0.6), (0.895, 0.143, 0.107, 0.004, 0, 0.8), (0.905, 0.145, 0.109, 0.004, 0, 0.84), (0.915, 0.146, 0.110, 0.004, 0, 0.9),
    (0.930, 0.149, 0.113, 0.003, 0, 0.95), (0.955, 0.156, 0.119, 0.002, 0, 1), (1.005, 0.156, 0.119, 0.002, 0, 1), (1.070, 0.153, 0.115, 0.003, 0, 1),
    (1.140, 0.157, 0.118, 0.002, 0, 1), (1.205, 0.164, 0.122, 0.002, 0, 1), (1.265, 0.167, 0.119, 0.004, 0, 1), (1.318, 0.163, 0.108, 0.006, 0.006, 1), (1.360, 0.138, 0.090, 0.010, 0.016, 1),
    (1.392, 0.098, 0.070, 0.012, 0.006, 0.95), (1.405, 0.060, 0.056, 0.012, 0, 0.7),
]
# Half sleeves, open at the end.
student.SLEEVE = [
    (0.040, 0.057, 0.066, 1), (0.085, 0.060, 0.063, 1), (0.125, 0.059, 0.062, 1), (0.165, 0.059, 0.062, 1), (0.195, 0.060, 0.063, 1), (0.212, 0.061, 0.064, 0.93), (0.214, 0.062, 0.065, 0.86), (0.232, 0.062, 0.065, 0.86), (0.226, 0.050, 0.052, 0.5),
]
student.FAR_SLEEVE = (1, 4, 7, 8)
creases = student.folds
student.folds = lambda v, n: creases(v, n) * 0.45


def belly(v):
    """A comfortable stomach, for the older guard."""
    k = 0.050 * bump(v.z - 1.02, 0, 0.115, 1) * max(0, -v.y / 0.12) + 0.016 * bump(v.z - 1.02, 0, 0.13, 1)
    return (v.x * (1 + 0.8 * k), v.y - k, v.z) if abs(v.x) < 0.2 and 0.84 < v.z < 1.3 else v


def forearm(far):
    rows = [(0.17, 0.046, 0.048), (0.25, 0.043, 0.045), (0.30, 0.042, 0.045), (0.38, 0.038, 0.041), (0.46, 0.030, 0.032), (0.505, 0.026, 0.029)]
    if far:
        rows = rows[::2]
    return loft([oval(SHOULDER + DOWN * t, OUT * a, BACK * b, 6 if far else 10) for t, a, b in rows], [arm_weights(t) for t, *_ in rows], 1.0, SKIN)


def belt(far):
    n = 10 if far else 20
    ring = lambda z, k: oval((0, 0.004, z), (0.150 * k, 0, 0), (0, 0.1145 * k, 0), n, 0, 2.25)
    rows = [(0.893, 0.96), (0.893, 1.02), (0.930, 1.02), (0.930, 0.96)]
    parts = [loft([ring(z, k) for z, k in rows], [spine_weights(0.91)] * 4, BLACK, caps=(False, False))]
    if not far:
        parts.append(smooth.block((-0.026, 0.026), (-0.121, -0.111), (0.891, 0.932), weights="hips", shade=STEEL))
        parts.append(smooth.block((-0.015, 0.015), (-0.1225, -0.115), (0.901, 0.922), weights="hips", shade=BLACK))
    return parts


def painted(part, colour):
    part.shades = [smooth.tone(colour) for _ in part.verts]
    return part


def trimmings(cloth):
    """Collar, buttons, two pockets, shoulder flaps, name badge, and a whistle on its cord."""
    front = lambda x, z: ((x, -0.4, z), (0, 1, 0))
    patch = lambda x0, x1, z0, z1, lift, shade, region, cols=4, rows=3: cloth.sheet([front(x0 + (x1 - x0) * c / (cols - 1), z0 + (z1 - z0) * r / (rows - 1)) for r in range(rows) for c in range(cols)], cols, lift, 0.0005, shade, region)
    out = [patch(-0.013, 0.013, 0.94, 1.355, 0.0045, 0.95, CLOTH, 3, 7)]
    for i in range(5):
        p, _ = cloth.hit(*front(0, 0.985 + i * 0.075), 0.005)
        out.append(loft([[p + Vector((0.0055 * math.cos(a), -d, 0.0055 * math.sin(a))) for a in [math.tau * k / 6 for k in range(6)]] for d in (0, 0.003)], "chest", WHITE))
    for s in (1, -1):
        a, b = sorted((0.045 * s, 0.115 * s))
        out.append(patch(a, b, 1.135, 1.215, 0.004, 0.96, CLOTH))
        out.append(patch(a, b, 1.205, 1.232, 0.0075, 0.86, CLOTH))
        # A flap on each shoulder, navy with a gold bar.
        across = [((x * s, y, 1.7), (0, 0, -1)) for x in (0.100, 0.125, 0.150) for y in (-0.024, 0.004, 0.032)]
        out.append(painted(cloth.sheet(across, 3, 0.008, 0.004, 1, FIXED), NAVY))
        out.append(painted(cloth.sheet([((x * s, y, 1.7), (0, 0, -1)) for x in (0.138, 0.145) for y in (-0.020, 0.028)], 2, 0.011, 0.011, 1, FIXED), GOLD))
        # The collar's two points.
        path = [(0.062 * s, 0.045, 1.420), (0.066 * s, -0.010, 1.412), (0.045 * s, -0.056, 1.392), (0.016 * s, -0.082, 1.374), (0.030 * s, -0.100, 1.345)]
        out.append(tube(path, [(0.005, 0.017), (0.005, 0.019), (0.005, 0.021), (0.005, 0.021), (0.004, 0.006)], 6, (0, 0, 1), weights="chest", shade=0.9, region=CLOTH))
    out.append(painted(patch(-0.112, -0.048, 1.238, 1.262, 0.007, 1, FIXED), WHITE))   # the name badge, on the right as badges are
    out.append(painted(patch(-0.106, -0.054, 1.246, 1.253, 0.009, 1, FIXED, 3, 2), NAVY))
    cord = [cloth.hit(*front(x, z), 0.006)[0] for x, z in ((0.108, 1.325), (0.112, 1.29), (0.106, 1.25), (0.088, 1.222), (0.076, 1.235))]
    out.append(tube(cord, 0.0035, 5, (0, 1, 0), weights="chest", shade=WHITE))
    end = cloth.hit(*front(0.076, 1.215), 0.012)[0]
    out.append(loft([oval(end + Vector((x, 0, 0)), (0, 0.010, 0), (0, 0, 0.010), 8) for x in (-0.007, 0.007)], "chest", STEEL))
    out.append(smooth.block((end.x - 0.005, end.x + 0.005), (end.y - 0.004, end.y + 0.004), (end.z + 0.004, end.z + 0.026), weights="chest", shade=STEEL))
    return out


def boots(far):
    parts = student.shoe(far)
    for p in parts:
        p.shades = [smooth.tone(BLACK) * (0.8 + 0.5 * min(1, v.z / 0.08)) for v in p.verts]
    return parts


def peaked(far):
    """The flat-topped cap: a band, a wide crown, a badge and a black peak."""
    n = 10 if far else 24
    rows = [(1.604, 0.100, 0.108, 0.7), (1.602, 0.107, 0.115, 0.8), (1.640, 0.108, 0.116, 0.8), (1.643, 0.110, 0.118, 1), (1.676, 0.134, 0.143, 1), (1.690, 0.137, 0.146, 1.05), (1.704, 0.130, 0.139, 1.05), (1.712, 0.085, 0.09, 1), (1.713, 0.01, 0.01, 1)]
    if far:
        rows = [rows[i] for i in (1, 3, 5, 6, 8)]
    lean = lambda y: -0.13 * y  # higher in front
    ring = lambda z, a, b: [p + Vector((0, 0, lean(p.y) * (1 if z > 1.65 else 0.55))) for p in oval((0, 0.004, z), (a, 0, 0), (0, b, 0), n)]
    parts = [loft([ring(z, a, b) for z, a, b, _ in rows], "head", [s for *_, s in rows], CAP, caps=(False, True))]
    m, top, low = (4 if far else 10), [], []
    for j in range(3):
        for k in range(m + 1):
            a = math.radians(-64 + 128 * k / m)
            q = max(0, math.cos(a * 90 / 64)) ** 0.7
            p = Vector((0.106 * math.sin(a), 0.004 - 0.114 * math.cos(a), 1.612)) + Vector((0, -0.052, -0.026)) * (q * j / 2)
            top.append(p)
            low.append(p - Vector((0, 0, 0.006)))
    w = m + 1
    faces = [(j * w + k, j * w + k + 1, (j + 1) * w + k + 1, (j + 1) * w + k) for j in range(2) for k in range(m)]
    rim = [2 * w + k for k in range(w)]
    faces += [tuple(i + len(top) for i in f[::-1]) for f in faces] + [(a, b, b + len(top), a + len(top)) for a, b in zip(rim, rim[1:])]
    parts.append(smooth.Part(top + low, faces, "head", BLACK))
    if not far:
        shield = [(0, 0.020), (0.015, 0.014), (0.013, -0.006), (0, -0.017), (-0.013, -0.006), (-0.015, 0.014)]
        parts.append(loft([[Vector((x * k, y, 1.636 + z * k)) for x, z in shield] for k, y in ((1, -0.112), (1, -0.121), (0.6, -0.124))], "head", GOLD))
        parts.append(tube([(math.sin(a) * 0.110, 0.004 - math.cos(a) * 0.119, 1.617) for a in [math.radians(d) for d in range(-60, 61, 20)]], 0.0035, 4, weights="head", shade=GOLD))
    return parts


def moustache(tree, far):
    on = lambda x, z, lift: tree.ray_cast(HEAD + Vector((x, -0.3, z)), Vector((0, 1, 0)))[0] + Vector((0, -lift, 0))
    path = [(-0.037, -0.062, 0.35), (-0.026, -0.0535, 0.85), (-0.011, -0.0495, 1), (0, -0.0515, 0.8), (0.011, -0.0495, 1), (0.026, -0.0535, 0.85), (0.037, -0.062, 0.35)]
    return tube([on(x, z, 0.0015) for x, z, _ in path[::2 if far else 1]], [(0.0052 * k, 0.0082 * k) for *_, k in path[::2 if far else 1]], 4 if far else 7, (0, 0, 1), weights="head", region=BROW)


def glasses():
    out = []
    for s in (1, -1):
        ring = [Vector((0.0365 * s + 0.0235 * math.cos(a), -0.110, HEAD.z + 0.0185 * math.sin(a))) for a in [math.tau * k / 12 for k in range(13)]]
        out.append(tube(ring, 0.0019, 4, (0, 1, 0), weights="head", shade=BLACK))
        out.append(tube([(0.060 * s, -0.110, HEAD.z + 0.004), (0.092 * s, -0.060, HEAD.z + 0.006), (0.101 * s, 0.012, HEAD.z + 0.004)], 0.0019, 4, weights="head", shade=BLACK))
    out.append(tube([(-0.013, -0.110, HEAD.z + 0.004), (0, -0.112, HEAD.z + 0.007), (0.013, -0.110, HEAD.z + 0.004)], 0.0019, 4, weights="head", shade=BLACK))
    return out


def build():
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    rig = student.armature(group)
    rig.name = "guard_rig"
    mats = [smooth.material("guard", 0.85)]
    pair = lambda parts: [*parts, *(p.mirrored() for p in parts)]
    for far in (False, True):
        tail = "_far" if far else ""
        skin = student.skull(far)
        tree = surface([skin])
        scalp = student.Scalp(tree)
        make = lambda name, parts, around, **kw: smooth.mesh_object(group, name + tail, parts, mats, around, armature=rig, **kw)
        rest = [student.jeans(far), *pair([*boots(far), *student.hand(far), forearm(far)]), skin, student.neck(far), *student.face(tree, far)]
        make("guard", rest, [student.hoodie(far), *student.hair(scalp, "short", True, far)], reach=0.22, strength=0.75)
        for name, shape in (("shirt", None), ("shirt_belly", belly)):
            top = student.hoodie(far)
            if shape:
                top.move(shape)
            make(name, [top, *belt(far), *([] if far else trimmings(student.Cloth(top)))], rest, reach=0.22, strength=0.75)
        student.HAIR = "#8b8781"  # the others wear the student's own hair
        make("hair_grey", student.hair(scalp, "short", True, far), [skin, *peaked(far)], reach=0.1, strength=0.55, bone="head")
        make("guard_cap", peaked(far), [skin], reach=0.1, strength=0.5, bone="head")
        make("moustache", [moustache(tree, far)], [skin], reach=0.05, strength=0.4, bone="head")
        if not far:
            make("glasses", glasses(), [], reach=0.02, strength=0.1, bone="head")
    bpy.context.view_layer.update()
    return group


def check(group):
    tris = {o.name: smooth.triangles(o) for o in group.objects if o.type == "MESH"}
    print("triangles", tris)
    for tail, limit in (("", MAX_NEAR), ("_far", MAX_FAR)):
        most = tris["guard" + tail] + tris["shirt" + tail] + tris["hair_grey" + tail] + tris["guard_cap" + tail] + tris["moustache" + tail] + tris.get("glasses" + tail, 0)
        print("fullest guard" + tail, most)
        assert most < limit, f"{most} triangles, over {limit}"


if __name__ == "__main__":
    guards = build()
    check(guards)
    smooth.export(guards, "guard.glb", MAX_BYTES, export_skins=True, export_influence_nb=4, export_rest_position_armature=True)
