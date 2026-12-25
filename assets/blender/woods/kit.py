"""Shared by every model of The Woods: bark limbs, leaf cards, the picture sheets and how a model reaches the game.

Blender X = game x, Z = up, Blender Y = -game z. Lengths are metres. Each model script has PARTS = {name: maker(near)}, and
can be run alone to look at that model:  exec(open("assets/blender/woods/fern.py").read())  in Blender.

One material draws everything. A corner's picture position says which picture: x below 1.5 is the leaf sheet, x from 2 up is bark.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.dirname(HERE)) if p not in sys.path]
import smooth  # noqa: E402
from smooth import linear  # noqa: E402

UP = Vector((0, 0, 1))
SHEET = 1024
TEXTURES = os.path.normpath(os.path.join(HERE, "../../../apps/web/public/textures"))
# Where each picture sits on the leaf sheet: left, top, width, height in pixels. Drawn by sheet.py.
CELLS = {
    "pine": (0, 0, 384, 384), "spruce": (384, 0, 384, 384), "leaf": (0, 384, 384, 384), "autumn": (384, 384, 384, 384),
    "fern": (768, 0, 256, 512), "grass": (768, 512, 256, 256), "small": (0, 768, 256, 256), "planks": (256, 768, 256, 256),
    "stone": (512, 768, 256, 256), "white": (768, 768, 128, 128), "twigs": (896, 768, 128, 256),
}
MAX_NEAR, MAX_FAR = 2_500, 300


def cell(name, x, y, inset=6):
    """Picture position for x, y from 0 to 1 inside a cell."""
    left, top, w, h = CELLS[name]
    return ((left + inset + x * (w - 2 * inset)) / SHEET, 1 - (top + inset + (1 - y) * (h - 2 * inset)) / SHEET)


SOLID = cell("white", 0.5, 0.5)


class Model:
    """Triangles with a normal, colour and picture position for every corner."""

    def __init__(self, seed=1):
        self.rnd = random.Random(seed)
        self.verts, self.faces, self.normals, self.colours, self.uvs = [], [], [], [], []

    def add(self, verts, faces, normals, colours, uvs=None):
        n = len(self.verts)
        self.verts += [Vector(v) for v in verts]
        self.faces += [tuple(i + n for i in f) for f in faces]
        self.normals += [Vector(v).normalized() for v in normals]
        self.colours += colours if isinstance(colours, list) else [colours] * len(verts)
        self.uvs += uvs or [SOLID] * len(verts)

    def limb(self, path, radii, sides, foot, tip=None, rough=0.0, lobes=0, cap=False):
        """Bark along a path. `rough` dents it; `lobes` spreads the foot into root buttresses."""
        path, tip = [Vector(p) for p in path], tip if tip is not None else foot
        verts, normals, colours, uvs, faces = [], [], [], [], []
        around = max(1, round(math.tau * max(radii) / 1.1))
        along = 0.0
        ref = Vector((0.31, 1, 0.13))
        for i, (p, r) in enumerate(zip(path, radii)):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            along += (p - path[i - 1]).length if i else 0
            side = d.cross(ref if abs(d.dot(ref.normalized())) < 0.95 else UP).normalized()
            other = d.cross(side)
            low = max(0.0, 1 - i / 3) if lobes else 0
            for k in range(sides + 1):  # the seam is there twice, once for each end of the bark picture
                a = math.tau * (k % sides) / sides
                n = side * math.cos(a) + other * math.sin(a)
                swell = 1 + rough * noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, along * 0.9 + r * 9))) + low * 0.42 * max(0, math.cos(a * lobes + r * 3)) ** 2
                verts.append(p + n * r * swell)
                normals.append(n + d * 0.25 * low)
                colours.append(foot.lerp(tip, i / (len(path) - 1)))
                uvs.append((2 + around * k / sides, along * around / (math.tau * max(radii))))
        ring = sides + 1
        for i in range(1, len(path)):
            for k in range(sides):
                a, b = (i - 1) * ring + k, i * ring + k
                faces += [(a, a + 1, b + 1), (a, b + 1, b)]
        self.add(verts, faces, normals, colours, uvs)
        if cap:
            for end, way in ((0, -1), (len(path) - 1, 1)):
                d = (path[min(end + 1, len(path) - 1)] - path[max(end - 1, 0)]).normalized() * way
                rim = verts[end * ring:end * ring + sides]
                self.add([path[end] + d * radii[end] * 0.12, *rim], [(0, 1 + k, 1 + (k + 1) % sides) if way > 0 else (0, 1 + (k + 1) % sides, 1 + k) for k in range(sides)], [d] * (sides + 1), linear("#8a7150") * 0.8)

    def card(self, at, facing, size, normal, colour, name, wide=1.0, turn=None):
        """One spray of leaves: a flat picture facing a way, turned at random unless told."""
        spin = self.rnd.random() * math.tau if turn is None else turn
        m = UP.rotation_difference(Vector(facing).normalized()).to_matrix() @ Matrix.Rotation(spin, 3, "Z")
        self.add([m @ Vector((x * size * wide / 2, y * size / 2, 0)) + Vector(at) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                 [(0, 1, 2), (0, 2, 3)], [normal] * 4, colour, [cell(name, x, y) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))])

    def upright(self, at, yaw, w, h, normal, colour, name):
        """A standing picture with its foot at `at`."""
        s, at = Vector((math.cos(yaw), math.sin(yaw), 0)) * w / 2, Vector(at)
        low = colour * 0.55
        self.add([at - s, at + s, at + s + UP * h, at - s + UP * h], [(0, 1, 2), (0, 2, 3)], [normal] * 4, [low, low, colour, colour], [cell(name, x, y) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))])

    def frond(self, path, widths, side, name, inner, outer, normal=None, fold=0.25):
        """A picture bent along a path, foot of the picture first, folded a little along its rib."""
        path = [Vector(p) for p in path]
        side = Vector(side).normalized()
        verts, normals, colours, uvs, faces = [], [], [], [], []
        for i, (p, w) in enumerate(zip(path, widths)):
            t = i / (len(path) - 1)
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            n = side.cross(d)
            n = n if n.z >= 0 else -n
            for s in (-1, 0, 1):
                verts.append(p + side * s * w / 2 - n * abs(s) * w / 2 * fold)
                normals.append((normal or n) + side * s * 0.35)
                colours.append(inner.lerp(outer, t))
                uvs.append(cell(name, 0.5 + s * 0.5, t))
            if i:
                a, b = (i - 1) * 3, i * 3
                for k in (0, 1):
                    faces += [(a + k, a + k + 1, b + k + 1), (a + k, b + k + 1, b + k)]
        self.add(verts, faces, normals, colours, uvs)

    def cluster(self, at, radius, cards, size, low, high, crown, name):
        """Leaf cards over an oval. `crown` is the middle, bottom and top of the whole crown, so it shades as one soft shape."""
        at, r, (middle, bottom, top) = Vector(at), Vector(radius), crown
        for i in range(cards):
            up = 1 - 1.7 * (i + 0.5) / cards
            a = i * 2.39996 + at.x * 3
            flat = math.sqrt(max(0, 1 - up * up))
            out = Vector((math.cos(a) * flat, math.sin(a) * flat, up))
            p = at + Vector((out.x * r.x, out.y * r.y, out.z * r.z)) * self.rnd.uniform(0.6, 1.08)
            loose = Vector([self.rnd.uniform(-0.55, 0.55) for _ in range(3)])
            light = max(0, min(1, (p.z - bottom) / (top - bottom)))
            shade = low.lerp(high, light * 0.7 + self.rnd.random() * 0.3) * (0.66 + 0.34 * max(0, min(1, up + 0.75)))
            # Every third card stands on its edge, so the outline is ragged and not a ball.
            facing = out if i % 3 else out.cross(UP + out * 0.1)
            self.card(p, facing + loose, size * self.rnd.uniform(0.85, 1.2), (p - Vector(middle)).normalized() * 0.6 + out * 0.55 + UP * 0.35, shade, name)

    def core(self, at, radius, colour, sides=6, rings=3):
        """Dark heart of a clump, so the sky does not shine through it everywhere."""
        rows = [[-UP]] + [[Vector((math.cos(math.tau * k / sides + j) * math.sin(math.pi * j / rings), math.sin(math.tau * k / sides + j) * math.sin(math.pi * j / rings), -math.cos(math.pi * j / rings))) for k in range(sides)] for j in range(1, rings)] + [[UP]]
        dirs = [d for r in rows for d in r]
        faces = [(0, 1 + (k + 1) % sides, 1 + k) for k in range(sides)]
        for j in range(rings - 2):
            a, b = 1 + j * sides, 1 + (j + 1) * sides
            for k in range(sides):
                m = (k + 1) % sides
                faces += [(a + k, a + m, b + m), (a + k, b + m, b + k)]
        last, top = 1 + (rings - 2) * sides, len(dirs) - 1
        faces += [(last + k, last + (k + 1) % sides, top) for k in range(sides)]
        self.add([Vector(at) + Vector([d[i] * radius[i] for i in range(3)]) for d in dirs], faces, dirs, colour)

    def beam(self, a, b, w, h, colour, name="planks", roll=0.0, strip=None):
        """A sawn piece of wood from a to b: `w` across, `h` deep. Each piece shows its own strip of the plank picture."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        side = d.cross(UP if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized()
        up = side.cross(d)
        m = Matrix.Rotation(roll, 3, d)
        side, up = m @ side * w / 2, m @ up * h / 2
        x = self.rnd.random() * 0.72 if strip is None else strip
        long = min(1.0, (b - a).length / 2.4)
        for s, t, n in ((side, up, up), (side, -up, -up), (up, -side, -side), (up, side, side)):
            q = [a - s + t, a + s + t, b + s + t, b - s + t]
            if (q[1] - q[0]).cross(q[2] - q[0]).dot(n) < 0:
                q = [q[1], q[0], q[3], q[2]]
            self.add(q, [(0, 1, 2), (0, 2, 3)], [n] * 4, colour * self.rnd.uniform(0.82, 1.08), [cell(name, x + dx, y * long) if name != "white" else SOLID for dx, y in ((0, 0), (0.22, 0), (0.22, 1), (0, 1))])
        for p, n in ((a, -d), (b, d)):
            q = [p - side - up, p + side - up, p + side + up, p - side + up]
            if (q[1] - q[0]).cross(q[2] - q[0]).dot(n) < 0:
                q.reverse()
            self.add(q, [(0, 1, 2), (0, 2, 3)], [n] * 4, colour * 0.75, [cell(name, x + dx, y) if name != "white" else SOLID for dx, y in ((0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1))])

    def lathe(self, rings, sides, colour, at=(0, 0, 0)):
        """Round piece from (radius, height) pairs."""
        verts, normals, faces, at = [], [], [], Vector(at)
        for i, (r, z) in enumerate(rings):
            (r0, z0), (r1, z1) = rings[max(0, i - 1)], rings[min(len(rings) - 1, i + 1)]
            for k in range(sides):
                a = math.tau * k / sides
                verts.append(at + Vector((math.cos(a) * r, math.sin(a) * r, z)))
                normals.append(Vector((math.cos(a) * (z1 - z0), math.sin(a) * (z1 - z0), r0 - r1)) if (z1 - z0, r0 - r1) != (0, 0) else UP)
                if i:
                    b, c, m = (i - 1) * sides, i * sides, (k + 1) % sides
                    faces += [(b + k, b + m, c + m), (b + k, c + m, c + k)]
        self.add(verts, faces, normals, colour)


