"""Chital, the spotted deer of Odisha. Measured from a side photo of a stag: 0.9 m at the shoulder, body 1.2 m, chest 0.43 m deep, head 0.37 m."""
import math

import numpy as np
from flesh import CELLS, Body, Flesh, Vector, build, cell_uv, ease, eye, linear, noise, rig, weigh

Y0, Y1, Z0, Z1 = -1.14, 0.66, -0.01, 1.43  # what the picture covers
BONES = {
    "root": ((0, 0.36, 0.76), (0, 0.2, 0.76), None),
    "spine": ((0, 0.16, 0.76), (0, -0.1, 0.75), "root"),
    "chest": ((0, -0.1, 0.75), (0, -0.42, 0.72), "spine"),
    "neck": ((0, -0.42, 0.76), (0, -0.6, 0.9), "chest"),
    "neck_up": ((0, -0.6, 0.9), (0, -0.74, 1.05), "neck"),
    "head": ((0, -0.755, 1.07), (0, -1.04, 0.95), "neck_up"),
    "tail": ((0, 0.52, 0.8), (0, 0.6, 0.6), "root"),
}
for s, k in (("_l", 1), ("_r", -1)):
    BONES |= {
        "ear" + s: ((k * 0.045, -0.77, 1.13), (k * 0.15, -0.75, 1.2), "head"),
        "fore_a" + s: ((k * 0.085, -0.44, 0.66), (k * 0.085, -0.37, 0.5), "chest"), "fore_b" + s: ((k * 0.085, -0.37, 0.5), (k * 0.08, -0.4, 0.28), "fore_a" + s),
        "fore_c" + s: ((k * 0.08, -0.4, 0.28), (k * 0.08, -0.4, 0.085), "fore_b" + s), "fore_d" + s: ((k * 0.08, -0.4, 0.085), (k * 0.08, -0.43, 0.0), "fore_c" + s),
        "hind_a" + s: ((k * 0.09, 0.37, 0.74), (k * 0.1, 0.27, 0.55), "root"), "hind_b" + s: ((k * 0.1, 0.27, 0.55), (k * 0.085, 0.49, 0.345), "hind_a" + s),
        "hind_c" + s: ((k * 0.085, 0.49, 0.345), (k * 0.08, 0.455, 0.09), "hind_b" + s), "hind_d" + s: ((k * 0.08, 0.455, 0.09), (k * 0.08, 0.42, 0.0), "hind_c" + s),
    }

RUST, DARK, CREAM, WHITE, GREY = (linear(c) for c in ("#85583a", "#43291b", "#c9b291", "#e2dac9", "#6b584a"))
BLACK = linear("#15110f")


