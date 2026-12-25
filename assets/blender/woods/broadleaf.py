"""Two slim leafy trees that lean out over the water and the path."""
import math

from kit import UP, Model, crooked, linear, show, taper
from mathutils import Vector


def slim(near, seed, foot, height, lean, forks, tones, bark):
    m = Model(seed)
    skin = linear(bark)
    split = Vector((lean, lean * 0.3, height * 0.46))
    trunk = [Vector((0, 0, -0.3)), Vector((lean * 0.05, 0, 0.25)), Vector((lean * 0.3, 0.05, height * 0.22)), split] if near else [Vector((0, 0, -0.3)), split]
    m.limb(trunk, [foot * r for r in ((1.6, 1.08, 0.9, 0.74) if near else (1.2, 0.74))], 8 if near else 4, skin, skin * 0.8, rough=0.12)
    clumps = []
    for i in range(forks):
        a = i * 2.39996 + seed
        rise = 1.55 if i < 2 else 0.95
        limb = crooked(m.rnd, split - UP * 0.28 * i, Vector((math.cos(a) * 0.8, math.sin(a) * 0.8, rise)), height * (0.44 - 0.035 * i), 4 if near else 1, 0.17, 0.04)
        m.limb(limb, taper(foot * 0.58, foot * 0.1, len(limb)), 5 if near else 3, skin * 0.85)
        clumps += [(limb[-1], 1.15), (limb[-2] if near else limb[-1] - UP * 1.1, 0.95)]
        if near:
            b = a + 1.3
            twig = crooked(m.rnd, limb[2], Vector((math.cos(b), math.sin(b), 0.35)), 1.5, 2, 0.2)
            m.limb(twig, [foot * 0.24, foot * 0.15, 0.008], 3, skin * 0.75)
            clumps.append((twig[-1], 0.85))
    low, high = linear(tones[0]), linear(tones[1])
    bottom, top = min(c[0].z for c in clumps) - 0.8, max(c[0].z for c in clumps) + 0.9
    crown = (Vector((lean * 1.2, 0, bottom)), bottom, top)
    for p, r in clumps:
        m.cluster(p, (r, r, r * 0.72), 26 if near else 8, 0.95 if near else 1.75, low, high, crown, "leaf")
    return m


PARTS = {
    "broad_a": lambda near: slim(near, 3, 0.13, 8.4, 0.75, 5, ("#6d7a55", "#d3dca0"), "#d6d2c6"),
    "broad_b": lambda near: slim(near, 8, 0.15, 9.6, -0.45, 6, ("#7a7a4c", "#e6d98c"), "#bfb5a6"),
}
if __name__ == "__main__":
    show(PARTS)
