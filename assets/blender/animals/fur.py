"""Long hair for the werewolf and the bear: strips that stand off the skin and end in ragged points, and the picture they are cut from.

The picture repeats. Red is how light the fur is, for skin and strips alike. Blue is the shape of eight strips side by side, root at the top.
Strips lie at u = 10 and up, which is how a shader knows them.
"""
import math
import random

import numpy as np
from flesh import Vector

STRIPS, FIRST = 8, 10


def tiled(w, h, nx, ny, seed):
    """Soft random blotches, nx across and ny down, that repeat without a seam."""
    g = np.random.default_rng(seed).random((ny, nx))
    y, x = np.meshgrid(np.arange(h) * ny / h, np.arange(w) * nx / w, indexing="ij")
    i, j = y.astype(int), x.astype(int)
    fy, fx = y - i, x - j
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = (i + 1) % ny, (j + 1) % nx
    return (g[i, j] * (1 - fx) + g[i, b] * fx) * (1 - fy) + (g[a, j] * (1 - fx) + g[a, b] * fx) * fy


def paint(img):
    h, w = img.shape[:2]
    img[..., 0] = np.clip(0.5 + 0.4 * (tiled(w, h, w // 4, 9, 1) - 0.5) + 0.16 * (tiled(w, h, w // 9, 5, 2) - 0.5) + 0.16 * (tiled(w, h, 9, 7, 3) - 0.5), 0.08, 1)
    img[..., 1] = 0
    cut, rnd, wide = np.zeros((h, w)), random.Random(4), w // STRIPS
    down = np.arange(h) / h
    for s in range(STRIPS):
        # A few locks, each of hairs that lean together towards one point, as matted fur does.
        locks = [(rnd.uniform(0.2, 0.8), rnd.uniform(0.62, 0.98)) for _ in range(3)]
        for k in range(17):
            tip, long = rnd.choice(locks)
            root, tip, long, thick = (k + 0.5) / 17, tip + rnd.uniform(-0.09, 0.09), long * rnd.uniform(0.62, 1), rnd.uniform(0.035, 0.06)
            x = (root * 0.9 + 0.05 + (tip - root) * down ** 1.4) * wide
            half = thick * wide * np.clip(1 - (down / long) ** 2.2, 0, 1)
            across = np.arange(wide)[None, :] + 0.5
            cut[:, s * wide:(s + 1) * wide] = np.maximum(cut[:, s * wide:(s + 1) * wide], np.clip(half[:, None] - np.abs(across - x[:, None]) + 0.5, 0, 1) * (half[:, None] > 0.2))
    img[..., 2] = cut


def skin_uv(v):
    return (v.y + 0.8 * v.x) * 1.5, v.z * 0.8


def head_uv(v):
    """The hair of a face lies along it, not down it."""
    return (v.z - abs(v.x)) * 2.6, v.y * 1.6


def normals(verts, faces):
    out = [Vector() for _ in verts]
    for f in faces:
        n = (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]])
        for i in f:
            out[i] += n
    return [n.normalized() for n in out]


def grow(body, verts, faces, weights, colour, count, long, flow, wide=0.42, lift=0.45, seed=1, apart=0.2, droop=0.55, rows=3):
    """Strips over a skin. `long(v, n)` is the length of the hair there, 0 for none, `flow(v)` the way it lies. Fewer strips where it is shorter."""
    rnd, n = random.Random(seed), normals(verts, faces)
    size = [(verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]]).length for f in faces]
    placed, tries = [], 0
    pool = rnd.choices(range(len(faces)), size, k=count * 12)
    for f in (faces[i] for i in pool):
        if len(placed) >= count:
            break
        a, b = sorted((rnd.random(), rnd.random()))
        mix = (a, b - a, 1 - b)
        at, up = sum((verts[i] * k for i, k in zip(f, mix)), Vector()), sum((n[i] * k for i, k in zip(f, mix)), Vector()).normalized()
        hair = long(at, up)
        if hair <= 0.012 or any((at - p).length < hair * apart for p in placed):
            continue
        placed.append(at)
        hair *= rnd.uniform(0.72, 1.2)
        way = Vector(flow(at))
        way = (way - up * way.dot(up)).normalized() if (way - up * way.dot(up)).length > 1e-4 else up.orthogonal()
        side = way.cross(up).normalized()
        way = (way + side * rnd.uniform(-0.3, 0.3) + up * lift * rnd.uniform(0.6, 1.4)).normalized()
        side = (side + up * rnd.uniform(-0.45, 0.45)).normalized()
        p, points, d = at - up * 0.012, [], way
        for i in range(rows):
            points.append(p)
            p = p + d * hair / (rows - 1)
            d = (d + Vector((0, 0, -1)) * droop / (rows - 1)).normalized()
        strip, half, near = rnd.randrange(STRIPS), wide * hair / 2, {}
        for i, k in zip(f, mix):
            for bone, w in weights[i].items():
                near[bone] = near.get(bone, 0) + w * k
        base, vs, uvs, cs, start = colour(at) * rnd.uniform(0.8, 1.22), [], [], [], len(body.verts)
        for i, q in enumerate(points):
            t = i / (rows - 1)
            for k in (-1, 1):
                vs.append(q + side * k * half * (1 - 0.35 * t))
                uvs.append((FIRST + (strip + 0.5 + k * 0.48) / STRIPS, 1 - (0.01 + 0.98 * t)))
                cs.append(base * (0.62 + 0.75 * t))
        body.add(vs, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(rows - 1)], [near] * len(vs), Vector((1, 1, 1)), (0, 0))
        body.colours[start:], body.uvs[start:] = cs, uvs
        for i in range(start, start + len(vs)):
            body.fur[i] = (at + up * 0.01, up)
    return body


def spike(at, way, long, r, bend=(0, 0, 0), sides=5, steps=3):
    """A claw or a tooth: vertices and faces of a bent cone."""
    way, bend = Vector(way).normalized(), Vector(bend)
    p, d, verts, faces = Vector(at), way, [], []
    for i in range(steps):
        a = d.orthogonal().normalized()
        b = d.cross(a)
        k = r * (1 - (i / steps) ** 1.6)
        verts += [p + (a * math.cos(math.tau * j / sides) + b * math.sin(math.tau * j / sides)) * k for j in range(sides)]
        p, d = p + d * long / steps, (d + bend / steps).normalized()
    verts.append(p)
    for i in range(steps - 1):
        for j in range(sides):
            k = (j + 1) % sides
            faces.append((i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j))
    faces += [((steps - 1) * sides + j, (steps - 1) * sides + (j + 1) % sides, steps * sides) for j in range(sides)]
    return verts, faces
