"""Builds the fee hall inside A-Block and exports hall.glb: the room with its furniture, one ceiling fan, and the glass of the counters.

Run it:  blender --background --python assets/blender/hall.py

X runs along A-Block's front wall and Y into the building, in game metres, as `u` and `v` in packages/shared/src/hall.ts; the numbers here must match it.
The light of the tubes is baked into the colours, so the game draws the room without any lamps of its own.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import Part, block, loft, oval, rounded, tube  # noqa: E402

NAME = "HALL"
MAX_BYTES, MAX_TRIS = 440_000, 11_000
# V0 leaves room for the frames of A-Block's own windows.
U0, U1, V0, V1, TOP, COUNTER = -7.2, 7.9, 0.6, 11.6, 3.3, 8.5
DOOR = (-3.272, -0.872, 2.7)
LANES, RAILS = (1.4, 3.8, 6.2), (0.2, 2.6, 5.0)
WINDOWS = ((0.37, 1.25), (1.63, 2.51), (2.89, 3.77))
CREAM, GREEN, WHITE, WOOD, DARKWOOD, STEEL, DARK, TILE, TILE2, NAVY, RED = "#efe6d0", "#7fa08c", "#ffffff", "#a8713f", "#6d4526", "#b4bac0", "#2a2d31", "#cfc8ba", "#bdb5a5", "#1c2440", "#b4291f"
TUBES = [(u, v) for u in (-4.4, 0.2, 4.8) for v in (2.6, 6.2)] + [(3.8, 10.4), (-3.6, 10.4)]


def light(p):
    """How much of the tubes' light reaches a spot."""
    return min(1.0, 0.50 + sum(0.55 / (1.0 + 0.55 * ((p.x - u) ** 2 + (p.y - v) ** 2) + 0.35 * (p.z - TOP) ** 2) for u, v in TUBES))


def lit(parts):
    for p in parts:
        p.shades = [s * light(v) for s, v in zip(p.shades, p.verts)]
    return parts


def sheet(o, a, b, na, nb, shade):
    """A flat grid from corner `o` along `a` and `b`, fine enough to carry the light."""
    o, a, b = Vector(o), Vector(a), Vector(b)
    verts = [o + a * (i / na) + b * (j / nb) for j in range(nb + 1) for i in range(na + 1)]
    return Part(verts, [(j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i) for j in range(nb) for i in range(na)], shade=shade)


def wall(o, a, z0=0.0, z1=TOP):
    """Green to shoulder height with a dark line above it, cream over that."""
    n, parts = max(1, round(Vector(a).length / 0.9)), []
    for lo, hi, shade in ((0, 0.12, DARKWOOD), (0.12, 1.15, GREEN), (1.15, 1.2, "#5d7a69"), (1.2, TOP, CREAM)):
        lo, hi = max(lo, z0), min(hi, z1)
        if hi > lo:
            parts.append(sheet((o[0], o[1], lo), a, (0, 0, hi - lo), n, max(1, round((hi - lo) / 0.7)), shade))
    return parts


def room():
    parts, nu, nv = [], 17, 12
    du, dv = (U1 - U0) / nu, (V1 - V0) / nv
    for i in range(nu):
        for j in range(nv):
            parts.append(sheet((U0 + i * du, V0 + j * dv, 0.004), (du, 0, 0), (0, dv, 0), 1, 1, TILE if (i + j) % 2 else TILE2))
    parts.append(sheet((U0, V0, TOP), (U1 - U0, 0, 0), (0, V1 - V0, 0), 16, 12, "#f4efe2"))
    parts += wall((U0, V0), (0, V1 - V0, 0)) + wall((U1, V0), (0, V1 - V0, 0)) + wall((U0, V1), (U1 - U0, 0, 0))
    # The front: beside the door, over it, and round the windows.
    parts += wall((U0, V0), (DOOR[0] - U0, 0, 0)) + wall((DOOR[0], V0), (DOOR[1] - DOOR[0], 0, 0), DOOR[2]) + wall((DOOR[1], V0), (U1 - DOOR[1], 0, 0))
    for a, b in WINDOWS:
        parts += [block((a - 0.07, b + 0.07), (V0, V0 + 0.05), (0.68, 2.82), shade=DARKWOOD), block(((a + b) / 2 - 0.02, (a + b) / 2 + 0.02), (V0 + 0.05, V0 + 0.075), (0.75, 2.75), shade=DARKWOOD), block((a, b), (V0 + 0.05, V0 + 0.075), (1.98, 2.02), shade=DARKWOOD)]
    # Doorway through the wall, with both leaves folded back.
    a, b, h = DOOR
    parts += [block((a - 0.12, a), (-0.06, V0 + 0.04), (0, h + 0.12), shade=DARKWOOD), block((b, b + 0.12), (-0.06, V0 + 0.04), (0, h + 0.12), shade=DARKWOOD), block((a, b), (-0.06, V0 + 0.04), (h, h + 0.12), shade=DARKWOOD)]
    for x, s in ((a, 1), (b, -1)):
        x0, x1 = sorted((x, x + s * 0.045))
        parts.append(block((x0, x1), (V0 + 0.05, V0 + 1.22), (0.02, h - 0.03), shade=WOOD))
        for z0, z1 in ((0.2, 1.15), (1.35, h - 0.2)):
            parts.append(block(tuple(sorted((x + s * 0.045, x + s * 0.06))), (V0 + 0.2, V0 + 1.07), (z0, z1), shade=DARKWOOD))
    parts.append(block((a + 0.25, b - 0.25), (V0 + 0.35, V0 + 1.25), (0.004, 0.02), shade="#5b3f34"))
    parts.append(block((a, b), (-0.35, V0), (0, 0.03), shade="#a9a49a"))
    return parts


