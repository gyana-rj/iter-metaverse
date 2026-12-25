"""Draws the leaf sheet of The Woods: every needle and leaf is modelled here, then photographed from straight above.

Writes apps/web/public/textures/woods-leaves.webp. Run it before the models if a drawing changes.
"""
import math
import os
import random
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector, noise

sys.path[:0] = [p for p in (os.path.dirname(os.path.abspath(__file__)),) if p not in sys.path]
import kit  # noqa: E402
from smooth import linear  # noqa: E402

RND = random.Random(5)
verts, faces, colours = [], [], []


def poly(points, colour, z):
    n = len(verts)
    verts.extend((x, y, z) for x, y in points)
    faces.append(tuple(range(n, n + len(points))))
    colours.extend([colour] * len(points))


def way(a):
    return Vector((math.cos(a), math.sin(a)))


def needle(p, a, length, width, colour, z):
    d, s = way(a), way(a + math.pi / 2) * width / 2
    q = p + d * length
    poly([p - s, p + s, q + s * 0.25, q - s * 0.25], colour, z)


def twig(path, r0, r1, colour, z):
    for i in range(len(path) - 1):
        a, b = path[i], path[i + 1]
        s = Vector((-(b - a).y, (b - a).x)).normalized()
        ra, rb = (r0 + (r1 - r0) * k / (len(path) - 1) for k in (i, i + 1))
        poly([a - s * ra, a + s * ra, b + s * rb, b - s * rb], colour * RND.uniform(0.85, 1.1), z)


def leaf(p, a, length, width, colour, z):
    """Pointed oval in two halves, one catching more light."""
    d, s, tip = way(a), way(a + math.pi / 2), p + way(a) * length
    for side, shade in ((1, 1.08), (-1, 0.82)):
        rim = [p + d * length * t + s * side * width / 2 * w for t, w in ((0.18, 0.62), (0.45, 1.0), (0.75, 0.62))]
        poly([p, *rim, tip] if side > 0 else [p, tip, *rim[::-1]], colour * shade, z)


def frame(name):
    """Origin at the foot in the middle of the cell, and its size."""
    left, top, w, h = kit.CELLS[name]
    return Vector((left + w / 2, kit.SHEET - top - h)), w, h


def pick(*hexes):
    return linear(RND.choice(hexes)) * RND.uniform(0.75, 1.2)


def spruce():
    o, w, h = frame("spruce")
    bark = linear("#4d3b2b")
    rib = [o + Vector((math.sin(t * 3) * 6, 10 + t * (h - 40))) for t in (0, 0.25, 0.5, 0.75, 1)]
    at = lambda t: rib[min(3, int(t * 4))].lerp(rib[min(3, int(t * 4)) + 1], t * 4 - min(3, int(t * 4)))
    twig(rib, 5, 2, bark, 3)
    for i in range(34):
        t, s = 0.04 + 0.93 * i / 33, 1 if i % 2 else -1
        length = (w * 0.47) * math.sin(math.pi * min(1, 0.3 + t * 0.7)) ** 0.8 * (1.08 - 0.5 * t) * RND.uniform(0.75, 1.0)
        a = math.pi / 2 - s * RND.uniform(0.75, 1.0)
        p, steps = at(t), 7
        path = [p + way(a + s * 0.25 * (k / steps)) * length * k / steps for k in range(steps + 1)]
        twig(path, 2.4, 1, bark, 3.5)
        for k in range(int(length / 2.1)):
            f = k / (length / 2.1)
            q = path[min(steps - 1, int(f * steps))].lerp(path[min(steps - 1, int(f * steps)) + 1], f * steps % 1)
            for m in (-1, 1):
                needle(q, a + s * 0.25 * f + m * RND.uniform(0.35, 0.95), RND.uniform(13, 21), 2.9, pick("#3d5136", "#4a5f3c", "#33462f", "#5a6d45") * (0.75 + 0.4 * f), 4 + RND.random() * 6)
    for k in range(60):
        needle(at(1), math.pi / 2 + RND.uniform(-1.2, 1.2), RND.uniform(14, 24), 2.9, pick("#5b7c4d", "#4a6c42"), 9)


