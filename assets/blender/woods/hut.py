"""Abandoned forest hut: weathered boards, a sagging roof with a hole, a door off its hinge and one dark window. It faces Blender -Y."""
import math

from kit import Model, linear, show
from mathutils import Vector

WIDE, DEEP, WALL = 5.0, 4.0, 2.35  # walls stay inside HUT in packages/shared/src/woods.ts; the roof reaches over it
BOARD, DARK, STONE = linear("#b3a896"), linear("#17150f"), linear("#b9b3a8")


def hut(near):
    m = Model(13)
    x0, y0 = WIDE / 2, DEEP / 2
    # Dark inside, seen through the gaps, the door and the window.
    for a, b, n in (((-x0, -y0), (x0, -y0), (0, -1)), ((x0, -y0), (x0, y0), (1, 0)), ((x0, y0), (-x0, y0), (0, 1)), ((-x0, y0), (-x0, -y0), (-1, 0))):
        s = 0.94
        m.add([(a[0] * s, a[1] * s, 0), (b[0] * s, b[1] * s, 0), (b[0] * s, b[1] * s, WALL), (a[0] * s, a[1] * s, WALL)], [(0, 1, 2), (0, 2, 3)], [Vector((*n, 0))] * 4, DARK)
    gable = lambda x: WALL + (x0 - abs(x)) * 0.62
    step = 0.24 if near else 1.25
    door, window = (-1.35, -0.4), (0.75, 1.65)
    for face in (-1, 1):
        k = round(WIDE / step)
        for i in range(k):
            x = -x0 + (i + 0.5) * WIDE / k
            y, top = face * y0, gable(x) - 0.06
            tone = BOARD * m.rnd.uniform(0.62, 1.05)
            if face < 0 and door[0] < x < door[1]:
                if near:
                    m.beam((x, y, 2.0), (x, y, top), WIDE / k * 0.94, 0.05, tone, roll=0)
                continue
            if near and face < 0 and window[0] < x < window[1]:
                m.beam((x, y, 0.05), (x, y, 1.05), WIDE / k * 0.94, 0.05, tone)
                m.beam((x, y, 1.85), (x, y, top), WIDE / k * 0.94, 0.05, tone)
                continue
            if near and m.rnd.random() < 0.05:
                continue  # a board has fallen off
            m.beam((x, y, 0.02), (x + m.rnd.uniform(-0.02, 0.02), y, top), WIDE / k * 0.94, 0.05, tone)
    k = round(DEEP / step)
    for side in (-1, 1):
        for i in range(k):
            y = -y0 + (i + 0.5) * DEEP / k
            if near and m.rnd.random() < 0.06:
                continue
            m.beam((side * x0, y, 0.02), (side * x0, y + m.rnd.uniform(-0.02, 0.02), WALL), 0.05 if near else 0.05, DEEP / k * 0.94, BOARD * m.rnd.uniform(0.6, 1), roll=0)
    for x in (-x0, x0):
        for y in (-y0, y0):
            m.beam((x, y, -0.3), (x, y, WALL + 0.05), 0.17, 0.17, BOARD * 0.65)
    # Roof: boards from ridge to eaves, sagging in the middle, with a hole on one side.
    ridge = WALL + x0 * 0.62 + 0.05
    rows = 22 if near else 2
    long = DEEP + 0.9
    for side in (-1, 1):
        for i in range(rows):
            t = (i + 0.5) / rows
            y = -long / 2 + long * t
            sag = 0.24 * math.sin(math.pi * t) + (m.rnd.uniform(-0.025, 0.025) if near else 0)
            if near and side > 0 and 12 <= i <= 15:
                m.beam((side * 1.75, y, ridge - 1.75 * 0.62 - sag * 0.6), (side * 3.05, y, ridge - 3.05 * 0.62 - sag * 0.2), long / rows * 0.96, 0.05, BOARD * 0.5)
                continue
            m.beam((side * 0.02, y, ridge - sag), (side * (3.05 + (m.rnd.uniform(-0.12, 0.12) if near else 0)), y, ridge - 3.05 * 0.62 - sag * 0.25), long / rows * 0.97, 0.05, (BOARD * 0.58).lerp(linear("#8aa055") * 0.6, 0.5 * m.rnd.random()))
    if near:
        for i in range(5):  # rafters showing through the hole
            y = -y0 + i * DEEP / 4
            m.beam((0, y, ridge - 0.32), (2.7, y, ridge - 0.32 - 2.7 * 0.62), 0.09, 0.1, BOARD * 0.4)
        for i in range(5):  # the door hangs open from its top hinge
            x = door[0] + (i + 0.5) * 0.19
            m.beam((x + 0.12, -y0 - 0.12 - 0.1 * i, 0.06), (x, -y0 - 0.05 - 0.09 * i, 1.94), 0.18, 0.045, BOARD * 0.72)
        m.beam((window[0] - 0.05, -y0 - 0.04, 1.45), (window[1] + 0.05, -y0 - 0.04, 1.45), 0.05, 0.06, BOARD * 0.8)
        m.beam(((window[0] + window[1]) / 2, -y0 - 0.04, 1.02), ((window[0] + window[1]) / 2, -y0 - 0.04, 1.88), 0.06, 0.05, BOARD * 0.8)
        m.beam((window[0] - 0.1, -y0 - 0.06, 1.68), (window[1] + 0.15, -y0 - 0.06, 1.3), 0.14, 0.03, BOARD * 0.9)
        for i in range(3):
            m.beam((door[0] - 0.05, -y0 - 0.3 - i * 0.28, 0.16 - i * 0.07), (door[1] + 0.1, -y0 - 0.3 - i * 0.28, 0.16 - i * 0.07), 0.26, 0.05, BOARD * 0.75)
        for i in range(6):  # stone chimney, half fallen
            w = 0.62 - 0.03 * i
            m.beam((-x0 - 0.25, 0.9, i * 0.5 - 0.1), (-x0 - 0.25 + m.rnd.uniform(-0.04, 0.04), 0.9, i * 0.5 + 0.42), w, w, STONE * m.rnd.uniform(0.6, 0.9), name="stone", strip=0.1 * i)
    return m


PARTS = {"hut": hut}
if __name__ == "__main__":
    show(PARTS)
