"""Builds the ITER Main Gate from scratch, saves main_gate.blend and exports the game's main-gate.glb.

Run it:  blender --background --python assets/blender/main_gate.py

Units are game metres and the origin is the middle of the opening at ground level.
Blender X = game x, Z = up, Blender Y = -game z, so +Y is the public road side.
The sizes match GATE in packages/shared/src/campusLayout.ts, which the colliders are made from.
"""
import math
import os
from itertools import product

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
BLEND = os.path.join(HERE, "main_gate.blend")
GLB = os.path.normpath(os.path.join(HERE, "../../apps/web/public/models/main-gate.glb"))
NAME = "MAIN_GATE"

HALF, PILLAR, DEPTH, CLEAR = 4.2, 1.6, 3.2, 6.4  # half opening, pillar width and depth, clear height
BEAM_TOP, BEAM_X, BEAM_Y = CLEAR + 1.9, 6.5, 1.85
TOWER_X, BASE, BODY = -10.7, 3.8, 17.0  # base is half of 7.6
TRANSOMS = 13  # rows of glass panes
MAX_TRIS, MAX_BYTES = 12_000, 600_000

# name: (hex colour, roughness, metallic, glow)
MATERIALS = {
    "gate_stone": ("#d8c6a2", 0.85, 0, 0),
    "gate_dark": ("#5d5953", 0.75, 0, 0),
    "gate_roof": ("#ece8dd", 0.55, 0, 0),
    "gate_glass": ("#3f7fb5", 0.12, 0.6, 0),
    "gate_trim": ("#7a3328", 0.6, 0, 0),
    "gate_light": ("#fff0d2", 0.4, 0, 1),
}
parts = {}  # material name -> (vertices, normals, faces)


def linear(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c] + [1]


# ---------------------------------------------------------------- building blocks

def add(mat, verts, normals, faces):
    v, n, f = parts.setdefault(mat, ([], [], []))
    verts = [Vector(p) for p in verts]
    # Wind each face to agree with its normals.
    turn = lambda ids: (verts[ids[1]] - verts[ids[0]]).cross(verts[ids[2]] - verts[ids[1]]).dot(sum((normals[i] for i in ids), Vector())) < 0
    faces = [face[::-1] if turn(face) else face for face in faces]
    f.extend(tuple(i + len(v) for i in face) for face in faces)
    v.extend(verts)
    n.extend(normals)


