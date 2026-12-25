"""Folding table with a kettle and steel cups, a cool box, a small speaker, and the cup people hold."""
import math

from shapes import DARK, STEEL, Model, Vector, bar, cell, linear, kit, oval, put, round_piece, rounded, tube

TOP = 0.7


def table(near=True):
    m = Model(41)
    for k in range(7):
        y = -0.25 + k * 0.0833
        m.beam((-0.57, y, TOP - 0.012), (0.57, y, TOP - 0.012), 0.072, 0.022, linear("#c39a63"))
    for x in (-0.5, 0.5):
        m.beam((x, -0.28, TOP - 0.035), (x, 0.28, TOP - 0.035), 0.03, 0.022, STEEL * 0.7, name="white")
    for y in (-0.24, 0.24):
        for s in (-1, 1):
            bar(m, [(s * 0.5, y, TOP - 0.04), (-s * 0.46, y + 0.02 * s, 0.01)], 0.011, STEEL * 0.8, 6)
    for x in (-0.46, 0.46):
        bar(m, [(x, -0.24, 0.02), (x, 0.24, 0.02)], 0.011, STEEL * 0.8, 6)
    # Enamel kettle, dark blue and blackened at the foot.
    blue = linear("#2d5a72")
    round_piece(m, [(0.001, 0), (0.088, 0), (0.1, 0.018), (0.1, 0.05), (0.088, 0.1), (0.062, 0.135), (0.05, 0.142)], 14, lambda p: blue * (0.35 + 0.65 * min(1, p.z / 0.06)), (-0.3, 0.05, TOP), 60)
    round_piece(m, [(0.05, 0.14), (0.045, 0.152), (0.014, 0.16), (0.01, 0.17), (0.018, 0.18), (0.012, 0.192), (0.001, 0.194)], 10, blue * 1.15, (-0.3, 0.05, TOP), 60)
    put(m, tube([(-0.385, 0.05, TOP + 0.05), (-0.43, 0.05, TOP + 0.075), (-0.455, 0.05, TOP + 0.135)], [0.02, 0.015, 0.011], 8, up=(0, 1, 0)), blue)
    bar(m, [Vector((-0.3 + math.cos(a) * 0.085, 0.05, TOP + 0.12 + math.sin(a) * 0.12)) for a in [math.pi * k / 8 for k in range(9)]], 0.006, DARK, 5, up=(0, 1, 0))
    for x, y in ((0.0, -0.1), (0.11, 0.05), (0.2, -0.13), (0.27, 0.08)):
        cup(m, (x, y, TOP), 0)
    # A folded cloth and a tin of biscuits.
    put(m, rounded((0.38, 0.54), (-0.16, 0.0), (TOP, TOP + 0.022), 0.01), linear("#b34a3a"))
    round_piece(m, [(0.055, 0), (0.055, 0.075), (0.058, 0.076), (0.058, 0.09), (0.001, 0.092)], 12, lambda p: linear("#c7a23c") if p.z < 0.074 else STEEL, (0.45, 0.13, TOP), 40)
    return m


def cup(m, at=(0, 0, 0), chai=0.055):
    """A steel tumbler with a rolled lip, `chai` filled to a height or 0 for empty."""
    round_piece(m, [(0.001, 0), (0.03, 0), (0.033, 0.006), (0.039, 0.076), (0.042, 0.08), (0.039, 0.081), (0.036, 0.074), (0.03, 0.01), (0.001, 0.008)], 12, STEEL * 1.1, at, 45)
    if chai:
        round_piece(m, [(0.0355, chai + 0.006), (0.001, chai + 0.007)], 12, linear("#a9713c"), at)
    return m


def cool_box(near=True):
    m = Model(42)
    red, white = linear("#b5402f"), linear("#dcd8cc")
    put(m, rounded((-0.31, 0.31), (-0.19, 0.19), (0.01, 0.34), 0.04, 2), lambda p: red * (0.8 + 0.2 * min(1, p.z / 0.2)), 40)
    put(m, rounded((-0.325, 0.325), (-0.205, 0.205), (0.335, 0.435), 0.035, 2), white, 40)
    put(m, rounded((-0.05, 0.05), (-0.222, -0.2), (0.28, 0.37), 0.008), DARK * 2)
    for s in (-1, 1):
        bar(m, [(s * 0.32, -0.1, 0.27), (s * 0.345, -0.1, 0.2), (s * 0.345, 0.1, 0.2), (s * 0.32, 0.1, 0.27)], 0.011, white * 0.8, 5)
    return m


def speaker(near=True):
    """A small round-ended speaker with its two cones, one light and a carrying loop."""
    m = Model(43)
    rings = [oval((x, 0, 0.09), (0, 0.062 * k, 0), (0, 0, 0.085 * k), 16, power=3) for x, k in ((-0.17, 0.8), (-0.165, 0.94), (-0.145, 1), (0.145, 1), (0.165, 0.94), (0.17, 0.8))]
    from smooth import loft
    put(m, loft(rings), linear("#3a4a4c"), 50)
    for x in (-0.082, 0.082):
        m2 = [(0.066, 0), (0.064, 0.008), (0.056, 0.004), (0.02, -0.006), (0.018, 0.004), (0.001, 0.007)]
        part = loft([[Vector((x + math.cos(math.tau * k / 16) * r, -0.062 - d, 0.09 + math.sin(math.tau * k / 16) * r)) for k in range(16)] for r, d in m2])
        put(m, part, lambda p, x=x: (STEEL * 0.8 if math.hypot(p.x - x, p.z - 0.09) > 0.06 else DARK * (0.6 if math.hypot(p.x - x, p.z - 0.09) > 0.03 else 2)), 40, closed=False)
    put(m, rounded((-0.012, 0.012), (-0.069, -0.06), (0.15, 0.158), 0.003), linear("#69e0a0"))
    bar(m, [(0.12, 0, 0.165), (0.1, 0, 0.21), (0.0, 0, 0.222), (-0.1, 0, 0.21), (-0.12, 0, 0.165)], 0.007, linear("#c9793a"), 5, up=(0, 1, 0))
    return m


PARTS = {"table": table, "cool_box": cool_box, "speaker": speaker, "cup": lambda near=True: cup(Model(44))}
if __name__ == "__main__":
    kit.show(PARTS, "CAMP")
