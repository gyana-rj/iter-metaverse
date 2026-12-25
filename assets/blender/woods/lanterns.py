"""The old path lamp on its crooked post and the lantern players carry. The glass is a part of its own, because the game lights it."""
import math

from kit import Model, crooked, linear, show, taper
from mathutils import Vector

IRON, WOOD = linear("#3a3632"), linear("#a89c8c")


def cage(m, at, s, near):
    """Iron frame round the glass, `s` times the hand lantern."""
    x, y, z = at
    sides = 8 if near else 5
    ring = lambda *p: [(r * s, h * s) for r, h in p]
    m.lathe(ring((0.001, 0), (0.075, 0), (0.08, 0.02), (0.06, 0.035)), sides, IRON, at)
    m.lathe(ring((0.062, 0.2), (0.082, 0.205), (0.05, 0.245), (0.022, 0.262), (0.02, 0.285), (0.001, 0.29)), sides, IRON, at)
    for k in range(4):
        a = k * math.pi / 2 + 0.4
        p = Vector((math.cos(a), math.sin(a), 0)) * 0.066 * s + Vector(at)
        m.beam(p + Vector((0, 0, 0.03 * s)), p + Vector((0, 0, 0.205 * s)), 0.009 * s, 0.009 * s, IRON, name="white")


def glass(at, s, near):
    m = Model(1)
    m.lathe([(0.052 * s, 0.035 * s), (0.058 * s, 0.1 * s), (0.05 * s, 0.2 * s)], 8 if near else 5, linear("#ffffff"), at)
    return m


HAND = (0, 0, -0.33)  # hangs below the hand: the origin is the top of its handle
LAMP = (0, -0.46, 1.86)


def hand_lantern(near):
    m = Model(5)
    cage(m, HAND, 1, near)
    arc = [Vector((math.cos(a) * 0.07, 0, -0.08 + math.sin(a) * 0.08)) for a in [math.pi * k / (6 if near else 3) for k in range((6 if near else 3) + 1)]]
    m.beam(arc[0], arc[0] - Vector((0, 0, 0.06)), 0.006, 0.006, IRON, name="white")
    m.beam(arc[-1], arc[-1] - Vector((0, 0, 0.06)), 0.006, 0.006, IRON, name="white")
    for a, b in zip(arc, arc[1:]):
        m.beam(a, b, 0.007, 0.007, IRON, name="white")
    return m


def path_lamp(near):
    m = Model(6)
    post = crooked(m.rnd, (0, 0, -0.3), (0.02, 0.03, 1), 2.75, 5 if near else 2, 0.05)
    m.limb(post, taper(0.085, 0.055, len(post)), 7 if near else 4, WOOD, WOOD * 0.8, rough=0.2, cap=near)
    top = post[-1] - Vector((0, 0, 0.12))
    arm = Vector((LAMP[0], LAMP[1], top.z + 0.06))
    m.beam(top + Vector((0, 0.12, 0)), arm - Vector((0, 0.08, 0)), 0.055, 0.07, WOOD * 0.8)
    if near:
        m.beam(top - Vector((0, 0, 0.4)), top.lerp(arm, 0.75), 0.04, 0.045, WOOD * 0.7)
    m.beam(arm, (LAMP[0], LAMP[1], LAMP[2] + 0.48), 0.012, 0.012, IRON, name="white")
    cage(m, LAMP, 1.65, near)
    return m


PARTS = {"path_lamp": path_lamp, "path_lamp_glass": lambda near: glass(LAMP, 1.65, near), "hand_lantern": hand_lantern, "hand_lantern_glass": lambda near: glass(HAND, 1, near)}
ALOFT = {"path_lamp_glass", "hand_lantern", "hand_lantern_glass"}  # these do not stand on the ground
if __name__ == "__main__":
    show({"path_lamp": path_lamp})
