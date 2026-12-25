"""Builds the yellow and blue college bus from scratch, saves bus.blend and exports the game's bus.glb.

Run it:  blender --background --python assets/blender/bus.py

8 m long, facing +X, tyres on z = 0, the door on the left as everywhere in India. The game lays the lettering on the blue band, turns the wheels and
the steering wheel, swings the doors and shows the lamps that are lit, so keep the numbers here in step with apps/web/src/bus/ and packages/shared/src/bus.ts.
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
MAX_TRIS, MAX_BYTES = 7_500, 420_000

YELLOW, BLUE, GLASS, BLACK, STEEL = "#e2b52b", "#1b4c9e", "#26333f", "#1b1e22", "#c4c9cd"
SIDE, BAND = 1.10, (0.80, 1.30)  # half width, and the band that carries the lettering
WHEELS, ARCH, AXLE = (-2.4, 2.6), 0.56, 0.46
REAR, NOSE = -3.98, 3.98
DOOR, FLOOR, CREAM, SEAT = (3.17, 3.80), 0.62, "#d9d2bd", "#2b4f86"
WINDOWS = [-3.34 + i * 0.955 for i in range(7)]
ROWS = [-3.05 + i * 0.86 for i in range(7)]  # the middle of each row of seats
STEER_AT = (3.36, -0.50, 1.36)


def under(x):
    """Bottom edge of the bodywork, raised over the wheels."""
    for w in WHEELS:
        if abs(x - w) < ARCH:
            return max(0.42, AXLE + math.sqrt(ARCH ** 2 - (x - w) ** 2))
    return 0.42


def stations(arches):
    """Where the body is cut across: at the corners, and closely round the wheel arches."""
    xs = {REAR, REAR + 0.05, REAR + 0.16, NOSE - 0.24, NOSE - 0.08, NOSE, 0.0, *DOOR}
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
        for part in ([x for x in xs if x <= DOOR[0]], [x for x in xs if x >= DOOR[1]]) if s > 0 else (xs,):
            rows = [[Vector((x, s * (y - pinch(x)), max(z, under(x)) if arched else z)) for y, z in profile] for x in part]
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


def half(z):
    """How wide the upper bodywork is at a height, from the middle."""
    return smooth.curve([(BAND[1], SIDE), (1.62, 1.095), (2.46, 1.06), (2.60, 1.035)], z)


def slab(s, x0, x1, z0, z1, thick=0.05):
    """A piece of the wall above the band, seen from both sides."""
    ring = lambda d: [Vector((x, s * (half(z) - pinch(x) - d), z)) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
    return loft([ring(0), ring(thick)], shade=[YELLOW, CREAM])


def sheet(x, bow, cols, z0, z1):
    """A piece of the front or rear above the band."""
    sign = 1 if x > 0 else -1
    ring = lambda t, d: [Vector((x + bow * (1 - t * t) - sign * k, t * (half(z) - pinch(x)), z)) for z, k in ((z0, 0), (z1, 0), (z1, d), (z0, d))]
    return loft([ring(t, 0.05) for t in cols], shade=YELLOW)


def body():
    p = []
    p += band([(1.07, 0.42), (1.095, 0.62), (SIDE, BAND[0])], YELLOW, arched=True)
    p += band([(SIDE, BAND[0]), (SIDE, BAND[1])], BLUE, arched=True)
    for s in (1, -1):
        long = [x for x in stations(False) if x not in DOOR] + ([DOOR[0]] if s > 0 else [])
        end = DOOR[0] if s > 0 else NOSE
        for z0, z1 in ((BAND[1], 1.64), (2.42, 2.60)):
            p += [slab(s, x0, x1, z0, z1) for x0, x1 in zip(sorted(x for x in long if x <= end), sorted(x for x in long if x <= end)[1:])]
        edges = [REAR, *[e for x in WINDOWS for e in (x - 0.45, x + 0.45)], *((DOOR[0],) if s > 0 else (2.93, 3.66, NOSE))]
        for x0, x1 in zip(edges[::2], edges[1::2]):
            cuts = [x for x in stations(False) if x0 < x < x1 and x not in DOOR and x != 0]
            p += [slab(s, a, b, 1.64, 2.42) for a, b in zip([x0, *cuts], [*cuts, x1])]
    for x in ((3.80, 3.90), (3.90, NOSE)):
        p.append(slab(1, *x, BAND[1], 2.60))
    p.append(slab(1, *DOOR, 2.46, 2.60))
    for x, bow, wide, low, high in ((REAR, -0.03, 0.80, 1.62, 2.34), (NOSE, 0.05, 0.905, 1.44, 2.34)):
        p.append(sheet(x, bow, (-1, -0.6, 0, 0.6, 1), BAND[1], low))
        p.append(sheet(x, bow, (-1, -0.6, 0, 0.6, 1), high, 2.60))
        p += [sheet(x, bow, tuple(sorted((k, k * wide))), low, high) for k in (1, -1)]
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
    p.append(block((REAR + 0.12, NOSE - 0.2), (-0.98, 0.34), (0.34, FLOOR - 0.01), shade=BLACK))
    p.append(block((REAR + 0.12, DOOR[0]), (0.34, 0.98), (0.34, FLOOR - 0.01), shade=BLACK))
    p.append(block((DOOR[0], NOSE - 0.2), (0.34, 1.04), (0.34, 0.44), shade="#4a4e52"))  # the step
    for w in WHEELS:
        for s in (1, -1):
            p.append(block((w - ARCH, w + ARCH), tuple(sorted((s * 0.56, s * 1.0))), (0.5, 1.03), shade="#0d0f11"))  # inside the arches
    # Side windows: a dark rubber frame, a slider post and the grille bars. The glass is a piece of its own.
    for s in (1, -1):
        slant = lambda z, out: s * (half(z) + out)
        def pane(x0, x1, z0, z1, out, colour, deep=0.05):
            ring = lambda o: [Vector((x0, slant(z0, o), z0)), Vector((x1, slant(z0, o), z0)), Vector((x1, slant(z1, o), z1)), Vector((x0, slant(z1, o), z1))]
            return loft([ring(-deep), ring(out)], shade=colour, caps=(False, True))
        door = s > 0
        for x0, x1 in [(x - 0.45, x + 0.45) for x in WINDOWS] + ([] if door else [(2.93, 3.66)]):
            loop = lambda k, o: [Vector((x, slant(z, o), z)) for x, z in ((x0 + k, 1.64 + k), (x1 - k, 1.64 + k), (x1 - k, 2.42 - k), (x0 + k, 2.42 - k))]
            p.append(loft([loop(0, -0.06), loop(0, 0.012), loop(0.035, 0.012), loop(0.035, -0.06)], shade=BLACK, caps=(False, False)))
            x = (x0 + x1) / 2
            p.append(block((x - 0.012, x + 0.012), tuple(sorted((slant(2.0, -0.03), slant(2.0, 0.018)))), (1.67, 2.39), shade=BLACK))
            for z in (1.86, 2.10) if x < 2.9 else ():
                p.append(pane(x0 + 0.02, x1 - 0.02, z, z + 0.014, 0.024, "#b9b8b0", 0.01))
        p.append(pane(REAR + 0.3, 2.9 if door else NOSE - 0.35, 1.545, 1.575, 0.014, STEEL, 0.02))  # rub rail
        for w in WHEELS:  # arch lips
            arc = [Vector((w + (ARCH + 0.012) * math.cos(a), s * (SIDE - 0.012), AXLE + (ARCH + 0.012) * math.sin(a))) for a in (math.radians(-4 + 188 * k / 10) for k in range(11))]
            p.append(tube(arc, (0.030, 0.022), 4, (0, 1, 0), shade=BLACK))
        p.append(block((-1.65, 1.85), tuple(sorted((s * 1.02, s * 1.105))), (0.40, 0.47), shade=BLACK))
        for x in (REAR + 0.35, 0.2, 1.7):
            p.append(block((x - 0.06, x + 0.06), tuple(sorted((s * 1.06, s * 1.118))), (0.665, 0.715), shade="#e08a22"))
    # Front: raked windscreen, blue visor, grille, lamps, bumper, plate, wipers and mirrors.
    p += [end_panel(NOSE, 0.05, 0.93, z, z + 0.045, BLACK, 0.014) for z in (1.42, 2.315)]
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
    p += [end_panel(REAR, -0.03, 0.83, z, z + 0.045, BLACK, 0.012) for z in (1.595, 2.32)]
    p.append(end_panel(REAR, -0.03, 0.96, 0.36, 0.56, "#d2a525", 0.080))
    p.append(end_panel(REAR, -0.03, 0.25, 0.62, 0.74, "#e9a11f", 0.022))
    return p


def wheel():
    """Tyre, steel rim and hub, about its own axle, the outside towards +Y."""
    turn = lambda y, r, n=14: [Vector((r * math.sin(math.tau * k / n), y, -r * math.cos(math.tau * k / n))) for k in range(n)]
    return [
        loft([turn(-0.36, 0.40), turn(-0.36, 0.455), turn(-0.035, AXLE), turn(0, 0.425), turn(0, 0.29), turn(-0.06, 0.27)], shade=[BLACK] * 5 + ["#55595d"], caps=(True, False)),
        loft([turn(-0.05, 0.285), turn(-0.015, 0.25), turn(-0.06, 0.15)], shade=["#b9bec3", "#d6dadd", "#8d9398"], caps=(False, False)),
        loft([turn(-0.07, 0.16, 8), turn(0.01, 0.095, 8), turn(0.025, 0.05, 8)], shade="#b9bec3", caps=(False, True)),
        *[block((-0.018, 0.018), (-0.03, 0.004), (0.17, 0.235), shade=BLACK).move(lambda v, a=a: (v.x * math.cos(a) + v.z * math.sin(a), v.y, v.z * math.cos(a) - v.x * math.sin(a))) for a in (0, 2.094, 4.189)],
    ]


def inside():
    """Floor, seats two and two, rails, the driver's place, and lining where the bodywork has no inner side."""
    p = [
        block((REAR + 0.12, NOSE - 0.2), (-1.03, 0.34), (FLOOR - 0.01, FLOOR), shade="#5c5f63"), block((REAR + 0.12, DOOR[0]), (0.34, 1.03), (FLOOR - 0.01, FLOOR), shade="#5c5f63"),
        block((REAR + 0.1, NOSE - 0.12), (-1.0, 1.0), (2.555, 2.575), shade="#efeadb"),
        block((REAR + 0.09, REAR + 0.12), (-1.0, 1.0), (FLOOR, 1.64), shade=CREAM),
        block((3.50, NOSE - 0.09), (-0.98, 0.34), (FLOOR, 1.30), shade="#2a2d31"), rounded((3.40, 3.88), (-0.95, 0.30), (1.20, 1.40), 0.05, 1, shade="#33373c"),
        block((3.46, 3.50), (-0.66, -0.34), (1.26, 1.36), shade="#7fa7bd"),
    ]
    for s in (1, -1):  # not across the arches, where it would show behind the wheels
        for x0, x1, low in ((REAR + 0.1, WHEELS[0] - ARCH, FLOOR), (WHEELS[0] - ARCH, WHEELS[0] + ARCH, 1.03), (WHEELS[0] + ARCH, WHEELS[1] - ARCH, FLOOR), (WHEELS[1] - ARCH, WHEELS[1] + ARCH, 1.03), *(((DOOR[0], NOSE - 0.12, FLOOR),) if s < 0 else ())):
            p.append(block((x0, x1), tuple(sorted((s * 1.03, s * 1.045))), (low, 1.32), shade=CREAM))
    for x in ROWS:
        for s in (1, -1):
            a, b = sorted((s * 0.24, s * 1.0))
            p.append(block((x - 0.24, x + 0.22), (a, b), (FLOOR + 0.36, FLOOR + 0.47), shade=SEAT))
            p.append(block((x - 0.29, x - 0.21), (a, b), (FLOOR + 0.42, FLOOR + 1.02), shade=SEAT))
            p.append(block((x - 0.30, x - 0.215), tuple(sorted((s * 0.27, s * 0.97))), (FLOOR + 0.94, FLOOR + 1.035), shade="#e9e4d6"))
            p.append(block((x - 0.1, x + 0.1), tuple(sorted((s * 0.42, s * 0.48))), (FLOOR, FLOOR + 0.36), shade="#8d9398"))
    p.append(rounded((2.66, 3.06), (-0.76, -0.28), (FLOOR + 0.36, FLOOR + 0.48), 0.04, 1, shade="#3b3f45"))
    p.append(rounded((2.60, 2.70), (-0.74, -0.30), (FLOOR + 0.46, FLOOR + 1.10), 0.04, 1, shade="#3b3f45"))
    p.append(block((2.74, 2.94), (-0.62, -0.42), (FLOOR, FLOOR + 0.36), shade="#25282c"))
    for s in (1, -1):
        p.append(tube([(REAR + 0.3, s * 0.36, 2.44), (2.9, s * 0.36, 2.44)], 0.014, 5, shade=STEEL))
    for x, y in ((-1.6, 0.27), (0.95, -0.27), (3.10, 0.30)):
        p.append(tube([(x, y, FLOOR), (x, y, 2.56)], 0.016, 5, (1, 0, 0), shade="#e0b52c"))
    p.append(tube([(3.30, -0.5, 1.16), STEER_AT], 0.03, 6, (0, 1, 0), shade=BLACK))
    return p


