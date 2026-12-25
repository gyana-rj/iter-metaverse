"""The Back Gate seen from the woods: the campus gate's shape, with moss and rust on this side. One leaf stands open. It faces Blender -Y."""
import math

from kit import Model, linear, show
from mathutils import Matrix, Vector

OPENING, PILLAR, HEIGHT = 7.0, 1.0, 5.2  # as BACK_GATE in campusLayout.ts
PLASTER, SLAT, IRON = linear("#ddd4be"), linear("#cfc7ac"), linear("#77705e")


def woods_gate(near):
    m = Model(15)

    def box(x, y, z, w, d, h, colour):
        m.beam((x, y, z), (x, y, z + h), w, d, colour, name="stone" if colour is PLASTER else "white", strip=0.3)

    for s in (-1, 1):
        x = s * (OPENING + PILLAR) / 2
        for k in range(5 if near else 1):
            h = HEIGHT / (5 if near else 1)
            box(x, 0, k * h, PILLAR, 0.8, h, PLASTER)
        m.beam((s * (OPENING / 2 + PILLAR), 0, 1.4), (s * (OPENING / 2 + PILLAR + 9), 0, 1.4), 0.25, 2.8, PLASTER * 0.62, name="stone", strip=0.5)  # the campus wall
    m.beam((-OPENING / 2 - PILLAR - 0.4, 0, HEIGHT), (OPENING / 2 + PILLAR + 0.4, 0, HEIGHT), 1.0, 0.6, PLASTER, name="stone", strip=0.2)
    for i in range(9 if near else 0):
        x = (i / 8 - 0.5) * OPENING
        m.beam((x, -1.5, HEIGHT + 0.45), (x, 1.5, HEIGHT + 0.45), 0.2, 0.3, PLASTER * 0.8, name="stone", strip=0.1)
    leaf = OPENING / 2 - 0.1
    for s, swing in ((1, 0.0), (-1, math.radians(-68))):  # the open one swings out into the woods
        turn, hinge = Matrix.Rotation(-swing if s < 0 else swing, 3, "Z"), Vector((s * OPENING / 2, 0, 0))
        spot = lambda along, z: hinge + turn @ Vector((-s * along, 0, 0)) + Vector((0, 0, z))
        for k in range(9 if near else 3):
            z = 0.3 + k * (0.32 if near else 1.1)
            m.beam(spot(0.05, z), spot(leaf, z), 0.08, 0.22 if near else 0.7, SLAT * m.rnd.uniform(0.7, 0.95), name="white")
        for along in (0.1, leaf - 0.05):
            m.beam(spot(along, 0), spot(along, 3), 0.1, 0.12, IRON, name="white")
    return m


PARTS = {"woods_gate": woods_gate}
if __name__ == "__main__":
    show(PARTS)