def bright():
    """What shines by itself: the tubes, and daylight in the frosted windows."""
    parts = [block((u - 0.62, u + 0.62), (v - 0.022, v + 0.022), (TOP - 0.115, TOP - 0.07), shade=WHITE) for u, v in TUBES]
    return parts + [block((a, b), (V0 + 0.02, V0 + 0.058), (0.75, 2.75), shade="#e4f0f5") for a, b in WINDOWS]


def counters():
    parts = wall((U0, COUNTER), (RAILS[0] - U0, 0, 0)) + wall((U0, COUNTER + 0.12), (RAILS[0] - U0, 0, 0))
    lo, hi = RAILS[0], U1
    parts += [block((lo, hi), (COUNTER + 0.02, COUNTER + 0.62), (0.1, 1.02), shade=WOOD), block((lo, hi), (COUNTER + 0.06, COUNTER + 0.6), (0, 0.1), shade=DARK), rounded((lo, hi), (COUNTER - 0.16, COUNTER + 0.7), (1.02, 1.07), 0.02, shade="#4a4f57")]
    parts += [sheet((lo + i * 0.77, COUNTER + 0.015, 0.16), (0.72, 0, 0), (0, 0, 0.8), 1, 1, "#8f5d31") for i in range(10)]
    parts += [block((u - 0.05, u + 0.05), (COUNTER, COUNTER + 0.1), (1.07, 2.35), shade=DARKWOOD) for u in (0.25, 2.6, 5.0, 7.85)]
    parts += [block((lo, hi), (COUNTER, COUNTER + 0.1), (2.32, 2.38), shade=DARKWOOD), sheet((lo, COUNTER + 0.01, 2.38), (hi - lo, 0, 0), (0, 0, TOP - 2.38), 8, 1, NAVY)]
    for u in LANES:
        # On the clerk's side a screen seen from behind, a stamp on its pad and a tray of papers.
        parts += [rounded((u + 0.42, u + 0.88), (COUNTER + 0.42, COUNTER + 0.46), (1.2, 1.5), 0.012, shade=DARK), block((u + 0.62, u + 0.68), (COUNTER + 0.42, COUNTER + 0.46), (1.07, 1.22), shade=DARK), block((u + 0.52, u + 0.78), (COUNTER + 0.36, COUNTER + 0.52), (1.07, 1.085), shade=DARK)]
        parts += [block((u - 0.78, u - 0.46), (COUNTER + 0.26, COUNTER + 0.5), (1.07, 1.10), shade=STEEL), block((u - 0.76, u - 0.48), (COUNTER + 0.28, COUNTER + 0.48), (1.10, 1.14), shade=WHITE), block((u - 0.36, u - 0.22), (COUNTER + 0.3, COUNTER + 0.4), (1.07, 1.09), shade=NAVY)]
        parts.append(loft([oval((u - 0.29, COUNTER + 0.35, z), (r, 0, 0), (0, r, 0), 10) for z, r in ((1.09, 0.035), (1.12, 0.035), (1.125, 0.012), (1.17, 0.012), (1.175, 0.024), (1.2, 0.018))], shade=RED))
    # Shelves full of files behind the clerks.
    for x in (0.6, 3.1, 5.6):
        parts += [block((x, x + 2.0), (V1 - 0.36, V1 - 0.02), (z, z + 0.03), shade=STEEL) for z in (0.1, 0.62, 1.14, 1.66, 2.18)]
        parts += [block((x + a, x + a + 0.03), (V1 - 0.36, V1 - 0.02), (0, 2.21), shade=STEEL) for a in (0, 1.97)]
        for k, z in enumerate((0.13, 0.65, 1.17, 1.69)):
            at, n = x + 0.06, 0
            while at < x + 1.8:
                w = 0.10 + 0.05 * ((n * 7 + k * 3) % 4)
                if (n + k) % 6 != 5:
                    parts.append(block((at, at + w), (V1 - 0.33, V1 - 0.06), (z, z + 0.33 + 0.03 * ((n + k) % 3)), shade=("#8e2f2a", "#27527a", "#c9a44c", "#3f6b4b", "#d9d2c0")[(n * 3 + k) % 5]))
                at += w + 0.012
                n += 1
    return parts