def steering():
    """The driver's wheel, about its own middle, flat."""
    ring = [(0.21 * math.cos(math.tau * k / 14), 0.21 * math.sin(math.tau * k / 14), 0) for k in range(15)]
    return [tube(ring, 0.015, 5, shade=BLACK), block((-0.2, 0.2), (-0.018, 0.018), (-0.01, 0.01), shade="#3a3e43"), block((-0.018, 0.018), (-0.2, 0.02), (-0.01, 0.01), shade="#3a3e43"), rounded((-0.05, 0.05), (-0.05, 0.05), (-0.02, 0.025), 0.02, 1, shade="#202327")]


def leaf(way):
    """Half of the door, from its hinge at the origin towards +X or -X."""
    span = lambda a, b: tuple(sorted((way * a, way * b)))
    p = [block(span(0, 0.045), (-0.035, 0), (0.46, 2.45), shade=BLACK), block(span(0.265, 0.31), (-0.035, 0), (0.46, 2.45), shade=BLACK)]
    p += [block(span(0.045, 0.265), (-0.035, 0), z, shade=BLACK) for z in ((0.46, 0.52), (1.24, 1.32), (2.38, 2.45))]
    return p + [block(span(0.045, 0.265), (-0.03, -0.006), (0.52, 1.24), shade=YELLOW), block(span(0.045, 0.265), (-0.022, -0.012), (1.32, 2.38), shade="#5d7280"), tube([(way * 0.24, 0.03, 1.05), (way * 0.24, 0.03, 1.6)], 0.012, 5, (1, 0, 0), shade=STEEL)]


