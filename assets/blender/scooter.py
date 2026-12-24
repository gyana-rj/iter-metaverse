"""Builds the driEV scooter from scratch, saves scooter.blend and exports the game's scooter.glb.

Run it:  blender --background --python assets/blender/scooter.py

It faces -Y (the game's +z) with its tyres on z = 0. The pieces that move: body, steer (turns about its own up axis), wheel (rolls about x) and stand (folds about x).
The game places the wheel twice, tints PAINT, and seats the rider with the numbers in apps/web/src/players/pose.ts.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import PAINT, block, ease, loft, oval, rounded, tube  # noqa: E402

BLEND = os.path.join(smooth.HERE, "scooter.blend")
NAME = "SCOOTER"
MAX_NEAR, MAX_FAR, MAX_BYTES = 3_000, 500, 200_000

RADIUS, FRONT, REAR = 0.225, Vector((0, -0.600, 0.225)), Vector((0, 0.560, 0.225))
HEAD, RAKE = Vector((0, -0.385, 1.0)), math.radians(15)  # steering pivot, and how far the fork leans back
STAND = Vector((-0.09, 0.16, 0.24))
GRIP = Vector((0.265, -0.262, 1.045))
DARK, RUBBER, STEEL, GREEN, BOARD = "#22262b", "#17191c", "#9aa1a6", "#3a943c", "#d9dcda"


def wheel(far):
    n = 8 if far else 18
    ring = [(-0.045, 0.165), (-0.052, 0.200), (-0.030, RADIUS), (0.030, RADIUS), (0.052, 0.200), (0.045, 0.165)]
    if far:
        ring = [(-0.05, 0.14), (-0.045, RADIUS), (0.045, RADIUS), (0.05, 0.14)]
    circle = lambda x, r, m=n: [Vector((x, r * math.sin(math.tau * k / m), r * math.cos(math.tau * k / m))) for k in range(m)]
    tyre = loft([circle(x, r) for x, r in ring], shade=RUBBER, caps=(far, far))
    if far:
        return [tyre]
    rim = loft([circle(x, r) for x, r in ((-0.040, 0.168), (-0.030, 0.150), (0.030, 0.150), (0.040, 0.168))], shade="#c3c8cb", caps=(False, False))
    hub = loft([circle(x, r, 8) for x, r in ((-0.058, 0.030), (-0.050, 0.062), (0.050, 0.062), (0.058, 0.030))], shade="#6d7479")
    out = [tyre, rim, hub]
    for i in range(5):
        a = math.tau * i / 5
        d, s = Vector((0, math.sin(a), math.cos(a))), Vector((0, math.cos(a), -math.sin(a)))
        out.append(loft([[d * r + s * w * p + Vector((x * q, 0, 0)) for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for r, w, x in ((0.05, 0.022, 0.030), (0.155, 0.013, 0.022))], shade="#c3c8cb", caps=(False, False)))
    return out


def body(far):
    n = 8 if far else 14
    # Tail: a full, rounded shell under the seat.
    shell = [(-0.005, 0.085, 0.150, 0.560), (0.06, 0.125, 0.195, 0.590), (0.20, 0.158, 0.215, 0.600), (0.38, 0.172, 0.205, 0.620), (0.55, 0.158, 0.165, 0.655), (0.69, 0.120, 0.115, 0.695), (0.78, 0.070, 0.066, 0.725), (0.805, 0.030, 0.030, 0.735)]
    if far:
        shell = shell[1::2]
    parts = [loft([oval((0, y, z), (a, 0, 0), (0, 0, b), n, math.pi / n, 2.5) for y, a, b, z in shell], shade=[0.93, *[1.0] * (len(shell) - 1)], region=PAINT)]
    # Front apron: a curved shield from the footboard up to the bars.
    apron = [(0.245, 0.120, -0.300), (0.32, 0.165, -0.325), (0.50, 0.192, -0.352), (0.70, 0.188, -0.362), (0.86, 0.150, -0.368), (0.945, 0.090, -0.372)]
    if far:
        apron = apron[1::2]
    m = 2 if far else 6
    rings = []
    for z, a, y in apron:
        out = [Vector((a * math.sin(t), y - 0.115 * math.cos(t) + 0.06, z)) for t in (math.radians(-82 + 164 * k / m) for k in range(m + 1))]
        rings.append(out + [Vector((p.x * 0.88, y + (p.y - y) * 0.55 + 0.035, z)) for p in out[::-1]])
    parts.append(loft(rings, shade=1.0, region=PAINT))
    # Footboard, chassis and seat.
    slab = (lambda x, y, z, _, **kw: block(x, y, z, **kw)) if far else (lambda x, y, z, soft, **kw: rounded(x, y, z, soft, 1, **kw))
    parts.append(slab((-0.150, 0.150), (-0.330, 0.080), (0.245, 0.318), 0.03, shade=BOARD))
    parts.append(slab((-0.085, 0.085), (0.02, 0.60), (0.215, 0.46), 0.05, shade=DARK))
    seat = rounded((-0.128, 0.128), (-0.015, 0.665), (0.755, 0.845), 0.038, 1 if far else 3, shade=DARK)
    parts.append(seat.move(lambda v: (v.x * (1 - 0.35 * ease(0.16, -0.02, v.y) - 0.2 * ease(0.5, 0.68, v.y)), v.y, v.z + 0.045 * ease(0.27, 0.40, v.y) - 0.012 * (1 - (v.x / 0.13) ** 2) * ease(0.36, 0.2, v.y))))
    parts.append(slab((-0.055, 0.055), (0.785, 0.820), (0.660, 0.715), 0.012, shade="#c22a22"))
    if far:
        return parts
    mat = [block((-0.115, 0.115), (-0.270 + i * 0.075, -0.225 + i * 0.075), (0.312, 0.325), shade=RUBBER) for i in range(4)]
    parts += mat
    for s in (1, -1):
        # The green driEV flash along each side.
        flash = []
        for y, z, h in ((0.10, 0.600, 0.012), (0.24, 0.585, 0.030), (0.42, 0.600, 0.032), (0.60, 0.650, 0.012)):
            a = 0.128 + 0.050 * math.sin(math.pi * ease(-0.12, 0.86, y))
            flash.append([Vector((s * (a - 0.03), y, z - h)), Vector((s * (a + 0.0045), y, z - h)), Vector((s * (a + 0.0045), y, z + h)), Vector((s * (a - 0.03), y, z + h))])
        parts.append(loft(flash, shade=GREEN))
        parts.append(tube([(0.115 * s, 0.34, 0.845), (0.150 * s, 0.50, 0.880), (0.130 * s, 0.70, 0.905), (0, 0.765, 0.910)], 0.0125, 6, shade=STEEL))  # grab rail
        parts.append(tube([(0.075 * s, 0.50, 0.48), (0.082 * s, REAR.y, REAR.z)], [(0.022, 0.026), (0.030, 0.034)], 6, (0, 1, 0), shade=DARK))
        parts.append(block(tuple(sorted((0.100 * s, 0.145 * s))), (-0.452, -0.425), (0.655, 0.700), shade="#e39a2d"))
    parts.append(block((-0.085, 0.085), (0.755, 0.772), (0.480, 0.585), shade="#2f8f52"))  # green plate: electric
    parts.append(block((-0.062, 0.062), (0.768, 0.775), (0.515, 0.550), shade="#e8eee6"))
    parts.append(tube([(0, 0.66, 0.64), (0, 0.755, 0.56), (0, 0.80, 0.43)], [(0.075, 0.012), (0.08, 0.010), (0.07, 0.006)], 8, (0, 1, 0), shade=DARK))  # mudflap
    return parts


def stand():
    """Side stand, hanging from its hinge: the game folds it back for riding."""
    return [tube([Vector(p) - STAND for p in ((-0.09, 0.16, 0.24), (-0.16, 0.20, 0.10), (-0.175, 0.21, 0.012))], 0.012, 6, (0, 1, 0), shade=STEEL)]


def steer(far):
    cowl = [(0.955, 0.050, 0.060), (0.985, 0.110, 0.088), (1.030, 0.125, 0.092), (1.065, 0.085, 0.066), (1.078, 0.030, 0.025)]
    n = 6 if far else 14
    parts = [loft([oval((0, HEAD.y - 0.015 + (z - 1.0) * 0.4, z), (a, 0, 0), (0, b, 0), n, 0, 2.4) for z, a, b in (cowl[1:4] if far else cowl)], shade=1.0, region=PAINT)]
    lamp = [(-0.445, 0.050, 0.040), (-0.482, 0.052, 0.040), (-0.496, 0.034, 0.026)]
    parts.append(loft([oval((0, y, 1.012), (a, 0, 0), (0, 0, b), 6 if far else 12) for y, a, b in lamp[1 if far else 0:]], shade="#fff4d6"))
    side = lambda s, v: (v[0] * s, v[1], v[2])
    for s in (1, -1):
        bar = [(0.06, -0.375, 1.040), (0.16, -0.330, 1.052), (0.205, -0.292, 1.050)]
        parts.append(tube([side(s, p) for p in (bar[::2] if far else bar)], 0.013, 4 if far else 7, shade=DARK))
        out = Vector((0.80, 0.60, 0)).normalized()
        grip = Vector((GRIP.x, GRIP.y, GRIP.z))
        parts.append(tube([side(s, grip - out * 0.058), side(s, grip + out * 0.058)], 0.0175, 4 if far else 8, shade=RUBBER))
        stalk = [(0.150, -0.345, 1.055), (0.205, -0.375, 1.150), (0.235, -0.372, 1.205)]
        parts.append(tube([side(s, p) for p in (stalk[::2] if far else stalk)], 0.006, 3 if far else 5, (0, 1, 0), shade=DARK))
        mirror = [(-0.392, 0.030, 0.022), (-0.378, 0.056, 0.042), (-0.366, 0.056, 0.042)][1 if far else 0:]
        parts.append(loft([oval((0.250 * s, y, 1.238), (a, 0, 0.12 * a * s), (0, 0, b), 4 if far else 12) for y, a, b in mirror], shade=[DARK] * (len(mirror) - 1) + ["#aebfcb"]))
        if not far:
            parts.append(tube([side(s, (0.195, -0.325, 1.040)), side(s, (0.250, -0.318, 1.030)), side(s, (0.305, -0.285, 1.030))], [0.006, 0.0055, 0.004], 5, shade=STEEL))
            parts.append(tube([side(s, (0.062, -0.462, 0.66)), side(s, (0.068, -0.555, 0.38)), side(s, (0.070, FRONT.y, FRONT.z))], [0.017, 0.021, 0.024], 7, (0, 1, 0), shade=STEEL))
    if far:
        parts.append(tube([(0, -0.44, 0.66), (0, -0.56, 0.44)], (0.06, 0.02), 4, (0, 1, 0), shade=DARK))
    else:
        parts.append(block((-0.070, 0.070), (-0.400, -0.335), (1.058, 1.086), shade="#0f1720"))  # dash
    # Mudguard over the front wheel.
    steps, rings = 3 if far else 9, []
    for i in range(steps):
        a = math.radians(-62 + 150 * i / (steps - 1))
        d = Vector((0, -math.sin(a), math.cos(a)))
        wide = 0.074 * (0.75 + 0.25 * math.sin(math.pi * i / (steps - 1)))
        at = lambda x, r: FRONT + d * r + Vector((x, 0, 0))
        rings.append([at(-wide, 0.222), at(-wide * 0.8, 0.252), at(0, 0.264), at(wide * 0.8, 0.252), at(wide, 0.222), at(0, 0.246)])
    parts.append(loft(rings, shade=1.0, region=PAINT))
    lean = Matrix.Rotation(RAKE, 3, "X").inverted()
    return [p.move(lambda v: lean @ (v - HEAD)) for p in parts]


def build():
    bpy.context.view_layer.objects.active = None
    group, mats = smooth.reset(NAME), [smooth.material("scooter", 0.35)]
    for far in (False, True):
        for name, make in (("body", body), ("steer", steer), ("wheel", wheel)):
            o = smooth.mesh_object(group, name + ("_far" if far else ""), make(far), mats, sharp=48, reach=0.25, strength=0.6)
            if name == "steer":
                o.location, o.rotation_mode, o.rotation_quaternion = HEAD, "QUATERNION", Matrix.Rotation(RAKE, 3, "X").to_quaternion()
    smooth.mesh_object(group, "stand", stand(), mats, sharp=48, reach=0.25, strength=0.6).location = STAND
    for name, at in (("wheel_front", FRONT), ("wheel_rear", REAR), ("grip", GRIP)):
        o = bpy.data.objects.new(name, None)
        o.location, o.empty_display_size = at, 0.05
        group.objects.link(o)
    bpy.context.view_layer.update()
    return group


def check(group):
    for tail, limit in (("", MAX_NEAR), ("_far", MAX_FAR)):
        n = [smooth.triangles(group.objects[k + tail]) for k in ("body", "steer", "wheel", "wheel")] + ([] if tail else [smooth.triangles(group.objects["stand"])])
        print("triangles" + tail, n, sum(n))
        assert sum(n) < limit, f"{sum(n)} triangles, over {limit}"
    points = [o.matrix_world @ v.co for o in group.objects if o.type == "MESH" and "wheel" not in o.name for v in o.data.vertices]
    size = [round(max(p[a] for p in points) - min(p[a] for p in points), 2) for a in range(3)]
    print("size", size)
    assert size[0] < 0.75 and size[1] < 1.75 and size[2] < 1.4
    assert abs(FRONT.z - RADIUS) < 1e-6 and min(p.z for p in points) > 0


if __name__ == "__main__":
    scooter = build()
    check(scooter)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    smooth.export(scooter, "scooter.glb", MAX_BYTES)