def rails():
    parts = []
    for u in RAILS:
        parts += [tube([(u, y, 0), (u, y, 1.0)], 0.024, 8, (0, 1, 0), shade=STEEL) for y in (2.62, 4.15, 5.68, 7.18)]
        parts += [tube([(u, 2.62, z), (u, 7.18, z)], 0.02, 8, shade=STEEL) for z in (0.55, 0.98)]
        parts += [loft([oval((u, y, z), (r, 0, 0), (0, r, 0), 10) for z, r in ((0.004, 0.09), (0.02, 0.09), (0.035, 0.03))], shade=STEEL) for y in (2.62, 4.15, 5.68, 7.18)]
    # Yellow line to wait behind.
    parts += [block((u - 0.8, u + 0.8), (7.3, 7.36), (0.004, 0.012), shade="#e0b02a") for u in LANES]
    return parts


def desk():
    x0, x1, y0, y1 = U0 + 0.05, -6.38, 3.62, 5.98
    parts = [rounded((x0, x1), (y0, y1), (0.74, 0.79), 0.015, shade=WOOD), block((x0, x1 - 0.06), (y0 + 0.05, y0 + 0.1), (0, 0.74), shade=DARKWOOD), block((x0, x1 - 0.06), (y1 - 0.1, y1 - 0.05), (0, 0.74), shade=DARKWOOD), block((x1 - 0.1, x1 - 0.06), (y0 + 0.1, y1 - 0.1), (0.3, 0.74), shade="#8f5d31")]
    for i, shade in enumerate((WHITE, "#f7d9d5", "#dbe8f5")):
        y = y0 + 0.35 + i * 0.6
        parts += [block((x0 + 0.2, x0 + 0.56), (y, y + 0.26), (0.79, 0.83 + 0.01 * i), shade=shade), block((x0 + 0.25, x0 + 0.51), (y + 0.04, y + 0.07), (0.83, 0.8345 + 0.01 * i), shade=NAVY)]
        parts.append(tube([(x0 + 0.62, y + 0.05, 0.797), (x0 + 0.68, y + 0.19, 0.797)], 0.007, 6, shade=NAVY))
    parts.append(block((U0, U0 + 0.03), (y0 + 0.4, y1 - 0.4), (1.45, 1.95), shade=NAVY))
    return parts


def seats(at, along, n):
    """A row of steel seats on one beam, from `at`, with the backs behind."""
    parts, (x, y), (dx, dy) = [], at, along
    bx, by = -dy, dx
    q = lambda a, b, z: (x + dx * a + bx * b, y + dy * a + by * b, z)
    long = n * 0.56
    parts.append(tube([q(0.05, 0.2, 0.36), q(long - 0.05, 0.2, 0.36)], 0.025, 8, shade=DARK))
    for a in (0.2, long - 0.2):
        parts += [tube([q(a, 0.2, 0.36), q(a, 0.2, 0.03)], 0.022, 8, (dx, dy, 0), shade=DARK), tube([q(a, 0, 0.02), q(a, 0.42, 0.02)], 0.02, 8, shade=DARK)]
    for i in range(n):
        a = i * 0.56 + 0.03
        path = [(0.42, 0.40), (0.38, 0.43), (0.12, 0.40), (0.06, 0.44), (0.0, 0.84)]
        parts.append(loft([[Vector(q(a, b, z)), Vector(q(a + 0.5, b, z)), Vector(q(a + 0.5, b - 0.012, z - 0.016)), Vector(q(a, b - 0.012, z - 0.016))] for b, z in path], shade="#9fa7ae"))
    return parts