def pine():
    o, w, h = frame("pine")
    mid, bark = o + Vector((0, h / 2)), linear("#54402e")
    for i in range(15):
        a, far = i * 2.39996, 0 if i == 0 else math.sqrt(i / 15) * w * 0.33
        tip = mid + way(a) * far
        start = mid - Vector((0, h * 0.3)) + way(a) * 10
        if i % 2 == 0:
            twig([start, start.lerp(tip, 0.5) + way(a + 1) * 8, tip], 3, 1.3, bark, 1)
        lean = math.atan2((tip - start).y, (tip - start).x)
        for k in range(120):
            b = lean + RND.gauss(0, 0.95)
            needle(tip - way(lean) * RND.uniform(0, 26), b, RND.uniform(44, 74), 2.1, pick("#40603a", "#547543", "#355335", "#66834e"), 2 + RND.random() * 8)


def spray(name, leaves, size, tones, twigs, reach=0.46):
    o, w, h = frame(name)
    mid, bark = o + Vector((0, h / 2)), linear("#4a3a2c")
    ends = []
    for i in range(twigs):
        a = i * 2.39996 + 0.4
        path = [mid + way(a + RND.uniform(-0.3, 0.3)) * w * reach * 0.92 * f + Vector((RND.uniform(-5, 5), RND.uniform(-5, 5))) for f in (0, 0.35, 0.7, 1)]
        twig(path, 2.6, 0.9, bark, 1)
        ends += path[1:]
    for i in range(leaves):
        p = RND.choice(ends) + way(RND.random() * math.tau) * RND.uniform(0, w * 0.085)
        a, l = RND.random() * math.tau, size * RND.uniform(0.7, 1.15)
        q = p + way(a) * l
        off = (q - mid).length / (w * 0.485)
        if off > 1:
            p, q = mid + (p - mid) / off, mid
        leaf(p, a, l * (1 if off <= 1 else 0.6), l * 0.56, pick(*tones), 2 + RND.random() * 8)


def fern():
    o, w, h = frame("fern")
    rib = linear("#6f7440")
    twig([o + Vector((0, 4)), o + Vector((0, h - 14))], 3, 1, rib, 9)
    for i in range(19):
        t = 0.1 + 0.88 * i / 18
        long = (w * 0.47) * math.sin(math.pi * min(1, 0.24 + t * 0.76)) ** 0.8
        for s in (-1, 1):
            a = math.pi / 2 - s * (1.25 - 0.35 * t)
            p = o + Vector((0, 4 + t * (h - 22)))
            twig([p, p + way(a) * long], 1.4, 0.6, rib, 5)
            for k in range(int(long / 6.5)):
                f = (k + 0.5) / (long / 6.5)
                for m in (-1, 1):
                    leaf(p + way(a) * long * f, a + m * 1.1, 12.0 * (1.05 - 0.75 * f), 4.6, pick("#5b7440", "#6c8748", "#4a6338"), 4 + RND.random() * 3)


def grass():
    o, w, h = frame("grass")
    for i in range(120):
        x, lean, tall = RND.gauss(0, w * 0.13), RND.gauss(0, 0.32), h * RND.uniform(0.4, 0.94)
        p, c = o + Vector((max(-w * 0.3, min(w * 0.3, x)), 3)), pick("#8a8f45", "#a39c4e", "#6d7f3c", "#b3a65c", "#7b8a40")
        prev, width = p, RND.uniform(3, 5)
        for k in range(1, 6):
            t = k / 5
            q = p + Vector((math.sin(lean * (0.4 + t)) * tall * t, tall * t * math.cos(lean)))
            q.x = max(o.x - w / 2 + 5, min(o.x + w / 2 - 5, q.x))
            s = Vector((width / 2, 0))
            poly([prev - s * (1.1 - t), prev + s * (1.1 - t), q + s * (1 - t), q - s * (1 - t)], c * (0.6 + 0.55 * t), 2 + i * 0.05)
            prev = q


