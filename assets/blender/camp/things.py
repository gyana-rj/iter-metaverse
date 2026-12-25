"""Backpacks, the rug, the CAMP sign, the string lights, and what people hold: a toasting stick, a marshmallow and a torch."""
import math

from shapes import DARK, ROPE, STEEL, WOOD, Model, Vector, bar, cell, cut_log, linear, kit, loft, oval, put, round_piece, rounded
from mathutils import noise


def backpack(cloth, trim):
    def make(near=True):
        m, main, edge = Model(61), linear(cloth), linear(trim)
        # It leans back a little, as a full bag does.
        lean = lambda v: Vector((v.x * (1 - 0.1 * v.z), v.y + 0.16 * v.z, v.z))
        shade = lambda c: lambda p: c * (0.72 + 0.28 * min(1, p.z / 0.3)) * (1 + 0.12 * noise.noise(p * 9))
        put(m, rounded((-0.17, 0.17), (-0.11, 0.11), (0.0, 0.5), 0.075, 2).move(lean), shade(main), 70)
        put(m, rounded((-0.175, 0.175), (-0.135, 0.12), (0.43, 0.56), 0.05, 2).move(lean), shade(edge), 70)
        put(m, rounded((-0.12, 0.12), (-0.17, -0.09), (0.05, 0.28), 0.035, 2).move(lean), shade(main * 0.85), 70)
        for s in (-1, 1):
            put(m, rounded((s * 0.2 - 0.035, s * 0.2 + 0.035), (-0.06, 0.06), (0.04, 0.25), 0.03, 2).move(lean), shade(main * 0.8), 70)
            bar(m, [lean(Vector((s * 0.08, -0.142, 0.47))), lean(Vector((s * 0.08, -0.178, 0.25)))], 0.009, DARK, 4)
            bar(m, [lean(Vector((s * 0.09, y, z))) for y, z in ((0.11, 0.46), (0.17, 0.36), (0.165, 0.18), (0.11, 0.06))], 0.017, DARK * 1.4, 5)
        bar(m, [lean(Vector((x, 0.1, z))) for x, z in ((-0.04, 0.55), (-0.02, 0.6), (0.02, 0.6), (0.04, 0.55))], 0.009, DARK, 5, up=(0, 1, 0))
        mat = [lean(Vector((x, -0.02, 0.61))) for x in (-0.24, -0.235, 0.235, 0.24)]
        bar(m, mat, [0.045, 0.056, 0.056, 0.045], linear("#7c8a6a"), 10)
        for x in (-0.13, 0.13):
            bar(m, [lean(Vector((x - 0.012, -0.02, 0.61))), lean(Vector((x + 0.012, -0.02, 0.61)))], 0.06, DARK, 10)
        return m
    return make


def rug(near=True):
    """A kilim: bands across it, with rows of triangles and diamonds woven in."""
    m = Model(62)
    lx, ly = 0.95, 0.62
    red, cream, blue, gold = (linear(c) for c in ("#94372c", "#d6c39d", "#2f4a63", "#c08a35"))
    height = lambda x, y: 0.02 + 0.012 * noise.noise(Vector((x * 3.1, y * 2.3, 4))) + 0.02 * max(0, noise.noise(Vector((x * 1.4 + y, 7, 0))))
    def piece(points, colour, lift=0.0):
        m.add([(x, y, height(x, y) + lift) for x, y in points], [(0, k, k + 1) for k in range(1, len(points) - 1)], [(height(x - 0.05, y) - height(x + 0.05, y), height(x, y - 0.05) - height(x, y + 0.05), 0.1) for x, y in points], colour * m.rnd.uniform(0.9, 1.06))
    bands = [(0.0, 0.05, blue), (0.05, 0.14, red), (0.14, 0.165, gold), (0.165, 0.28, cream), (0.28, 0.305, gold), (0.305, 0.5, red)]
    ny = 12
    for a, b, c in bands + [(1 - b, 1 - a, c) for a, b, c in reversed(bands)]:
        cuts = max(1, round((b - a) * 10))
        for i in range(cuts):
            x0, x1 = [-lx + 2 * lx * (a + (b - a) * (i + e) / cuts) for e in (0, 1)]
            for j in range(ny):
                y0, y1 = [-ly + 2 * ly * (j + e) / ny for e in (0, 1)]
                piece([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], c)
    for s in (-1, 1):
        for j in range(ny):
            y, w = -ly + 2 * ly * (j + 0.5) / ny, ly / ny
            piece([(s * lx * 0.655, y - w), (s * lx * 0.655, y + w), (s * lx * 0.46, y)][::s], blue, 0.003)
        for k in range(24):
            y = -ly + 2 * ly * (k + 0.5) / 24
            m.add([(s * lx, y - 0.014, 0.024), (s * lx, y + 0.014, 0.024), (s * (lx + 0.075), y + m.rnd.uniform(-0.02, 0.02), 0.01)], [(0, 1, 2)], [(0, 0, 1)] * 3, cream * 0.9)
    for j in range(4):
        y = -ly + 2 * ly * (j + 0.5) / 4
        for size, c, lift in ((1, blue, 0.003), (0.68, gold, 0.006), (0.36, cream, 0.009)):
            piece([(-0.3 * size, y), (0, y - 0.145 * size), (0.3 * size, y), (0, y + 0.145 * size)], c, lift)
    return m


