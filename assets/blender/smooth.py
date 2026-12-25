"""Smooth shapes shared by student.py, scooter.py, bus.py and plants.py: lofts, tubes, baked shading and the export.

Blender X = game x, Z = up, Blender Y = -game z, so models face -Y. Lengths are game metres.
"""
import math
import os

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.normpath(os.path.join(HERE, "../../apps/web/public/models"))

# What the game may recolour. FIXED keeps the colour painted here; the others are shades of grey the game tints.
FIXED, CLOTH, SKIN, JEANS, CAP, PATTERN, PAINT, BROW, LIP = range(9)


def linear(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return Vector([v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c])


def tone(shade):
    """A hex colour, or a grey level for parts the game tints."""
    return linear(shade) if isinstance(shade, str) else Vector((shade,) * 3)


def ease(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def curve(keys, x):
    """Smooth line through (x, value) keys."""
    if x <= keys[0][0]:
        return keys[0][1]
    for (a, p), (b, q) in zip(keys, keys[1:]):
        if x <= b:
            return p + (q - p) * ease(a, b, x)
    return keys[-1][1]


def bump(x, y, sx, sy):
    return math.exp(-(x / sx) ** 2 - (y / sy) ** 2)


def other(bone):
    """The same bone on the other side."""
    return bone[:-1] + {"l": "r", "r": "l"}[bone[-1]] if bone[-2:] in ("_l", "_r") else bone


class Part:
    """Vertices, faces, bone weights and colours of one piece."""

    def __init__(self, verts, faces, weights="root", shade=1.0, region=FIXED):
        n = len(verts)
        self.verts, self.faces, self.region = [Vector(v) for v in verts], [tuple(f) for f in faces], region
        self.weights = [dict(w) for w in weights] if isinstance(weights, list) else [{weights: 1.0} for _ in range(n)]
        self.shades = [tone(s) for s in shade] if isinstance(shade, list) else [tone(shade) for _ in range(n)]
        assert len(self.weights) == len(self.shades) == n

    def move(self, fn):
        self.verts = [Vector(fn(v)) for v in self.verts]
        return self

    def mirrored(self):
        p = Part([(-v.x, v.y, v.z) for v in self.verts], [f[::-1] for f in self.faces], [{other(b): w for b, w in d.items()} for d in self.weights], 1.0, self.region)
        p.shades = [s.copy() for s in self.shades]
        return p

    def used(self):
        """Without the vertices no face touches."""
        keep = sorted({i for f in self.faces for i in f})
        to = {old: new for new, old in enumerate(keep)}
        self.verts, self.weights, self.shades = ([x[i] for i in keep] for x in (self.verts, self.weights, self.shades))
        self.faces = [tuple(to[i] for i in f) for f in self.faces]
        return self


def oval(centre, u, v, sides, start=0.0, power=2.0):
    """Ring of points; a power above 2 squares it off."""
    out = []
    for k in range(sides):
        a = start + math.tau * k / sides
        c, s = math.cos(a), math.sin(a)
        r = (abs(c) ** power + abs(s) ** power) ** (-1 / power)
        out.append(Vector(centre) + Vector(u) * c * r + Vector(v) * s * r)
    return out


def loft(rings, weights="root", shade=1.0, region=FIXED, caps=(True, True), closed=True, wrap=False):
    """Skin over rings of equal size. `weights` and `shade` may be lists with one entry per ring."""
    n, m = len(rings[0]), len(rings)
    verts = [p for r in rings for p in r]
    per = lambda x: [v for v in x for _ in range(n)] if isinstance(x, list) else x
    faces = []
    for i in range(m if wrap else m - 1):
        for k in range(n if closed else n - 1):
            a, b, j = i * n, ((i + 1) % m) * n, (k + 1) % n
            faces.append((a + k, a + j, b + j, b + k))
    if closed and not wrap:
        if caps[0]:
            faces.append(tuple(range(n))[::-1])
        if caps[1]:
            faces.append(tuple(range((m - 1) * n, m * n)))
    return Part(verts, faces, per(weights), per(shade), region)


def tube(path, radii, sides, up=(0, 0, 1), **kw):
    """Round bar along a path. Each radius is one number or (across, along `up`)."""
    path, rings = [Vector(p) for p in path], []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = d.cross(Vector(up)).normalized()
        r = radii[i] if isinstance(radii, list) else radii
        a, b = r if isinstance(r, tuple) else (r, r)
        rings.append(oval(p, side * a, side.cross(d) * b, sides))
    return loft(rings, **kw)


def rounded(x, y, z, r, seg=2, **kw):
    """Box over three ranges with rounded edges."""
    (x0, x1), (y0, y1), (z0, z1) = x, y, z
    r = min(r, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    rings = []
    for side in (0, 1):
        for i in range(seg + 1):
            a = math.pi / 2 * (i / seg if side == 0 else 1 - i / seg)
            grow, zz = r * math.sin(a), (z0 + r - r * math.cos(a)) if side == 0 else (z1 - r + r * math.cos(a))
            ring = []
            for cx, cy, q in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 1), (x0 + r, y0 + r, 2), (x1 - r, y0 + r, 3)):
                for k in range(seg + 1):
                    b = math.pi / 2 * (q + k / seg)
                    ring.append(Vector((cx + grow * math.cos(b), cy + grow * math.sin(b), zz)))
            rings.append(ring)
    if z1 - z0 <= 2 * r + 1e-6:
        rings.pop(seg)
    return loft(rings, **kw)


def block(x, y, z, **kw):
    """Plain box over three ranges, for parts too small to need a bevel."""
    (x0, x1), (y0, y1) = x, y
    return loft([[Vector((a, b, c)) for a, b in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))] for c in z], **kw)


