"""Builds the yellow and blue college bus from scratch, saves bus.blend and exports the game's bus.glb.

Run it:  blender --background --python assets/blender/bus.py

8 m long, facing +X, tyres on z = 0. The game lays the lettering on the blue band, so keep BAND and SIDE in step with Props.tsx.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import Part, block, loft, oval, rounded, tube  # noqa: E402

BLEND = os.path.join(smooth.HERE, "bus.blend")
NAME = "BUS"
MAX_TRIS, MAX_BYTES = 4_000, 250_000

YELLOW, BLUE, GLASS, BLACK, STEEL = "#e2b52b", "#1b4c9e", "#26333f", "#1b1e22", "#c4c9cd"
SIDE, BAND = 1.10, (0.80, 1.30)  # half width, and the band that carries the lettering
WHEELS, ARCH, AXLE = (-2.4, 2.6), 0.56, 0.46
REAR, NOSE = -3.98, 3.98


def under(x):
    """Bottom edge of the bodywork, raised over the wheels."""
    for w in WHEELS:
        if abs(x - w) < ARCH:
            return max(0.42, AXLE + math.sqrt(ARCH ** 2 - (x - w) ** 2))
    return 0.42


def stations(arches):
    """Where the body is cut across: at the corners, and closely round the wheel arches."""
    xs = {REAR, REAR + 0.05, REAR + 0.16, NOSE - 0.24, NOSE - 0.08, NOSE, 0.0}
    for w in WHEELS if arches else ():
        xs |= {round(w + ARCH * math.cos(math.radians(a)), 4) for a in range(0, 181, 20)}
    return sorted(xs)


def pinch(x):
    """How much the corners round in towards each end."""
    a, b = max(0, REAR + 0.16 - x) / 0.16, max(0, x - NOSE + 0.24) / 0.24
    return 0.09 * a ** 2 + 0.17 * b ** 2


def band(profile, colour, arched=False):
    """A strip of bodywork along both sides and across both ends. `profile` is (half width, height) from the bottom up; `arched` ones stop at the wheels."""
    xs, parts = stations(arched), []
    for s in (1, -1):
        rows = [[Vector((x, s * (y - pinch(x)), max(z, under(x)) if arched else z)) for y, z in profile] for x in xs]
        parts.append(loft(rows, shade=colour, closed=False))
    for x, bow in ((REAR, -0.03), (NOSE, 0.05)):
        rows = [[Vector((x + bow * (1 - t * t), t * (y - pinch(x)), z)) for y, z in profile] for t in (-1, -0.6, 0, 0.6, 1)]
        parts.append(loft(rows, shade=colour, closed=False))
    return parts


def end_panel(x, bow, wide, low, high, colour, lift):
    """A sheet following the bowed front or rear."""
    cols = (-1, -0.5, 0, 0.5, 1) if wide > 0.6 else (-1, 0, 1)
    sign = 1 if x > 0 else -1
    top = [[Vector((x + bow * (1 - (t * wide / 0.95) ** 2) + sign * lift, t * wide, z)) for z in (low, high)] for t in cols]
    back = [[p - Vector((sign * (lift + 0.05), 0, 0)) for p in r] for r in top]
    rings = [[a[0], a[1], b[1], b[0]] for a, b in zip(top, back)]
    return loft(rings, shade=colour)


def build_parts():
    p = []
    p += band([(1.07, 0.42), (1.095, 0.62), (SIDE, BAND[0])], YELLOW, arched=True)
    p += band([(SIDE, BAND[0]), (SIDE, BAND[1])], BLUE, arched=True)
    p += band([(SIDE, BAND[1]), (1.095, 1.62), (1.06, 2.46), (1.035, 2.60)], YELLOW)
    # Roof, a little domed.
    rows = []
    for x in stations(False):
        w = 1.035 - pinch(x)
        end = 1 - 0.5 * (pinch(x) / 0.17)
        rows.append([Vector((x, w * t, 2.60 + end * h)) for t, h in ((-1, 0), (-0.94, 0.07), (-0.78, 0.12), (0, 0.17), (0.78, 0.12), (0.94, 0.07), (1, 0))])
    p.append(loft(rows, shade="#f0e6c4", closed=False))
    for x, s in ((REAR, -1), (NOSE, 1)):
        p.append(Part([(x + s * b, y * 0.9, 2.59 + z) for y, z, b in ((-0.96, 0, 0), (-0.75, 0.065, 0.01), (0, 0.095, 0.045), (0.75, 0.065, 0.01), (0.96, 0, 0))], [(0, 1, 2, 3, 4)], shade="#f0e6c4"))
    p.append(rounded((-1.6, -0.5), (-0.4, 0.4), (2.74, 2.84), 0.04, 1, shade="#d8d2bd"))  # roof hatch
    p.append(block((REAR + 0.12, NOSE - 0.2), (-0.98, 0.98), (0.34, 0.62), shade=BLACK))  # floor
    for w in WHEELS:
        p.append(block((w - ARCH, w + ARCH), (-1.0, 1.0), (0.5, 1.04), shade="#0d0f11"))  # inside the arches
    # Side windows: a dark rubber frame, glass, a slider post and the grille bars.
    for s in (1, -1):
        slant = lambda z, out: s * (1.095 - (z - 1.62) * 0.0417 + out)
        def pane(x0, x1, z0, z1, out, colour, deep=0.05):
            ring = lambda o: [Vector((x0, slant(z0, o), z0)), Vector((x1, slant(z0, o), z0)), Vector((x1, slant(z1, o), z1)), Vector((x0, slant(z1, o), z1))]
            return loft([ring(-deep), ring(out)], shade=colour, caps=(False, True))
        door = s < 0
        for i in range(7):
            x = -3.34 + i * 0.955
            p.append(pane(x - 0.45, x + 0.45, 1.64, 2.42, 0.010, BLACK))
            p.append(pane(x - 0.41, x - 0.01, 1.68, 2.38, 0.016, GLASS))
            p.append(pane(x + 0.01, x + 0.41, 1.68, 2.38, 0.013, "#2e3d4a"))
            for k in range(2):
                z = 1.86 + k * 0.24
                p.append(pane(x - 0.43, x + 0.43, z, z + 0.014, 0.024, "#b9b8b0", 0.01))
        p.append(pane(REAR + 0.3, 2.9 if door else NOSE - 0.35, 1.545, 1.575, 0.014, STEEL, 0.02))  # rub rail
        for w in WHEELS:  # arch lips
            arc = [Vector((w + (ARCH + 0.012) * math.cos(a), s * (SIDE - 0.012), AXLE + (ARCH + 0.012) * math.sin(a))) for a in (math.radians(-4 + 188 * k / 10) for k in range(11))]
            p.append(tube(arc, (0.030, 0.022), 4, (0, 1, 0), shade=BLACK))
        p.append(block((-1.65, 1.85), tuple(sorted((s * 1.02, s * 1.105))), (0.40, 0.47), shade=BLACK))
        for x in (REAR + 0.35, 0.2, 1.7):
            p.append(block((x - 0.06, x + 0.06), tuple(sorted((s * 1.06, s * 1.118))), (0.665, 0.715), shade="#e08a22"))
    # Folding passenger door on the kerb side, just behind the front wheel arch's far edge.
    p.append(rounded((3.17, 3.80), (-1.112, -1.02), (0.50, 2.46), 0.02, 1, shade=BLACK))
    for x in (3.20, 3.495):
        p.append(block((x, x + 0.275), (-1.124, -1.10), (1.32, 2.36), shade=GLASS))
        p.append(block((x, x + 0.275), (-1.124, -1.10), (0.62, 1.24), shade=YELLOW))
    p.append(tube([(3.47, -1.14, 1.15), (3.47, -1.14, 1.75)], 0.012, 5, (1, 0, 0), shade=STEEL))
    # Front: raked windscreen, blue visor, grille, lamps, bumper, plate, wipers and mirrors.
    p.append(end_panel(NOSE, 0.05, 0.915, 1.42, 2.36, BLACK, 0.014))
    p.append(end_panel(NOSE, 0.05, 0.875, 1.46, 2.32, "#2c3d4b", 0.024))
    p.append(end_panel(NOSE, 0.05, 0.88, 2.37, 2.585, BLUE, 0.020))
    p.append(end_panel(NOSE, 0.05, 0.80, 0.80, 1.36, YELLOW, 0.012))
    p.append(end_panel(NOSE, 0.05, 0.52, 0.66, 0.765, BLACK, 0.030))
    p.append(end_panel(NOSE, 0.05, 0.46, 1.24, 1.32, BLACK, 0.022))
    p.append(end_panel(NOSE, 0.05, 0.93, 0.36, 0.60, "#d2a525", 0.085))
    p.append(end_panel(NOSE, 0.05, 0.95, 0.585, 0.615, "#efeee8", 0.095))
    p.append(end_panel(NOSE, 0.05, 0.25, 0.42, 0.54, "#e9a11f", 0.100))
    p.append(end_panel(NOSE, 0.05, 0.12, 0.98, 1.06, STEEL, 0.028))
    for s in (1, -1):
        y = s * 0.70
        p.append(rounded((NOSE - 0.02, NOSE + 0.050), tuple(sorted((s * 0.52, s * 0.90))), (0.80, 0.995), 0.03, 1, shade="#8e969b"))
        for dy, r in ((-0.11, 0.055), (0.015, 0.060), (0.125, 0.045)):
            p.append(loft([oval((NOSE + x, y + dy * s, 0.898), (0, k, 0), (0, 0, k), 8) for x, k in ((0.04, r), (0.058, r), (0.064, r * 0.7))], shade=["#d8dcdf", "#d8dcdf", "#fff6dc"]))
        p.append(tube([(NOSE + 0.066, s * 0.12, 1.47), (NOSE + 0.062, s * 0.44, 1.60), (NOSE + 0.052, s * 0.72, 1.66)], 0.009, 4, (1, 0, 0), shade=BLACK))
        p.append(tube([(NOSE - 0.05, s * 0.93, 2.42), (NOSE + 0.16, s * 1.10, 2.40), (NOSE + 0.20, s * 1.16, 2.22)], 0.016, 5, (0, 1, 0), shade=BLACK))
        p.append(rounded((NOSE + 0.15, NOSE + 0.23), tuple(sorted((s * 1.07, s * 1.25))), (1.80, 2.24), 0.03, 1, shade=BLACK))
        p.append(block((NOSE + 0.142, NOSE + 0.152), tuple(sorted((s * 1.09, s * 1.23))), (1.84, 2.20), shade="#a9bccb"))
        p.append(block((REAR - 0.045, REAR + 0.05), tuple(sorted((s * 0.72, s * 0.90))), (0.84, 1.20), shade="#b3261e"))
        p.append(block((REAR - 0.052, REAR), tuple(sorted((s * 0.745, s * 0.875))), (0.92, 1.0), shade="#e08a22"))
    p.append(end_panel(REAR, -0.03, 0.80, 1.60, 2.36, BLACK, 0.012))
    p.append(end_panel(REAR, -0.03, 0.76, 1.64, 2.32, GLASS, 0.020))
    p.append(end_panel(REAR, -0.03, 0.96, 0.36, 0.56, "#d2a525", 0.080))
    p.append(end_panel(REAR, -0.03, 0.25, 0.62, 0.74, "#e9a11f", 0.022))
    # Wheels: tyre, steel rim and hub, double width at the back.
    for w in WHEELS:
        for s in (1, -1):
            deep = 0.42 if w < 0 else 0.26
            turn = lambda y, r, n=14: [Vector((w + r * math.sin(math.tau * k / n), s * y, AXLE - r * math.cos(math.tau * k / n))) for k in range(n)]
            p.append(loft([turn(1.05 - deep, 0.40), turn(1.05 - deep, 0.455), turn(1.015, AXLE), turn(1.05, 0.425), turn(1.05, 0.29), turn(0.99, 0.27)], shade=[BLACK] * 5 + ["#55595d"], caps=(False, False)))
            p.append(loft([turn(1.0, 0.285), turn(1.035, 0.25), turn(0.99, 0.15)], shade=["#b9bec3", "#d6dadd", "#8d9398"], caps=(False, False)))
            p.append(loft([turn(0.98, 0.16, 8), turn(1.06, 0.095, 8), turn(1.075, 0.05, 8)], shade="#b9bec3", caps=(False, True)))
    return p


def build():
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    smooth.mesh_object(group, "bus", build_parts(), [smooth.material("bus", 0.35)], sharp=40, reach=0.8, strength=0.5)
    return group


def check(group):
    o = group.objects["bus"]
    n = smooth.triangles(o)
    size = [(round(min(v.co[a] for v in o.data.vertices), 2), round(max(v.co[a] for v in o.data.vertices), 2)) for a in range(3)]
    print("triangles", n, "size", size)
    assert n < MAX_TRIS, f"{n} triangles, over {MAX_TRIS}"
    # The old bus was 8.02 m by 2.23 m by 2.8 m, mirrors apart.
    assert abs(size[2][0]) < 0.01 and size[2][1] < 2.9
    assert size[0][0] > -4.15 and size[0][1] < 4.25


if __name__ == "__main__":
    bus = build()
    check(bus)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    smooth.export(bus, "bus.glb", MAX_BYTES)
