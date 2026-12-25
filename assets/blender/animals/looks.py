"""Pictures of the models in plain daylight, for comparing with photos. Not part of the game."""
import math

import bpy
from mathutils import Vector


def coat_material(picture):
    m = bpy.data.materials["Wildlife"]
    t = m.node_tree
    bsdf = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    colour = next(n for n in t.nodes if n.type == "VERTEX_COLOR")
    tex = t.nodes.new("ShaderNodeTexImage")
    tex.image = picture
    split = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(tex.outputs[0], split.inputs[0])
    fur = t.nodes.new("ShaderNodeVectorMath")
    fur.operation = "SCALE"
    double = t.nodes.new("ShaderNodeMath")
    double.operation = "MULTIPLY"
    double.inputs[1].default_value = 2
    t.links.new(split.outputs[0], double.inputs[0])
    t.links.new(colour.outputs[0], fur.inputs[0])
    t.links.new(double.outputs[0], fur.inputs["Scale"])
    mix = t.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    pins = {(s.identifier): s for s in mix.inputs}
    t.links.new(split.outputs[1], pins["Factor_Float"])
    t.links.new(fur.outputs[0], pins["A_Color"])
    pins["B_Color"].default_value = (0.72, 0.66, 0.55, 1)
    t.links.new(next(o for o in mix.outputs if o.identifier == "Result_Color"), bsdf.inputs["Base Color"])
    # Strips of hair, from u = 10 up, are cut out by the blue of the picture.
    place, apart = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(place.outputs["UV"], apart.inputs[0])
    bald, whole = t.nodes.new("ShaderNodeMath"), t.nodes.new("ShaderNodeMath")
    bald.operation, bald.inputs[1].default_value, whole.operation = "LESS_THAN", 9.5, "MAXIMUM"
    t.links.new(apart.outputs[0], bald.inputs[0])
    t.links.new(bald.outputs[0], whole.inputs[0])
    t.links.new(split.outputs[2], whole.inputs[1])
    t.links.new(whole.outputs[0], bsdf.inputs["Alpha"])


VIEWS = {
    "chital": [("side", (-3.4, 0, 0.85), (0, -0.2, 0.8), 1.95), ("front", (-1.2, -3.2, 1.15), (0, -0.3, 0.85), 1.9), ("face", (-0.9, -2.1, 1.3), (0, -0.86, 1.08), 0.6), ("back", (1.9, 2.6, 1.3), (0, 0, 0.7), 1.9)],
    "fox": [("side", (-2, 0, 0.25), (0, 0.05, 0.22), 1.0), ("front", (-0.7, -1.8, 0.5), (0, -0.1, 0.24), 0.8), ("face", (-0.45, -1.2, 0.5), (0, -0.31, 0.37), 0.3), ("back", (1.1, 1.5, 0.6), (0, 0.1, 0.2), 0.9)],
    "owl": [("front", (0, -2, 0.3), (0, 0, 0.25), 0.62), ("side", (-2, -0.3, 0.3), (0, 0, 0.25), 0.62), ("face", (-0.4, -1.4, 0.5), (0, 0, 0.42), 0.26), ("back", (0.9, 1.7, 0.5), (0, 0, 0.25), 0.62)],
    "bat": [("front", (0.3, -1, 0.5), (0, 0, 0), 0.5)],
    "werewolf": [("front", (0, -8, 1.25), (0, 0, 1.17), 2.6), ("side", (-8, -0.15, 1.25), (0, -0.15, 1.17), 2.6), ("back", (0, 8, 1.25), (0, 0, 1.17), 2.6), ("three", (-5, -6, 2.0), (0, -0.15, 1.17), 2.6), ("head", (-1.6, -2.6, 2.15), (0, -0.8, 1.95), 0.75)],
    "bear": [("front", (0, -8, 0.6), (0, 0, 0.52), 2.0), ("side", (-8, -0.2, 0.6), (0, -0.25, 0.52), 2.0), ("back", (0, 8, 0.6), (0, 0, 0.52), 2.0), ("three", (-5, -6, 1.6), (0, -0.25, 0.52), 2.0), ("head", (-1.2, -3, 1.0), (0, -0.85, 0.72), 0.75)],
    "watcher": [("front", (0, -7, 1.6), (0, 0, 1.6), 4.2), ("side", (-7, 0, 1.6), (0, 0, 1.6), 4.2), ("head", (-1.2, -3, 2.6), (0, -0.1, 2.5), 1.0), ("hand", (-3, -4, 1), (0, 0, 1.4), 2.0)],
}


def shoot(folder, picture, names):
    coat_material(picture)
    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    s.render.resolution_x, s.render.resolution_y = 900, 760
    s.view_settings.view_transform = "Standard"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    next(n for n in s.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.42, 0.46, 0.5, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.rotation_euler = 3, (math.radians(38), math.radians(-28), 0)
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    s.collection.objects.link(cam)
    s.camera = cam
    for n in names:
        for o in bpy.data.collections["Wildlife"].objects:
            mine = o.name.startswith(n) or (n == "chital" and o.name == "antlers")
            o.hide_render = not mine or o.name.endswith("_far")
        for view, at, to, size in VIEWS[n]:
            cam.location, cam.data.ortho_scale = at, size
            cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
            s.render.filepath = f"{folder}/{n}-{view}.png"
            bpy.ops.render.render(write_still=True)
