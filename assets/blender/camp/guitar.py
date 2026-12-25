"""An acoustic guitar. It stands upright facing -Y, with the middle of its sound hole at the origin."""
import math

from shapes import DARK, STEEL, Model, Vector, bar, block, linear, kit, loft, put, rounded

LOW, HIGH, DEEP = -0.31, 0.16, 0.095
SPRUCE, SIDE = linear("#d2a05c"), linear("#6d3b1f")


def half_width(t):
    """From the tail, t 0, to the neck, t 1: wide, waist, narrower."""
    keys = [(0, 0.0), (0.03, 0.075), (0.1, 0.135), (0.22, 0.175), (0.34, 0.185), (0.48, 0.16), (0.6, 0.128), (0.7, 0.124), (0.82, 0.138), (0.91, 0.128), (0.97, 0.082), (1, 0.03)]
    for (a, p), (b, q) in zip(keys, keys[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return p + (q - p) * k
    return 0


def guitar(near=True):
    m = Model(51)
    ts = [0.0, 0.015, 0.05, 0.1, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.7, 0.77, 0.84, 0.9, 0.95, 0.98, 1.0]
    rim = [Vector((half_width(t), 0, LOW + (HIGH - LOW) * t)) for t in ts]
    rim += [Vector((-v.x, 0, v.z)) for v in reversed(rim[1:-1])] if rim[0].x == 0 else [Vector((-v.x, 0, v.z)) for v in reversed(rim)]
    ring = lambda y, k: [Vector((v.x * k, y, (v.z + 0.07) * k - 0.07)) for v in rim]
    put(m, loft([ring(-DEEP / 2, 0.985), ring(-DEEP / 2 + 0.004, 1), ring(DEEP / 2 - 0.004, 1), ring(DEEP / 2, 0.985)], caps=(False, False)), SIDE, 40)
    for y, way, colour in ((-DEEP / 2, -1, SPRUCE), (DEEP / 2, 1, SIDE * 0.9)):  # belly and back, darker towards the edge
        out, inner = ring(y, 0.985), ring(y, 0.86)
        n = len(out)
        m.add([*out, *inner, (0, y, -0.07)], [f for k in range(n) for f in ((k, (k + 1) % n, n + (k + 1) % n), (k, n + (k + 1) % n, n + k), (n + k, n + (k + 1) % n, 2 * n))],
              [(0, way, 0)] * (2 * n + 1), [colour * 0.45] * n + [colour] * n + [colour * 1.05], [kit.cell("planks", 0.05 + (v[0] + 0.2) * 0.45, 0.2 + (v[2] + 0.35)) for v in [*out, *inner, (0, y, -0.07)]])
    face = -DEEP / 2 - 0.0015
    disc = lambda r, y, colour, z=0.0, sides=18: m.add([(0, y, z), *[(math.cos(math.tau * k / sides) * r, y, z + math.sin(math.tau * k / sides) * r) for k in range(sides)]], [(0, 1 + (k + 1) % sides, 1 + k) for k in range(sides)], [(0, -1, 0)] * (sides + 1), colour)
    disc(0.056, face, linear("#3a1d10"))
    disc(0.045, face - 0.001, DARK * 0.15)
    neck = rounded((-0.024, 0.024), (-DEEP / 2 - 0.008, -DEEP / 2 + 0.018), (HIGH - 0.02, 0.5), 0.01)
    put(m, neck, SIDE)
    put(m, block((-0.024, 0.024), (-DEEP / 2 - 0.013, -DEEP / 2 - 0.006), (0.05, 0.5)), linear("#2a1a12"))
    for k in range(13):
        z = 0.5 - 0.41 * (1 - 2 ** (-(k + 1) / 9))
        m.beam((-0.023, -DEEP / 2 - 0.0135, z), (0.023, -DEEP / 2 - 0.0135, z), 0.002, 0.002, STEEL, name="white")
    put(m, block((-0.033, 0.033), (-DEEP / 2 - 0.004, -DEEP / 2 + 0.012), (0.5, 0.63)), SIDE * 0.8)
    m.beam((-0.024, -DEEP / 2 - 0.014, 0.5), (0.024, -DEEP / 2 - 0.014, 0.5), 0.005, 0.006, linear("#e8e0cc"), name="white")
    for s in (-1, 1):
        for z in (0.525, 0.56, 0.595):
            put(m, rounded((min(s * 0.033, s * 0.056), max(s * 0.033, s * 0.056)), (-DEEP / 2, -DEEP / 2 + 0.008), (z - 0.007, z + 0.007), 0.003, 1), STEEL)
    put(m, block((-0.058, 0.058), (-DEEP / 2 - 0.009, -DEEP / 2), (-0.165, -0.14)), linear("#2a1a12"))
    m.beam((-0.036, -DEEP / 2 - 0.011, -0.149), (0.036, -DEEP / 2 - 0.011, -0.149), 0.004, 0.006, linear("#e8e0cc"), name="white")
    for k in range(6):
        x = (k - 2.5)
        bar(m, [(x * 0.0108, -DEEP / 2 - 0.0155, -0.15), (x * 0.0074, -DEEP / 2 - 0.0165, 0.5)], 0.0009, STEEL * 1.3, 3)
    return m


PARTS = {"guitar": guitar}
ALOFT = {"guitar"}
if __name__ == "__main__":
    kit.show(PARTS, "CAMP")