def block(mat, x, y, z, bevel=0.03, skip="", warp=None):
    """Box over the ranges x, y, z with bevelled edges. `skip` drops hidden faces: any of x X y Y z Z (small = low side).

    Every corner of a big face keeps that face's normal, so faces shade flat and the bevels shade round.
    `warp` bends the finished box, for parts that follow the leaning tower.
    """
    spans, hidden = (x, y, z), {("xyz".index(c.lower()), 1 if c.isupper() else 0) for c in skip}
    inset = [[0 if (a, s) in hidden else bevel for s in (0, 1)] for a in range(3)]
    verts, index = [], {}
    for axis, side in product(range(3), (0, 1)):
        if (axis, side) in hidden:
            continue
        b, c = (axis + 1) % 3, (axis + 2) % 3
        for sb, sc in product((0, 1), (0, 1)):
            p = [0, 0, 0]
            p[axis] = spans[axis][side]
            p[b] = spans[b][sb] + (inset[b][sb] if sb == 0 else -inset[b][sb])
            p[c] = spans[c][sc] + (inset[c][sc] if sc == 0 else -inset[c][sc])
            key = [0, 0, 0]
            key[axis], key[b], key[c] = side, sb, sc
            index[(axis, *key)] = len(verts)
            verts.append(Vector(p))
    centre = Vector([sum(s) / 2 for s in spans])
    faces, big = [], []

    def face(ids):
        a, b, c = (verts[i] for i in ids[:3])
        outward = sum((verts[i] for i in ids), Vector()) / len(ids) - centre
        faces.append(ids if (b - a).cross(c - a).dot(outward) > 0 else ids[::-1])

    for axis, side in product(range(3), (0, 1)):
        if (axis, side) in hidden:
            continue
        b, c = (axis + 1) % 3, (axis + 2) % 3
        ring = []
        for sb, sc in ((0, 0), (1, 0), (1, 1), (0, 1)):
            key = [0, 0, 0]
            key[axis], key[b], key[c] = side, sb, sc
            ring.append(index[(axis, *key)])
        face(ring)
        big.append(faces[-1])
    if bevel:
        for axis in range(3):  # edges running along `axis`
            b, c = (axis + 1) % 3, (axis + 2) % 3
            for sb, sc in product((0, 1), (0, 1)):
                if (b, sb) in hidden or (c, sc) in hidden:
                    continue
                k0, k1 = [0, 0, 0], [0, 0, 0]
                k0[axis], k1[axis] = 0, 1
                k0[b] = k1[b] = sb
                k0[c] = k1[c] = sc
                face([index[(b, *k0)], index[(b, *k1)], index[(c, *k1)], index[(c, *k0)]])
        for corner in product((0, 1), repeat=3):
            if not any((a, corner[a]) in hidden for a in range(3)):
                face([index[(a, *corner)] for a in range(3)])
    if warp:
        verts = [Vector(warp(*v)) for v in verts]
    normals = [None] * len(verts)
    for ids in big:
        n = (verts[ids[2]] - verts[ids[0]]).cross(verts[ids[3]] - verts[ids[1]]).normalized()
        for i in ids:
            normals[i] = n
    add(mat, verts, normals, faces)


def panel(mat, corners, tilt=Vector()):
    """One flat four-cornered face, counter-clockwise seen from outside."""
    c = [Vector(p) for p in corners]
    add(mat, c, [((c[2] - c[0]).cross(c[3] - c[1]).normalized() + tilt).normalized()] * 4, [(0, 1, 2, 3)])


# ---------------------------------------------------------------- arch

