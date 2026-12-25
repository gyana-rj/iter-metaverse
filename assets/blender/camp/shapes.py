"""Shared by the camp models: smooth pieces from ../smooth.py turned into the corner-by-corner Model of ../woods/kit.py.

Blender X = game x, Z = up, Blender Y = -game z, so the front of a model faces -Y. Lengths are metres.
Colours are painted on the corners and the grain comes from the woods' own picture sheet, so the camp needs no pictures of its own.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.join(os.path.dirname(HERE), "woods"), os.path.dirname(HERE)) if p not in sys.path]
import kit  # noqa: E402
from kit import SOLID, Model, cell, linear  # noqa: E402, F401
from smooth import Part, block, loft, oval, rounded, tube  # noqa: E402, F401

STEEL, DARK, WOOD, ROPE = linear("#a9adb0"), linear("#26282a"), linear("#a88a62"), linear("#b7a27c")


def put(m, part, colour, sharp=50, at=(0, 0, 0), turn=0.0, picture=None, scale=0.6, closed=True):
    """Adds a piece with soft shading, split where faces meet at more than `sharp` degrees. `colour` is one colour or a function of the point.
    `picture` names a cell of the sheet laid over it, `scale` metres to a cell."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in part.verts]
    for f in part.faces:
        if len(set(f)) > 2:
            bm.faces.new([vs[i] for i in f])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    if closed:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    limit, c, s, at = math.cos(math.radians(sharp)), math.cos(turn), math.sin(turn), Vector(at)
    spin = lambda v: Vector((v.x * c - v.y * s, v.x * s + v.y * c, v.z))
    verts, faces, normals, colours, uvs, known = [], [], [], [], [], {}
    for f in bm.faces:
        ids = []
        for v in f.verts:
            n = sum((g.normal * g.calc_area() for g in v.link_faces if g.normal.dot(f.normal) >= limit), Vector())
            n = n.normalized() if n.length > 1e-9 else f.normal.copy()
            side = max(range(3), key=lambda a: abs(f.normal[a]))
            key = (v.index, v.co.to_tuple(5), n.to_tuple(2), side if picture else 0)
            if key not in known:
                known[key] = len(verts)
                verts.append(spin(v.co) + at)
                normals.append(spin(n))
                colours.append(colour(v.co) if callable(colour) else colour)
                a, b = [v.co[i] for i in range(3) if i != side]
                uvs.append(cell(picture, *[abs((x / scale / 2 + 0.25) % 1 * 2 - 1) for x in (a, b)]) if picture else SOLID)
            ids.append(known[key])
        faces.append(tuple(ids))
    bm.free()
    m.add(verts, faces, normals, colours, uvs)
    return m


def bar(m, path, r, colour, sides=6, up=(0, 0, 1), **kw):
    return put(m, tube(path, r, sides, up), colour, **kw)


def round_piece(m, rings, sides, colour, at=(0, 0, 0), sharp=50):
    """Turned on a lathe from (radius, height) pairs, with crisp edges."""
    return put(m, loft([oval((0, 0, z), (r, 0, 0), (0, r, 0), sides) for r, z in rings]), colour, sharp, at)


def stone(m, at, size, colour, seed, detail=2, rough=0.5):
    """A rock: a ball pushed in and out, with flat worn faces."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    shift = Vector((seed * 7.3, seed * 1.7, 0))
    points = [v.co * (1 + rough * noise.noise(v.co * 0.9 + shift) + 0.12 * noise.noise(v.co * 2.6 + shift)) for v in bm.verts]
    points = [Vector((p.x * size[0], p.y * size[1], (p.z if p.z < 0.62 else 0.62 + (p.z - 0.62) * 0.35) * size[2])) for p in points]
    part = Part(points, [tuple(v.index for v in f.verts) for f in bm.faces])
    bm.free()
    speckle = lambda p: Vector(colour) * (0.62 + 0.38 * max(0, min(1, p.z / size[2] + 0.5))) * (1 + 0.35 * noise.noise(p * 13 + shift))
    return put(m, part, speckle, 62, at, picture="stone", scale=0.5)


def cut_log(m, a, b, r, seed=1, sides=8, bark=None, pale=1.0):
    """A sawn log with a pale face at both ends."""
    rnd = random.Random(seed)
    a, b, bark = Vector(a), Vector(b), bark if bark is not None else linear("#b09880")
    n = 3
    before = len(m.verts)
    m.limb([a.lerp(b, i / (n - 1)) + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * r * 0.06 for i in range(n)], [r * rnd.uniform(0.94, 1.05) for _ in range(n)], sides, bark, rough=0.18)
    d = (b - a).normalized()
    for end, way, k in ((a, -1, 0), (b, 1, n - 1)):
        rim = m.verts[before + k * (sides + 1):before + k * (sides + 1) + sides]
        colour = linear("#a07a4a") * rnd.uniform(0.75, 1.0) * pale
        m.add([end + d * way * 0.002, *rim], [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)], [d * way] * (sides + 1), [colour] + [colour * 0.7] * sides)