def twigs():
    o, w, h = frame("twigs")
    def grow(p, a, length, r, deep):
        q = p + way(a) * length
        q.x = max(o.x - w / 2 + 5, min(o.x + w / 2 - 5, q.x))
        twig([p, p.lerp(q, 0.5) + way(a + 1.5) * RND.uniform(-3, 3), q], r, r * 0.6, linear("#5c5146"), 2 + deep)
        if deep:
            for _ in range(3):
                grow(p.lerp(q, RND.uniform(0.45, 1)), a + RND.uniform(-0.8, 0.8), length * RND.uniform(0.5, 0.75), r * 0.6, deep - 1)
    grow(o + Vector((0, 2)), math.pi / 2, h * 0.42, 3.4, 4)


def field(name, tone, steps=128):
    """A cell filled edge to edge, coloured by a function of x and y from 0 to 1."""
    left, top, w, h = kit.CELLS[name]
    for i in range(steps):
        for j in range(steps):
            x, y = left + w * i / steps, kit.SHEET - top - h + h * j / steps
            poly([(x, y), (x + w / steps, y), (x + w / steps, y + h / steps), (x, y + h / steps)], tone((i + 0.5) / steps, (j + 0.5) / steps), 0)


def planks(x, y):
    n = int(x * 6)
    edge = min(x * 6 % 1, 1 - x * 6 % 1)
    grain = noise.noise(Vector((x * 46, y * 2.2, n * 7))) * 0.5 + noise.noise(Vector((x * 120, y * 5, n))) * 0.35
    stain = noise.noise(Vector((x * 5, y * 3, 3)))
    return linear("#8d8069").lerp(linear("#5d5140"), max(0, min(1, 0.45 + grain * 0.9 + stain * 0.5))) * (0.35 if edge < 0.04 else 1) * (0.85 + 0.12 * (n % 3))


def stone(x, y):
    p = Vector((x * 5, y * 5, 1))
    big, fine = noise.fractal(p, 0.8, 2.0, 5), noise.noise(p * 9)
    moss = max(0, min(1, (noise.noise(p * 0.9 + Vector((9, 2, 4))) - 0.05) * 3.2))
    return (linear("#6f706b").lerp(linear("#a3a199"), max(0, min(1, 0.45 + big * 0.55 + fine * 0.22)))).lerp(linear("#5b6a35") * (0.8 + fine * 0.4), moss * 0.75)


def bleed(px, rounds=24):
    """Spreads leaf colour into the empty pixels, or every leaf gets a dark rim at a distance."""
    rgb, a = px[..., :3].copy(), px[..., 3:4]
    known = (a > 0.5).astype(np.float32)
    rgb *= known
    for _ in range(rounds):
        total, count = np.zeros_like(rgb), np.zeros_like(known)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            total += np.roll(rgb, (dy, dx), (0, 1)) * np.roll(known, (dy, dx), (0, 1))
            count += np.roll(known, (dy, dx), (0, 1))
        fill = (known < 0.5) & (count > 0)
        rgb = np.where(fill, total / np.maximum(count, 1), rgb)
        known = np.where(fill, 1, known)
    mean = (rgb * known).sum((0, 1)) / known.sum()
    out = np.dstack([np.where(known > 0.5, rgb, mean), a])
    return out


