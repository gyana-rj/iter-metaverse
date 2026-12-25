"""Exposed roots that snake over the ground beside an old trunk."""
import math

from kit import Model, linear, show, taper
from mathutils import Vector


def roots(near):
    m = Model(41)
    bark, dust = linear("#8f8172"), linear("#a08c74")
    for i in range(8 if near else 5):
        a, bend = i * math.tau / 8 + m.rnd.uniform(-0.25, 0.25), m.rnd.uniform(-0.9, 0.9)
        long, thick, steps = m.rnd.uniform(1.3, 2.7), m.rnd.uniform(0.075, 0.14), 6 if near else 2
        path = []
        for k in range(steps + 1):
            t = k / steps
            b = a + bend * t
            hump = 0.1 * (1 - t) + 0.035 * math.sin(t * 9 + i) - 0.08 * t * t
            path.append(Vector((math.cos(b), math.sin(b), 0)) * (0.35 + long * t) + Vector((0, 0, hump)))
        m.limb(path, taper(thick, 0.025, steps + 1), 6 if near else 3, bark, dust, rough=0.3)
        if near and i % 2:
            fork = path[3]
            side = Vector((math.cos(a + bend + 0.9), math.sin(a + bend + 0.9), 0))
            m.limb([fork, fork + side * 0.5 + Vector((0, 0, 0.02)), fork + side * 1.0 - Vector((0, 0, 0.08))], [thick * 0.6, thick * 0.4, 0.015], 5, bark, dust)
    return m


PARTS = {"roots": roots}
if __name__ == "__main__":
    show(PARTS)
