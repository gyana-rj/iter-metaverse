"""Bakes the light of the sky, and light bounced off the ground and walls, into one picture per place. Started by scripts/bake-light.mjs.

Colour: sky light with its bounces, divided by what the same surface gets in the open, so 1 changes nothing.
Alpha, from a half up (browsers may lose colour under a clear pixel): sunlight that arrives after bouncing. Direct sun is left out: the game's moving shadow does that.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

JOB = json.load(open(sys.argv[sys.argv.index("--") + 1]))
SIZE, SAMPLES, LEAF_GAPS = JOB["size"], int(os.environ.get("SAMPLES", 256)), 0.45  # a crown of leaves lets about this much through
C = bpy.context
Y_UP = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # game to Blender


def matte(name, colour, clear=0.0, by_corner=False):
    m = bpy.data.materials.new(name)
    t = m.node_tree
    t.nodes.clear()
    out, shade = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeBsdfDiffuse")
    shade.inputs["Color"].default_value = (*colour, 1)
    if by_corner:
        tint = t.nodes.new("ShaderNodeVertexColor")
        tint.layer_name = "Color"
        t.links.new(tint.outputs["Color"], shade.inputs["Color"])
    end = shade
    if clear:
        gaps, end = t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeMixShader")
        end.inputs[0].default_value = clear
        t.links.new(shade.outputs[0], end.inputs[1])
        t.links.new(gaps.outputs[0], end.inputs[2])
    t.links.new(end.outputs[0], out.inputs["Surface"])
    return m


def solid(name, flat, mat):
    points = [Y_UP @ Vector(flat[i:i + 3]) for i in range(0, len(flat), 3)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], [(i, i + 1, i + 2) for i in range(0, len(points), 3)])
    mesh.materials.append(mat)
    o = bpy.data.objects.new(name, mesh)
    C.scene.collection.objects.link(o)
    return o


def model(file):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(JOB["models"], file))
    return [o for o in bpy.data.objects if o not in before and o.type == "MESH"]


def bake(image, sky, sun, passes):
    C.scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = sky
    LAMP.data.energy = sun
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, margin=6, use_clear=True)
    px = np.empty(SIZE * SIZE * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(SIZE, SIZE, 4)[..., :3]


s = C.scene
s.render.engine = "CYCLES"
s.cycles.samples, s.cycles.max_bounces, s.cycles.diffuse_bounces = SAMPLES, 5, 4
s.cycles.use_adaptive_sampling = False
prefs = C.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
    try:
        prefs.compute_device_type = kind
    except TypeError:
        continue
    prefs.get_devices()
    if any(d.type == kind for d in prefs.devices):
        for d in prefs.devices:
            d.use = d.type == kind
        s.cycles.device = "GPU"
        break
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
s.world = bpy.data.worlds.new("sky")
back = s.world.node_tree.nodes.get("Background") or s.world.node_tree.nodes.new("ShaderNodeBackground")
back.name, back.inputs["Color"].default_value = "Background", (1, 1, 1, 1)
LAMP = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
LAMP.data.angle = 0.02
LAMP.rotation_euler = (Y_UP @ Vector(JOB["sun"])).to_track_quat("Z", "Y").to_euler()
s.collection.objects.link(LAMP)

leaves = matte("leaves", (0.09, 0.14, 0.04), LEAF_GAPS)
plants = {o.name: o.data for o in model("plants.glb") if o.name in ("tree_mango_far", "palm_far")}
gate = model("main-gate.glb")
for o in [o for o in bpy.data.objects if o.type != "LIGHT" and o not in gate]:
    bpy.data.objects.remove(o)
for m in plants.values():
    m.materials.clear()
    m.materials.append(leaves)
for o in gate:
    o.matrix_world = Matrix.Translation((JOB["gate"][0], -JOB["gate"][1], 0)) @ o.matrix_world
os.makedirs(JOB["out"], exist_ok=True)

for place in JOB["places"]:
    start, mine = time.time(), []
    for i, part in enumerate(place["shade"]):
        mine.append(solid(f"shade{i}", part["at"], matte(f"shade{i}", part["color"])))
    g = place["ground"]
    far = 400
    mine.append(solid("ground", [c for x, z in ((-1, 1), (1, 1), (1, -1), (-1, 1), (1, -1), (-1, -1)) for c in (g["x"] + x * far, -0.03, g["z"] + z * far)], matte("ground", g["color"])))
    for p in place["plants"]:
        o = bpy.data.objects.new("plant", plants[p["model"]])
        o.matrix_world = Matrix.Translation((p["x"], -p["z"], 0)) @ Matrix.Rotation(p["yaw"], 4, "Z") @ Matrix.Scale(p["scale"], 4)
        s.collection.objects.link(o)
        mine.append(o)

    lit, skin = place["lit"], matte("skin", (1, 1, 1), by_corner=True)
    image = bpy.data.images.new(place["name"], SIZE, SIZE, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    target = skin.node_tree.nodes.new("ShaderNodeTexImage")
    target.image = image
    skin.node_tree.nodes.active = target
    o = solid("lit", lit["at"], skin)
    uv, tint = o.data.uv_layers.new(name="light"), o.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    uv.data.foreach_set("uv", lit["uv"])
    tint.data.foreach_set("color", [v for i in range(0, len(lit["color"]), 3) for v in (*lit["color"][i:i + 3], 1)])
    mine.append(o)
    C.view_layer.update()
    for q in s.objects:
        q.select_set(q is o)
    C.view_layer.objects.active = o

    sky = bake(image, 1, 0, {"DIRECT", "INDIRECT"})
    sun = bake(image, 0, 1, {"INDIRECT"})
    # In the open, level ground sees the whole sky; a wall sees half of it and, for the rest, the ground.
    ground = float(np.dot(g["color"], (0.3, 0.6, 0.1)))
    open_wall = 0.5 * (1 + ground)
    flat, used = np.zeros((SIZE, SIZE), bool), np.zeros((SIZE, SIZE), bool)
    for i in range(0, len(lit["at"]), 18):  # two triangles a quad; level ones have all heights alike
        j = i // 3 * 2
        us, vs = lit["uv"][j:j + 12:2], lit["uv"][j + 1:j + 12:2]
        area = slice(max(0, int(min(vs) * SIZE) - 3), int(math.ceil(max(vs) * SIZE)) + 3), slice(max(0, int(min(us) * SIZE) - 3), int(math.ceil(max(us) * SIZE)) + 3)
        used[area] = True
        flat[area] |= len({round(lit["at"][i + k * 3 + 1], 3) for k in range(6)}) == 1
    sky = sky / np.where(flat, 1.0, open_wall)[..., None]
    sky[~used], sun[~used] = 1, 0  # small copies of the picture blend its parts with what lies between them
    # Half the colour of the bounce is plenty: the game's own ambient light is tinted already.
    grey = sky @ np.array((0.3, 0.6, 0.1), np.float32)
    sky = grey[..., None] + (sky - grey[..., None]) * 0.7
    linear = np.clip(sky / JOB["range"], 0, 1)
    srgb = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(np.maximum(linear, 1e-6), 1 / 2.4) - 0.055)
    bounced = sun @ np.array((0.3, 0.6, 0.1), np.float32)
    out = np.concatenate([srgb, 0.5 + 0.5 * np.clip(bounced / JOB["bounce"], 0, 1)[..., None]], 2).astype(np.float32)
    final = bpy.data.images.new(place["name"] + "-out", SIZE, SIZE, alpha=True)
    final.alpha_mode = "CHANNEL_PACKED"
    final.pixels.foreach_set(out.ravel())
    final.file_format = "WEBP"
    final.save(filepath=os.path.join(JOB["out"], place["name"] + ".webp"), quality=88)
    inside = grey[flat]
    print(f"baked {place['name']}: ground {inside.min():.2f} to {inside.max():.2f}, middle {np.median(inside):.2f}; walls middle {np.median(grey[used & ~flat]):.2f}; bounce up to {bounced.max():.3f}; {time.time() - start:.0f} s on {s.cycles.device}")
    assert 0.5 < np.median(inside) < 1.1, "the ground is far too dark or too bright"
    for q in mine:
        bpy.data.objects.remove(q)