def photograph(objects, file, width, height, scale, at, sun=None, samples=48):
    """Straight-on picture with a clear background, in its own scene so the open one is not touched. Even light from all round, plus a soft one from above."""
    scene = bpy.data.scenes.new("WOODS_PHOTO")
    try:
        for o in objects:
            scene.collection.objects.link(o)
        cam = bpy.data.objects.new("WOODS_CAM", bpy.data.cameras.new("WOODS_CAM"))
        cam.data.type, cam.data.ortho_scale, cam.data.clip_end = "ORTHO", scale, 5000
        cam.location, cam.rotation_euler = at
        scene.collection.objects.link(cam)
        world = bpy.data.worlds.new("WOODS_PHOTO")
        if not world.node_tree:
            world.use_nodes = True
        back = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
        back.inputs["Color"].default_value, back.inputs["Strength"].default_value = (1, 1, 1, 1), 1.0
        scene.camera, scene.world = cam, world
        r = scene.render
        r.engine = "CYCLES"
        scene.cycles.samples, scene.cycles.use_denoising = samples, False
        scene.cycles.transparent_max_bounces = 64
        r.film_transparent, r.resolution_x, r.resolution_y, r.resolution_percentage = True, width, height, 100
        r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
        scene.view_settings.view_transform, scene.view_settings.look = "Standard", "None"
        png = os.path.join(bpy.app.tempdir, "woods-photo.png")
        r.filepath = png
        bpy.ops.render.render(write_still=True, scene=scene.name)
        img = bpy.data.images.load(png)
        px = np.empty(width * height * 4, np.float32)
        img.pixels.foreach_get(px)
        px = bleed(px.reshape(height, width, 4))
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = png
        img.save()
        bpy.data.images.remove(img)
        cwebp = next((p for p in ("/opt/homebrew/bin/cwebp", "/usr/local/bin/cwebp") if os.path.exists(p)), "cwebp")
        subprocess.run([cwebp, "-quiet", "-exact", "-q", "80", "-alpha_q", "90", png, "-o", file], check=True)
        print("drew", os.path.basename(file), os.path.getsize(file), "bytes")
    finally:
        cam_data, w = scene.camera.data, scene.world
        bpy.data.objects.remove(scene.camera)
        bpy.data.cameras.remove(cam_data)
        bpy.data.scenes.remove(scene)
        bpy.data.worlds.remove(w)


def draw():
    for l in (verts, faces, colours):
        l.clear()
    RND.seed(5)
    spruce()
    pine()
    spray("leaf", 430, 31, ("#4c6a35", "#5f7f3d", "#3e5a30", "#738f48"), 9)
    spray("autumn", 330, 25, ("#b08a2e", "#bd9a3c", "#96551f", "#7f3f1c", "#757034"), 13)
    spray("small", 620, 15, ("#4a5f33", "#5e7340", "#3b5030", "#74834b"), 11)
    fern()
    grass()
    twigs()
    field("planks", planks)
    field("stone", stone)
    field("white", lambda x, y: Vector((1, 1, 1)), 2)
    mesh = bpy.data.meshes.new("WOODS_SHEET")
    mesh.from_pydata(verts, [], faces)
    colour = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    colour.data.foreach_set("color", [v for c in colours for v in (*[max(0, min(1, x)) for x in c], 1)])
    mat = bpy.data.materials.new("WOODS_SHEET")
    if not mat.node_tree:
        mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    tint, glow, shade, both, out = (t.nodes.new(n) for n in ("ShaderNodeVertexColor", "ShaderNodeEmission", "ShaderNodeBsdfDiffuse", "ShaderNodeMixShader", "ShaderNodeOutputMaterial"))
    tint.layer_name = "Color"
    # Half its own colour, half lit: upper leaves shade the lower ones without going black.
    both.inputs[0].default_value = 0.6
    t.links.new(tint.outputs[0], glow.inputs[0])
    t.links.new(tint.outputs[0], shade.inputs[0])
    t.links.new(glow.outputs[0], both.inputs[1])
    t.links.new(shade.outputs[0], both.inputs[2])
    t.links.new(both.outputs[0], out.inputs[0])
    mesh.materials.append(mat)
    o = bpy.data.objects.new("WOODS_SHEET", mesh)
    try:
        photograph([o], os.path.join(kit.TEXTURES, "woods-leaves.webp"), kit.SHEET, kit.SHEET, kit.SHEET, ((kit.SHEET / 2, kit.SHEET / 2, 100), (0, 0, 0)))
    finally:
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(mesh)
        bpy.data.materials.remove(mat)


if __name__ == "__main__":
    draw()
