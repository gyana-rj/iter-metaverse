"""Shared by every animal of the woods: one continuous skin over muscles, bone weights, the coat picture and the export.

Blender X = game x, Z = up, Blender Y = -game z, so animals face -Y. Lengths are metres.
A muscle is a tapered capsule, wider or narrower across than it is deep. They melt into each other like soft clay.
"""
import math
import os
import sys

import bpy
import numpy as np
import openvdb
from mathutils import Vector
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.dirname(HERE)) if p not in sys.path]
import smooth  # noqa: E402
from smooth import ease, linear, material  # noqa: E402,F401

W, H = 1024, 512
# Where each animal's side (or front) sits on the coat picture: left, top, width, height in pixels.
CELLS = {"chital": (0, 0, 640, 512), "fox": (640, 0, 384, 200), "owl": (640, 200, 192, 312), "owl_back": (832, 200, 192, 312)}


class Flesh:
    def __init__(self, voxel):
        self.voxel, self.muscles = voxel, []

    def add(self, points, radii, wide=1.0, melt=0.03, x=0.0, both=False):
        """A chain of capsules through (x, y, z) or (y, z) points. `both` mirrors it to the other side."""
        pts = [(x, *p) if len(p) == 2 else p for p in points]
        radii = radii if isinstance(radii, list) else [radii] * len(pts)
        wides = wide if isinstance(wide, list) else [wide] * len(pts)
        for side in (1, -1) if both else (1,):
            for (a, r, w), (b, q, v) in zip(zip(pts, radii, wides), list(zip(pts, radii, wides))[1:]):
                self.muscles.append((np.array((a[0] * side, *a[1:])), np.array((b[0] * side, *b[1:])), r, q, w, v, melt))
        return self

    def skin(self, triangles, dent=None, even=True):
        """Vertices and triangles of the whole body, the same on both sides if `even`."""
        lo = np.min([np.minimum(a - r, b - q) for a, b, r, q, *_ in self.muscles], axis=0) - 0.05
        hi = np.max([np.maximum(a + r, b + q) for a, b, r, q, *_ in self.muscles], axis=0) + 0.05
        hi[0] = max(hi[0], -lo[0])
        half = int(math.ceil(hi[0] / self.voxel))
        lo[0] = -half * self.voxel
        n = [2 * half + 1, *(np.ceil((hi[1:] - lo[1:]) / self.voxel).astype(int) + 1)]
        axes = [lo[i] + np.arange(n[i]) * self.voxel for i in range(3)]
        field = np.full(n, 1.0, dtype=np.float32)
        for a, b, r, q, w, v, melt in self.muscles:
            # Only the box round each muscle, or a deer would take a minute.
            reach = max(r * max(1, w), q * max(1, v)) + melt * 2 + self.voxel * 4
            box = tuple(slice(max(0, int((min(a[i], b[i]) - reach - lo[i]) / self.voxel)), max(0, int((max(a[i], b[i]) + reach - lo[i]) / self.voxel) + 2)) for i in range(3))
            x, y, z = np.meshgrid(*(axes[i][box[i]] for i in range(3)), indexing="ij")
            d = b - a
            t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / max(1e-9, d @ d), 0, 1)
            across = (x - a[0] - d[0] * t) / (w + (v - w) * t)
            far = np.sqrt(across ** 2 + (y - a[1] - d[1] * t) ** 2 + (z - a[2] - d[2] * t) ** 2) - (r + (q - r) * t)
            old = field[box]
            h = np.maximum(melt - np.abs(old - far), 0) / melt
            field[box] = np.minimum(old, far) - h * h * melt * 0.25
        if dent:
            field += dent(*np.meshgrid(*axes, indexing="ij")).astype(np.float32)
        grid = openvdb.FloatGrid()
        grid.background = 1.0
        grid.copyFromArray(field)
        points, quads = grid.convertToQuads(isovalue=0.0)
        mesh = bpy.data.meshes.new("skin")
        mesh.from_pydata([tuple(lo + p * self.voxel) for p in points], [], [tuple(int(i) for i in q) for q in quads])
        o = bpy.data.objects.new("skin", mesh)
        bpy.context.scene.collection.objects.link(o)
        relax = o.modifiers.new("relax", "SMOOTH")
        relax.factor, relax.iterations = 0.5, 3
        thin = o.modifiers.new("thin", "DECIMATE")
        thin.ratio, thin.use_symmetry, thin.symmetry_axis, thin.use_collapse_triangulate = triangles / (2 * len(quads)), even, "X", True
        done = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        verts, faces = [v.co.copy() for v in done.vertices], [tuple(p.vertices) for p in done.polygons]
        bpy.data.objects.remove(o)
        return verts, faces


def weigh(verts, faces, bones, power=4.0, rounds=3):
    """Bone weights by nearness, then evened out along the skin so joints bend without folding. `bones`: name -> (head, tail, parent)."""
    out = []
    for v in verts:
        near = {}
        for name, (a, b, _) in bones.items():
            if (name[-2:] == "_l" and v.x < -0.012) or (name[-2:] == "_r" and v.x > 0.012):
                continue
            a, d = Vector(a), Vector(b) - Vector(a)
            t = max(0, min(1, (v - a).dot(d) / max(1e-9, d.dot(d))))
            near[name] = (v - a - d * t).length
        best = min(near.values())
        out.append({n: 1 / (d + 0.004) ** power for n, d in near.items() if d < best * 1.8 + 0.012})
    out = [{n: w / sum(d.values()) for n, w in d.items()} for d in out]
    ring = [set() for _ in verts]
    for f in faces:
        for i in f:
            ring[i].update(f)
    for _ in range(rounds):
        fresh = []
        for i, near in enumerate(ring):
            mix = {}
            for j in near:
                for n, w in out[j].items():
                    mix[n] = mix.get(n, 0) + w / len(near)
            fresh.append(mix)
        out = fresh
    return out


