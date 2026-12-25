"""Tall, slim pine for Pine Hall: a straight bare trunk with reddish bark and a small crown high up."""
import math

from kit import UP, Model, crooked, linear, show, taper
from mathutils import Vector

HEIGHT, FOOT = 19.0, 0.24


def pine(near):
    m = Model(4)
    foot, top = linear("#d9b9a4") * 0.8, linear("#e0a37e")  # over the bark picture: greyer below, orange above, as Scots pines are
    n = 11
    path = [Vector((0.18 * math.sin(t * 2.2), 0.13 * math.sin(t * 3 + 1), -0.4 + (HEIGHT + 0.4) * t)) for t in [0, 0.03, 0.07, *[0.07 + 0.93 * (i + 1) / (n - 3) for i in range(n - 3)]]] if near else [Vector((0, 0, -0.3)), Vector((0.1, 0.05, 9)), Vector((0.15, 0, HEIGHT))]
    radii = [FOOT * r for r in ([1.3, 1.12, 1] + taper(0.97, 0.22, n - 3)) if near] or [FOOT * 1.1, FOOT * 0.72, 0.05]
    m.limb(path, radii, 10 if near else 5, foot, top, rough=0.12)
    at = lambda z: path[0].lerp(path[-1], (z + 0.4) / (HEIGHT + 0.4))
    if near:
        for i in range(11):  # dead stubs left on the bare trunk
            a, z = i * 2.4 + 0.5, 3.4 + i * 0.85
            way = Vector((math.cos(a), math.sin(a), 0.12))
            m.limb(crooked(m.rnd, at(z) + way * 0.12, way, 0.35 + 0.95 * m.rnd.random(), 2, 0.16), [0.028, 0.02, 0.006], 3, foot * 0.6)
    low, high = linear("#7f8f78"), linear("#dfe6cf")
    crown, whorls = (Vector((0, 0, 13)), 11.8, 19.6), 24 if near else 13
    for i in range(whorls):
        t = i / (whorls - 1)
        a, z = i * 2.39996, 12.2 + 6.6 * t
        length = (2.7 * math.sin(math.pi * (0.24 + 0.68 * t)) + 0.35) * m.rnd.uniform(0.8, 1.15)
        way = Vector((math.cos(a), math.sin(a), 0.1 + 0.55 * t))
        limb = crooked(m.rnd, at(z), way, length, 2, 0.12, 0.08)
        if near:
            m.limb(limb, [0.05, 0.035, 0.012], 3, top * 0.55)
        for p, size in ((limb[2], 1.5), (limb[1] + UP * 0.15, 1.25)) if near else ((limb[1] + way * 0.35, 2.3),):
            m.cluster(p, (0.5, 0.5, 0.3), 5 if near else 3, size, low * 0.8, high * 0.85, crown, "pine")
    m.cluster((0.15, 0, HEIGHT), (0.4, 0.4, 0.5), 5 if near else 2, 1.5 if near else 2.2, low, high, crown, "pine")
    return m


PARTS = {"pine": pine}
if __name__ == "__main__":
    show(PARTS)
