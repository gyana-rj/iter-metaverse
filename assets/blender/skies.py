"""Prepares the two skies that light the campus: blender -b --factory-startup -P assets/blender/skies.py -- <folder with the Poly Haven 1K .hdr files>

Turns each so its sun stands where the game's does, takes out the sun itself (the game has its own, with shadows), evens out the brightness,
and saves small half-float EXRs to apps/web/public/env/. Stops if a file grows too large.
"""
import math
import os
import sys

import bpy
import numpy as np

SOURCE = sys.argv[sys.argv.index("--") + 1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../apps/web/public/env")
SUN_MAX, LIMIT = 6.0, 1_000_000  # the brightest a pixel may be, in average skies; bytes
# name, source, where the game's sun stands (x, z) as in PHASES in Lighting.tsx, and how much of its colour to keep: the clear day sky turns shaded grass teal
SKIES = [("day", "autumn_park_1k.hdr", (-0.8, -0.36), 0.6), ("evening", "belfast_sunset_puresky_1k.hdr", (-0.78, 0.42), 0.9)]
LUM = np.array((0.2126, 0.7152, 0.0722), np.float32)

os.makedirs(OUT, exist_ok=True)
for name, file, (x, z), colour in SKIES:
    src = bpy.data.images.load(os.path.join(SOURCE, file))
    w, h = src.size
    px = np.empty(w * h * 4, np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[..., :3]  # the first row is the bottom
    up = np.sin((np.arange(h) + 0.5) / h * math.pi - math.pi / 2)
    weight = np.sqrt(1 - up**2)[:, None]  # rows near the poles cover less sky
    grey = px @ LUM
    glow = grey * (grey > np.quantile(grey, 0.999)) * weight
    # The middle of the sun, counted as angles so that it may lie across the edge of the picture.
    angle = (np.arange(w) + 0.5) / w * 2 * math.pi
    column = math.atan2((glow.sum(0) * np.sin(angle)).sum(), (glow.sum(0) * np.cos(angle)).sum()) / (2 * math.pi) * w
    height = math.degrees(math.asin((glow.sum(1) * up).sum() / glow.sum()))
    # three.js looks up column u = atan2(z, x) / 2 pi + 0.5
    wanted = (math.atan2(z, x) / (2 * math.pi) + 0.5) * w
    px = np.roll(px, round(wanted - column), axis=1)
    sky = up > 0
    around = lambda rows: ((px @ LUM) * weight)[rows].sum() / (weight[rows].sum() * w)
    for _ in range(12):  # dimming the sun lowers the average, which lowers the limit again
        px = px / around(sky)
        px *= np.minimum(1, SUN_MAX / np.maximum(px @ LUM, 1e-6))[..., None]
    grey = (px @ LUM)[..., None]
    px = grey + (px - grey) * colour
    out = bpy.data.images.new(name, w, h, float_buffer=True)
    out.colorspace_settings.name = src.colorspace_settings.name
    out.pixels.foreach_set(np.concatenate([px, np.ones((h, w, 1), np.float32)], 2).astype(np.float32).ravel())
    s = bpy.context.scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth, s.exr_codec = "OPEN_EXR", "RGB", "16", "DWAA"
    path = os.path.join(OUT, f"{name}.exr")
    out.save_render(path)
    size = os.path.getsize(path)
    print(f"sky {name}: sun was {height:.0f} degrees up, brightest {(px @ LUM).max():.1f}, ground {around(~sky):.2f} of the sky, {size} bytes")
    assert size < LIMIT, "too large"
