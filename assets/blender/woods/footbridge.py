"""Small wooden footbridge along Blender Y, its deck at z = 0, and a length of the same rail for the bank."""
from kit import Model, linear, show
from mathutils import Vector

WIDTH, LENGTH = 2.2, 11.0  # keep in step with BRIDGE in packages/shared/src/woods.ts
WOOD, OLD = linear("#d8d0c2"), linear("#a59d90")


def rail(m, x, y0, y1, posts, near):
    for i in range(posts):
        y = y0 + (y1 - y0) * i / (posts - 1)
        lean = m.rnd.uniform(-0.03, 0.03)
        m.beam((x, y, -0.7), (x + lean, y + lean, 1.06 + m.rnd.uniform(-0.03, 0.05)), 0.13, 0.13, OLD)
    for z, w in ((0.98, 0.15), (0.52, 0.11)) if near else ((0.98, 0.15),):
        for i in range(posts - 1):
            a, b = (y0 + (y1 - y0) * (i + k) / (posts - 1) for k in (-0.03, 1.03))
            m.beam((x - 0.07, a, z + m.rnd.uniform(-0.02, 0.02)), (x - 0.07, b, z + m.rnd.uniform(-0.03, 0.02)), 0.05, w, WOOD)


def footbridge(near):
    m = Model(7)
    n = 40 if near else 1
    for i in range(n):
        y = -LENGTH / 2 + LENGTH * (i + 0.5) / n
        d = 0.0 if near else 0
        w = LENGTH / n * (0.9 if near else 1)
        over = m.rnd.uniform(-0.05, 0.05) if near else 0
        m.beam((-WIDTH / 2 - 0.1 + over, y, -0.035 + d), (WIDTH / 2 + 0.1 + over, y, -0.035 + d), w, 0.07, WOOD * m.rnd.uniform(0.8, 1.05), roll=m.rnd.uniform(-0.02, 0.02) if near else 0)
    for x in (-0.8, 0.8):
        m.beam((x, -LENGTH / 2, -0.2), (x, LENGTH / 2, -0.2), 0.2, 0.26, OLD * 0.7)
        for y in (-1.7, 1.7):
            m.beam((x, y, -1.7), (x, y, -0.1), 0.2, 0.2, OLD * 0.6)
    for x in (-WIDTH / 2 - 0.02, WIDTH / 2 + 0.02):
        rail(m, x, -LENGTH / 2 + 0.1, LENGTH / 2 - 0.1, 7 if near else 3, near)
    return m


def bank_rail(near):
    m = Model(8)
    rail(m, 0, -3, 3, 4 if near else 2, near)
    return m


PARTS = {"footbridge": footbridge, "bank_rail": bank_rail}
if __name__ == "__main__":
    show(PARTS)