def crooked(rnd, start, way, length, steps, wander, rise=0.0):
    """A path that wanders like a branch; `rise` bends it up, or down when negative."""
    p, d = Vector(start), Vector(way).normalized()
    out = [p.copy()]
    for _ in range(steps):
        d = (d + Vector([rnd.uniform(-wander, wander) for _ in range(3)]) + UP * rise).normalized()
        p = p + d * length / steps
        out.append(p.copy())
    return out


def taper(a, b, n, power=1.0):
    return [a + (b - a) * (i / (n - 1)) ** power for i in range(n)]


def picture(name, colour=True):
    path = os.path.join(TEXTURES, name)
    if not os.path.exists(path):
        return None
    img = bpy.data.images.load(path, check_existing=True)
    img.reload()
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return img


def material(flat=False):
    """What the game's shader does, for looking at models here. `flat` shows plain colour, for the far pictures: the game lights those itself."""
    mat = bpy.data.materials.get("woods") or bpy.data.materials.new("woods")
    if not mat.node_tree:
        mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    new, link = t.nodes.new, t.links.new
    out, shade, clear, show = new("ShaderNodeOutputMaterial"), new("ShaderNodeEmission" if flat else "ShaderNodeBsdfDiffuse"), new("ShaderNodeBsdfTransparent"), new("ShaderNodeMixShader")
    tint, uv, split, is_bark = new("ShaderNodeVertexColor"), new("ShaderNodeUVMap"), new("ShaderNodeSeparateXYZ"), new("ShaderNodeMath")
    tint.layer_name = "Color"
    is_bark.operation, is_bark.inputs[1].default_value = "GREATER_THAN", 1.5
    link(uv.outputs[0], split.inputs[0])
    link(split.outputs["X"], is_bark.inputs[0])
    leaf, bark, mix, times, solid = new("ShaderNodeTexImage"), new("ShaderNodeTexImage"), new("ShaderNodeMix"), new("ShaderNodeMix"), new("ShaderNodeMath")
    leaf.image, bark.image = picture("woods-leaves.webp"), picture("bark.webp")
    for m in (mix, times):
        m.data_type = "RGBA"
    colour_in = lambda m: [s for s in m.inputs if s.type == "RGBA"]
    factor = lambda m: next(s for s in m.inputs if s.type == "VALUE")
    colour_out = lambda m: next(s for s in m.outputs if s.type == "RGBA")
    times.blend_type = "MULTIPLY"
    times.clamp_result = False
    factor(times).default_value = 1
    link(is_bark.outputs[0], factor(mix))
    link(leaf.outputs["Color"], colour_in(mix)[0])
    link(bark.outputs["Color"], colour_in(mix)[1])
    link(colour_out(mix), colour_in(times)[0])
    link(tint.outputs["Color"], colour_in(times)[1])
    link(colour_out(times), shade.inputs["Color"])
    solid.operation = "MAXIMUM"
    link(leaf.outputs["Alpha"], solid.inputs[0])
    link(is_bark.outputs[0], solid.inputs[1])
    link(solid.outputs[0], show.inputs[0])
    link(clear.outputs[0], show.inputs[1])
    link(shade.outputs[0], show.inputs[2])
    link(show.outputs[0], out.inputs["Surface"])
    return mat


