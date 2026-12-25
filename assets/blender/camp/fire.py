"""The stone ring with its stacked logs, the coals that glow under them, a single log to carry, and the firewood pile."""
import math

from shapes import Model, Vector, cut_log, linear, kit, stone
from mathutils import noise

ASH = linear("#3a3632")


def fire_ring(near=True):
    m = Model(11)
    n = 13
    for k in range(n):
        a = math.tau * k / n + m.rnd.uniform(-0.06, 0.06)
        w, h = m.rnd.uniform(0.13, 0.18), m.rnd.uniform(0.11, 0.17)
        r = 0.6 + m.rnd.uniform(-0.02, 0.03)
        # The side of each stone towards the fire is sooty.
        before = len(m.verts)
        stone(m, (math.cos(a) * r, math.sin(a) * r, h * 0.62), (w, w * 0.92, h), linear(m.rnd.choice(("#8d8880", "#7b7772", "#938a7c"))), k + 3)
        for i in range(before, len(m.verts)):
            v = m.verts[i]
            m.colours[i] = m.colours[i] * (0.28 + 0.72 * kit.smooth.ease(0.48, 0.66, math.hypot(v.x, v.y)))
    # Ash, higher in the middle.
    rings, sides = [(0.001, 0.07), (0.2, 0.06), (0.4, 0.035), (0.56, 0.02)], 14
    verts = [(math.cos(math.tau * k / sides) * r, math.sin(math.tau * k / sides) * r, z + 0.015 * noise.noise(Vector((k * 1.3, r * 9, 0)))) for r, z in rings for k in range(sides)]
    m.add(verts, [f for i in range(3) for k in range(sides) for f in ((i * sides + k, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides), (i * sides + k, (i + 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides))],
          [(0, 0, 1)] * len(verts), [ASH * m.rnd.uniform(0.6, 1.5) for _ in verts])
    return m


def fire_logs(near=True):
    """Two across two, with three leaning over them. Charred towards the middle."""
    m = Model(12)
    for k, (a, b, r) in enumerate((((-0.34, -0.13, 0.1), (0.36, -0.1, 0.1), 0.06), ((-0.35, 0.13, 0.1), (0.33, 0.15, 0.1), 0.066), ((-0.12, -0.33, 0.21), (-0.09, 0.34, 0.2), 0.055), ((0.13, -0.32, 0.2), (0.1, 0.33, 0.21), 0.06),
                                   ((-0.36, -0.2, 0.05), (0.06, 0.03, 0.44), 0.045), ((0.32, -0.26, 0.05), (-0.03, 0.0, 0.47), 0.05), ((0.05, 0.4, 0.06), (-0.02, -0.04, 0.45), 0.045))):
        cut_log(m, a, b, r, k + 20, 8, linear("#8c7660"))
    for i, v in enumerate(m.verts):
        far = math.hypot(v.x, v.y) / 0.36
        m.colours[i] = m.colours[i] * (0.1 + 0.9 * kit.smooth.ease(0.55, 1.1, far + 0.25 * noise.noise(v * 9)))
    return m


def fire_coals(near=True):
    """Lumps that glow. White here is hottest; the game gives them their colour."""
    m = Model(13)
    for k in range(26):
        a, r = k * 2.39996, 0.4 * math.sqrt((k + 0.5) / 26)
        s = m.rnd.uniform(0.035, 0.06)
        before = len(m.verts)
        stone(m, (math.cos(a) * r, math.sin(a) * r, 0.075 + 0.02 * (1 - r / 0.4)), (s, s * 0.8, s * 0.7), (1, 1, 1), k, 1, 0.3)
        heat = (1 - 0.6 * r / 0.4) * m.rnd.uniform(0.5, 1)
        for i in range(before, len(m.verts)):
            m.colours[i] = Vector((1, 1, 1)) * heat * (0.6 + 0.4 * max(0, m.normals[i].z))
            m.uvs[i] = kit.SOLID
    return m


def fire_log(near=True):
    m = Model(14)
    cut_log(m, (-0.27, 0, 0), (0.27, 0, 0), 0.058, 4, 9)
    return m


def firewood(near=True):
    m = Model(15)
    r, n = 0.075, 0
    for row, count in enumerate((7, 6, 5, 3)):
        for k in range(count):
            s = m.rnd.uniform(0.85, 1.08)
            x, z = (k - (count - 1) / 2) * r * 2.02, r + 0.02 + row * r * 1.72
            y = m.rnd.uniform(-0.04, 0.04)
            cut_log(m, (x, y - 0.26, z), (x + m.rnd.uniform(-0.01, 0.01), y + 0.26, z), r * s, 30 + n, 7)
            n += 1
    for s in (-1, 1):
        for y in (-0.16, 0.16):
            m.limb([(s * 0.62, y, -0.1), (s * 0.63, y, 0.62)], [0.025, 0.02], 5, linear("#9a8468"), cap=True)
    return m


PARTS = {"fire_ring": fire_ring, "fire_logs": fire_logs, "fire_coals": fire_coals, "fire_log": fire_log, "firewood": firewood}
ALOFT = {"fire_log"}
if __name__ == "__main__":
    kit.show(PARTS, "CAMP")