def glass():
    p = []
    for s in (1, -1):
        for x0, x1 in [(x - 0.42, x + 0.42) for x in WINDOWS] + ([] if s > 0 else [(2.96, 3.63)]):
            p.append(Part([(x, s * (half(z) - 0.012), z) for x, z in ((x0, 1.67), (x1, 1.67), (x1, 2.39), (x0, 2.39))], [(0, 1, 2, 3)], shade=1.0))
    for x, bow, wide, low, high in ((REAR, -0.03, 0.80, 1.62, 2.34), (NOSE, 0.05, 0.905, 1.44, 2.34)):
        p.append(loft([[Vector((x + bow * (1 - (t * wide) ** 2) - math.copysign(0.02, x), t * wide * half(z), z)) for z in (low, high)] for t in (-1, -0.5, 0, 0.5, 1)], shade=1.0, closed=False))
    return p


def lamps():
    """What is lit, a little in front of the lamp it covers. Shown only while it is on."""
    face = lambda x, y, z: block((x - 0.004, x + 0.004), tuple(sorted(y)), z, shade=1.0)
    front, tail, brake, inside, turns = [], [], [], [], {"left": [], "right": []}
    for s, side in ((1, "left"), (-1, "right")):
        for dy, k in ((-0.11, 0.052), (0.015, 0.057)):
            front.append(loft([oval((NOSE + 0.068, s * 0.70 + dy * s, 0.898), (0, k, 0), (0, 0, k), 10), oval((NOSE + 0.072, s * 0.70 + dy * s, 0.898), (0, k * 0.8, 0), (0, 0, k * 0.8), 10)], shade=1.0))
        tail.append(face(REAR - 0.052, (s * 0.735, s * 0.885), (1.03, 1.10)))
        brake.append(face(REAR - 0.054, (s * 0.735, s * 0.885), (1.105, 1.19)))
        turns[side] += [face(REAR - 0.058, (s * 0.75, s * 0.87), (0.925, 0.995)), loft([oval((NOSE + 0.068, s * 0.825, 0.898), (0, 0.042, 0), (0, 0, 0.042), 8), oval((NOSE + 0.073, s * 0.825, 0.898), (0, 0.034, 0), (0, 0, 0.034), 8)], shade=1.0)]
        turns[side] += [block((x - 0.055, x + 0.055), tuple(sorted((s * 1.10, s * 1.123))), (0.67, 0.71), shade=1.0) for x in (REAR + 0.35, 1.7)]
        inside.append(block((-3.2, 2.7), tuple(sorted((s * 0.52, s * 0.62))), (2.535, 2.552), shade=1.0))
    return {"lamp_front": front, "lamp_tail": tail, "lamp_brake": brake, "lamp_left": turns["left"], "lamp_right": turns["right"], "lamp_inside": inside}


