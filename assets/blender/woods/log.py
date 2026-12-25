"""Fallen log: broken ends, stubs of branches and moss along the top."""
import math

from kit import Model, crooked, linear, show
from mathutils import Vector

LENGTH, RADIUS = 6.4, 0.36  # keep in step with LOG in packages/shared/src/woods.ts


def log(near):
    m = Model(17)
    bark, moss = linear("#94897c"), linear("#7f9a4c")
    n, sides = (10, 12) if near else (3, 6)
    path = [Vector((-LENGTH / 2 + LENGTH * i / (n - 1), 0.05 * math.sin(i * 1.1), RADIUS * 0.82 + 0.03 * math.sin(i * 0.8))) for i in range(n)]
    m.limb(path, [RADIUS * (1.06 - 0.24 * i / (n - 1)) for i in range(n)], sides, bark, bark * 0.9, rough=0.28, cap=True)
    for i, normal in enumerate(m.normals):  # moss where rain falls
        green = max(0, min(1, (normal.z - 0.35) * 1.7)) * (0.55 + 0.45 * math.sin(m.verts[i].x * 2.3 + 1))
        m.colours[i] = m.colours[i].lerp(moss, green * 0.8)
    if near:
        for x, a, long in ((-1.9, 0.5, 0.9), (-0.4, 2.2, 0.6), (0.9, 1.1, 1.3), (2.1, 2.6, 0.7), (2.7, 0.8, 1.0)):
            way = Vector((0.35, math.cos(a), math.sin(a)))
            start = Vector((x, 0, RADIUS * 0.8)) + way * RADIUS * 0.7
            m.limb(crooked(m.rnd, start, way, long, 3, 0.22), [0.075, 0.055, 0.035, 0.012], 5, bark * 0.8)
        for k in range(5):  # splinters where it snapped
            a = k * 1.25
            p = path[0] + Vector((0, math.cos(a), math.sin(a))) * RADIUS * 0.6
            m.beam(p + Vector((0.1, 0, 0)), p - Vector((m.rnd.uniform(0.15, 0.45), 0, 0)), 0.1, 0.04, linear("#c9ab7d"))
    return m


PARTS = {"log": log}
if __name__ == "__main__":
    show(PARTS)
