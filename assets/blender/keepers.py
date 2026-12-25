"""Clothes for the shopkeepers, on the student's skeleton, exported to keepers.glb: a T-shirt, a vest, a kurta, an apron, a gamcha and a dupatta.

Run it:  blender --background --python assets/blender/keepers.py

The body under them, grey hair, moustache and glasses are the guards' (guard.py) and the other hair is the student's, so this file holds only cloth.
The game tints the cloth; `pattern` is the second colour, of the apron and the scarves.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
import student  # noqa: E402
import guard  # noqa: E402  (slims the torso and shortens the sleeves)
from smooth import CLOTH, FIXED, PATTERN, SKIN, Part, loft, oval, surface, tube  # noqa: E402

NAME = "KEEPERS"
MAX_NEAR, MAX_BYTES = 1_900, 260_000
# Worn loose: hangs over the trousers instead of being tucked in.
LOOSE = [(z, a * k, b * k, y, d, s) for (z, a, b, y, d, s), k in zip(student.TORSO, (1.10, 1.14, 1.14, 1.13, 1.12, 1.08, 1.07, 1.07, 1.05, 1.03, 1.02, 1.01, 1, 1, 1))]
LOOSE[0] = (0.850, *LOOSE[0][1:])
LOOSE[1] = (0.846, *LOOSE[1][1:])
SLEEVE = student.SLEEVE


def tee(far):
    student.TORSO, student.SLEEVE = LOOSE, SLEEVE
    return student.hoodie(far)


def collar(far):
    if far:
        return []
    ring = [oval((0, 0.010, z), (a, 0, 0), (0, b, 0), 14) for z, a, b in ((1.392, 0.072, 0.066), (1.412, 0.066, 0.062), (1.414, 0.060, 0.056), (1.395, 0.060, 0.056))]
    return [loft(ring, "chest", 0.85, CLOTH, caps=(False, False))]


def vest(far):
    """A sleeveless banyan: the same shirt, whose sleeves are painted as skin and lie close to the arm."""
    student.TORSO, student.SLEEVE = LOOSE, [(t, a * 0.86, b * 0.84, 1) for t, a, b, _ in SLEEVE]
    p = student.hoodie(far)
    student.SLEEVE = SLEEVE
    arm = lambda f: sum(abs(p.verts[i].x) for i in f) / len(f) > (0.172 if sum(p.verts[i].z for i in f) / len(f) > 1.2 else 9)
    out = []
    for region, faces in ((CLOTH, [f for f in p.faces if not arm(f)]), (SKIN, [f for f in p.faces if arm(f)])):
        q = Part(p.verts, faces, p.weights, 1.0, region)
        q.shades = [s.copy() for s in p.shades] if region == CLOTH else [smooth.tone(1.0) for _ in p.verts]
        out.append(q.used())
    return out


def kurta(far):
    """Long enough to cover the thighs, open a little at the sides, with a placket."""
    top, n = tee(far), 10 if far else 22
    rows = [(0.90, 0.166, 0.128), (0.80, 0.182, 0.143), (0.68, 0.192, 0.152), (0.565, 0.199, 0.158), (0.562, 0.190, 0.150)]
    skirt = loft([oval((0, 0.002, z), (a, 0, 0), (0, b, 0), n, 0, 2.2) for z, a, b in (rows[::2] if far else rows)], "hips", 1.0, CLOTH, caps=(False, False))
    if not far:
        skirt.move(lambda v: (v.x * (1 + 0.02 * math.sin(v.y * 60)), v.y * (1 + 0.05 * (0.9 - v.z) * math.sin(v.x * 48)), v.z))
        cloth = student.Cloth(top)
        front = lambda x, z: ((x, -0.4, z), (0, 1, 0))
        strip = [front(x, z) for z in (1.12, 1.20, 1.28, 1.36) for x in (-0.016, 0, 0.016)]
        return [top, skirt, *collar(far), cloth.sheet(strip, 3, 0.005, 0.0005, 1.0, PATTERN)]
    return [top, skirt]


def apron(far):
    """A bib and a skirt tied over the shirt."""
    cloth = student.Cloth(tee(far))
    front = lambda x, z, out=0.0: ((x, -0.4, z), (0, 1, 0))
    m = 3 if far else 5
    bib = [front((-1 + 2 * c / (m - 1)) * (0.085 if z > 1.15 else 0.12), z) for z in (0.95, 1.05, 1.15, 1.27) for c in range(m)]
    parts = [cloth.sheet(bib, m, 0.010, 0.006, 1.0, PATTERN)]
    ring = lambda z, k: [Vector((0.176 * k * math.sin(a), 0.004 - 0.140 * k * math.cos(a), z)) for a in [math.radians(-100 + 200 * i / (6 if far else 14)) for i in range(7 if far else 15)]]
    parts.append(loft([ring(z, k) for z, k in ((0.96, 0.98), (0.90, 1.05), (0.76, 1.12), (0.58, 1.17))], "hips", 1.0, PATTERN, closed=False))
    if not far:
        for s in (1, -1):
            path = [cloth.hit((0.082 * s, -0.4, 1.262), (0, 1, 0), 0.008)[0], cloth.hit((0.078 * s, -0.4, 1.32), (0, 1, 0), 0.008)[0], Vector((0.066 * s, -0.03, 1.405)), Vector((0.052 * s, 0.055, 1.42))]
            parts.append(tube(path, [(0.011, 0.003)] * 4, 4, (0, 1, 0), weights="chest", shade=1.0, region=PATTERN))
        pocket = [front(x, z) for z in (0.985, 1.05) for x in (-0.06, 0, 0.06)]
        parts.append(cloth.sheet(pocket, 3, 0.016, 0.010, 0.85, PATTERN))
    return parts


def scarf(far, long):
    """Round the neck with both ends hanging in front: a short checked gamcha, or a long dupatta over one shoulder."""
    cloth = student.Cloth(tee(far))
    parts = []
    down = (1.30, 1.18, 1.06) if not long else (1.30, 1.16, 1.0, 0.88)
    for s in (1, -1):
        rays = [((0.072 * s, 0.05, 1.7), (0, 0, -1)), ((0.080 * s, 0.0, 1.7), (0, 0, -1))] + [((x * s, -0.4, z), (0, 1, 0)) for z, x in zip(down, (0.078, 0.082, 0.086, 0.088))]
        pts = [Vector((0, 0.088, 1.425))] + [cloth.hit(o, d, 0.012)[0] for o, d in rays]
        wide = 0.034 if not long else 0.045
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            up = Vector((0, -1, 0.2)) if i > 2 else Vector((0, 0.2, 1))
            side = d.cross(up).normalized()
            lift = side.cross(d).normalized() * 0.008
            rings.append([p - side * wide - lift, p - side * wide * 0.4 + lift, p + side * wide * 0.4 + lift * 0.5, p + side * wide - lift])
        w = [{"neck": 0.5, "chest": 0.5}] + [cloth.weights(p) for p in pts[1:]]
        parts.append(loft(rings, w, [1.0 if i % 2 else 0.86 for i in range(len(pts))], PATTERN, closed=False))
        if not far:  # a pale border at the end
            a, b = pts[-1], pts[-2]
            d = (a - b).normalized()
            parts.append(Part([a + Vector((x, -0.010, 0)) + d * t for t in (-0.03, -0.006) for x in (-wide * 0.9, wide * 0.9)], [(0, 1, 3, 2)], [w[-1]] * 4, "#f2ead8"))
    return parts


def build():
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    rig = student.armature(group)
    rig.name = "keeper_rig"
    mats = [smooth.material("keepers", 0.88)]
    for far in (False, True):
        tail = "_far" if far else ""
        body = [student.jeans(far), student.neck(far)]
        make = lambda name, parts, **kw: smooth.mesh_object(group, name + tail, parts, mats, body, armature=rig, reach=0.2, strength=0.7, **kw)
        make("tee", [tee(far), *collar(far)])
        make("vest", vest(far))
        make("kurta", kurta(far))
        make("apron", apron(far))
        make("gamcha", scarf(far, False))
        make("dupatta", scarf(far, True))
        # The guards' grey hair leaves the crown to the cap; here it is seen.
        student.HAIR = "#8b8781"
        skin = student.skull(far)
        smooth.mesh_object(group, "hair_old" + tail, student.hair(student.Scalp(surface([skin])), "short", False, far), mats, [skin], armature=rig, reach=0.1, strength=0.55, bone="head")
    bpy.context.view_layer.update()
    return group


if __name__ == "__main__":
    keepers = build()
    tris = {o.name: smooth.triangles(o) for o in keepers.objects if o.type == "MESH"}
    print("triangles", tris)
    assert max(tris.values()) < MAX_NEAR
    smooth.export(keepers, "keepers.glb", MAX_BYTES, export_skins=True, export_influence_nb=4, export_rest_position_armature=True)