def place(group, name, m, limit, mat=None, floor=(-1.0, 0.15)):
    """Turns a Model into an object, and stops if it breaks a limit."""
    # Every face looks the way its shading says, or the side towards the light would be drawn as the dark back.
    away = lambda f: (m.verts[f[1]] - m.verts[f[0]]).cross(m.verts[f[2]] - m.verts[f[0]]).dot(m.normals[f[0]] + m.normals[f[1]] + m.normals[f[2]]) < 0
    m.faces = [f[::-1] if away(f) else f for f in m.faces]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(m.verts, [], m.faces)
    mesh.materials.append(mat or material())
    mesh.shade_smooth()
    colour = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    colour.data.foreach_set("color", [v for c in m.colours for v in (*[max(0.0, min(1.0, x)) for x in c], 1)])
    mesh.color_attributes.active_color = colour
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        uv.data[loop.index].uv = m.uvs[loop.vertex_index]
    assert not mesh.validate(), f"{name} has broken geometry"
    mesh.normals_split_custom_set_from_vertices(m.normals)
    o = bpy.data.objects.new(name, mesh)
    group.objects.link(o)
    n, size = smooth.triangles(o), [(round(min(v[a] for v in m.verts), 2), round(max(v[a] for v in m.verts), 2)) for a in range(3)]
    print(f"{name:18} {n:5} triangles  {size}")
    assert n < limit, f"{name} has {n} triangles, over {limit}"
    assert floor[0] < size[2][0] < floor[1], f"{name} does not stand on the ground: {size[2][0]}"
    return o


def show(parts, name="WOODS"):
    """Builds one script's models side by side, near and far, for a look."""
    group = smooth.reset(name)
    mat, x = material(), 0.0
    for part, make in parts.items():
        for near in (True, False):
            m = make(near)
            if m is None:
                continue
            o = place(group, part if near else f"{part}_far", m, MAX_NEAR if near else MAX_FAR, mat)
            half = max(abs(v.x) for v in m.verts)
            x += half + 0.5
            o.location.x = x
            x += half
    return group
