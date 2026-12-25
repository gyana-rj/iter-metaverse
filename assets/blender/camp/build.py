"""Builds every model of the campsite and exports apps/web/public/models/camp.glb. Stops if the camp breaks a limit.

In Blender:  import runpy; runpy.run_path("<repo>/assets/blender/camp/build.py", run_name="__main__")
The open file is left alone: the models go into a collection called CAMP and are saved separately as camp.blend.
"""
import importlib
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.join(os.path.dirname(HERE), "woods"), os.path.dirname(HERE)) if p not in sys.path]
SCRIPTS = ["fire", "bench", "tent", "kitchen", "guitar", "things"]
for name in ("smooth", "kit", "shapes", *SCRIPTS):
    sys.modules.pop(name, None)  # Blender stays open between runs, so always read the files again
import kit  # noqa: E402
import smooth  # noqa: E402

MAX_BYTES, MAX_TRIANGLES, MAX_ONE = 800_000, 25_000, 2_600
# How often each one stands at the camp. What players hold counts for a full camp of twelve.
COPIES = {"bench": 4, "string_rope": 4, "string_bulbs": 4, "backpack_red": 2, "fire_log": 2, "cup": 4, "stick": 4, "marshmallow": 4}
GLOWS = {"fire_coals", "string_bulbs", "marshmallow"}


def shade(m, on_ground):
    """Darkens corners that see little sky, from the model itself and the ground under it."""
    faces = [tuple(f) for f in m.faces]
    verts = list(m.verts)
    if on_ground:
        n = len(verts)
        verts += [Vector((x, y, 0)) for x, y in ((-9, -9), (9, -9), (9, 9), (-9, 9))]
        faces += [(n, n + 1, n + 2), (n, n + 2, n + 3)]
    tree = smooth.BVHTree.FromPolygons(verts, faces)
    for i, k in enumerate(smooth.shaded(m.verts, m.normals, tree, 0.35, 0.6)):
        m.colours[i] = Vector(m.colours[i]) * k


def build():
    group = smooth.reset("CAMP")
    mat, total, x = kit.material(), 0, 0.0
    for script in SCRIPTS:
        module = importlib.import_module(script)
        for part, make in module.PARTS.items():
            m, aloft = make(True), part in getattr(module, "ALOFT", ())
            if part not in GLOWS:
                shade(m, not aloft)
            o = kit.place(group, part, m, MAX_ONE, mat, (-3, 3) if aloft else (-1.0, 0.15))
            total += smooth.triangles(o) * COPIES.get(part, 1)
    print("whole camp:", total, "triangles")
    assert total < MAX_TRIANGLES, f"the camp has {total} triangles, over {MAX_TRIANGLES}"
    plain = smooth.material("woods_plain", 1)
    for o in group.objects:
        o.data.materials[0] = plain
    try:
        smooth.export(group, "camp.glb", MAX_BYTES, export_texcoords=True, use_active_scene=True)
    finally:
        for o in group.objects:
            o.data.materials[0] = mat
    bpy.data.libraries.write(os.path.join(HERE, "camp.blend"), {group}, fake_user=True, compress=True)
    for o in group.objects:  # spread out, so they can be looked at
        half = max(abs(v.co.x) for v in o.data.vertices)
        o.location.x = x = x + half + 0.4
        x += half
    return group


if __name__ == "__main__":
    build()