LETTERS = {  # strokes on a square 0..1
    "C": [[(0.95, 0.82), (0.72, 0.99), (0.36, 0.97), (0.08, 0.72), (0.06, 0.32), (0.32, 0.03), (0.7, 0.01), (0.95, 0.2)]],
    "A": [[(0.02, 0), (0.5, 1), (0.98, 0)], [(0.22, 0.36), (0.78, 0.36)]],
    "M": [[(0.04, 0), (0.1, 1), (0.5, 0.35), (0.9, 1), (0.96, 0)]],
    "P": [[(0.12, 0), (0.12, 1), (0.66, 0.98), (0.92, 0.78), (0.86, 0.54), (0.6, 0.45), (0.12, 0.45)]],
}


def camp_sign(near=True):
    m = Model(63)
    for x in (-0.36, 0.36):
        m.limb([(x, 0.05, -0.3), (x + 0.01, 0.05, 0.7), (x, 0.055, 1.5)], [0.05, 0.045, 0.04], 8, linear("#9a856c"), rough=0.15, cap=True)
    for z, tilt in ((1.25, 0.0), (1.03, 0.012)):
        m.beam((-0.56, -0.01, z - tilt), (0.56, -0.01, z + tilt), 0.045, 0.205, WOOD * 0.95, roll=math.pi / 2 * 0)
    paint = linear("#f0e2c0")
    for k, letter in enumerate("CAMP"):
        for line in LETTERS[letter]:
            pts = [Vector((-0.45 + k * 0.24 + x * 0.17, -0.036, 1.0 + y * 0.29)) for x, y in line]
            for a, b in zip(pts, pts[1:]):
                d = (b - a).normalized() * 0.013
                m.beam(a - d, b + d, 0.03, 0.012, paint, name="white", roll=math.pi / 2 if abs((b - a).normalized().z) > 0.9 else 0)
    # A small painted fire below the letters.
    for s, c in ((1, "#e08a2c"), (0.55, "#f4cf5a")):
        w, h = 0.05 * s, 0.1 * s
        m.add([(0.47 + x * w, -0.045 - (1 - s) * 0.004, 0.955 + z * h) for x, z in ((0, 0), (0.9, 0.25), (0.8, 0.6), (0, 1.25), (-0.8, 0.6), (-0.9, 0.25))], [(0, i, i + 1) for i in range(1, 5)], [(0, -1, 0)] * 6, linear(c))
    return m


SPAN, SAG, BULBS = 12.0, 0.75, 13
hang = lambda t: Vector((0, 0, -SAG * 4 * t * (1 - t))) + Vector((SPAN * t, 0, 0))


def string_rope(near=True):
    """One length of the string lights along +X from the origin. The game stretches it between two trees."""
    m = Model(64)
    bar(m, [hang(i / 20) for i in range(21)], 0.011, ROPE * 0.5, 3)
    for k in range(BULBS):
        p = hang((k + 0.5) / BULBS)
        round_piece(m, [(0.001, 0.01), (0.017, 0.0), (0.02, -0.05)], 5, DARK, p)
    return m


def string_bulbs(near=True):
    m = Model(65)
    for k in range(BULBS):
        before = len(m.verts)
        round_piece(m, [(0.012, -0.05), (0.034, -0.085), (0.036, -0.105), (0.02, -0.134)], 6, linear("#ffffff"), hang((k + 0.5) / BULBS), 80)
        for i in range(before, len(m.verts)):
            m.uvs[i] = (k / BULBS, 0)  # which bulb, for the party lights
    return m


def stick(near=True):
    """Held at the origin, pointing to -Y."""
    m = Model(66)
    m.limb([(0, 0.12, -0.01), (0.004, -0.3, 0.008), (-0.006, -0.62, 0.0), (0, -0.95, 0.012)], [0.011, 0.009, 0.007, 0.004], 5, linear("#a5835c"), cap=True)
    return m


def marshmallow(near=True):
    """White here; the game browns it."""
    m = Model(67)
    r = 0.028
    part = loft([oval((0, -y, 0), (k * r, 0, 0), (0, 0, k * r), 10) for y, k in ((-0.027, 0.6), (-0.024, 0.9), (-0.014, 1.0), (0.014, 1.0), (0.024, 0.9), (0.027, 0.6))])
    put(m, part, linear("#ffffff"), 80)
    return m


def torch(near=True):
    """A hand torch pointing to -Y."""
    m = Model(68)
    ring = lambda y, r: oval((0, y, 0), (r, 0, 0), (0, 0, r), 10)
    put(m, loft([ring(0.09, 0.012), ring(0.085, 0.017), ring(-0.05, 0.017), ring(-0.08, 0.027), ring(-0.115, 0.029)]), linear("#b03a2a"), 40)
    m.add([(0, -0.116, 0), *[Vector((math.cos(math.tau * k / 10) * 0.025, -0.1165, math.sin(math.tau * k / 10) * 0.025)) for k in range(10)]], [(0, 1 + k, 1 + (k + 1) % 10) for k in range(10)], [(0, -1, 0)] * 11, linear("#fff4d0"))
    return m


PARTS = {"backpack": backpack("#3f5a4a", "#b88a4a"), "backpack_red": backpack("#8e3f36", "#3a3f46"), "rug": rug, "camp_sign": camp_sign, "string_rope": string_rope, "string_bulbs": string_bulbs, "stick": stick, "marshmallow": marshmallow, "torch": torch}
ALOFT = {"string_rope", "string_bulbs", "stick", "marshmallow", "torch"}
if __name__ == "__main__":
    kit.show(PARTS, "CAMP")
