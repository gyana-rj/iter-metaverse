"""Bengal fox: 0.28 m at the shoulder, thin legs, big ears, a grey-sandy coat and a full tail with a black tip."""
import math

import numpy as np
from flesh import CELLS, Body, Flesh, Vector, build, cell_uv, ease, eye, linear, noise, rig, weigh

Y0, Y1, Z0, Z1 = -0.46, 0.6, -0.01, 0.5
BONES = {
    "root": ((0, 0.17, 0.25), (0, 0.09, 0.25), None), "spine": ((0, 0.07, 0.25), (0, -0.04, 0.245), "root"), "chest": ((0, -0.04, 0.245), (0, -0.17, 0.24), "spine"),
    "neck": ((0, -0.17, 0.255), (0, -0.23, 0.31), "chest"), "neck_up": ((0, -0.23, 0.31), (0, -0.27, 0.35), "neck"), "head": ((0, -0.275, 0.355), (0, -0.42, 0.33), "neck_up"),
    "tail": ((0, 0.22, 0.27), (0, 0.36, 0.2), "root"), "tail_tip": ((0, 0.36, 0.2), (0, 0.55, 0.13), "tail"),
}
for s, k in (("_l", 1), ("_r", -1)):
    BONES |= {
        "ear" + s: ((k * 0.03, -0.275, 0.385), (k * 0.045, -0.27, 0.46), "head"),
        "fore_a" + s: ((k * 0.036, -0.17, 0.22), (k * 0.036, -0.14, 0.165), "chest"), "fore_b" + s: ((k * 0.036, -0.14, 0.165), (k * 0.034, -0.155, 0.08), "fore_a" + s),
        "fore_c" + s: ((k * 0.034, -0.155, 0.08), (k * 0.034, -0.155, 0.025), "fore_b" + s), "fore_d" + s: ((k * 0.034, -0.155, 0.025), (k * 0.034, -0.18, 0.0), "fore_c" + s),
        "hind_a" + s: ((k * 0.038, 0.17, 0.25), (k * 0.042, 0.13, 0.17), "root"), "hind_b" + s: ((k * 0.042, 0.13, 0.17), (k * 0.036, 0.215, 0.1), "hind_a" + s),
        "hind_c" + s: ((k * 0.036, 0.215, 0.1), (k * 0.034, 0.195, 0.025), "hind_b" + s), "hind_d" + s: ((k * 0.034, 0.195, 0.025), (k * 0.034, 0.17, 0.0), "hind_c" + s),
    }
SAND, GREY, PALE, RUST, BLACK = (linear(c) for c in ("#9c8060", "#6f6355", "#d6cbb6", "#8d5f3c", "#14100e"))


def flesh(voxel):
    f = Flesh(voxel)
    f.add([(-0.13, 0.235), (0.0, 0.24), (0.13, 0.25), (0.18, 0.245)], [0.066, 0.063, 0.056, 0.05], wide=[0.74, 0.8, 0.84, 0.86], melt=0.03)
    f.add([(-0.15, 0.25), (-0.215, 0.3), (-0.26, 0.342)], [0.052, 0.043, 0.036], wide=0.92, melt=0.025)
    f.add([(-0.278, 0.358), (-0.315, 0.35)], [0.04, 0.033], wide=[1.1, 1.05], melt=0.014)
    f.add([(-0.32, 0.344), (-0.37, 0.332), (-0.41, 0.326)], [0.026, 0.0155, 0.0105], wide=[1, 0.9, 0.95], melt=0.014)
    f.add([(0.022, -0.285, 0.34), (0.018, -0.315, 0.335)], [0.022, 0.014], melt=0.016, both=True)  # cheeks
    f.add([(0.032, -0.13, 0.26), (0.04, -0.168, 0.215), (0.037, -0.142, 0.165)], [0.024, 0.03, 0.023], wide=0.7, melt=0.02, both=True)
    f.add([(0.036, -0.142, 0.165), (0.034, -0.153, 0.085), (0.034, -0.154, 0.03)], [0.019, 0.0115, 0.0095], melt=0.012, both=True)
    f.add([(0.034, -0.158, 0.017), (0.034, -0.182, 0.011)], [0.0125, 0.01], wide=1.15, melt=0.008, both=True)
    f.add([(0.032, 0.175, 0.245), (0.042, 0.145, 0.18)], [0.05, 0.033], wide=0.62, melt=0.022, both=True)
    f.add([(0.042, 0.142, 0.172), (0.036, 0.205, 0.108)], [0.027, 0.0125], wide=0.75, melt=0.016, both=True)
    f.add([(0.036, 0.214, 0.106), (0.034, 0.196, 0.03)], [0.012, 0.0095], melt=0.009, both=True)
    f.add([(0.034, 0.192, 0.017), (0.034, 0.166, 0.011)], [0.0125, 0.01], wide=1.15, melt=0.008, both=True)
    f.add([(0.21, 0.268), (0.28, 0.24), (0.38, 0.19), (0.48, 0.15), (0.555, 0.13)], [0.02, 0.034, 0.045, 0.038, 0.01], melt=0.018)
    return f


