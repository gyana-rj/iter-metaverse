"""Rebuilds every animal, the Watcher, their coat picture and wildlife.glb:  blender --background --python assets/blender/animals/build.py
Add  -- chital fox  after it to build only those into the scene, without exporting, and  --look <folder>  for pictures."""
import importlib
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
import smooth  # noqa: E402
from flesh import H, W  # noqa: E402

ALL = [n for n in ("chital", "fox", "owl", "bat", "watcher") if os.path.exists(f"{HERE}/{n}.py")]
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
look = args[args.index("--look") + 1] if "--look" in args else None
names = [a for a in args if a in ALL] or ALL

bpy.ops.wm.read_factory_settings(use_empty=True)
group = smooth.reset("Wildlife")
img = np.zeros((H, W, 3))
img[..., 0] = 0.5
for n in names:
    m = importlib.import_module(n)
    if hasattr(m, "paint"):
        m.paint(img)
    m.make(group)
img[-4:, -4:] = (0.5, 0, 0)  # plain corner

out = look or os.path.normpath(f"{HERE}/../../../apps/web/public/textures")
os.makedirs(out, exist_ok=True)
picture = bpy.data.images.new("coat", W, H)
picture.colorspace_settings.name = "Non-Color"
picture.pixels = np.concatenate([img[::-1], np.ones((H, W, 1))], axis=2).astype(np.float32).ravel()
picture.filepath_raw, picture.file_format = f"{out}/wildlife.png", "PNG"
picture.save()

if look:
    import looks
    looks.shoot(look, picture, names)
else:
    subprocess.run(["cwebp", "-quiet", "-q", "88", f"{out}/wildlife.png", "-o", f"{out}/wildlife.webp"], check=True)
    os.remove(f"{out}/wildlife.png")
    smooth.export(group, "wildlife.glb", 1_400_000, export_texcoords=True, export_materials="NONE")
    bpy.ops.wm.save_as_mainfile(filepath=f"{HERE}/wildlife.blend")
