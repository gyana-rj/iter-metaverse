"""Builds every model of The Woods, draws the far pictures from the finished trees, and exports apps/web/public/models/woods.glb.

In Blender:  import runpy; runpy.run_path("<repo>/assets/blender/woods/build.py", run_name="__main__")
The open file is left alone: the models go into a collection called WOODS and are saved separately as woods.blend.
"""
import importlib
import math
import os
import random
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.dirname(HERE)) if p not in sys.path]
SCRIPTS = ["pine", "pine_old", "spruce", "dead_tree", "giant", "broadleaf", "log", "roots", "fern", "bushes", "rocks", "pine_cone", "footbridge", "hut", "lanterns", "woods_gate"]
for name in ("smooth", "kit", "sheet", *SCRIPTS):
    sys.modules.pop(name, None)  # Blender stays open between runs, so always read the files again
import kit  # noqa: E402
import sheet  # noqa: E402
import smooth  # noqa: E402

MAX_BYTES = 1_900_000
# The flat pictures beyond 60 m: how wide and tall a piece of the world each one shows. Eight of them, 256 x 512 pixels each.
CARDS = {"pine": (9, 21), "pine_old": (12.5, 23), "spruce": (7.6, 16), "spruce_young": (3.8, 5.8), "dead_tree": (9.5, 11), "giant": (19, 13), "broad_a": (6.5, 10), "broad_b": (6.5, 11)}


def far_cards(group, mat, redraw=True):
    """One standing square for each tree, showing a picture of the full model."""
    names = list(CARDS)
    copies = []
    if redraw:
        for i, name in enumerate(names):
            w, h = CARDS[name]
            o = bpy.data.objects[name].copy()
            # Laid out as the picture is: four across, two down, every cell 1 x 2.
            o.scale = (1 / w, 1 / 40, 2 / h)
            o.location = (i % 4 + 0.5, 0, 2 - 2 * (i // 4))
            copies.append(o)
        kit.material(flat=True)
        try:
            sheet.photograph(copies, os.path.join(kit.TEXTURES, "woods-far.webp"), 1024, 1024, 4, ((2, -10, 2), (math.pi / 2, 0, 0)), samples=40)
        finally:
            kit.material()
            for o in copies:
                bpy.data.objects.remove(o)
    for i, name in enumerate(names):
        w, h = CARDS[name]
        m, u, v = kit.Model(), (i % 4) / 4, 1 - (i // 4 + 1) / 2
        e = 0.004
        m.add([(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h)], [(0, 1, 2), (0, 2, 3)], [(0, -0.6, 0.8)] * 4, smooth.linear("#ffffff"), [(u + e, v + e), (u + 0.25 - e, v + e), (u + 0.25 - e, v + 0.5 - e), (u + e, v + 0.5 - e)])
        kit.place(group, f"{name}_card", m, 3, mat)


def treeline():
    """A strip of forest edge for the far hills, 120 m wide, that repeats without a seam."""
    rnd, copies, wide = random.Random(3), [], 120
    for row, count in ((2, 60), (1, 50), (0, 44)):
        for i in range(count):
            name = rnd.choice(("spruce_far", "spruce_far", "spruce_far", "spruce_far", "spruce_far", "spruce_far", "pine_far"))
            x, s = (i + rnd.random()) * wide / count, rnd.uniform(0.55, 0.95)
            for shift in (-wide, 0, wide):
                if -8 < x + shift < wide + 8:
                    o = bpy.data.objects[name].copy()
                    o.scale, o.location, o.rotation_euler.z = (s,) * 3, (x + shift, row * 9, -1.5 + row * 1.5), rnd.random() * 6.28
                    copies.append(o)
    kit.material(flat=True)
    try:
        sheet.photograph(copies, os.path.join(kit.TEXTURES, "woods-ridge.webp"), 1024, 128, wide, ((wide / 2, -60, 7.5), (math.pi / 2, 0, 0)), samples=24)
    finally:
        kit.material()
        for o in copies:
            bpy.data.objects.remove(o)


def build(redraw=True):
    group = smooth.reset("WOODS")
    mat = kit.material()
    for script in SCRIPTS:
        module = importlib.import_module(script)
        for part, make in module.PARTS.items():
            floor = (-3, 3) if part in getattr(module, "ALOFT", ()) or part in ("footbridge", "bank_rail") else (-1.0, 0.15)
            for near in (True, False):
                kit.place(group, part if near else f"{part}_far", make(near), kit.MAX_NEAR if near else kit.MAX_FAR, mat, floor)
    far_cards(group, mat, redraw)
    if redraw:
        treeline()
    # Clears the pictures from the file the game loads: it has them already, and shares them between all models.
    plain = smooth.material("woods_plain", 1)
    for o in group.objects:
        o.data.materials[0] = plain
    try:
        smooth.export(group, "woods.glb", MAX_BYTES, export_texcoords=True)
    finally:
        for o in group.objects:
            o.data.materials[0] = mat
    bpy.data.libraries.write(os.path.join(HERE, "woods.blend"), {group}, fake_user=True, compress=True)
    x = 0
    for o in group.objects:  # spread out, so they can be looked at
        half = max(abs(v.co.x) for v in o.data.vertices)
        o.location.x = x = x + half + 0.6
        x += half
    return group


if __name__ == "__main__":
    build()