def coat(v):
    x, y, z = abs(v.x), v.y, v.z
    c = SAND.lerp(GREY, 0.7 * ease(0.26, 0.31, z) * ease(-0.3, -0.2, y)).lerp(RUST, 0.45 * ease(0.2, 0.08, z))
    c = c.lerp(PALE, 0.8 * ease(0.21, 0.185, z) * ease(-0.2, -0.1, y) * ease(0.14, 0.05, y) * ease(0.05, 0.02, x))
    if -0.27 < y < -0.16 and z > 0.2:
        c = c.lerp(PALE, 0.8 * ease(0.2, 0.23, z) * ease(0.0, -0.035, (z - 0.25) * 0.7 + (y + 0.15) * 0.75))
    if y < -0.27:
        c = c.lerp(PALE, 0.9 * ease(0.338, 0.326, z + (y + 0.33) * -0.15)).lerp(RUST, 0.35 * ease(0.35, 0.37, z)).lerp(BLACK, 0.5 * ease(0.016, 0.004, math.dist((y, z), (-0.36, 0.342))))
        c = c.lerp(BLACK, 0.75 * ease(0.017, 0.01, math.dist((y, z), (-0.336, 0.357))) * ease(0.012, 0.017, x))
        c = c.lerp(BLACK, ease(-0.41, -0.416, y))
    if y > 0.42:
        c = c.lerp(BLACK, 0.95 * ease(0.45, 0.49, y))
    return c


def side(v):
    return cell_uv("fox", (v.y - Y0) / (Y1 - Y0), (v.z - Z0) / (Z1 - Z0))


def ear(k):
    base, way, open_to = Vector((k * 0.03, -0.272, 0.378)), Vector((k * 0.3, 0.02, 1)).normalized(), Vector((k * 0.35, -0.93, 0.1)).normalized()
    across = way.cross(open_to).normalized()
    verts, faces, colours, n, m = [], [], [], 5, 4
    for layer in (0, 1):
        for i in range(m + 1):
            t = i / m
            w = 0.031 * (1 - t ** 1.9) + 0.002
            for j in range(n):
                a = (j / (n - 1) - 0.5) * 2.3
                verts.append(base + way * t * 0.082 + across * math.sin(a) * w - open_to * (math.cos(a) * w * 0.7 + 0.003 * layer))
                colours.append(PALE * 0.75 if not layer else GREY.lerp(BLACK, 0.35 * t))
        o = layer * (m + 1) * n
        for i in range(m):
            for j in range(n - 1):
                f = (o + i * n + j, o + i * n + j + 1, o + (i + 1) * n + j + 1, o + (i + 1) * n + j)
                faces.append(f if layer else f[::-1])
    return verts, faces, colours


def paint(img):
    left, top, w, h = CELLS["fox"]
    fur = 0.5 + 0.3 * (noise(w, h, 9, 2.4, 11) - 0.5) + 0.2 * (noise(w, h, 4, 1.7, 12) - 0.5) + 0.14 * (noise(w, h, 40, 26, 13) - 0.5)
    img[top:top + h, left:left + w, 0] = np.clip(fur, 0, 1)


def make(group):
    armature = rig(group, "fox_rig", BONES)
    b = Body()
    verts, faces = flesh(0.0036).skin(2300)
    b.add(verts, faces, weigh(verts, faces, {k: v for k, v in BONES.items() if not k.startswith("ear")}), coat, side)
    for k, s in ((1, "_l"), (-1, "_r")):
        v, f, c = ear(k)
        n = len(b.colours)
        b.add(v, f, "ear" + s, PALE, (0.999, 0.001))
        b.colours[n:] = c
    build(group, "fox", b, armature, 3000, reach=0.09)
    eyes = Body()
    for k in (1, -1):
        eyes.add(*eye((k * 0.021, -0.336, 0.357), 0.0085, (k * 0.75, -0.65, 0.15), 8, 5), "head", linear("#1a0e06"), (0.999, 0.001))
    build(group, "fox_eyes", eyes, shade=0)
