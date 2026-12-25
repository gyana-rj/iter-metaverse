"""Fern: a loose crown of arching fronds."""
import math

from kit import UP, Model, linear, show
from mathutils import Vector


def fern(near):
    m = Model(12)
    count = 13 if near else 5
    for i in range(count):
        a, inner = i * 2.39996, i / count
        long = 0.62 + 0.3 * m.rnd.random()
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        rise = 2.5 - 1.0 * inner
        path = [out * long * (0.04 + t * (0.55 + 0.45 * inner)) + UP * long * (rise * t - (rise * 0.68 + 0.02) * t * t) for t in ((0, 0.3, 0.6, 0.85, 1.05) if near else (0, 0.55, 1.05))]
        tone = linear("#e6ecc8") * m.rnd.uniform(0.75, 1.05)
        m.frond(path, [long * 0.42] * len(path), side, "fern", tone * 0.45, tone, UP * 0.8 + out * 0.4, fold=0.3)
    return m


PARTS = {"fern": fern}
if __name__ == "__main__":
    show(PARTS)