def build_arch():
    joint = 0.03
    for s in (-1, 1):
        def side(inner, outer):  # x range measured outwards from the opening
            return tuple(sorted((s * inner, s * outer)))
        inner, outer = HALF, HALF + PILLAR
        y = DEPTH / 2
        # Plinths and capitals only stick out away from the opening, which stays exactly 8.4 m wide.
        block("gate_stone", side(inner, outer + 0.08), (-y - 0.08, y + 0.08), (0, 0.55), 0.04, "z")
        block("gate_dark", side(inner + 0.05, outer - 0.05), (-y + 0.05, y - 0.05), (0.5, 6.2), 0, "zZ")
        for i in range(4):
            z0 = 0.55 + joint + i * 1.38
            for half in (-1, 1):
                block("gate_dark", side(inner, outer), tuple(sorted((half * joint / 2, half * y))), (z0, z0 + 1.38 - joint), 0.03)
        block("gate_stone", side(inner, outer + 0.06), (-y - 0.06, y + 0.06), (6.13, CLEAR), 0.03, "Z")
        # The beam is solid above each pillar.
        block("gate_dark", side(HALF, BEAM_X), (-BEAM_Y + 0.4, BEAM_Y - 0.4), (CLEAR, BEAM_TOP), 0, "yYZ" + ("x" if s < 0 else "X"))
        block("gate_dark", side(BEAM_X - 0.02, BEAM_X + 0.04), (-BEAM_Y + 0.35, BEAM_Y - 0.35), (CLEAR + 0.2, BEAM_TOP - 0.15), 0.03, "X" if s < 0 else "x")

    for s in (-1, 1):
        y = tuple(sorted((s * (BEAM_Y - 0.4), s * BEAM_Y)))
        block("gate_dark", (-BEAM_X, BEAM_X), y, (CLEAR, BEAM_TOP), 0.04, "Z")
        # Flat plate for the game's sign, inside a slim frame.
        face_y = lambda a, b: tuple(sorted((s * (BEAM_Y + a), s * (BEAM_Y + b))))
        back = "y" if s > 0 else "Y"
        block("gate_dark", (-6.28, 6.28), face_y(0, 0.06), (6.68, 8.08), 0.02, back)
        for z in (6.6, 8.08):
            block("gate_dark", (-6.36, 6.36), face_y(0, 0.11), (z, z + 0.08), 0.02, back)
        for x in (-6.36, 6.28):
            block("gate_dark", (x, x + 0.08), face_y(0, 0.11), (6.68, 8.08), 0, back + "zZ")

    # Soffit: a recess above the 6.4 m clear height, with ceiling panels and three light strips.
    top = CLEAR + 0.3
    lip = BEAM_Y - 0.4
    panel("gate_dark", [(-HALF, -lip, top), (-HALF, lip, top), (HALF, lip, top), (HALF, -lip, top)])
    for i in range(6):
        x0 = -HALF + 0.05 + i * (2 * HALF - 0.1) / 6
        for y0, y1 in ((-1.4, -1.08), (-0.84, -0.12), (0.12, 0.84), (1.08, 1.4)):
            block("gate_dark", (x0 + 0.02, x0 + 1.363), (y0, y1), (top - 0.07, top), 0.02, "Z")
    for y in (-0.96, 0, 0.96):
        block("gate_light", (-HALF + 0.15, HALF - 0.15), (y - 0.07, y + 0.07), (top - 0.1, top), 0, "Z")

    # Link beam. It ends just inside the blade on the tower.
    x = (-7.6, -HALF - PILLAR)
    block("gate_dark", x, (-0.7, 0.7), (5.25, 6.1), 0.04, "xX")
    block("gate_stone", x, (-0.78, 0.78), (6.1, 6.25), 0.03, "xX")


def build_roof():
    # Three stepped layers, then the vault.
    block("gate_dark", (-6.6, 6.6), (-1.95, 1.95), (BEAM_TOP, BEAM_TOP + 0.12), 0.03)
    block("gate_roof", (-6.75, 6.75), (-2.1, 2.1), (BEAM_TOP + 0.12, BEAM_TOP + 0.26), 0.04)
    block("gate_dark", (-6.62, 6.62), (-2.0, 2.0), (BEAM_TOP + 0.26, BEAM_TOP + 0.32), 0, "zZ")
    base, steps = BEAM_TOP + 0.32, 16

    def arc(grow):
        out = []
        for i in range(steps + 1):
            a = math.pi * i / steps
            ry, rz = 1.88, 1.0
            n = Vector((0, math.cos(a) / ry, math.sin(a) / rz)).normalized()
            out.append((Vector((0, math.cos(a) * ry, math.sin(a) * rz + base)) + n * grow, n))
        return out

    def sweep(mat, grow, x0, x1):
        verts, normals = [], []
        for p, n in arc(grow):
            for x in (x0, x1):
                verts.append((x, p.y, p.z))
                normals.append(n)
        add(mat, verts, normals, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(steps)])

    def ring(mat, x, inner, outer, s):
        """Flat arched band facing along x."""
        a, b, n = arc(inner), arc(outer), Vector((s, 0, 0))
        verts = [(x, p.y, p.z) for pair in zip(a, b) for p, _ in pair]
        faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(steps)]
        add(mat, verts, [n] * len(verts), faces)

    sweep("gate_roof", 0, -6.4, 6.4)
    for i in range(1, 12):  # standing seams
        x = -6.4 + i * 12.8 / 12
        sweep("gate_roof", 0.05, x - 0.035, x + 0.035)
        for s in (-1, 1):
            ring("gate_roof", x + s * 0.035, -0.01, 0.05, s)
    for s in (-1, 1):  # an arched hood at each end, around a recessed dark gable
        x0, x1 = sorted((s * 6.4, s * 6.62))
        sweep("gate_roof", 0.08, x0, x1)
        ring("gate_roof", s * 6.62, -0.14, 0.08, s)
        ring("gate_roof", s * 6.4, -0.01, 0.08, -s)
        inside = [(p, -n) for p, n in arc(-0.14)]
        verts = [(x, p.y, p.z) for p, _ in inside for x in (x0, x1)]
        add("gate_roof", verts, [n for _, n in inside for _ in (0, 1)], [(2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i) for i in range(steps)])
        gable = [(s * 6.45, p.y, p.z) for p, _ in inside]
        add("gate_dark", gable, [Vector((s, 0, 0))] * len(gable), [tuple(range(len(gable)))])


