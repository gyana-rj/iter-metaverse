"""Brown wood owl, 0.5 m tall, after photos from Jharkhand: buff disc with black rings round dark eyes, a barred breast, brown back. Perched and in flight."""
import math

import numpy as np
from flesh import CELLS, Body, Flesh, Vector, build, cell_uv, ease, eye, linear, noise

X, Z0, Z1 = 0.16, -0.12, 0.53
BUFF, BROWN, DARK, DISC, BLACK, HORN = (linear(c) for c in ("#b89a70", "#5d4230", "#33231a", "#a5835a", "#120d0b", "#8f9a9c"))
HEAD = 0.385  # the head turns on its own above this


def torso(v):
    x, y, z = abs(v.x), v.y, v.z
    front = ease(0.02, -0.03, y - x * 0.18)
    c = BROWN.lerp(DARK, 0.35 * ease(0.2, 0.0, z)).lerp(BUFF, front)
    c = c.lerp(BROWN, 0.85 * front * ease(0.325, 0.36, z))  # dark collar
    return c.lerp(BUFF.lerp(HORN, 0.5), ease(0.035, 0.015, z) * front)


def skull(v):
    x, y, z = abs(v.x), v.y, v.z
    c = DARK.lerp(BROWN, 0.35)
    if y < -0.02:
        ring = math.dist((x, z), (0.036, 0.425))
        disc = ease(0.058, 0.05, ring)
        c = c.lerp(BLACK, ease(0.073, 0.062, ring))
        c = c.lerp(DISC, disc)
        c = c.lerp(BLACK, 0.92 * ease(0.037, 0.022, math.dist((x * 1.05, z), (0.034, 0.427))))
        c = c.lerp(linear("#dccdb0"), 0.8 * ease(0.013, 0.006, abs(x - 0.004 - max(0, z - 0.42) * 0.55)) * ease(0.4, 0.42, z) * ease(0.49, 0.47, z))  # pale brows meet over the beak
    return c


def view(v):
    return cell_uv("owl" if v.y < 0.03 else "owl_back", (v.x + X) / (2 * X), (v.z - Z0) / (Z1 - Z0))


def paint(img):
    for name, seed in (("owl", 21), ("owl_back", 25)):
        left, top, w, h = CELLS[name]
        y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
        z = Z1 - (y / h) * (Z1 - Z0)
        soft = noise(w, h, 18, 14, seed)
        bars = np.sin((y + 5 * noise(w, h, 13, 60, seed + 1) + 2.5 * np.sin(x * 0.28)) * (1.05 if name == "owl" else 0.5))
        fur = 0.5 + 0.12 * (soft - 0.5) + 0.1 * (noise(w, h, 2.5, 8, seed + 2) - 0.5)
        fur += np.where(z < 0.345, 0.17 * np.clip(bars, -1, 0.35), 0) if name == "owl" else 0.1 * np.clip(bars, -1, 1) * (z < 0.36)
        img[top:top + h, left:left + w, 0] = np.clip(fur, 0, 1)


def wing(k):
    """Spread wing: long rounded fingers, cupped a little."""
    verts, faces, colours, n, m = [], [], [], 13, 5
    for i in range(n):
        t = i / (n - 1)
        chord = 0.2 * (1 - 0.35 * t) * (1 if t < 0.72 else math.sqrt(max(0, 1 - ((t - 0.72) / 0.29) ** 2)) * 0.9 + 0.1) * (1 + 0.07 * (i % 2) * (t > 0.5))
        for j in range(m):
            s = j / (m - 1)
            verts.append(Vector((k * (0.05 + 0.5 * t), -0.055 - 0.05 * math.sin(t * 2.4) + s * chord, 0.27 + 0.035 * math.sin(t * 3) - 0.03 * (2 * s - 1) ** 2)))
            colours.append(BROWN.lerp(BUFF, 0.55 if (i + j) % 2 and s > 0.3 else 0.0).lerp(DARK, 0.4 * (s > 0.9)))
    for i in range(n - 1):
        for j in range(m - 1):
            a = i * m + j
            faces.append((a, a + 1, a + m + 1, a + m))
    return verts, faces, colours


def make(group):
    f = Flesh(0.0048)
    f.add([(0.0, 0.3), (0.0, 0.2), (0.015, 0.1), (0.03, 0.03)], [0.092, 0.103, 0.088, 0.05], wide=[1.03, 1.05, 1.0, 0.95], melt=0.03)
    f.add([(0.075, 0.02, 0.29), (0.088, 0.03, 0.17), (0.055, 0.065, 0.02)], [0.05, 0.05, 0.022], wide=0.6, melt=0.022, both=True)  # folded wings
    f.add([(0.05, 0.05), (0.075, -0.09)], [0.035, 0.024], wide=1.7, melt=0.03)  # tail
    f.add([(0.036, -0.035, 0.03), (0.036, -0.06, 0.008)], [0.021, 0.013], melt=0.014, both=True)  # feet
    b = Body()
    b.add(*f.skin(1300), "root", torso, view)
    build(group, "owl", b, limit=1800, reach=0.1)

    f = Flesh(0.0042)
    f.add([(0.0, 0.4), (0.0, 0.445)], [0.077, 0.071], wide=1.12, melt=0.03)
    f.add([(0.034, -0.03, 0.425), (0.034, -0.04, 0.425)], [0.05, 0.046], melt=0.02, both=True)  # the two discs
    f.add([(-0.082, 0.42), (-0.1, 0.395)], [0.0115, 0.004], melt=0.007)  # beak
    head = Body()
    head.add(*f.skin(1700), "root", lambda v: skull(v).lerp(HORN, ease(-0.09, -0.095, v.y)), view)
    build(group, "owl_head", head, limit=2000, shade=0.4, reach=0.05)
    eyes = Body()
    for k in (1, -1):
        eyes.add(*eye((k * 0.034, -0.077, 0.427), 0.0145, (k * 0.22, -1, 0), 10, 5), "root", BLACK, (0.999, 0.001))
    build(group, "owl_eyes", eyes, shade=0)
    for k, s in ((1, "_l"), (-1, "_r")):
        w = Body()
        v, faces, colours = wing(k)
        w.add(v, faces, "root", BROWN, (0.999, 0.001))
        w.colours = colours
        build(group, "owl_wing" + s, w, shade=0)