def build():
    bpy.context.view_layer.objects.active = None
    group, mats = smooth.reset(NAME), [smooth.material("bus", 0.35)]
    smooth.mesh_object(group, "bus", body(), mats, sharp=40, reach=0.8, strength=0.4)
    smooth.mesh_object(group, "inside", inside(), mats, sharp=40, reach=0.4, strength=0.45)
    for name, parts, at in (("wheel", wheel(), None), ("steering", steering(), None), ("door_front", leaf(-1), None), ("door_rear", leaf(1), None), ("glass", glass(), None), *((k, v, None) for k, v in lamps().items())):
        smooth.mesh_object(group, name, parts, mats, sharp=40, reach=0.2, strength=0.0 if name.startswith("lamp") or name == "glass" else 0.4)
    return group


def check(group):
    count = {o.name: smooth.triangles(o) for o in group.objects}
    drawn = sum(n * (4 if k == "wheel" else 1) for k, n in count.items())
    o = group.objects["bus"]
    size = [(round(min(v.co[a] for v in o.data.vertices), 2), round(max(v.co[a] for v in o.data.vertices), 2)) for a in range(3)]
    print("triangles", drawn, count, "size", size)
    assert drawn < MAX_TRIS, f"{drawn} triangles, over {MAX_TRIS}"
    # The first bus was 8.02 m by 2.23 m by 2.8 m, mirrors apart.
    assert size[2][0] > 0.3 and size[2][1] < 2.9
    assert size[0][0] > -4.15 and size[0][1] < 4.25


if __name__ == "__main__":
    bus = build()
    check(bus)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    smooth.export(bus, "bus.glb", MAX_BYTES)
