"""Three small plants: a loose autumn bush, a low meadow bush and a tuft of meadow grass."""
import math

from kit import UP, Model, crooked, linear, show
from mathutils import Vector


def autumn_bush(near):
    m = Model(19)
    stem = linear("#7d6a5a")
    low, high = linear("#7d6b50"), linear("#e8d8b0")
    crown = (Vector((0, 0, 0.3)), 0.2, 2.0)
    for i in range(12 if near else 5):
        a = i * 2.39996
        cane = crooked(m.rnd, (math.cos(a) * 0.08, math.sin(a) * 0.08, -0.05), Vector((math.cos(a) * 0.62, math.sin(a) * 0.62, 1.25)), m.rnd.uniform(1.1, 2.0), 4 if near else 1, 0.13)
        m.limb(cane, [0.02, 0.016, 0.012, 0.008, 0.004][:len(cane)], 3, stem)
        for p in cane[2:] if near else cane[1:]:
            m.cluster(p, (0.34, 0.34, 0.3), 3 if near else 3, 0.5 if near else 1.05, low, high, crown, "autumn")
    return m


def meadow_bush(near):
    m = Model(27)
    low, high = linear("#59664c"), linear("#cfd9a8")
    crown = (Vector((0, 0, 0.05)), 0, 0.75)
    for x, y, z, r in ((0, 0, 0.36, 0.44), (0.42, 0.12, 0.26, 0.34), (-0.4, 0.16, 0.28, 0.36), (0.06, -0.38, 0.25, 0.34)):
        m.core((x, y, z - 0.05), (r * 0.55, r * 0.55, r * 0.4), low * 0.3, 5)
        m.cluster((x, y, z), (r * 1.1, r * 1.1, r * 0.68), 46 if near else 8, 0.36 if near else 0.7, low, high, crown, "small")
    return m


def grass_tuft(near):
    m = Model(33)
    for i in range(5 if near else 2):
        a, off = i * math.pi / (5 if near else 2) + 0.3, 0.12 * i
        tone = linear("#fffce0") * m.rnd.uniform(0.8, 1)
        m.upright((math.cos(a * 3) * off, math.sin(a * 3) * off, -0.02), a, 0.62, m.rnd.uniform(0.26, 0.4), UP, tone, "grass")
    return m


PARTS = {"autumn_bush": autumn_bush, "meadow_bush": meadow_bush, "grass_tuft": grass_tuft}
if __name__ == "__main__":
    show(PARTS)
