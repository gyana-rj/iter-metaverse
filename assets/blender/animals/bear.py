"""Sloth bear, the bear of Odisha's forests: about 1 m at the shoulder with its mane, 1.8 m on its hind legs. Black shaggy coat, a pale short-haired face
from the eyes to the nose, wide-set ears with long fringes, a cream V on the chest and ivory claws 8 to 10 cm long. Flat back feet, as bears have."""
import math

from flesh import PLAIN, Body, Flesh, Vector, build, ease, eye, linear, rig, weigh
from fur import grow, head_uv, skin_uv, spike
from mathutils import noise

SPINE = {
    "root": ((0, 0.36, 0.62), (0, 0.16, 0.63), None), "spine": ((0, 0.16, 0.63), (0, -0.12, 0.64), "root"), "chest": ((0, -0.12, 0.64), (0, -0.46, 0.67), "spine"),
    "neck": ((0, -0.46, 0.7), (0, -0.6, 0.73), "chest"), "neck_up": ((0, -0.6, 0.73), (0, -0.71, 0.755), "neck"), "head": ((0, -0.71, 0.755), (0, -1.1, 0.68), "neck_up"),
}
BONES = SPINE | {"jaw": ((0, -0.82, 0.7), (0, -1.03, 0.63), "head"), "tail": ((0, 0.58, 0.62), (0, 0.66, 0.5), "root")}
for s, k in (("_l", 1), ("_r", -1)):
    BONES |= {
        "ear" + s: ((k * 0.11, -0.74, 0.84), (k * 0.17, -0.73, 0.93), "head"),
        "fore_a" + s: ((k * 0.16, -0.4, 0.62), (k * 0.185, -0.27, 0.4), "chest"), "fore_b" + s: ((k * 0.185, -0.27, 0.4), (k * 0.18, -0.38, 0.115), "fore_a" + s),
        "fore_c" + s: ((k * 0.18, -0.38, 0.115), (k * 0.175, -0.45, 0.04), "fore_b" + s), "fore_d" + s: ((k * 0.175, -0.45, 0.04), (k * 0.17, -0.53, 0.03), "fore_c" + s),
        "hind_a" + s: ((k * 0.14, 0.36, 0.6), (k * 0.19, 0.2, 0.36), "root"), "hind_b" + s: ((k * 0.19, 0.2, 0.36), (k * 0.18, 0.41, 0.11), "hind_a" + s),
        "hind_c" + s: ((k * 0.18, 0.41, 0.11), (k * 0.175, 0.25, 0.04), "hind_b" + s), "hind_d" + s: ((k * 0.175, 0.25, 0.04), (k * 0.17, 0.17, 0.03), "hind_c" + s),
    }
BLACK, BROWN, PALE, GREY, CREAM = (linear(c) for c in ("#131113", "#2b221e", "#a89a86", "#6d6258", "#d8c8a2"))
MOUTH, TOOTH, CLAW, NOSE, SOLE = (linear(c) for c in ("#33191a", "#b8aa8a", "#c9bc99", "#171213", "#2c2422"))


def trunk(voxel):
    f = Flesh(voxel)
    f.add([(0.38, 0.6), (0.12, 0.6), (-0.12, 0.6), (-0.36, 0.62)], [0.225, 0.225, 0.225, 0.215], wide=[0.92, 1.0, 1.0, 0.92], melt=0.1)
    f.add([(0.2, 0.52), (-0.1, 0.5)], [0.19, 0.18], wide=1.05, melt=0.1)  # a loose belly
    f.add([(-0.18, 0.74), (-0.38, 0.755)], [0.12, 0.125], wide=1.15, melt=0.1)  # shoulders
    f.add([(-0.4, 0.68), (-0.58, 0.72), (-0.72, 0.75)], [0.19, 0.155, 0.118], wide=[0.95, 1.0, 1.05], melt=0.08)
    f.add([(0.52, 0.62), (0.62, 0.53)], [0.05, 0.03], melt=0.04)
    return f


def arms(voxel):
    f = Flesh(voxel)
    f.add([(0.13, -0.33, 0.7), (0.17, -0.4, 0.58), (0.188, -0.29, 0.42)], [0.11, 0.122, 0.088], wide=[0.7, 0.75, 0.85], melt=0.06, both=True)
    f.add([(0.188, -0.285, 0.41), (0.184, -0.33, 0.25), (0.18, -0.38, 0.12)], [0.09, 0.07, 0.058], wide=[0.9, 1.0, 1.1], melt=0.04, both=True)
    f.add([(0.18, -0.385, 0.095), (0.175, -0.455, 0.052), (0.172, -0.51, 0.045)], [0.06, 0.05, 0.036], wide=[1.15, 1.4, 1.6], melt=0.025, both=True)
    return f


