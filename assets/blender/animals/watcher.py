"""The Watcher. From a distance a thin dead tree, 3 m tall; closer, a body of bark with too many joints and no face. Our own design."""
import math
import random

import numpy as np
from flesh import Body, Flesh, Vector, build, ease, linear, rig, weigh
from mathutils import noise
from smooth import tube

# No legs: it stands on a rope of roots. The arms have four joints each and are modelled raised, like branches.
BONES = {
    "root": ((0, 0, 0), (0.02, 0.02, 0.75), None), "waist": ((0.02, 0.02, 0.75), (-0.03, 0.03, 1.4), "root"), "spine": ((-0.03, 0.03, 1.4), (0.01, 0.04, 1.85), "waist"),
    "chest": ((0.01, 0.04, 1.85), (0, 0, 2.2), "spine"), "neck": ((0, 0.0, 2.2), (0.01, -0.07, 2.45), "chest"), "head": ((0.01, -0.07, 2.45), (0.0, -0.1, 2.85), "neck"),
}
ARMS = {
    "_l": [(0.1, 0.0, 2.14), (0.42, 0.06, 1.98), (0.58, -0.03, 2.38), (0.84, 0.04, 2.55), (0.88, -0.02, 2.95)],
    "_r": [(-0.1, 0.0, 2.1), (-0.36, 0.08, 2.3), (-0.66, 0.0, 2.22), (-0.78, 0.05, 2.62), (-1.02, 0.0, 2.8)],
}
for s, arm in ARMS.items():
    for i in range(4):
        BONES[f"arm_{'abcd'[i]}{s}"] = (arm[i], arm[i + 1], f"arm_{'abcd'[i - 1]}{s}" if i else "chest")
    BONES["hand" + s] = (arm[4], tuple(Vector(arm[4]) + (Vector(arm[4]) - Vector(arm[3])).normalized() * 0.3), "arm_d" + s)

PALE, DEEP = linear("#8d877e"), linear("#332d28")


def crooked(rnd, at, way, long, steps, wild):
    p, d, path = Vector(at), Vector(way).normalized(), [Vector(at)]
    for _ in range(steps):
        p = p + d * long / steps
        d = (d + Vector([rnd.uniform(-wild, wild) for _ in range(3)])).normalized()
        path.append(p.copy())
    return path


