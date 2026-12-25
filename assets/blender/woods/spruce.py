"""Two spruces, tall and young: dark cones of drooping branches down to the ground."""
import math

from kit import UP, Model, linear, show
from mathutils import Vector


def spruce(near, height=15.0, wide=2.9, foot=0.26, levels=33, each=8, bare=0.9, seed=6, shades=("#8d9480", "#dfe0c4")):
    m = Model(seed)
    bark, low, high = linear("#b3a596"), linear(shades[0]), linear(shades[1])
    m.limb([(0, 0, -0.4), (0, 0, 0.4), (0.04, 0, height * 0.5), (0, 0, height * 0.97)], [foot * 1.3, foot, foot * 0.6, 0.02], 8 if near else 4, bark, bark * 0.5, rough=0.1)
    radius = lambda t: wide * (1 - t) ** 0.82 * (0.8 + 0.2 * min(1, t * 9)) + 0.12
    # A dark cone inside, so the wall of trees has no holes.
    rings = [(radius(t) * (0.2 if near else 0.24), bare + (height - bare) * t) for t in ((0.03, 0.3, 0.6, 0.93) if near else (0.03, 0.5, 0.93))]
    m.lathe([(0.01, rings[0][1] + 0.05), *rings], 7 if near else 5, low * 0.07)
    if not near:
        levels, each = max(5, round(levels * 0.6)), 5
    for i in range(levels):
        t = (i + 0.4) / levels
        t = t ** 0.95
        z, r = bare + (height - bare) * t, radius(t)
        k = max(4, round(each * (1 - 0.35 * t))) if near else (each if i < levels - 2 else 4)
        for j in range(k):
            a = math.tau * (j + m.rnd.uniform(-0.22, 0.22)) / k + i * 1.9
            out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            long, droop = r * m.rnd.uniform(0.82, 1.14), 0.42 - 0.55 * t
            start = Vector((0, 0, z)) + out * r * 0.08
            path = [start, start + out * long * 0.55 - UP * long * droop * 0.55, start + out * long - UP * long * (droop * 0.85 - 0.06)] if near else [start + out * long * 0.1, start + out * long * 1.02 - UP * long * droop]
            across = long * (0.72 if near else 1.0) + 0.2
            light = 0.35 + 0.65 * t
            tone = low.lerp(high, light * 0.75 + 0.25 * m.rnd.random())
            # Every other bough hangs on its edge: seen from the ground, flat ones alone would vanish.
            tilt = side + UP * (1 if (i + j) % 2 else -1) * m.rnd.uniform(0.5, 1.5)
            m.frond(path, [across] * len(path), tilt, "spruce", tone * 0.42, tone, (out * 0.8 + UP * 0.6), fold=0.3) if near else flat(m, path, across, tilt.normalized(), tone, out)
    m.upright((0, 0, height * 0.9), 0.4, 0.55 * wide / 2.9, height * 0.11, UP, high * 0.8, "spruce")
    if near:
        m.upright((0, 0, height * 0.9), 2, 0.55 * wide / 2.9, height * 0.11, UP, high * 0.8, "spruce")
    return m


def flat(m, path, across, side, tone, out):
    """The far branch: one square."""
    from kit import cell
    a, b, s = path[0], path[1], side * across / 2
    m.add([a - s, a + s, b + s, b - s], [(0, 1, 2), (0, 2, 3)], [out * 0.8 + UP * 0.6] * 4, [tone * 0.35, tone * 0.35, tone * 0.9, tone * 0.9], [cell("spruce", x, y) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))])


def spruce_young(near):
    return spruce(near, 5.2, 1.45, 0.1, 17, 8, 0.18, 14, ("#98a27c", "#eef0c8"))


PARTS = {"spruce": spruce, "spruce_young": spruce_young}
if __name__ == "__main__":
    show(PARTS)
