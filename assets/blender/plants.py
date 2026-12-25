"""Builds the campus plants from scratch: three broad trees, a palm, two shrubs and a flower bed. Saves plants.blend and exports the game's plants.glb.

Run it:  blender --background --python assets/blender/plants.py

Every plant stands on z = 0 and comes twice: up close, and as `<name>_far` for a distance. Leaves are flat cards that show
the leaf picture Foliage.tsx paints; bark, stems and petals sit on that picture's solid white strip.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import linear  # noqa: E402

BLEND = os.path.join(smooth.HERE, "plants.blend")
NAME = "PLANTS"
MAX_NEAR, MAX_FAR, MAX_BYTES = 2_500, 300, 900_000
SOLID = (0.5, 0.07)  # on the white strip; keep in step with leaves() in Foliage.tsx
LEAF_FROM = 0.2  # the leaves fill the picture from here up

UP = Vector((0, 0, 1))


class Plant:
    """Triangles with a normal, colour and picture position for every corner."""

    def __init__(self, seed):
        self.rnd = random.Random(seed)
        self.verts, self.faces, self.normals, self.colours, self.uvs = [], [], [], [], []

    def add(self, verts, faces, normals, colours, uvs=None):
        n = len(self.verts)
        self.verts += [Vector(v) for v in verts]
        self.faces += [tuple(i + n for i in f) for f in faces]
        self.normals += [Vector(v).normalized() for v in normals]
        self.colours += colours if isinstance(colours, list) else [colours] * len(verts)
        self.uvs += uvs or [SOLID] * len(verts)

    def limb(self, path, radii, sides, foot, tip):
        """Bark along a path, darker where it disappears into the leaves."""
        path = [Vector(p) for p in path]
        verts, normals, colours, faces = [], [], [], []
        for i, (p, r) in enumerate(zip(path, radii)):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            side = d.cross(Vector((0.3, 1, 0.1))).normalized()
            for k in range(sides):
                a = math.tau * k / sides
                n = side * math.cos(a) + side.cross(d) * math.sin(a)
                verts.append(p + n * r)
                normals.append(n)
                colours.append(foot.lerp(tip, i / (len(path) - 1)))
            for k in range(sides if i else 0):
                a, b, j = (i - 1) * sides, i * sides, (k + 1) % sides
                faces += [(a + k, a + j, b + j), (a + k, b + j, b + k)]
        self.add(verts, faces, normals, colours)

    def card(self, at, facing, size, normal, colour, wide=1.0):
        """One spray of leaves: a square, turned at random about the way it faces."""
        turn = UP.rotation_difference(Vector(facing).normalized()).to_matrix() @ Matrix.Rotation(self.rnd.random() * math.tau, 3, "Z")
        corners = [turn @ Vector((x * size * wide / 2, y * size / 2, 0)) + Vector(at) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.add(corners, [(0, 1, 2), (0, 2, 3)], [Vector(normal)] * 4, colour, [(0, LEAF_FROM), (1, LEAF_FROM), (1, 1), (0, 1)])

    def core(self, at, radius, colour, rings=3, sides=6):
        """Dark heart of a cluster, so the sky does not shine through it everywhere."""
        rows = [[Vector((0, 0, -1))]] + [[Vector((math.cos(math.tau * k / sides + j) * math.sin(math.pi * j / rings), math.sin(math.tau * k / sides + j) * math.sin(math.pi * j / rings), -math.cos(math.pi * j / rings))) for k in range(sides)] for j in range(1, rings)] + [[UP]]
        dirs = [d for r in rows for d in r]
        faces = [(0, 1 + (k + 1) % sides, 1 + k) for k in range(sides)]
        for j in range(rings - 2):
            a, b = 1 + j * sides, 1 + (j + 1) * sides
            for k in range(sides):
                m = (k + 1) % sides
                faces += [(a + k, a + m, b + m), (a + k, b + m, b + k)]
        last, top = 1 + (rings - 2) * sides, len(dirs) - 1
        faces += [(last + k, last + (k + 1) % sides, top) for k in range(sides)]
        r = Vector(radius)
        self.add([Vector(at) + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) for d in dirs], faces, dirs, colour)

    def cluster(self, at, radius, cards, size, low, high, crown, blossom=None):
        """Leaf cards over an oval. `crown` is the middle and height of the whole crown: it decides the light, so the crown shades as one soft shape."""
        at, r, (middle, bottom, top) = Vector(at), Vector(radius), crown
        for i in range(cards):
            up = 1 - 1.75 * (i + 0.5) / cards  # few on the underside
            a = i * 2.39996 + at.x * 3
            flat = math.sqrt(max(0, 1 - up * up))
            out = Vector((math.cos(a) * flat, math.sin(a) * flat, up))
            p = at + Vector((out.x * r.x, out.y * r.y, out.z * r.z)) * self.rnd.uniform(0.74, 0.94)
            loose = Vector([self.rnd.uniform(-0.55, 0.55) for _ in range(3)])
            normal = (p - Vector(middle)).normalized() * 0.6 + out * 0.55 + UP * 0.35
            light = max(0, min(1, (p.z - bottom) / (top - bottom)))
            shade = low.lerp(high, light * 0.72 + self.rnd.random() * 0.28) * (0.72 + 0.28 * max(0, min(1, up + 0.75)))
            if blossom is not None and up > -0.1 and self.rnd.random() < 0.42:
                shade = blossom * self.rnd.uniform(0.75, 1.1)
            self.card(p, out + loose, size * self.rnd.uniform(0.85, 1.2), normal, shade)


def tree(seed, clumps, trunk, fork, bark, low, high, cards, size, near, blossom=None):
    """`clumps` are (x, y, z, across, tall). Far away the same clumps get a few big cards each, so the outline stays."""
    p = Plant(seed)
    foot, tip = linear(bark), linear(bark) * 0.55
    fork = Vector(fork)
    p.limb([(0, 0, -0.05), (0.02, 0, 0.18), (fork.x * 0.4, fork.y * 0.4, fork.z * 0.55), fork] if near else [(0, 0, 0), fork], [trunk * 1.5, trunk * 1.05, trunk * 0.85, trunk * 0.75] if near else [trunk * 1.15, trunk * 0.75], 9 if near else 4, foot, tip.lerp(foot, 0.5))
    bottom, top = min(c[2] - c[4] for c in clumps), max(c[2] + c[4] for c in clumps)
    crown = (Vector((0, 0, bottom + (top - bottom) * 0.25)), bottom, top)
    for x, y, z, across, tall in clumps:
        end = Vector((x, y, z))
        if near:
            bend = fork.lerp(end, 0.5) + Vector((x * 0.12, y * 0.12, -0.12))
            p.limb([fork - UP * 0.08, bend, end], [trunk * 0.5, trunk * 0.3, trunk * 0.12], 5, foot * 0.85, tip)
        else:
            p.limb([fork - UP * 0.1, end], [trunk * 0.45, trunk * 0.2], 3, foot * 0.85, tip)
        p.core(end - UP * tall * 0.12, (across * 0.7, across * 0.7, tall * 0.66), low * 0.62, *((4, 7) if near else (2, 4)))
        p.cluster(end, (across, across, tall), cards if near else max(5, 78 // len(clumps)), size if near else size * 1.75, low, high, crown, blossom)
    return p


def rain_tree(near):
    """Wide umbrella over spreading limbs."""
    ring = [(math.cos(a) * r, math.sin(a) * r, z, 0.98, 0.56) for a, r, z in ((0.2, 1.62, 3.72), (1.3, 1.55, 3.5), (2.35, 1.66, 3.8), (3.45, 1.58, 3.55), (4.5, 1.64, 3.75), (5.5, 1.5, 3.52))]
    return tree(3, [*ring, (0.15, 0.1, 4.3, 1.25, 0.66), (-0.5, 0.6, 4.05, 0.95, 0.55)], 0.2, (0.1, 0.05, 1.75), "#77624d", linear("#2f4a1f"), linear("#86a548"), 88, 0.62, near)


def mango_tree(near):
    """Dense round dome with a short trunk and dark leaves."""
    clumps = [(0, 0, 4.35, 1.3, 1.05), (1.12, 0.3, 3.35, 1.12, 0.98), (-0.95, 0.75, 3.42, 1.1, 0.98), (-0.55, -1.05, 3.3, 1.12, 0.95), (0.65, -0.85, 3.65, 1.05, 0.95), (0.35, 1.15, 3.4, 1.05, 0.95)]
    return tree(8, clumps, 0.23, (-0.05, 0.05, 1.7), "#5f5144", linear("#22401d"), linear("#5f8a38"), 118, 0.6, near)


def gulmohar(near):
    """Flat tiers of feathery green, some of them in orange flower."""
    clumps = [(1.35, 0.5, 3.35, 1.12, 0.42), (-1.25, 0.9, 3.55, 1.1, 0.42), (-0.7, -1.35, 3.25, 1.12, 0.42), (0.85, -1.15, 3.85, 1.0, 0.4), (0.1, 0.4, 4.35, 1.3, 0.48), (-1.5, -0.4, 4.0, 0.85, 0.36)]
    return tree(5, clumps, 0.17, (0.12, -0.05, 1.9), "#8b7a66", linear("#3a5a24"), linear("#8fb050"), 108, 0.56, near, linear("#d9562a"))


def palm(near):
    """Ringed trunk, green crown shaft and arching fronds folded along the rib."""
    p = Plant(12)
    foot, dark = linear("#95897a"), linear("#6d6457")
    steps = 13 if near else 2
    path, radii = [], []
    for i in range(steps + 1):
        t = i / steps
        path.append((0.16 * t * t, 0.05 * math.sin(t * 3), 4.35 * t))
        radii.append(0.105 + 0.085 * (1 - t) ** 3 + (0.012 if near and i % 2 else 0))
    p.limb(path, radii, 8 if near else 4, foot, dark)
    top = Vector((0.16, 0.007, 4.3))
    p.limb([top, top + UP * 0.45, top + UP * 0.85], [0.115, 0.12, 0.05], 7 if near else 4, linear("#7f9a4a"), linear("#6c8c3c"))
    heart = top + UP * 0.72
    count, joints = (17, 7) if near else (11, 3)
    for i in range(count):
        a, tier = i * 2.39996, i / (count - 1)
        rise, length = 1.15 - 1.25 * tier, 2.15 + 0.35 * math.sin(i * 5.1)
        ahead, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        green = linear("#6f9440").lerp(linear("#36602a"), tier) * p.rnd.uniform(0.88, 1.08)
        verts, normals, colours, faces = [], [], [], []
        for j in range(joints + 1):
            t = j / joints
            rib = heart + ahead * length * (t - 0.13 * t * t) + UP * (rise * t - (1.05 + rise * 0.75) * t * t)
            w = 0.36 * math.sin(math.pi * (0.1 + 0.88 * t)) + 0.015
            for s in (-1, 0, 1):
                verts.append(rib + side * s * w - UP * abs(s) * w * 0.55)
                normals.append(UP + ahead * 0.35 * t + side * s * 0.5)
                colours.append(green * ((0.62 if s == 0 else 0.95) + 0.2 * t))
            if j:
                a0, b0 = (j - 1) * 3, j * 3
                for k in (0, 1):
                    faces += [(a0 + k, a0 + k + 1, b0 + k + 1), (a0 + k, b0 + k + 1, b0 + k)]
        if not near:
            p.add(verts, faces, normals, colours)
            continue
        # Up close the blade is cut into leaflets: a comb of slim triangles off the rib.
        for j in range(joints * 2):
            t = (j + 0.6) / (joints * 2)
            rib = heart + ahead * length * (t - 0.13 * t * t) + UP * (rise * t - (1.05 + rise * 0.75) * t * t)
            w = 0.62 * math.sin(math.pi * (0.12 + 0.8 * t)) + 0.05
            for s in (-1, 1):
                tipp = rib + side * s * w * 0.8 + ahead * w * 0.55 - UP * w * 0.42
                p.add([rib - ahead * 0.055, rib + ahead * 0.075, tipp], [(0, 1, 2)], [UP + side * s * 0.4] * 3, [green * 0.7, green * 0.8, green * 1.05])
        ribs = [heart + ahead * length * (t - 0.13 * t * t) + UP * (rise * t - (1.05 + rise * 0.75) * t * t) for t in (0, 0.33, 0.66, 1)]
        p.limb(ribs, [0.028, 0.02, 0.013, 0.004], 3, linear("#8d9a50"), green)
    return p


def shrub(near):
    """Loose, many-stemmed bush."""
    p = Plant(21)
    low, high = linear("#29461f"), linear("#7f9f45")
    clumps = [(0, 0, 0.62, 0.52, 0.42), (0.38, 0.18, 0.42, 0.4, 0.34), (-0.36, 0.2, 0.45, 0.42, 0.36), (0.05, -0.38, 0.4, 0.42, 0.34)]
    crown = (Vector((0, 0, 0.15)), 0.05, 1.05)
    for x, y, z, a, t in clumps:
        if near:
            p.limb([(x * 0.2, y * 0.2, 0), (x, y, z)], [0.028, 0.012], 4, linear("#6a5842"), linear("#3d3426"))
        p.core((x, y, z - 0.03), (a * 0.72, a * 0.72, t * 0.72), low * 0.6, *((4, 6) if near else (2, 4)))
        p.cluster((x, y, z), (a, a, t), 105 if near else 14, 0.27 if near else 0.5, low, high, crown)
    return p


def bougainvillea(near):
    """Arching canes heavy with pink bracts."""
    p = Plant(34)
    low, high, pink = linear("#2f4b22"), linear("#7d9c48"), linear("#c23c7c")
    crown = (Vector((0, 0, 0.2)), 0.1, 1.3)
    for i in range(6):
        a = i * math.tau / 6 + 0.3
        reach = 0.62 + 0.14 * math.sin(i * 2.3)
        z = 0.78 + 0.16 * math.cos(i * 1.7)
        end = Vector((math.cos(a) * reach, math.sin(a) * reach, z - 0.22))
        mid = Vector((math.cos(a) * reach * 0.45, math.sin(a) * reach * 0.45, z))
        if near:
            p.limb([(0, 0, 0), mid, end], [0.03, 0.02, 0.008], 4, linear("#6a5842"), linear("#4a3f2e"))
        for at, r, n in ((mid, 0.34, 44), (end, 0.3, 40)):
            if near or at is mid:
                p.core(at, (r * 0.62, r * 0.62, r * 0.55), low * 0.6, *((3, 6) if near else (2, 4)))
            p.cluster(at, (r, r, r * 0.82), n if near else 6, 0.25 if near else 0.5, low, high, crown, pink)
    return p


def flower_bed(near):
    """Marigolds and white periwinkle in a brick-edged oblong, 2.4 m by 0.9 m."""
    p = Plant(55)
    brick, soil = linear("#a4573f"), linear("#4e3a2a")
    w, d, h = 1.2, 0.45, 0.14

    def slab(x0, x1, y0, y1, z, colour):
        for quad, n in (([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], UP), ([(x0, y0, 0), (x1, y0, 0), (x1, y0, z), (x0, y0, z)], -Vector((0, 1, 0))), ([(x1, y1, 0), (x0, y1, 0), (x0, y1, z), (x1, y1, z)], Vector((0, 1, 0))),
                        ([(x1, y0, 0), (x1, y1, 0), (x1, y1, z), (x1, y0, z)], Vector((1, 0, 0))), ([(x0, y1, 0), (x0, y0, 0), (x0, y0, z), (x0, y1, z)], -Vector((1, 0, 0)))):
            p.add(quad, [(0, 1, 2), (0, 2, 3)], [n] * 4, colour * (1 if n == UP else 0.8))
    if near:
        for i in range(12):
            x = -w + (i + 0.5) * w / 6
            for y in (-d, d - 0.1):
                slab(x - 0.095, x + 0.095, y, y + 0.1, h * p.rnd.uniform(0.92, 1.05), brick * p.rnd.uniform(0.82, 1.15))
        for i in range(4):
            y = -d + 0.1 + (i + 0.5) * (d - 0.1) / 2
            for x in (-w, w - 0.1):
                slab(x, x + 0.1, y - 0.08, y + 0.08, h * p.rnd.uniform(0.92, 1.05), brick * p.rnd.uniform(0.82, 1.15))
        slab(-w + 0.1, w - 0.1, -d + 0.1, d - 0.1, 0.09, soil)
    else:
        slab(-w, w, -d, d, h * 0.9, brick * 0.7)
    kinds = [linear("#e8921c"), linear("#e8921c"), linear("#e2b21f"), linear("#efe9e2")]
    cols, rows = (13, 4) if near else (9, 2)
    for i in range(cols):
        for j in range(rows):
            x = -w + 0.2 + (i + 0.5) * (2 * w - 0.4) / cols + p.rnd.uniform(-0.04, 0.04)
            y = -d + 0.16 + (j + 0.5) * (2 * d - 0.32) / rows + p.rnd.uniform(-0.03, 0.03)
            tall = p.rnd.uniform(0.25, 0.36)
            green, petal = linear("#4b7430").lerp(linear("#7a9d45"), p.rnd.random()), kinds[(i // 3 + j) % 4]
            at = Vector((x, y, 0.09))
            for k in range(3 if near else 2):
                a = k * math.pi / (3 if near else 2) + i
                p.card(at + UP * tall * 0.45, Vector((math.cos(a), math.sin(a), 0.25)), 0.26 if near else 0.36, UP + Vector((math.cos(a), math.sin(a), 0)) * 0.3, green)
            if not near:
                p.card(at + UP * tall, UP, 0.3, UP, petal * 0.95)
                continue
            # A flower is a low cone of petals, light at the rim.
            head, r = at + UP * tall + Vector((p.rnd.uniform(-0.03, 0.03), p.rnd.uniform(-0.03, 0.03), 0)), p.rnd.uniform(0.055, 0.08)
            rim = [head + Vector((math.cos(math.tau * k / 6), math.sin(math.tau * k / 6), 0)) * r for k in range(6)]
            p.add([head + UP * r * 0.7, *rim], [(0, 1 + k, 1 + (k + 1) % 6) for k in range(6)], [UP, *[UP + (q - head) * 8 for q in rim]], [petal * 1.05] + [petal * 0.78] * 6)
    return p


PLANTS = {"tree_rain": rain_tree, "tree_mango": mango_tree, "tree_gulmohar": gulmohar, "palm": palm, "shrub": shrub, "bougainvillea": bougainvillea, "flower_bed": flower_bed}


def mesh_of(group, name, p, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(p.verts, [], p.faces)
    mesh.materials.append(mat)
    mesh.shade_smooth()
    colour = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(p.colours):
        colour.data[i].color = (*[max(0.0, min(1.0, v)) for v in c], 1)
    mesh.color_attributes.active_color = colour
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        uv.data[loop.index].uv = p.uvs[loop.vertex_index]
    assert not mesh.validate(), f"{name} has broken geometry"
    mesh.normals_split_custom_set_from_vertices(p.normals)
    o = bpy.data.objects.new(name, mesh)
    group.objects.link(o)
    return o


def build():
    group = smooth.reset(NAME)
    mat = smooth.material("plant", 0.85)
    for name, make in PLANTS.items():
        for near in (True, False):
            o = mesh_of(group, name if near else f"{name}_far", make(near), mat)
            n, limit = smooth.triangles(o), MAX_NEAR if near else MAX_FAR
            size = [(round(min(v.co[a] for v in o.data.vertices), 2), round(max(v.co[a] for v in o.data.vertices), 2)) for a in range(3)]
            print(f"{o.name:20} {n:5} triangles  {size}")
            assert n < limit, f"{o.name} has {n} triangles, over {limit}"
            assert -0.3 < size[2][0] < 0.1, f"{o.name} does not stand on the ground"
    return group


if __name__ == "__main__":
    plants = build()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    smooth.export(plants, "plants.glb", MAX_BYTES, export_texcoords=True)
