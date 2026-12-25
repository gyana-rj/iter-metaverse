"""Old, thick pine for the forest entrance: deep cracked bark, a spreading foot, heavy crooked limbs and drooping needles."""
import math

from kit import UP, Model, crooked, linear, show, taper
from mathutils import Vector

HEIGHT, FOOT = 21.0, 0.55


def pine_old(near):
    m = Model(9)
    foot, top = linear("#a99a8c"), linear("#8f7d6d")
    if near:
        zs = [-0.5, 0.0, 0.35, 0.9, 1.8, 3, 4.6, 6.6, 9, 12, 15.5, 18.5, HEIGHT]
        path = [Vector((0.28 * math.sin(z * 0.23), 0.2 * math.sin(z * 0.31 + 1) - 0.168, z)) for z in zs]
        m.limb(path, [FOOT * r for r in (1.75, 1.42, 1.16, 1.04, 1, 0.95, 0.9, 0.82, 0.72, 0.58, 0.4, 0.22, 0.05)], 16, foot, top, rough=0.2, lobes=5)
    else:
        path = [Vector((0, 0, -0.4)), Vector((0.05, 0, 1)), Vector((0.2, 0, 9)), Vector((0, 0, HEIGHT))]
        m.limb(path, [FOOT * 1.35, FOOT, FOOT * 0.72, 0.05], 6, foot, top)
    at = lambda z: next(a.lerp(b, (z - a.z) / (b.z - a.z)) for a, b in zip(path, path[1:]) if a.z <= z <= b.z)
    low, high = linear("#7d9674"), linear("#cfe0bd")
    crown, limbs = (Vector((0, 0, 9)), 4, 21), 21 if near else 12
    for i in range(limbs):
        t = i / (limbs - 1)
        a, z = i * 2.39996 + 0.7, 4.6 + 15 * t ** 0.92
        length = (4.6 * (1 - t) ** 0.6 + 0.9) * m.rnd.uniform(0.75, 1.1)
        way = Vector((math.cos(a), math.sin(a), 0.22))
        limb = crooked(m.rnd, at(z), way, length, 4 if near else 2, 0.26, -0.02 + 0.1 * t)
        thick = 0.13 * (1 - 0.65 * t)
        if near:
            m.limb(limb, taper(thick, 0.02, 5), 4, top * 0.7, rough=0.15)
            for k in (2, 3, 4):
                m.cluster(limb[k] - UP * m.rnd.uniform(0, 0.4), (m.rnd.uniform(0.6, 1.2), m.rnd.uniform(0.6, 1.2), 0.5), 6 if k < 4 else 7, m.rnd.uniform(1.4, 1.95), low * 0.7, high * 0.8, crown, "pine")
        else:
            m.limb(limb, taper(thick, 0.03, 3), 3, top * 0.7)
            m.cluster(limb[2] - way * 0.5 - UP * 0.15, (1.1, 1.1, 0.5), 4, 2.6, low * 0.7, high * 0.8, crown, "pine")
    if near:
        for i in range(8):  # bare broken branches low down
            a, z = i * 1.9 + 0.3, 2.2 + i * 0.42
            way = Vector((math.cos(a), math.sin(a), 0.3))
            limb = crooked(m.rnd, at(z) + way * 0.4, way, m.rnd.uniform(0.7, 1.7), 3, 0.35)
            m.limb(limb, [0.045, 0.032, 0.02, 0.007], 3, foot * 0.55)
    return m


PARTS = {"pine_old": pine_old}
if __name__ == "__main__":
    show(PARTS)