def notices():
    x0, x1, y = -5.9, -3.5, COUNTER - 0.02
    parts = [block((x0, x1), (y - 0.03, y), (1.3, 2.45), shade=DARKWOOD), block((x0 + 0.06, x1 - 0.06), (y - 0.036, y - 0.03), (1.36, 2.39), shade="#b98a56")]
    for i, (a, z, w, h, shade) in enumerate(((0.15, 1.85, 0.36, 0.46, WHITE), (0.6, 1.75, 0.42, 0.56, "#fbf3cf"), (1.12, 1.95, 0.5, 0.36, "#dbe8f5"), (1.72, 1.72, 0.38, 0.52, WHITE), (0.2, 1.42, 0.5, 0.34, "#f7d9d5"), (1.15, 1.44, 0.44, 0.42, WHITE))):
        parts.append(block((x0 + a, x0 + a + w), (y - 0.041, y - 0.036), (z, z + h), shade=shade))
        parts += [block((x0 + a + 0.05, x0 + a + w - 0.05 - 0.04 * (k % 2)), (y - 0.043, y - 0.041), (z + h - 0.08 - k * 0.07, z + h - 0.06 - k * 0.07), shade=NAVY if k == 0 else "#8a909a") for k in range(int(h / 0.09) - 1)]
        parts.append(loft([oval((x0 + a + w / 2, y - 0.041 - d, z + h - 0.03), (r, 0, 0), (0, 0, r), 8) for d, r in ((0, 0.012), (0.012, 0.012))], shade=RED))
    # The door to the office beside it.
    a, b = -2.2, -1.2
    parts += [block((a - 0.07, b + 0.07), (y - 0.03, y), (0, 2.17), shade=DARKWOOD), block((a, b), (y - 0.045, y - 0.03), (0.02, 2.1), shade=WOOD), block((a + 0.14, b - 0.14), (y - 0.052, y - 0.045), (0.2, 0.95), shade="#8f5d31"), block((a + 0.14, b - 0.14), (y - 0.052, y - 0.045), (1.1, 1.95), shade="#8f5d31"), tube([(b - 0.09, y - 0.09, 1.0), (b - 0.09, y - 0.09, 1.14)], 0.012, 8, (0, 1, 0), shade=STEEL)]
    return parts


def fan():
    """Hangs from its origin on the ceiling and turns about it."""
    parts = [loft([oval((0, 0, z), (r, 0, 0), (0, r, 0), 14) for z, r in ((0, 0.07), (-0.05, 0.07), (-0.07, 0.015), (-0.40, 0.015), (-0.41, 0.09), (-0.45, 0.125), (-0.50, 0.125), (-0.54, 0.06))], shade="#6b4a35")]
    for k in range(3):
        a = k * math.tau / 3
        c, s = math.cos(a), math.sin(a)
        ring = lambda r, w: [Vector((c * r - s * y, s * r + c * y, -0.475 + z)) for y, z in ((-w, 0.014), (w, -0.014), (w, -0.022), (-w, 0.006))]
        parts.append(loft([ring(0.1, 0.03), ring(0.22, 0.055), ring(0.66, 0.075), ring(0.70, 0.05)], shade="#8a6248"))
    return parts


if __name__ == "__main__":
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    mats = [smooth.material("hall", 0.8)]
    fittings = [block((u - 0.68, u + 0.68), (v - 0.04, v + 0.04), (TOP - 0.07, TOP), shade="#d8d8d4") for u, v in TUBES]
    still = lit([*room(), *counters(), *rails(), *desk(), *seats((-6.4, 7.72), (1, 0), 6), *seats((-6.72, 0.95), (0, 1), 4), *notices(), *fittings])
    smooth.mesh_object(group, "hall", still, mats, reach=0.6, strength=0.55)
    smooth.mesh_object(group, "bright", bright(), mats, reach=0.01, strength=0)
    smooth.mesh_object(group, "fan", fan(), mats, reach=0.2, strength=0.3)
    panes = [sheet((a + 0.05, COUNTER + 0.05, 1.22), (b - a - 0.1, 0, 0), (0, 0, 1.1), 1, 1, WHITE) for a, b in ((0.25, 2.6), (2.6, 5.0), (5.0, 7.85))]
    smooth.mesh_object(group, "glass", panes, mats, reach=0.01, strength=0)
    tris = {o.name: smooth.triangles(o) for o in group.objects}
    print("triangles", tris)
    assert sum(tris.values()) + 2 * tris["fan"] < MAX_TRIS
    smooth.export(group, "hall.glb", MAX_BYTES)