# ---------------------------------------------------------------- tower

def glass_half(z):
    return 3.3 - 1.1 * z / BODY


def blade_half(z):
    return 2.4 - 2.2 * z / BODY


def on_face(q, across=None):
    """Maps (u across, d out from the glass, z up) onto tower face q, which leans inwards."""
    turn = Matrix.Rotation(q * math.pi / 2, 3, "Z")

    def warp(u, d, z):
        x = across(u, z) if across else u
        # +Y faces outwards before turning, so u runs against x to keep the box right way round.
        return turn @ Vector((x, glass_half(z) + d, z)) + Vector((TOWER_X, 0, 0))
    return warp


def build_tower():
    block("gate_dark", (TOWER_X - BASE, TOWER_X + BASE), (-BASE, BASE), (0, 0.38), 0.04, "z")
    block("gate_stone", (TOWER_X - 3.7, TOWER_X + 3.7), (-3.7, 3.7), (0.38, 0.65), 0.04, "z")
    foot, courses = 0.65, 10
    rise = (BODY - foot) / courses
    for q in range(4):
        face = on_face(q)
        for s in (-1, 1):  # glass only where it shows: beside the blade
            edge = lambda z: [s * (blade_half(z) - 0.1), s * glass_half(z)]
            for i in range(TRANSOMS):  # one pane between transoms
                z0, z1 = (foot + (i + k) * (BODY - foot) / TRANSOMS for k in (0, 1))
                (a, b), (c, d) = edge(z0), edge(z1)
                pts = [face(a, 0, z0), face(b, 0, z0), face(d, 0, z1), face(c, 0, z1)]
                # Real panes never sit perfectly flat: tilting each one's normal slightly gives it its own reflection.
                tilt = Vector((math.sin(i * 7.3 + q * 2.1 + s), math.cos(i * 4.7 + q * 3.3 + s), math.sin(i * 2.9 + q + s * 2))) * 0.17
                panel("gate_glass", pts if s < 0 else pts[::-1], tilt)

        # Blade: two columns of stone panels over a dark core that shows in the joints.
        along = on_face(q, lambda u, z: u * blade_half(z))
        block("gate_dark", (-0.97, 0.97), (0, 0.37), (foot, BODY), 0, "yzZ", along)
        for i in range(courses):
            z = (foot + i * rise + 0.02, foot + (i + 1) * rise - (0.02 if i < courses - 1 else 0))
            wide = i < courses - 2
            for u in (((-1, -0.008), (0.008, 1)) if wide else ((-1, 1),)):
                def warp(a, d, h, u=u):
                    lo, hi = u[0] * blade_half(h), u[1] * blade_half(h)
                    return face(lo + (hi - lo) * a, d, h)
                # The bevel is measured across the panel, so scale it to about 3 cm there too.
                block("gate_stone", (0, 1), (0, 0.42), z, 0.03, "y", scaled(warp, (u[1] - u[0]) * blade_half(sum(z) / 2)))

        # Corner fin between this face and the next.
        for i in range(courses // 2):
            z = (foot + i * rise * 2 + 0.02, foot + (i + 1) * rise * 2 - (0.02 if i < courses // 2 - 1 else 0))
            block("gate_stone", (-0.3, 0.3), (-0.35, 0.25), z, 0.04, "", on_face(q, lambda u, h: glass_half(h) - 0.05 + u))
        block("gate_dark", (-0.25, 0.25), (-0.3, 0.2), (foot, BODY), 0, "zZ", on_face(q, lambda u, h: glass_half(h) - 0.05 + u))

        # Mullions stand 14 cm proud of the glass, transoms 10 cm; 11 cm wide, so they still read from 20 m.
        for s in (-1, 1):
            for u in (0.7, 1.4, 2.1):
                # The extra 0.4 m tucks each end behind the blade or the fin.
                z0 = max(foot, (2.4 - u) / 2.2 * BODY - 0.4)
                z1 = min(BODY, (3.3 - 0.36 - u) / 1.1 * BODY + 0.4)
                if z1 - z0 > 0.6:
                    block("gate_dark", (s * u - 0.055, s * u + 0.055), (0, 0.14), (z0, z1), 0.012, "yzZ", face)
            for i in range(1, TRANSOMS):
                z = foot + i * (BODY - foot) / TRANSOMS
                lo, hi = blade_half(z) - 0.05, glass_half(z) - 0.3
                if hi - lo > 0.12:
                    block("gate_dark", tuple(sorted((s * lo, s * hi))), (0, 0.1), (z - 0.05, z + 0.05), 0.012, "xXy", face)


def scaled(warp, width):
    """Lets `block` bevel a unit-wide panel evenly: shrinks the bevel across it to match its real width."""
    def out(a, d, h):
        if 0 < a < 1:
            a = 0.03 / width if a < 0.5 else 1 - 0.03 / width
        return warp(a, d, h)
    return out


def build_cap():
    def slab(mat, half, z, bevel=0.03, skip=""):
        block(mat, (TOWER_X - half, TOWER_X + half), (-half, half), z, bevel, skip)

    def flare(mat, lo, hi, z, bevel=0.03, skip="", us=(-1, 1), out=0):
        """Square frustum, or a rib on each of its faces when `us` is narrower than the face."""
        half = lambda h: lo + (hi - lo) * (h - z[0]) / (z[1] - z[0])
        if us == (-1, 1):
            block(mat, (-1, 1), (-1, 1), z, bevel, skip, lambda x, y, h: (TOWER_X + x * half(h), y * half(h), h))
            return
        for q in range(4):
            turn = Matrix.Rotation(q * math.pi / 2, 3, "Z")
            block(mat, us, (0, out), z, bevel, skip, lambda u, d, h: turn @ Vector((u * half(h), half(h) + d, h)) + Vector((TOWER_X, 0, 0)))

    slab("gate_dark", 2.3, (BODY, BODY + 0.3), 0.03, "z")
    slab("gate_light", 2.05, (BODY + 0.3, BODY + 0.55), 0, "zZ")
    slab("gate_dark", 2.3, (BODY + 0.55, BODY + 0.7), 0.03)
    flare("gate_trim", 2.1, 3.35, (BODY + 0.7, BODY + 2.5), 0, "zZ")
    for u in (-0.99, -0.6, -0.2, 0.2, 0.6, 0.99):
        flare("gate_trim", 2.1, 3.35, (BODY + 0.7, BODY + 2.5), 0.012, "yzZ", (u - 0.02, u + 0.02), 0.09)
    slab("gate_dark", 3.6, (BODY + 2.5, BODY + 2.62), 0.03)
    slab("gate_stone", 4.05, (BODY + 2.62, BODY + 2.8), 0.04)
    slab("gate_dark", 3.85, (BODY + 2.8, BODY + 2.92), 0.03, "z")
    flare("gate_stone", 3.7, 1.0, (BODY + 2.92, BODY + 3.75), 0.012, "z")
    slab("gate_stone", 0.55, (BODY + 3.75, BODY + 4.1), 0.03, "z")
    slab("gate_trim", 0.68, (BODY + 4.1, BODY + 4.2), 0.03)


# ---------------------------------------------------------------- scene

def reset():
    """Clears this script's own collection and the leftover test cubes."""
    parts.clear()
    old = bpy.data.collections.get(NAME)
    doomed = [bpy.data.objects.get(n) for n in ("Cube", "TEST")] + (list(old.objects) if old else [])
    for o in filter(None, doomed):
        bpy.data.objects.remove(o)
    if old:
        bpy.data.collections.remove(old)
    for mesh in [m for m in bpy.data.meshes if not m.users]:
        bpy.data.meshes.remove(mesh)


def finish():
    """Makes one mesh per material. Vertices are already in place, so every object transform is the identity."""
    group = bpy.data.collections.new(NAME)
    bpy.context.scene.collection.children.link(group)
    for name, (verts, normals, faces) in parts.items():
        colour, rough, metal, glow = MATERIALS[name]
        mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        mat.use_nodes = True
        node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        node.inputs["Base Color"].default_value = mat.diffuse_color = linear(colour)
        node.inputs["Roughness"].default_value = mat.roughness = rough
        node.inputs["Metallic"].default_value = mat.metallic = metal
        node.inputs["Emission Color"].default_value = linear(colour)
        node.inputs["Emission Strength"].default_value = glow
        mat.use_backface_culling = True
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        mesh.materials.append(mat)
        mesh.shade_smooth()
        mesh.normals_split_custom_set_from_vertices([tuple(n) for n in normals])
        if mesh.validate():
            raise RuntimeError(f"{name} has broken geometry")
        group.objects.link(bpy.data.objects.new(name, mesh))
    bpy.context.view_layer.update()


def check():
    objects = list(bpy.data.collections[NAME].objects)
    points = [v.co for o in objects for v in o.data.vertices]
    box = [tuple(round(f(p[a] for p in points), 3) for a in range(3)) for f in (min, max)]
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects}
    print("bounding box", *box)
    print("triangles", sum(tris.values()), tris)
    print("materials", sorted({m.name for o in objects for m in o.data.materials}))
    assert sum(tris.values()) <= MAX_TRIS
    assert {m.name for o in objects for m in o.data.materials} == set(MATERIALS) and len(objects) == len(MATERIALS)
    assert all(o.matrix_world == Matrix.Identity(4) for o in objects)
    # Bevels must agree with their flat faces, or something is inside out.
    for o in objects:
        for p in o.data.polygons:
            assert all(p.normal.dot(o.data.corner_normals[i].vector) > 0 for i in p.loop_indices), f"flipped face in {o.name}"
    for o in objects:
        for p in o.data.polygons:
            xs, ys, zs = zip(*(o.data.vertices[i].co for i in p.vertices))
            inside = min(xs) < HALF - 1e-4 and max(xs) > -HALF + 1e-4 and min(zs) < CLEAR - 1e-4
            assert not inside, f"{o.name} hangs into the opening"
    low = [p for p in points if p.z < 2 and p.x < -6.9]
    reach = max(max(abs(p.x - TOWER_X), abs(p.y)) for p in low)
    assert reach <= BASE + 1e-4, f"tower base reaches {reach}"
    print("opening clear, tower base half-width", round(reach, 3))


def export():
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.data.collections[NAME].objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
        export_cameras=False, export_lights=False, export_animations=False, export_texcoords=False,
        export_draco_mesh_compression_enable=False,
    )
    size = os.path.getsize(GLB)
    print("exported", size, "bytes")
    assert size < MAX_BYTES


def build():
    reset()
    build_arch()
    build_roof()
    build_tower()
    build_cap()
    finish()
    check()


if __name__ == "__main__":
    build()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    export()