def flesh(voxel):
    f = Flesh(voxel)
    # Trunk: deep chest, tucked waist, rounded rump.
    f.add([(-0.38, 0.685), (-0.18, 0.675), (0.06, 0.695), (0.28, 0.745)], [0.205, 0.218, 0.19, 0.142], wide=[0.6, 0.66, 0.76, 0.88], melt=0.08)
    f.add([(0.28, 0.77), (0.44, 0.745)], [0.148, 0.118], wide=[0.84, 0.86], melt=0.07)
    f.add([(-0.5, 0.66), (-0.4, 0.62)], [0.105, 0.14], wide=0.75, melt=0.08)  # breast
    f.add([(-0.34, 0.872), (-0.12, 0.852), (0.12, 0.858), (0.34, 0.868)], [0.048, 0.05, 0.05, 0.05], wide=0.9, melt=0.08)  # spine
    # Neck and head.
    f.add([(-0.42, 0.76), (-0.56, 0.87), (-0.68, 0.985), (-0.745, 1.055)], [0.15, 0.108, 0.078, 0.066], wide=[0.62, 0.66, 0.75, 0.85], melt=0.07)
    f.add([(-0.775, 1.075), (-0.86, 1.045)], [0.07, 0.066], wide=[0.86, 0.88], melt=0.03)  # skull
    f.add([(-0.88, 1.035), (-0.98, 0.985), (-1.06, 0.945)], [0.05, 0.034, 0.0275], wide=[0.84, 0.86, 1.0], melt=0.028)  # muzzle
    f.add([(-0.8, 1.02), (-0.9, 0.985), (-1.03, 0.928)], [0.046, 0.027, 0.017], wide=[0.95, 0.85, 0.95], melt=0.03)  # jaw
    f.add([(0.035, -0.85, 1.075), (0.028, -0.9, 1.058)], [0.026, 0.018], melt=0.025, both=True)  # brow
    f.add([(0.03, -0.79, 1.13), (0.036, -0.79, 1.155)], [0.021, 0.019], melt=0.02, both=True)  # foot of the antlers
    # Front legs: shoulder blade, upper arm, forearm, knee, cannon, fetlock.
    f.add([(0.075, -0.37, 0.82), (0.105, -0.46, 0.66), (0.1, -0.39, 0.53)], [0.05, 0.08, 0.08], wide=[0.6, 0.62, 0.6], melt=0.06, both=True)
    f.add([(0.09, -0.375, 0.52), (0.083, -0.395, 0.4), (0.08, -0.4, 0.3)], [0.068, 0.041, 0.026], wide=[0.68, 0.78, 0.95], melt=0.035, both=True)
    f.add([(0.08, -0.402, 0.295), (0.08, -0.402, 0.262)], [0.0265, 0.024], melt=0.016, both=True)
    f.add([(0.08, -0.398, 0.26), (0.08, -0.395, 0.12), (0.08, -0.4, 0.088)], [0.019, 0.0155, 0.021], melt=0.012, both=True)
    f.add([(0.08, -0.405, 0.08), (0.08, -0.428, 0.03)], [0.0185, 0.0235], melt=0.012, both=True)
    # Back legs: thigh, second thigh, hock, cannon, fetlock.
    f.add([(0.075, 0.4, 0.76), (0.105, 0.36, 0.64), (0.108, 0.3, 0.55)], [0.125, 0.128, 0.082], wide=[0.55, 0.48, 0.56], melt=0.06, both=True)
    f.add([(0.09, 0.46, 0.68), (0.1, 0.43, 0.53)], [0.078, 0.056], wide=0.55, melt=0.06, both=True)  # back of the thigh
    f.add([(0.105, 0.3, 0.55), (0.095, 0.385, 0.45), (0.085, 0.47, 0.365)], [0.072, 0.05, 0.0265], wide=[0.6, 0.62, 0.85], melt=0.045, both=True)
    f.add([(0.085, 0.5, 0.372), (0.085, 0.48, 0.33)], [0.0235, 0.026], wide=0.85, melt=0.016, both=True)  # point of the hock
    f.add([(0.085, 0.482, 0.32), (0.081, 0.46, 0.13), (0.08, 0.455, 0.092)], [0.022, 0.0165, 0.022], melt=0.014, both=True)
    f.add([(0.08, 0.45, 0.084), (0.08, 0.422, 0.03)], [0.0195, 0.024], melt=0.012, both=True)
    f.add([(0.52, 0.81), (0.585, 0.72), (0.605, 0.6)], [0.03, 0.034, 0.016], wide=[1.1, 1.2, 1], melt=0.025)  # tail
    return f


