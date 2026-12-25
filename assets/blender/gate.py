"""Builds what the guards need at the Main Gate and exports gate.glb: two booms, a booth, a desk with the register, and the board.

Run it:  blender --background --python assets/blender/gate.py

Everything stands at its place relative to BARRIER in packages/shared/src/gate.ts, in game metres. `boom` turns about its own origin; the game draws it twice.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import block, loft, oval, rounded, tube  # noqa: E402

NAME = "GATE"
MAX_BYTES, MAX_TRIS = 160_000, 3_600
YELLOW, RED, WHITE, GREY, DARK, NAVY, CREAM, WOOD, GREEN = "#eeb31c", "#c3271c", "#f3f1ea", "#8e949b", "#2a2d31", "#1c2440", "#e3d8c0", "#8a5a34", "#24543c"


def boom():
    """Lies along +X from its pivot, striped, with a weight behind it."""
    parts = [rounded((-0.62, -0.16), (-0.075, 0.075), (-0.12, 0.12), 0.03, shade=DARK), block((-0.2, 0.1), (-0.05, 0.05), (-0.06, 0.06), shade=GREY)]
    for i in range(8):
        parts.append(block((0.1 + i * 0.5, 0.6 + i * 0.5), (-0.028, 0.028), (-0.05, 0.05), shade=RED if i % 2 == 0 else WHITE))
    parts.append(loft([oval((3.6, 0, 0), (0, 0.032, 0), (0, 0, 0.032), 8), oval((3.6, 0.07, 0), (0, 0, 0), (0, 0, 0), 8)], shade=RED))
    parts.append(loft([oval((3.0, -0.029 - d, 0), (0.16, 0, 0), (0, 0, 0.16), 14) for d in (0, 0.012)], shade=RED))
    parts.append(block((2.90, 3.10), (-0.046, -0.041), (-0.028, 0.028), shade=WHITE))
    return parts


def post(x):
    """The motor box a boom hangs on."""
    parts = [block((x - 0.24, x + 0.24), (-0.24, 0.24), (0, 0.06), shade=GREY), rounded((x - 0.18, x + 0.18), (-0.17, 0.17), (0.05, 1.12), 0.035, shade=YELLOW)]
    parts.append(rounded((x - 0.20, x + 0.20), (-0.19, 0.19), (1.10, 1.17), 0.02, shade=DARK))
    parts.append(loft([oval((x, 0, z), (r, 0, 0), (0, r, 0), 10) for z, r in ((1.17, 0.05), (1.25, 0.05), (1.28, 0.02))], shade="#e8862a"))
    parts.append(block((x - 0.1, x + 0.1), (-0.176, -0.17), (0.62, 0.82), shade=DARK))
    parts.append(block((x - 0.085, x + 0.085), (-0.18, -0.175), (0.70, 0.74), shade=WHITE))
    return parts


def booth(x, y):
    """Open on the side people come from (-Y), with a counter to lean on. Tall enough to stand in."""
    w, d, wall = 0.95, 0.85, 0.07
    at = lambda x0, x1, y0, y1, z0, z1, shade: block((x + x0, x + x1), (y + y0, y + y1), (z0, z1), shade=shade)
    parts = [at(-w - 0.1, w + 0.1, -d - 0.1, d + 0.1, 0, 0.1, GREY)]
    for s in (1, -1):  # corner posts and side walls with a window
        a, b = sorted((s * w, s * (w - wall)))
        parts += [at(a, b, -d, d, 0.1, 1.05, CREAM), at(a, b, -d, d, 2.05, 2.35, CREAM), at(a, b, -d, -d + 0.12, 1.05, 2.05, CREAM), at(a, b, d - 0.12, d, 1.05, 2.05, CREAM)]
        band = sorted((s * (w + 0.004), s * w))
        parts.append(at(*band, -d, d, 0.72, 0.9, NAVY))
    parts += [at(-w, w, d - wall, d, 0.1, 2.35, CREAM), at(-w, w, -d, -d + wall, 0.1, 1.05, CREAM), at(-w, w, -d, -d + wall, 2.05, 2.35, NAVY), at(-w, w, -d - 0.004, -d, 0.72, 0.9, NAVY)]
    parts.append(rounded((x - w - 0.04, x + w + 0.04), (y - d - 0.16, y - d + 0.22), (1.04, 1.10), 0.02, shade=WOOD))
    parts.append(rounded((x - w - 0.25, x + w + 0.25), (y - d - 0.35, y + d + 0.2), (2.35, 2.46), 0.04, shade=NAVY))
    # On the counter: a stack of cards, a stamp and a steel tumbler. A notice sheet behind.
    parts += [at(0.32, 0.50, -d - 0.02, -d + 0.10, 1.10, 1.14, GREEN), at(0.325, 0.495, -d - 0.015, -d + 0.095, 1.14, 1.146, WHITE)]
    parts.append(loft([oval((x - 0.5, y - d + 0.05, z), (r, 0, 0), (0, r, 0), 10) for z, r in ((1.10, 0.035), (1.13, 0.035), (1.135, 0.012), (1.18, 0.012), (1.185, 0.024), (1.21, 0.018))], shade=RED))
    parts.append(loft([oval((x - 0.72, y - d + 0.08, z), (r, 0, 0), (0, r, 0), 10) for z, r in ((1.10, 0.032), (1.21, 0.040), (1.208, 0.034), (1.12, 0.028))], shade="#b9bec4"))
    parts += [at(-0.55, -0.15, d - wall - 0.012, d - wall, 1.45, 1.95, WHITE), at(-0.50, -0.20, d - wall - 0.015, d - wall - 0.012, 1.86, 1.90, NAVY), *[at(-0.50, -0.22 - 0.05 * (i % 2), d - wall - 0.015, d - wall - 0.012, 1.78 - i * 0.07, 1.795 - i * 0.07, GREY) for i in range(4)]]
    return parts


def desk(x, y):
    """A small wooden desk, the register open on it with a pen, and a plastic chair behind."""
    parts = [rounded((x - 0.62, x + 0.62), (y - 0.32, y + 0.32), (0.72, 0.76), 0.015, shade=WOOD), block((x - 0.56, x + 0.56), (y - 0.27, y - 0.25), (0.36, 0.72), shade="#7a4e2c")]
    parts += [block((x + sx * 0.56 - 0.025, x + sx * 0.56 + 0.025), (y + sy * 0.26 - 0.025, y + sy * 0.26 + 0.025), (0, 0.72), shade="#6d4526") for sx in (1, -1) for sy in (1, -1)]
    parts.append(block((x - 0.27, x + 0.27), (y - 0.20, y + 0.17), (0.76, 0.768), shade=GREEN))
    for s in (1, -1):  # two pages rising to the fold
        rows = [(0.004, 0.785), (0.06, 0.798), (0.16, 0.790), (0.25, 0.776)]
        parts.append(loft([[Vector((x + s * a, y - 0.185, z)), Vector((x + s * a, y + 0.155, z)), Vector((x + s * a, y + 0.155, 0.768)), Vector((x + s * a, y - 0.185, 0.768))] for a, z in rows], shade="#f6f2e4"))
        parts += [block((x + min(s * 0.08, s * 0.225), x + max(s * 0.08, s * 0.225)), (y - 0.15 + i * 0.045, y - 0.145 + i * 0.045), (0.785, 0.7985), shade="#6a7fae") for i in range(7)]
    parts.append(tube([(x + 0.36, y - 0.1, 0.767), (x + 0.42, y + 0.06, 0.767)], 0.006, 6, shade=NAVY))
    seat = y + 0.62
    blue = "#2d5e9e"
    parts += [rounded((x - 0.22, x + 0.22), (seat - 0.21, seat + 0.21), (0.41, 0.45), 0.02, shade=blue), rounded((x - 0.21, x + 0.21), (seat + 0.18, seat + 0.215), (0.52, 0.84), 0.015, shade=blue)]
    parts += [tube([(x + sx * 0.17, seat + sy * 0.16, 0.42), (x + sx * 0.20, seat + sy * 0.20, 0)], 0.016, 6, (0, 1, 0), shade=blue) for sx in (1, -1) for sy in (1, -1)]
    parts += [tube([(x + sx * 0.18, seat + 0.18, 0.42), (x + sx * 0.18, seat + 0.198, 0.6)], 0.016, 6, (0, 1, 0), shade=blue) for sx in (1, -1)]
    return parts


def board(x, y):
    """The frame of the board; the game writes on it."""
    legs = [tube([(x + s * 0.62, y, 0), (x + s * 0.62, y, 2.12)], 0.028, 8, (0, 1, 0), shade=GREY) for s in (1, -1)]
    feet = [block((x + s * 0.62 - 0.04, x + s * 0.62 + 0.04), (y - 0.28, y + 0.28), (0, 0.04), shade=GREY) for s in (1, -1)]
    return [*legs, *feet, rounded((x - 0.70, x + 0.70), (y - 0.022, y + 0.022), (1.10, 2.08), 0.015, shade=NAVY)]


if __name__ == "__main__":
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    mats = [smooth.material("gate_kit", 0.75)]
    # Blender's Y is minus the game's z, so people come from +Y here; build facing them by turning everything round at the end.
    still = [*post(4.35), *post(-4.35), *booth(6.3, -3.4), *desk(-5.0, -1.6), *board(3.0, -4.2)]
    for p in still:
        p.move(lambda v: (-v.x, -v.y, v.z))
    smooth.mesh_object(group, "gate_kit", still, mats, reach=0.5, strength=0.6)
    smooth.mesh_object(group, "boom", boom(), mats, reach=0.1, strength=0.3)
    tris = {o.name: smooth.triangles(o) for o in group.objects}
    print("triangles", tris)
    assert tris["gate_kit"] + tris["boom"] * 2 < MAX_TRIS
    smooth.export(group, "gate.glb", MAX_BYTES)