def legs(voxel):
    f = Flesh(voxel)
    f.add([(0.13, 0.38, 0.58), (0.175, 0.28, 0.45), (0.19, 0.215, 0.36)], [0.175, 0.14, 0.095], wide=[0.75, 0.75, 0.85], melt=0.07, both=True)
    f.add([(0.19, 0.22, 0.35), (0.185, 0.33, 0.21), (0.18, 0.4, 0.12)], [0.095, 0.074, 0.056], wide=[0.9, 0.95, 1.0], melt=0.04, both=True)
    f.add([(0.18, 0.425, 0.055), (0.178, 0.33, 0.055), (0.175, 0.25, 0.05), (0.172, 0.2, 0.042)], [0.05, 0.05, 0.047, 0.034], wide=[0.95, 1.15, 1.45, 1.7], melt=0.03, both=True)
    return f


def lip(y):
    return 0.668 + (y + 0.88) * 0.17


def skull(voxel):
    import numpy as np
    f = Flesh(voxel)
    f.add([(-0.7, 0.755), (-0.78, 0.775), (-0.86, 0.75)], [0.115, 0.125, 0.098], wide=[1.05, 1.08, 1.0], melt=0.04)
    f.add([(0.075, -0.76, 0.72), (0.06, -0.86, 0.7)], [0.065, 0.045], melt=0.04, both=True)
    f.add([(-0.88, 0.735), (-0.98, 0.7), (-1.08, 0.668), (-1.125, 0.66)], [0.082, 0.06, 0.05, 0.043], wide=[0.95, 0.95, 1.05, 1.1], melt=0.035)
    f.add([(-1.12, 0.676), (-1.142, 0.672)], [0.036, 0.029], wide=1.25, melt=0.012)  # broad loose nose
    f.add([(0.04, -0.87, 0.815), (0.066, -0.9, 0.79)], [0.03, 0.02], melt=0.025, both=True)
    f.add([(0.105, -0.735, 0.85), (0.15, -0.73, 0.885)], [0.034, 0.046], wide=1.1, melt=0.02, both=True)  # ears
    return f, lambda x, y, z: np.where(y < -0.86, np.clip(lip(y) - z, 0, 1) * 2.2, 0) + 0.022 * np.exp(-(((np.abs(x) - 0.017) / 0.0085) ** 2 + ((y + 1.17) / 0.02) ** 2 + ((z - 0.672) / 0.01) ** 2))


def jawbone(voxel):
    import numpy as np
    f = Flesh(voxel)
    f.add([(0.045, -0.8, 0.68), (0.036, -0.9, 0.645), (0.018, -1.02, 0.622), (0.01, -1.095, 0.615)], [0.05, 0.034, 0.028, 0.024], melt=0.03, both=True)
    f.add([(-0.82, 0.65), (-1.0, 0.615)], [0.045, 0.026], wide=1.4, melt=0.03)
    return f, lambda x, y, z: np.where(y < -0.86, np.clip(z - lip(y) + 0.003, 0, 1) * 2.2, 0)


def crescent(v):
    """1 on the cream V of the chest."""
    low, high = Vector((0, -0.5, 0.45)), Vector((0, -0.62, 0.62))
    k = (Vector((0, v.y, v.z)) - low).dot(high - low) / (high - low).length_squared
    return ease(0.034, 0.02, abs(abs(v.x) - 0.15 * k)) * ease(-0.12, 0.0, k) * ease(1.15, 0.95, k) if v.y < -0.4 and v.z < 0.68 else 0


def coat(v):
    patch = 0.5 + 0.5 * noise.noise(Vector((v.x * 5, v.y * 5, v.z * 5)))
    c = BLACK.lerp(BROWN, 0.65 * patch * ease(0.35, 0.75, v.z))
    return c.lerp(CREAM, crescent(v))


def face(v):
    x, y, z = abs(v.x), v.y, v.z
    c = BLACK.lerp(BROWN, 0.3)
    c = c.lerp(GREY, ease(-0.9, -0.95, y + 0.5 * max(0, z - 0.755))).lerp(PALE, ease(-0.95, -1.04, y))  # the pale face begins at the eyes
    c = c.lerp(BLACK, 0.85 * ease(0.03, 0.014, math.dist((x, y, z), (0.062, -0.925, 0.765))))
    if y < -0.875 and z < lip(y) + 0.008:
        c = MOUTH if x < 0.04 else GREY * 0.5
    return c.lerp(NOSE, ease(-1.128, -1.14, y) * ease(0.645, 0.655, z))


def chin(v):
    return MOUTH if v.z > lip(v.y) - 0.014 and v.y < -0.86 else BLACK.lerp(PALE, 0.8 * ease(-0.88, -0.98, v.y))


def mane(v, n):
    """Longest behind the neck and between the shoulders; nearly bare below."""
    front = ease(0.2, -0.3, v.y)
    long = 0.13 + 0.09 * front * ease(0.6, 0.8, v.z) + 0.03 * ease(0.3, 0.5, v.y)
    if v.y < -0.44 and v.z < 0.69 and abs(v.x) < 0.2 and n.y < 0.1:
        long = 0.055  # the V must show
    return long * (1 if n.z > -0.55 else 0.6)