def coat(v):
    """Rust above, white below and inside the legs, a dark line down the back, a white bib."""
    x, y, z = abs(v.x), v.y, v.z
    c = RUST.lerp(DARK, 0.55 * ease(0.84, 0.91, z) * ease(0.05, 0.0, x) * ease(-0.6, -0.4, y))
    belly = ease(0.56, 0.47, z) * ease(-0.42, -0.3, y) * ease(0.36, 0.24, y)
    c = c.lerp(WHITE, 0.9 * belly * ease(0.13, 0.08, x) + 0.2 * belly)
    c = c.lerp(CREAM, 0.55 * ease(0.5, 0.2, z))  # legs pale towards the hooves
    if z < 0.75 and x < 0.075 and (y > 0.3 or y < -0.3):
        c = c.lerp(WHITE, 0.75 * ease(0.075, 0.05, x) * ease(0.72, 0.6, z))
    neck = ease(-0.5, -0.6, y)
    under = (y + 0.42) * 0.66 + (z - 0.76) * 0.75  # below the line of the neck
    bib = neck * ease(-0.05, -0.085, under) * ease(1.1, 1.0, z) * ease(0.72, 0.84, z)
    c = c.lerp(WHITE, 0.95 * bib) if y > -0.83 else c
    if y < -0.78:  # head: grey-brown, dark nose with a pale band behind it, white chin
        c = c.lerp(GREY, 0.35)
        chin = ease(0.975, 0.945, z + (y + 0.98) * -0.42)
        c = c.lerp(WHITE, 0.8 * chin * ease(-1.075, -1.05, y))
        c = c.lerp(BLACK, 0.55 * ease(0.013, 0.0, abs((y + 1.035))) * ease(0.93, 0.95, z))
        c = c.lerp(BLACK, ease(-1.066, -1.08, y) * ease(0.925, 0.935, z))
        c = c.lerp(BLACK, 0.85 * ease(0.042, 0.026, math.dist((y, z), (-0.868, 1.052))) * ease(0.03, 0.04, x))  # lids
    if y > 0.5 and 0.5 < z < 0.84:
        c = c.lerp(WHITE, ease(0.575, 0.55, y)) if z < 0.74 else c.lerp(DARK, 0.4)
    return c.lerp(BLACK, 0.95 * ease(0.05, 0.036, z))


def side(v):
    return cell_uv("chital", (v.y - Y0) / (Y1 - Y0), (v.z - Z0) / (Z1 - Z0))


def ear(k):
    """A leaf-shaped cup, open to the front."""
    base, way, open_to = Vector((k * 0.05, -0.765, 1.115)), Vector((k * 0.8, 0.12, 0.6)).normalized(), Vector((k * 0.3, -0.95, -0.1)).normalized()
    across = way.cross(open_to).normalized()
    verts, faces, colours, n, m = [], [], [], 7, 6
    for layer in (0, 1):
        for i in range(m + 1):
            t = i / m
            w = 0.047 * math.sin(math.pi * min(1, 0.12 + t * 0.9) ** 0.8) + 0.004
            for j in range(n):
                a = (j / (n - 1) - 0.5) * 2.5
                verts.append(base + way * t * 0.155 + across * math.sin(a) * w - open_to * (math.cos(a) * w * 0.75 + (0.005 if layer else 0)))
                rim = abs(j / (n - 1) - 0.5) * 2
                colours.append(CREAM.lerp(WHITE, 0.5) * (0.55 + 0.45 * rim) if not layer else RUST.lerp(GREY, 0.4))
        o = layer * (m + 1) * n
        for i in range(m):
            for j in range(n - 1):
                f = (o + i * n + j, o + i * n + j + 1, o + (i + 1) * n + j + 1, o + (i + 1) * n + j)
                faces.append(f if layer else f[::-1])
    e, inner = [], (m + 1) * n
    for i in range(m):
        for j in (0, n - 1):
            e.append((i * n + j, (i + 1) * n + j, inner + (i + 1) * n + j, inner + i * n + j))
    return verts, faces + e, colours


