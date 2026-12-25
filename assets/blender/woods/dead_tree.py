"""Dead tree: a thick, twisted trunk and bare clawing branches."""
import math

from kit import UP, Model, crooked, linear, show, taper
from mathutils import Vector


def dead_tree(near):
    m = Model(23)
    foot, tip = linear("#a39d95"), linear("#7d766d")

    def grow(start, way, length, r, deep):
        steps = (4 if r > 0.1 else 3) if near else 2
        path = crooked(m.rnd, start, way, length, steps, 0.3 if near else 0.12, 0.05)
        m.limb(path, taper(r, r * 0.42, steps + 1), (8 if r > 0.16 else 5 if r > 0.06 else 3) if near else 3, foot.lerp(tip, 1 - deep / 4), rough=0.25 if near else 0)
        if near and deep <= 1:
            for _ in range(2):
                m.upright(path[-1] - (path[-1] - path[-2]) * 0.2, m.rnd.random() * 3.1, 0.8, 1.15, way, linear("#cbbfb0") * 0.55, "twigs")
        if deep == 0:
            return
        kids = 3 if deep > 1 else 2
        for i in range(kids):
            at = path[-1] if i == 0 else path[m.rnd.randrange(max(1, steps // 2), steps + 1)]
            a = m.rnd.random() * math.tau
            out = (path[-1] - path[-2]).normalized() * 0.75 + Vector((math.cos(a), math.sin(a), m.rnd.uniform(-0.1, 0.55))) * 0.95
            grow(at, out, length * m.rnd.uniform(0.6, 0.85), r * (0.5 if i else 0.42), deep - 1)

    n = 7 if near else 3
    trunk = [Vector((0.24 * math.sin(i * 0.9), 0.2 * math.sin(i * 1.3), -0.4 + 4.6 * (i / (n - 1)) ** 1.25)) for i in range(n)]
    trunk[0].x = trunk[0].y = 0
    m.limb(trunk, [0.42 * r for r in ([1.6, 1.25, 1.02, 0.92, 0.84, 0.78, 0.66] if near else [1.3, 0.95, 0.66])], 12 if near else 5, foot, tip, rough=0.35 if near else 0, lobes=4 if near else 0)
    for i in range(4 if near else 3):
        a = i * 1.75 + 0.4
        grow(trunk[-1] - UP * 0.35 * i, Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, 1.0 - 0.18 * i)), 2.5, 0.2, 2 if near else 1)
    return m


PARTS = {"dead_tree": dead_tree}
if __name__ == "__main__":
    show(PARTS)