def eye(at, r, out, segs=8, rings=5):
    """Ball whose outer half shows."""
    out = Vector(out).normalized()
    turn = Vector((0, 0, 1)).rotation_difference(out).to_matrix()
    verts, faces = [Vector(at) + turn @ Vector((0, 0, r))], []
    for i in range(1, rings):
        a = math.pi * 0.62 * i / (rings - 1)
        verts += [Vector(at) + turn @ Vector((r * math.sin(a) * math.cos(b), r * math.sin(a) * math.sin(b), r * math.cos(a))) for b in (math.tau * k / segs for k in range(segs))]
    for k in range(segs):
        faces.append((0, 1 + k, 1 + (k + 1) % segs))
        for i in range(rings - 2):
            a, b = 1 + i * segs, 1 + (i + 1) * segs
            faces.append((a + k, b + k, b + (k + 1) % segs, a + (k + 1) % segs))
    return verts, faces


class Body:
    """Pieces of one mesh: vertices, faces, weights, colours and picture positions."""

    def __init__(self):
        self.verts, self.faces, self.weights, self.colours, self.uvs = [], [], [], [], []
        self.fur = {}  # vertices of hair -> the place on the skin they grow from and its normal, whose light they take; see fur.py

    def add(self, verts, faces, weights, colour, uv):
        n = len(self.verts)
        self.verts += [Vector(v) for v in verts]
        self.faces += [tuple(i + n for i in f) for f in faces]
        self.weights += weights if isinstance(weights, list) else [{weights: 1.0}] * len(verts)
        self.colours += [colour(Vector(v)) if callable(colour) else colour for v in verts]
        self.uvs += [uv(Vector(v)) if callable(uv) else uv for v in verts]
        return self


def cell_uv(name, u, v):
    left, top, w, h = CELLS[name]
    return ((left + 2 + u * (w - 4)) / W, 1 - (top + 2 + (1 - v) * (h - 4)) / H)


PLAIN = (0.999, 0.001)  # a corner of the picture without marks


def rig(group, name, bones):
    data = bpy.data.armatures.new(name)
    o = bpy.data.objects.new(name, data)
    group.objects.link(o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (a, b, parent) in bones.items():
        e = data.edit_bones.new(n)
        e.head, e.tail = a, b
        if parent:
            e.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return o


def build(group, name, body, armature=None, limit=6000, shade=0.7, reach=0.25, sharp=180):
    """One mesh with baked shading from its own shape."""
    import bmesh
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(body.verts, [], body.faces)
    mesh.validate()  # thinning can leave the same triangle twice
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    if sharp < 180:
        mesh.set_sharp_from_angle(angle=math.radians(sharp))
    part = smooth.Part(body.verts, [f for f in body.faces if f[0] not in body.fur])
    roots = [body.fur.get(v.index, (v.co, v.normal)) for v in mesh.vertices]
    light = smooth.shaded([p for p, _ in roots], [n for _, n in roots], smooth.surface([part]), reach, shade) if shade else [1] * len(mesh.vertices)
    if body.fur:
        mesh.normals_split_custom_set_from_vertices([n for _, n in roots])
    colour = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, (c, k) in enumerate(zip(body.colours, light)):
        colour.data[i].color = (*(c * k), 1)
    mesh.color_attributes.active_color = colour
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        uv.data[loop.index].uv = body.uvs[loop.vertex_index]
    mesh.materials.append(material("Wildlife", 0.8))
    assert not mesh.validate(), f"{name} has broken geometry"
    o = bpy.data.objects.new(name, mesh)
    group.objects.link(o)
    if armature:
        o.parent = armature
        o.modifiers.new("Armature", "ARMATURE").object = armature
        groups = {b.name: o.vertex_groups.new(name=b.name) for b in armature.data.bones}
        for i, d in enumerate(body.weights):
            top = sorted(d.items(), key=lambda x: -x[1])[:4]
            total = sum(w for _, w in top)
            for b, w in top:
                if w / total > 0.01:
                    groups[b].add([i], w / total, "REPLACE")
    n = smooth.triangles(o)
    print(f"{name}: {n} triangles, {len(mesh.vertices)} vertices")
    assert n <= limit, f"{name} has {n} triangles, over {limit}"
    return o


def noise(w, h, cell_w, cell_h, seed):
    """Soft random blotches from 0 to 1, repeating nowhere."""
    rnd = np.random.default_rng(seed)
    gw, gh = int(w / cell_w) + 3, int(h / cell_h) + 3
    g = rnd.random((gh, gw))
    y, x = np.meshgrid(np.arange(h) / cell_h, np.arange(w) / cell_w, indexing="ij")
    i, j = y.astype(int), x.astype(int)
    fy, fx = y - i, x - j
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    return (g[i, j] * (1 - fx) + g[i, j + 1] * fx) * (1 - fy) + (g[i + 1, j] * (1 - fx) + g[i + 1, j + 1] * fx) * fy