def surface(parts):
    verts, faces = [], []
    for p in parts:
        faces += [tuple(i + len(verts) for i in f) for f in p.faces]
        verts += p.verts
    return BVHTree.FromPolygons(verts, faces)


# Even spread of directions over a half sphere, more of them straight up.
RAYS = [Vector((math.cos(i * 2.39996) * math.sqrt((i + 0.5) / 56), math.sin(i * 2.39996) * math.sqrt((i + 0.5) / 56), math.sqrt(1 - (i + 0.5) / 56))) for i in range(56)]


def shaded(verts, normals, tree, reach, strength):
    """How much open sky each point sees, from 1 down to 1 - strength."""
    out = []
    for p, n in zip(verts, normals):
        turn, hit = Vector((0, 0, 1)).rotation_difference(n), 0.0
        for r in RAYS:
            d = turn @ r
            far = tree.ray_cast(p + n * 0.003, d, reach)[3]
            if far is not None:
                hit += 1 - far / reach
        out.append(1 - strength * min(1.0, hit / len(RAYS) * 1.5))
    return out


def reset(name):
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.objects):
            bpy.data.objects.remove(o)
        bpy.data.collections.remove(old)
    for kind in (bpy.data.meshes, bpy.data.armatures):
        for d in [d for d in kind if not d.users]:
            kind.remove(d)
    group = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(group)
    return group


def material(name, rough):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    if not bsdf.inputs["Base Color"].is_linked:
        colour = tree.nodes.new("ShaderNodeVertexColor")
        colour.layer_name = "Color"
        tree.links.new(colour.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def mesh_object(group, name, parts, mats, around=(), sharp=62, reach=0.3, strength=0.75, slot=lambda p: 0, armature=None, bone=None):
    """One object from many parts, with baked shading. `around` are neighbours that also cast it. With a `bone` it hangs from that bone instead of bending."""
    import bmesh
    mesh = bpy.data.meshes.new(name)
    verts, faces, weights, shades, regions, slots = [], [], [], [], [], []
    for p in parts:
        faces += [tuple(i + len(verts) for i in f) for f in p.faces]
        slots += [slot(p)] * len(p.faces)
        verts += p.verts
        weights += p.weights
        shades += p.shades
        regions += [p.region] * len(p.verts)
    mesh.from_pydata(verts, [], faces)
    for m in mats:
        mesh.materials.append(m)
    for poly, s in zip(mesh.polygons, slots):
        poly.material_index = s
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(sharp))
    light = shaded([v.co for v in mesh.vertices], [v.normal for v in mesh.vertices], surface([*parts, *around]), reach, strength)
    colour = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    region = mesh.attributes.new("_region", "FLOAT", "POINT")
    for i, (s, k) in enumerate(zip(shades, light)):
        colour.data[i].color = (*(s * k), 1)
        region.data[i].value = regions[i]
    mesh.color_attributes.active_color = colour
    assert not mesh.validate(), f"{name} has broken geometry"
    o = bpy.data.objects.new(name, mesh)
    group.objects.link(o)
    if bone:
        o.parent, o.parent_type, o.parent_bone = armature, "BONE", bone
        b = armature.data.bones[bone]
        o.matrix_parent_inverse = (armature.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()
    elif armature:
        o.parent = armature
        o.modifiers.new("Armature", "ARMATURE").object = armature
        groups = {b.name: o.vertex_groups.new(name=b.name) for b in armature.data.bones}
        for i, d in enumerate(weights):
            top = sorted(d.items(), key=lambda x: -x[1])[:4]
            total = sum(w for _, w in top)
            for b, w in top:
                if w / total > 0.004:
                    groups[b].add([i], w / total, "REPLACE")
    return o


def triangles(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def export(group, file, limit, export_texcoords=False, **options):
    path = os.path.join(MODELS, file)
    bpy.ops.object.select_all(action="DESELECT")
    for o in group.objects:
        o.hide_set(False)
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_animations=False, export_cameras=False, export_lights=False,
        export_texcoords=export_texcoords, export_vertex_color="ACTIVE", export_attributes=True, export_draco_mesh_compression_enable=False, **options,
    )
    size = os.path.getsize(path)
    print("exported", file, size, "bytes")
    assert size < limit, f"{file} is {size} bytes, over {limit}"
