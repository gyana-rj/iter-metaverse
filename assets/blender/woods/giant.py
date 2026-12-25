"""Huge spreading tree of the clearing: thick limbs you can see, under a wide, clumped crown like an umbrella pine."""
import math

from kit import UP, Model, crooked, linear, show, taper
from mathutils import Vector


def giant(near):
    m = Model(31)
    bark, dark = linear("#94877b"), linear("#6d6259")
    trunk = [Vector(p) for p in ((0, 0, -0.5), (0.02, 0, 0.1), (0.06, 0.02, 0.7), (0.1, 0.05, 1.8), (0.02, 0.12, 3.2))]
    m.limb(trunk if near else trunk[::2], [0.95 * r for r in ([1.55, 1.25, 1, 0.86, 0.8] if near else [1.3, 1, 0.8])], 14 if near else 5, bark, dark, rough=0.3 if near else 0, lobes=6 if near else 0)
    clumps = []
    for i in range(5):  # five great limbs, each forking twice
        a = i * math.tau / 5 + 0.35
        way = Vector((math.cos(a), math.sin(a), 0.95 if i % 2 else 0.7))
        limb = crooked(m.rnd, trunk[-1] - UP * (0.2 + 0.25 * (i % 3)), way, 4.9, 4 if near else 2, 0.13, 0.05)
        m.limb(limb, taper(0.42, 0.2, len(limb)), 7 if near else 3, dark, rough=0.2 if near else 0)
        for j, side in enumerate((-0.55, 0.1, 0.7)):
            b = a + side
            start = limb[-1] if j == 1 else limb[len(limb) // 2 + (j > 1 and near)]
            branch = crooked(m.rnd, start, Vector((math.cos(b), math.sin(b), 0.62 if j == 1 else 0.38)), 3.7 if j == 1 else 3.3, 3 if near else 1, 0.17, 0.04)
            if near or j == 1:
                m.limb(branch, taper(0.19, 0.06, len(branch)), 5 if near else 3, dark * 0.9)
            clumps.append((branch[-1] + UP * 0.35, 2.15 if j == 1 else 1.95))
    clumps += [(Vector((0.4, 0.2, 9.5)), 2.5), (Vector((-2.3, 1.7, 9.0)), 2.3), (Vector((2.4, -1.8, 9.1)), 2.3), (Vector((-1.0, -2.8, 8.7)), 2.2), (Vector((1.6, 2.9, 8.8)), 2.2)]
    low, high = linear("#6f8462"), linear("#c4d3a6")
    crown = (Vector((0, 0, 5.5)), 6, 11.3)
    for p, r in clumps:
        if near:
            m.core(p - UP * 0.1, (r * 0.5, r * 0.5, r * 0.28), low * 0.22, 5)
        m.cluster(p, (r, r, r * 0.58), 31 if near else 4, 1.75 if near else 4.0, low * 0.75, high * 0.8, crown, "pine")
    return m


PARTS = {"giant": giant}
if __name__ == "__main__":
    show(PARTS)