def antler(k):
    """Three tines: one forward from the foot, and a long beam that ends in a fork."""
    beam = [(0.036, -0.79, 1.14), (0.06, -0.765, 1.2), (0.125, -0.7, 1.31), (0.175, -0.665, 1.44), (0.19, -0.69, 1.57), (0.165, -0.755, 1.68)]
    brow = [(0.045, -0.79, 1.165), (0.07, -0.86, 1.2), (0.085, -0.9, 1.265), (0.088, -0.905, 1.33)]
    fork = [(0.188, -0.683, 1.53), (0.172, -0.63, 1.6), (0.155, -0.61, 1.68)]
    from smooth import tube

    def bend(p, steps=3):  # rounds the corners
        out = []
        for i in range(len(p) - 1):
            a, b, c, d = (Vector(p[max(0, min(len(p) - 1, i + j))]) for j in (-1, 0, 1, 2))
            out += [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for t in (s / steps for s in range(steps))]
        return out + [Vector(p[-1])]

    out = []
    for path, r in ((beam, [0.019, 0.0155, 0.0145, 0.0135, 0.011, 0.003]), (brow, [0.013, 0.0105, 0.008, 0.0025]), (fork, [0.01, 0.008, 0.0025])):
        fine = bend(path)
        thick = [r[min(i // 3, len(r) - 1)] + (r[min(i // 3 + 1, len(r) - 1)] - r[min(i // 3, len(r) - 1)]) * (i % 3) / 3 for i in range(len(fine))]
        out.append(tube([(p.x * k, p.y, p.z) for p in fine], thick, 6, up=(0.3, 1, 0.1)))
    return out


def paint(img):
    """Red: how light the fur is, half is plain. Green: white spots."""
    left, top, w, h = CELLS["chital"]
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    Y, Z = Y0 + (x / w) * (Y1 - Y0), Z1 - (y / h) * (Z1 - Z0)
    body = np.clip((Z - 0.42) / 0.1, 0.25, 1)  # short smooth hair on the legs
    fur = 0.5 + body * (0.13 * (noise(w, h, 9, 2.4, 1) - 0.5) + 0.12 * (noise(w, h, 4, 1.6, 2) - 0.5)) + 0.12 * (noise(w, h, 60, 40, 3) - 0.5)
    spots, rnd = np.zeros((h, w)), np.random.default_rng(8)
    # Loose rows that follow the back, closer together near the spine and running into a line low on the flank.
    for row, drop in enumerate((0.035, 0.085, 0.138, 0.193, 0.248, 0.303, 0.355)):
        at = -0.6 + rnd.random() * 0.05
        while at < 0.54:
            back = 0.9 - 0.02 * math.cos((at + 0.1) * 5) - 0.32 * max(0, -0.34 - at) * -1.6 - max(0, at - 0.38) * 0.55
            z = back - drop * (0.86 if at > 0.2 or at < -0.3 else 1) + (rnd.random() - 0.5) * (0.008 if row == 6 else 0.034)
            long, high = (0.02 + rnd.random() * 0.012, 0.0065) if row == 6 else (0.0085 + rnd.random() * 0.006, 0.0075 + rnd.random() * 0.004)
            if not (at < -0.44 and drop > 0.25):
                d = np.sqrt(((Y - at) / long) ** 2 + ((Z - z) / high) ** 2)
                spots = np.maximum(spots, np.clip(1.5 - d, 0, 1) * (0.8 + rnd.random() * 0.2))
            at += 0.054 if row == 6 else 0.042 + rnd.random() * 0.05
    img[top:top + h, left:left + w, 0] = np.clip(fur, 0, 1)
    img[top:top + h, left:left + w, 1] = spots * (0.75 + 0.25 * noise(w, h, 3, 2, 5))


def make(group, voxel=0.0068):
    armature = rig(group, "chital_rig", BONES)
    for name, count, limit in (("chital", 4900, 6000), ("chital_far", 1050, 1600)):
        b = Body()
        verts, faces = flesh(voxel).skin(count)
        body = {k: v for k, v in BONES.items() if not k.startswith("ear")}
        b.add(verts, faces, weigh(verts, faces, body), coat, side)
        for k, s in ((1, "_l"), (-1, "_r")):
            v, f, c = ear(k)
            n = len(b.colours)
            b.add(v, f, "ear" + s, WHITE, (0.999, 0.001))
            b.colours[n:] = c
        build(group, name, b, armature, limit)
    eyes = Body()
    for k in (1, -1):
        eyes.add(*eye((k * 0.045, -0.868, 1.052), 0.0225, (k, -0.38, 0.12), 10, 6), "head", linear("#0b0706"), (0.999, 0.001))
    build(group, "chital_eyes", eyes, shade=0)
    horns = Body()
    for k in (1, -1):
        for p in antler(k):
            horns.add(p.verts, p.faces, "head", lambda v: linear("#5a4433").lerp(linear("#c9b698"), ease(1.45, 1.7, v.z)), (0.999, 0.001))
    build(group, "antlers", horns, shade=0.3, limit=1000)