def limb(v, n):
    return 0 if v.z < 0.07 else 0.08 + 0.08 * ease(0.2, 0.5, v.z)


def whiskers(v, n):
    if math.dist((abs(v.x), v.y, v.z), (0.15, -0.73, 0.885)) < 0.065:
        return 0.13  # fringes of the ears
    return 0.035 * ease(-0.93, -0.88, v.y) + 0.12 * ease(-0.86, -0.77, v.y)


def pieces(b, fine, far=False):
    k = 0.2 if far else 1
    of = lambda *names: {n: BONES[n] for n in BONES if n.rstrip("lr").rstrip("_") in names or n in names}
    def part(flesh, dent, tris, bones, colour, hair, count, flow, **more):
        verts, faces = flesh.skin(int(tris * k), dent)
        w = weigh(verts, faces, bones) if isinstance(bones, dict) else [{bones: 1.0}] * len(verts)
        b.add(verts, faces, w, colour, head_uv if isinstance(bones, str) else skin_uv)
        if far:
            more |= {"rows": 2}
        grow(b, verts, faces, w, colour, int(count * (0.3 if far else 1)), (lambda v, n: hair(v, n) * 1.5) if far else hair, flow, **more)
    part(trunk(fine), None, 1400, SPINE | of("tail"), coat, mane, 750, lambda v: (v.x * 1.5, 0.8, -0.75), seed=3, droop=0.8)
    part(arms(fine), None, 950, of("chest", "fore_a", "fore_b", "fore_c", "fore_d"), coat, limb, 345, lambda v: (0, 0.5, -1), seed=5)
    part(legs(fine), None, 950, of("root", "hind_a", "hind_b", "hind_c", "hind_d"), coat, limb, 325, lambda v: (0, 0.5, -1), seed=7)
    f, dent = skull(fine * 0.7)
    part(f, dent, 1300, "head", face, whiskers, 200, lambda v: (v.x * 8, 1, -0.3 + (v.z - 0.75) * 3), seed=9)
    f, dent = jawbone(fine * 0.7)
    part(f, dent, 400, "jaw", chin, lambda v, n: 0.09 * ease(-0.92, -0.86, v.y) if n.z < 0.3 else 0, 16, lambda v: (0, 0.7, -1), seed=11)


def claws(b, sides=5):
    for s, k in (("_l", 1), ("_r", -1)):
        for i in range(5):
            x, back = (i - 2) * 0.03, 0.012 * abs(i - 2)
            b.add(*spike((k * 0.172 + x, -0.525 + back, 0.05), (x * 1.5, -1, 0.25), 0.1, 0.0125, (0, 0, -1.5), sides, 4 if sides > 3 else 3), "fore_d" + s, CLAW, PLAIN)
            b.add(*spike((k * 0.172 + x, 0.18 + back, 0.045), (x * 1.5, -1, 0.1), 0.058, 0.0105, (0, 0, -1.1), sides), "hind_d" + s, CLAW, PLAIN)


def teeth(b):
    for k in (1, -1):  # sloth bears have no upper middle teeth
        for y, x, long, r in ((-1.075, 0.027, 0.036, 0.0085), (-1.0, 0.034, 0.012, 0.007), (-0.965, 0.037, 0.012, 0.008), (-0.93, 0.04, 0.012, 0.008)):
            b.add(*spike((k * x, y, lip(y) + 0.008), (0, 0, -1), long, r, (0, 0.3, 0), 4, 2), "head", TOOTH, PLAIN)
        for y, x, long, r in ((-1.06, 0.02, 0.032, 0.008), (-1.085, 0.007, 0.01, 0.005), (-0.99, 0.028, 0.012, 0.007), (-0.95, 0.032, 0.012, 0.008)):
            b.add(*spike((k * x, y, lip(y) - 0.012), (0, 0, 1), long, r, (0, 0.3, 0), 4, 2), "jaw", TOOTH, PLAIN)


def snub(b):
    """Shortens everything ahead of the eyes."""
    for v in [*b.verts, *(root for root, _ in b.fur.values())]:
        v.y = v.y if v.y > -0.9 else -0.9 + (v.y + 0.9) * 0.74


def make(group):
    armature = rig(group, "bear_rig", BONES)
    b = Body()
    pieces(b, 0.0085)
    claws(b)
    teeth(b)
    snub(b)
    build(group, "bear", b, armature, 15000, shade=0.75, reach=0.22)
    b = Body()
    pieces(b, 0.013, far=True)
    claws(b, 3)
    snub(b)
    build(group, "bear_far", b, armature, 4500, shade=0.75, reach=0.22)
    eyes = Body()
    for k in (1, -1):
        eyes.add(*eye((k * 0.059, -0.927, 0.766), 0.0115, (k * 0.62, -0.75, 0.15), 8, 5), "head", linear("#1c0f08"), PLAIN)
    snub(eyes)
    build(group, "bear_eyes", eyes, shade=0)
