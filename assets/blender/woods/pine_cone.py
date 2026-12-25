"""Pine cone lying on its side, scales open."""
import math

from kit import Model, linear, show
from mathutils import Matrix, Vector


def pine_cone(near):
    m = Model(2)
    dark, rim = linear("#33251a"), linear("#7d6247")
    lie = Matrix.Rotation(math.radians(78), 3, "Y")
    count = 70 if near else 16
    for i in range(count):
        t = i / count
        a, z = i * 2.39996, 0.012 + 0.1 * t
        r = 0.036 * math.sin(math.pi * (0.2 + 0.74 * t)) ** 0.7 + 0.004
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        w = r * (0.5 if near else 1.1)
        base, tip = Vector((0, 0, z)) + out * r * 0.25, Vector((0, 0, z + 0.004 + 0.02 * t)) + out * r * 1.12
        q = [base - side * w * 0.5, base + side * w * 0.5, tip + side * w, tip + out * 0.005 - Vector((0, 0, 0.004)), tip - side * w]
        q = [lie @ p + Vector((-0.05, 0, 0.036)) for p in q]
        n = lie @ (Vector((0, 0, -1)) + out * 0.6)
        m.add(q, [(0, 1, 2), (0, 2, 3), (0, 3, 4)], [n] * 5, [dark * 0.5, dark * 0.5, rim, rim * 1.1, rim])
    return m


PARTS = {"pine_cone": pine_cone}
if __name__ == "__main__":
    show(PARTS)