def make(group):
    f = Flesh(0.0125)
    # Three strands wound round each other, spreading into roots at the ground.
    for i in range(3):
        a0, path, r = i * 2.094 + 0.4, [], []
        for k in range(9):
            t = k / 8
            a, wide = a0 + t * 3.4, 0.055 + 0.16 * (1 - t) ** 3.2
            path.append((wide * math.cos(a), wide * math.sin(a), 0.02 + 1.42 * t))
            r.append(0.062 - 0.012 * t)
        f.add(path, r, melt=0.022)
    f.add([(0, 0.01, 0.35), (0.02, 0.02, 0.9), (-0.02, 0.03, 1.4)], [0.06, 0.05, 0.062], melt=0.03)
    f.add([(-0.02, 0.03, 1.38), (0.0, 0.05, 1.62), (0.02, 0.04, 1.9), (0.0, 0.0, 2.12), (0.0, -0.02, 2.24)], [0.07, 0.06, 0.082, 0.092, 0.05], wide=[1, 0.95, 1.1, 1.2, 1.1], melt=0.035)
    f.add([(0, -0.02, 2.22), (0.012, -0.07, 2.42), (0.01, -0.08, 2.5)], [0.04, 0.033, 0.04], melt=0.03)
    f.add([(0.01, -0.085, 2.5), (0.0, -0.1, 2.66), (-0.005, -0.08, 2.86)], [0.052, 0.074, 0.034], wide=[0.72, 0.78, 0.8], melt=0.03)  # a long head
    rnd = random.Random(12)
    for i in range(7):  # roots
        a = i * 0.9 + 0.2
        f.add([(0.13 * math.cos(a), 0.13 * math.sin(a), 0.1), (0.3 * math.cos(a + 0.25), 0.3 * math.sin(a + 0.25), 0.035), (0.52 * math.cos(a + 0.1), 0.52 * math.sin(a + 0.1), -0.03)], [0.045, 0.029, 0.014], melt=0.03)
    for i in range(3):  # stumps of old branches along the trunk
        f.add([tuple(p) for p in crooked(rnd, (0, 0.02, 0.75 + i * 0.42), (math.cos(i * 2.3), math.sin(i * 2.3), 0.7), 0.2, 2, 0.2)], [0.032, 0.024, 0.015], melt=0.03)
    for arm in ARMS.values():
        f.add([(arm[0][0] * 0.2, 0.0, 2.14), arm[0]], [0.05, 0.044], melt=0.035)
        f.add(arm, [0.042, 0.031, 0.031, 0.023, 0.02], melt=0.02)
        for i in (1, 2, 3):  # knots at the joints
            f.add([arm[i], (arm[i][0], arm[i][1] + 0.012, arm[i][2])], [0.042 - i * 0.004] * 2, melt=0.02)

    def bark(x, y, z):  # long ridges that wind round
        return 0.012 * np.sin(np.arctan2(y - 0.02, x + 1e-6) * 5 + z * 5 + np.sin(z * 9) * 1.3) * np.clip(1.6 - np.abs(x) * 9, 0, 1) + 0.007 * np.sin(x * 41 + z * 17) * np.sin(y * 37 - z * 13)

    def colour(v):
        k = 0.5 + 0.5 * noise.noise(Vector((v.x * 9, v.y * 9, v.z * 2.2)))
        c = DEEP.lerp(PALE, 0.2 + 0.65 * k) * (0.7 + 0.3 * ease(0, 0.5, v.z))
        return c * (0.35 if 2.54 < v.z < 2.78 and v.y < -0.125 and abs(v.x) < 0.045 else 1)  # where a face should be there is only a hollow

    def picture(v):  # the bark picture of the woods repeats, so any position will do
        return 2 + (v.x * 0.9 + v.y * 0.7), v.z * 0.45

    armature = rig(group, "watcher_rig", BONES)
    verts, faces = f.skin(3500, bark, even=False)
    b = Body()
    b.add(verts, faces, weigh(verts, faces, BONES, rounds=4), colour, picture)
    # Fingers and dead twigs, too thin for the skin. Each hangs from one bone.
    def twig(bone, at, way, long, r, steps=3, wild=0.45, forks=0):
        path = crooked(rnd, at, way, long, steps, wild)
        t = tube(path, [r * (1 - 0.8 * i / steps) for i in range(steps + 1)], 4, up=(0.31, 1, 0.13))
        b.add(t.verts, t.faces, bone, colour, picture)
        for i in range(forks):
            twig(bone, path[-2 - i], (path[-1] - path[-2]).normalized() + Vector([rnd.uniform(-1, 1) for _ in range(3)]) * 0.8, long * 0.5, r * 0.55, 2)

    for s, arm in ARMS.items():
        out = (Vector(arm[4]) - Vector(arm[3])).normalized()
        for i in range(4):
            a = i * 1.55
            twig("hand" + s, arm[4], out + Vector((math.cos(a), math.sin(a), 0.1)) * 0.42, 0.36 + 0.07 * (i % 2), 0.0135, 4, 0.3)
        for i, (bone, at) in enumerate((("arm_b", 1), ("arm_c", 2), ("arm_c", 3), ("arm_d", 3))):
            twig(bone + s, arm[at], (rnd.uniform(-0.4, 0.4), rnd.uniform(-1, 1), 0.9), 0.3 + rnd.random() * 0.25, 0.0125, forks=1)
    for i in range(6):
        a = i * 1.05
        twig("head", (0.022 * math.cos(a), -0.08 + 0.022 * math.sin(a), 2.83), (0.6 * math.cos(a), 0.6 * math.sin(a), 1), 0.36 + rnd.random() * 0.3, 0.014, 4, forks=1)
    for i in range(4):
        twig("chest", (0.07 * (-1) ** i, 0.05, 2.0 + i * 0.05), (0.7 * (-1) ** i, 0.8, 0.9), 0.4 + rnd.random() * 0.3, 0.015, 4, forks=1)
    build(group, "watcher", b, armature, 5000, shade=0.75, reach=0.2)
