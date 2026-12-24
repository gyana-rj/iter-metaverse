"""Builds the wall parts every campus building is dressed with, saves building_kit.blend and exports building-kit.glb.

Run it:  blender --background --python assets/blender/building_kit.py

Units are game metres. Each part sits on a wall at y = 0 with its origin at the bottom middle:
Blender X runs along the wall, Z is up, -Y sticks out of the wall and +Y goes into the building.
In the game (+Y up) that is x along, y up, z out. apps/web/src/world/kitPlan.ts places the parts.

Colour and ambient occlusion are baked into the vertex colours. Alpha 1 means "take the wall's colour",
alpha 0 means "keep this colour". Parts ending in _glass hold panes and lights, parts ending in _far are the distant versions.
"""
import math
import os
import sys
from itertools import product

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import main_gate as shapes  # noqa: E402  its bevelled block, and the hex to linear helper

BLEND = os.path.join(HERE, "building_kit.blend")
GLB = os.path.normpath(os.path.join(HERE, "../../apps/web/public/models/building-kit.glb"))
NAME = "BUILDING_KIT"
MAX_BYTES = 1_500_000

WALL = "#ffffff*"  # a star marks colours that are multiplied by the wall's own
SHADE = "#cfcac2*"
CONCRETE, TRIM, FRAME, STEEL = "#cbc5b8", "#e9e4d8", "#4b4844", "#3a3d42"
GLASS_TOP, GLASS_LOW = "#6d8391", "#27323b"
FLOOR = 3.6

part = ""  # the part being built; every helper below adds to it


def key(colour):
    return part + "|" + colour


def block(colour, x, y, z, bevel=0.012, skip=""):
    shapes.block(key(colour), x, y, z, bevel, skip)


def sheet(colour, corner, u, v, nu=1, nv=1):
    """Flat grid from `corner` along u and v, facing u x v. More cells let the baked shading change across it."""
    corner, u, v = Vector(corner), Vector(u), Vector(v)
    verts = [corner + u * (i / nu) + v * (j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    n = nu + 1
    faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(nv) for i in range(nu)]
    shapes.add(key(colour), verts, [u.cross(v).normalized()] * len(verts), faces)


def tube(colour, a, b, r, sides=6):
    """Open round bar from a to b."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    side = axis.cross(Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))).normalized()
    up = axis.cross(side)
    ring = [side * math.cos(k * math.tau / sides) + up * math.sin(k * math.tau / sides) for k in range(sides)]
    faces = [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)]
    shapes.add(key(colour), [a + d * r for d in ring] + [b + d * r for d in ring], ring * 2, faces)


def lathe(colour, x, y, profile, sides):
    """Turns a list of (radius, z) around an upright axis. Each step has its own normals, so ribs stay crisp."""
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        slope = Vector((z1 - z0, r0 - r1)).normalized()
        ring = [Vector((math.cos(k * math.tau / sides), math.sin(k * math.tau / sides), 0)) for k in range(sides)]
        verts = [Vector((x, y, z0)) + d * r0 for d in ring] + [Vector((x, y, z1)) + d * r1 for d in ring]
        normals = [Vector((d.x * slope.x, d.y * slope.x, slope.y)) for d in ring] * 2
        shapes.add(key(colour), verts, normals, [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)])


def liner(w, h, deep, z=0.0, floor=None, cells=1):
    """The four inner faces of an opening cut in the wall."""
    x = w / 2
    sheet(WALL, (-x, 0, z), (0, 0, h), (0, deep, 0), cells, cells)
    sheet(WALL, (x, 0, z), (0, deep, 0), (0, 0, h), cells, cells)
    sheet(WALL, (-x, 0, z + h), (w, 0, 0), (0, deep, 0), cells, cells)
    # The bottom faces up; swap the edges so it does.
    sheet(floor or WALL, (-x, deep, z), (0, -deep, 0), (w, 0, 0), cells, cells)


def pane(x0, x1, z0, z1, y):
    """Glass that mirrors a paler sky towards its top."""
    sheet(f"{GLASS_LOW}>{GLASS_TOP}>{z0}>{z1}", (x0, y, z0), (x1 - x0, 0, 0), (0, 0, z1 - z0))


# ---------------------------------------------------------------- parts

WINDOW_W, WINDOW_H, WINDOW_DEEP = 1.6, 1.5, 0.24


def window(far):
    """Origin at the middle of the opening's bottom edge."""
    w, h, d, b = WINDOW_W, WINDOW_H, WINDOW_DEEP, 0 if far else 0.015
    x = w / 2
    liner(w, h, d)
    # Raised plaster surround, then the sill.
    hide = "Y"
    block(WALL, (-x - 0.13, -x), (-0.07, 0.0), (-0.05, h + 0.13), b, hide)
    block(WALL, (x, x + 0.13), (-0.07, 0.0), (-0.05, h + 0.13), b, hide)
    block(WALL, (-x, x), (-0.07, 0.0), (h, h + 0.13), b, hide)
    block(TRIM, (-x - 0.18, x + 0.18), (-0.15, 0.04), (-0.09, 0.0), b, "" if not far else "Y")
    if far:
        block(FRAME, (-0.035, 0.035), (d - 0.07, d - 0.02), (0, h), 0, "YzZ")
        return
    f = 0.05
    for x0, x1, z0, z1 in ((-x, -x + f, 0, h), (x - f, x, 0, h), (-x + f, x - f, 0, f), (-x + f, x - f, h - f, h)):
        block(FRAME, (x0, x1), (d - 0.09, d - 0.01), (z0, z1), 0.006, "Y")
    # Two sliding sashes, one track in front of the other.
    for x0, x1, y in ((-x + f, 0.03, d - 0.07), (-0.03, x - f, d - 0.045)):
        for a, c in ((x0, x0 + 0.045), (x1 - 0.045, x1)):
            block(FRAME, (a, c), (y, y + 0.03), (f, h - f), 0, "YzZ")


def window_glass():
    f = 0.05
    pane(-WINDOW_W / 2 + f, WINDOW_W / 2 - f, f, WINDOW_H - f, WINDOW_DEEP - 0.03)


def grille():
    """Steel bars for ground floors and hostels, same origin as the window."""
    x, h, y = WINDOW_W / 2, WINDOW_H, 0.07
    for z in (0.12, h / 2, h - 0.12):
        block(STEEL, (-x, x), (y - 0.008, y + 0.008), (z - 0.018, z + 0.018), 0, "xX")
    for i in range(1, 11):
        tube(STEEL, (-x + i * WINDOW_W / 11, y, 0), (-x + i * WINDOW_W / 11, y, h), 0.011, 4)


def door_leaf(x, y, w, h, colour):
    """Framed door on a wall at depth y, facing out."""
    block(TRIM, (x - w / 2 - 0.07, x - w / 2), (y - 0.05, y), (0, h + 0.07), 0.01, "Yz")
    block(TRIM, (x + w / 2, x + w / 2 + 0.07), (y - 0.05, y), (0, h + 0.07), 0.01, "Yz")
    block(TRIM, (x - w / 2, x + w / 2), (y - 0.05, y), (h, h + 0.07), 0.01, "Y")
    sheet(colour, (x - w / 2, y - 0.012, 0), (w, 0, 0), (0, 0, h), 1, 3)
    for z0, z1 in ((0.18, h * 0.45), (h * 0.52, h - 0.18)):
        block(colour, (x - w / 2 + 0.13, x + w / 2 - 0.13), (y - 0.035, y - 0.012), (z0, z1), 0.012, "Y")
    block("#a9a49a", (x + w / 2 - 0.11, x + w / 2 - 0.07), (y - 0.07, y - 0.012), (h * 0.46, h * 0.52), 0.008, "Y")


DOOR_W, DOOR_H = 2.4, 2.7


def door():
    """Double entrance door under a fanlight, set into an opening."""
    d = 0.3
    liner(DOOR_W, DOOR_H, d, floor=CONCRETE)
    for s in (-1, 1):
        door_leaf(s * 0.58, d, 1.02, 2.12, "#5a3d2c")
    for x0, x1 in ((-DOOR_W / 2, -1.1), (1.1, DOOR_W / 2)):
        block(TRIM, (x0, x1), (d - 0.06, d), (0, DOOR_H), 0, "YzZ")
    block(TRIM, (-1.1, 1.1), (d - 0.06, d), (2.19, 2.25), 0.008, "Y")
    block(TRIM, (-1.1, 1.1), (d - 0.06, d), (DOOR_H - 0.06, DOOR_H), 0, "YZ")
    for x in (-0.37, 0.37):
        block(TRIM, (x - 0.02, x + 0.02), (d - 0.05, d), (2.25, DOOR_H - 0.06), 0, "YzZ")
    x = DOOR_W / 2
    block(TRIM, (-x - 0.16, -x), (-0.08, 0), (0, DOOR_H + 0.16), 0.015, "Yz")
    block(TRIM, (x, x + 0.16), (-0.08, 0), (0, DOOR_H + 0.16), 0.015, "Yz")
    block(TRIM, (-x, x), (-0.08, 0), (DOOR_H, DOOR_H + 0.16), 0.015, "Y")
    block(CONCRETE, (-x - 0.3, x + 0.3), (-0.5, 0.02), (0, 0.12), 0.02, "zY")


def door_glass():
    pane(-1.1, 1.1, 2.25, DOOR_H - 0.06, 0.28)


CORRIDOR_W, CORRIDOR_H, CORRIDOR_DEEP = 2.7, 2.85, 1.25


def corridor(far):
    """Open bay: tiled floor, a room door and a small barred window on the back wall."""
    w, h, d = CORRIDOR_W, CORRIDOR_H, CORRIDOR_DEEP
    n = 1 if far else 3
    liner(w, h, d, floor="#a79a8c", cells=n)
    sheet(WALL, (-w / 2, d, 0), (w, 0, 0), (0, 0, h), 2 if far else 5, 2 if far else 5)
    sheet("#8b7f72", (-w / 2, d - 0.012, 0), (w, 0, 0), (0, 0, 0.14))  # tile skirting
    if far:
        sheet("#5a4030", (-1.05, d - 0.02, 0), (0.9, 0, 0), (0, 0, 2.05))
        return
    door_leaf(-0.6, d, 0.88, 2.05, "#5a4030")
    x0, x1, z0, z1 = 0.22, 1.14, 0.95, 2.05
    for a, b, c, e in ((x0 - 0.06, x0, z0 - 0.06, z1 + 0.06), (x1, x1 + 0.06, z0 - 0.06, z1 + 0.06), (x0, x1, z0 - 0.06, z0), (x0, x1, z1, z1 + 0.06)):
        block(TRIM, (a, b), (d - 0.05, d), (c, e), 0, "Y")
    for i in range(1, 6):
        x = x0 + i * (x1 - x0) / 6
        tube(STEEL, (x, d - 0.035, z0), (x, d - 0.035, z1), 0.01, 4)
    block("#d8d5cc", (-0.34, 0.34), (d - 0.06, d), (2.48, 2.56), 0, "Y")  # tube light fitting


def corridor_glass():
    pane(0.22, 1.14, 0.95, 2.05, CORRIDOR_DEEP - 0.02)
    sheet("#ffffff", (-0.3, CORRIDOR_DEEP - 0.064, 2.485), (0.6, 0, 0), (0, 0, 0.065))


BALCONY_W, BALCONY_OUT = 3.0, 0.8


def balcony(far):
    """Slab, low parapet and steel railing in front of a corridor bay. Origin on the floor line."""
    x, o, b = BALCONY_W / 2, BALCONY_OUT, 0 if far else 0.015
    block(TRIM, (-x, x), (-o, 0), (-0.16, 0.0), b, "Y")
    t, h = 0.1, 0.52
    block(WALL, (-x, x), (-o + 0.02, -o + 0.02 + t), (0, h), b, "z")
    for s in (-1, 1):
        block(WALL, tuple(sorted((s * x, s * (x - t)))), (-o + 0.02 + t, 0), (0, h), b, "zYy")
    top, y = 1.06, -o + 0.07
    sides = 4 if far else 6
    tube(STEEL, (-x, y, top), (x, y, top), 0.03, sides)
    for s in (-1, 1):
        tube(STEEL, (s * (x - 0.05), y, top), (s * (x - 0.05), 0, top), 0.025, sides)
    if far:
        return
    for z in (0.7, 0.88):
        tube(STEEL, (-x, y, z), (x, y, z), 0.012, 4)
    for i in range(5):
        px = -x + 0.05 + i * (BALCONY_W - 0.1) / 4
        block(STEEL, (px - 0.02, px + 0.02), (y - 0.02, y + 0.02), (h - 0.01, top), 0, "zZ")


STAIR_W, STAIR_COLS, STAIR_ROWS = 3.4, 4, 3


def stair(far):
    """One floor of stair tower: a deep concrete grid over glass."""
    x, y, b = STAIR_W / 2, -0.22, 0 if far else 0.012
    for i in range(STAIR_COLS + 1):
        r = 0.09 if i in (0, STAIR_COLS) else 0.045
        c = -x + r if i == 0 else x - r if i == STAIR_COLS else -x + i * STAIR_W / STAIR_COLS
        block(TRIM, (c - r, c + r), (y, 0), (0, FLOOR), b, "YzZ")
    for j in range(STAIR_ROWS):
        z = j * FLOOR / STAIR_ROWS
        r = 0.16 if j == 0 else 0.07
        block(TRIM, (-x, x), (y + 0.04, 0), (z, z + r), b, "YxX")
    if not far:
        for j in range(STAIR_ROWS):  # one opening vent per row
            i = (j * 2 + 1) % STAIR_COLS
            z, x0 = (j + 0.5) * FLOOR / STAIR_ROWS, -x + i * STAIR_W / STAIR_COLS
            block(FRAME, (x0 + 0.05, x0 + STAIR_W / STAIR_COLS - 0.05), (-0.05, -0.02), (z, z + 0.04), 0, "YxX")


def stair_glass():
    for i, j in product(range(STAIR_COLS), range(STAIR_ROWS)):
        w, h = STAIR_W / STAIR_COLS, FLOOR / STAIR_ROWS
        x0 = -STAIR_W / 2 + i * w
        pane(x0, x0 + w, j * h, (j + 1) * h, -0.015 - 0.004 * ((i * 3 + j) % 3))


def parapet():
    """Two metres of weathered coping. Origin on top of the parapet wall, whose outer face is at y = 0."""
    block(TRIM, (-1, 1), (-0.09, 0.29), (0, 0.11), 0.025, "xX")
    block(SHADE, (-1, 1), (-0.05, -0.035), (-0.035, 0.0), 0, "xXYZ")  # drip groove, read as a dark line


def sunshade():
    """Sloped concrete ledge over a window. Origin on its underside at the wall."""
    w, o = 1.15, 0.55
    top = [(-w, 0, 0.14), (-w, -o, 0.07), (w, -o, 0.07), (w, 0, 0.14)]
    shapes.panel(key(TRIM), top)
    shapes.panel(key(TRIM), [(-w, -o, 0.07), (-w, -o, 0), (w, -o, 0), (w, -o, 0.07)])
    for i in range(3):  # underside, shaded towards the wall
        a, b = -o * i / 3, -o * (i + 1) / 3
        shapes.panel(key(TRIM), [(-w, a, 0), (w, a, 0), (w, b, 0), (-w, b, 0)])
    for s in (-1, 1):
        shapes.panel(key(TRIM), [(s * w, 0, 0), (s * w, -o, 0), (s * w, -o, 0.07), (s * w, 0, 0.14)][::s])


# ---------------------------------------------------------------- more windows

def framed(w, h, d, colour, cols, rows, far, bar=0.045):
    """Window frame with `cols` x `rows` panes at the back of an opening."""
    x = w / 2
    y0, y1 = d - 0.08, d - 0.01
    if not far:
        for a, b, c, e in ((-x, -x + bar, 0, h), (x - bar, x, 0, h), (-x + bar, x - bar, 0, bar), (-x + bar, x - bar, h - bar, h)):
            block(colour, (a, b), (y0, y1), (c, e), 0, "Y")
    for i in range(1, cols):
        c = -x + i * w / cols
        block(colour, (c - bar / 2, c + bar / 2), (y0 + 0.02, y1), (0, h), 0, "YzZ")
    for j in range(1, rows):
        c = j * h / rows
        block(colour, (-x, x), (y0 + 0.02, y1), (c - bar / 2, c + bar / 2), 0, "YxX")


TALL_W, TALL_H = 0.8, 1.9
BOX = "#f0f2f5"


def tall(far):
    """Narrow window in a thick white box that stands out of the wall: E-Block, D-Block."""
    w, h, d, t, o, b = TALL_W, TALL_H, 0.2, 0.15, 0.24, 0 if far else 0.018
    x = w / 2
    liner(w, h, d)
    for s in (-1, 1):
        block(BOX, tuple(sorted((s * x, s * (x + t)))), (-o, 0), (-t, h + t), b, "Y")
    block(BOX, (-x, x), (-o, 0), (h, h + t), b, "YxX")
    block(BOX, (-x, x), (-o, 0), (-t, 0), b, "YxX")
    framed(w, h, d, FRAME, 1, 1 if far else 2, far)
    if not far:
        for i in range(1, 9):  # louvred lower half, as on the bridge side of E-Block
            block(STEEL, (-x, x), (d - 0.13, d - 0.1), (i * 0.1, i * 0.1 + 0.02), 0, "xXY")


PUNCH_W, PUNCH_H, PUNCH_DEEP = 0.85, 2.0, 0.42


def punched(far):
    """Deep plain slot with a sloping sill: A-Block, Library."""
    w, h, d = PUNCH_W, PUNCH_H, PUNCH_DEEP
    x = w / 2
    n = 1 if far else 3
    liner(w, h, d, cells=n)
    shapes.panel(key(TRIM), [(-x, 0, 0.0), (x, 0, 0.0), (x, d, 0.14), (-x, d, 0.14)])
    framed(w, h, d, FRAME, 1, 2, far)


GRID_W, GRID_H = 1.6, 1.5


def grid(far):
    """White many-paned window: Admin, Auditorium lobby, F-Block."""
    w, h, d, b = GRID_W, GRID_H, 0.2, 0 if far else 0.012
    x = w / 2
    liner(w, h, d)
    block(TRIM, (-x - 0.08, x + 0.08), (-0.1, 0.03), (-0.08, 0), b, "Y")
    framed(w, h, d, "#eef1f4", 2 if far else 4, 2 if far else 3, far, 0.05)


VENT_W, VENT_H = 1.3, 0.75


def vent(far):
    """Top-hung window propped open: the stairs of S-Block."""
    w, h, d = VENT_W, VENT_H, 0.2
    x = w / 2
    liner(w, h, d)
    for s in (-1, 1):
        c = s * w / 4
        a = [(c - w / 4 + 0.02, 0.02, h), (c + w / 4 - 0.02, 0.02, h), (c + w / 4 - 0.02, -0.34, 0.12), (c - w / 4 + 0.02, -0.34, 0.12)]
        shapes.panel(key("#5c7080"), [a[3], a[2], a[1], a[0]])
        if not far:
            for p, q in zip(a, a[1:] + a[:1]):
                tube("#c9d0d6", p, q, 0.02, 4)


GLAZING_W = 1.6


def glazing(far):
    """One floor of curtain wall. The bars take the wall colour, so they can be white, blue or black."""
    x, d = GLAZING_W / 2, 0.02
    for c, r in ((-x, 0.035), (0, 0.022), (x, 0.035)):
        block(WALL, (c - r, c + r), (-0.09, d), (0, FLOOR), 0, "YzZ")
    for j in range(0, 5, 2 if far else 1):
        z = min(j * FLOOR / 4, FLOOR - 0.03)
        block(WALL, (-x, x), (-0.07, d), (max(z - 0.025, 0), z + 0.03), 0, "YxX")


def glazing_glass():
    """Panes that lean a hair apart, so their reflections break along the bars."""
    w, h = GLAZING_W / 2, FLOOR / 4
    for i, j in product(range(2), range(4)):
        k = 0.004 * ((i * 3 + j * 2) % 4)
        x0, z0 = -GLAZING_W / 2 + i * w, j * h
        sheet(f"#5b6d79>#8fa3ae>{z0}>{z0 + h}", (x0, -0.012 - k, z0), (w, 0, 0), (0, 0.004, h))


# ---------------------------------------------------------------- more balconies, stair towers and parapets

def slab(o=BALCONY_OUT, far=False, colour=TRIM):
    block(colour, (-BALCONY_W / 2, BALCONY_W / 2), (-o, 0), (-0.16, 0.0), 0 if far else 0.015, "YxX")


def balcony_bars(far):
    """Open gallery: upright steel bars along the whole slab, and a slim column at one end. Neighbours join up."""
    x, y = BALCONY_W / 2, -BALCONY_OUT + 0.08
    slab(far=far)
    for z in (0.12, 1.05):
        block(STEEL, (-x, x), (y - 0.02, y + 0.02), (z - 0.02, z + 0.025), 0, "xX")
    n = 7 if far else 24
    for i in range(n):
        c = -x + (i + 0.5) * BALCONY_W / n
        block(STEEL, (c - 0.011, c + 0.011), (y - 0.011, y + 0.011), (0.12, 1.05), 0, "zZ")
    block(TRIM, (-x - 0.11, -x + 0.11), (y - 0.1, y + 0.12), (0, FLOOR - 0.16), 0 if far else 0.015, "zZ")


def balcony_jali(far):
    """Screen of pierced blocks for privacy, under a solid handrail."""
    x, y0, y1 = BALCONY_W / 2, -BALCONY_OUT, -BALCONY_OUT + 0.12
    slab(far=far)
    b = 0 if far else 0.012
    block(TRIM, (-x, x), (y0 - 0.03, y1 + 0.03), (1.12, 1.22), b, "xX")
    block(WALL, (-x, x), (y0, y1), (0, 0.12), 0, "zxX")
    cols, rows = (6, 1) if far else (12, 4)
    for i in range(cols + 1):
        c = -x + i * BALCONY_W / cols
        r = 0.05 if i % (cols // 3) == 0 else 0.022
        c = min(max(c, -x + r), x - r)
        block(WALL, (c - r, c + r), (y0, y1), (0.12, 1.12), 0, "zZ")
    for j in range(1, rows):
        z = 0.12 + j / rows
        block(WALL, (-x, x), (y0 + 0.01, y1 - 0.01), (z - 0.022, z + 0.022), 0, "xX")
    if far:
        sheet("#4a4340", (-x, y1 - 0.02, 0.12), (BALCONY_W, 0, 0), (0, 0, 1.0))
    for s in (-1, 1):
        block(WALL, tuple(sorted((s * x, s * (x - 0.1)))), (y1, 0), (0, 1.12), b, "zYy")


def balcony_box(far):
    """Deep frame round the bay with a coloured panel for a parapet."""
    x, o, b = BALCONY_W / 2, 0.75, 0 if far else 0.02
    slab(o, far)
    for s in (-1, 1):
        block(TRIM, tuple(sorted((s * x, s * (x - 0.13)))), (-o, 0), (0, FLOOR - 0.16), b, "Yz")
    block(WALL, (-x + 0.13, x - 0.13), (-o + 0.1, -o + 0.2), (0.06, 0.95), b, "xX")
    tube(STEEL, (-x + 0.13, -o + 0.15, 1.08), (x - 0.13, -o + 0.15, 1.08), 0.025, 4 if far else 6)
    if not far:
        for i in range(4):
            c = -1.05 + i * 0.7
            tube(STEEL, (c, -o + 0.15, 0.94), (c, -o + 0.15, 1.08), 0.015, 4)


def balcony_tubes(far):
    """Low kerb under level white tubes: Library courtyard and the newer hostels."""
    x, o, y = BALCONY_W / 2, BALCONY_OUT, -BALCONY_OUT + 0.07
    block(TRIM, (-x, x), (-o, 0), (-0.2, 0.22), 0 if far else 0.02, "Y")
    white = "#eceef0"
    for z in ((0.62, 1.05) if far else (0.4, 0.56, 0.72, 0.88, 1.05)):
        r = 0.026 if z > 1 else 0.016
        tube(white, (-x + 0.05, y, z), (x - 0.05, y, z), r, 3 if far else 5)
        for s in (-1, 1):
            tube(white, (s * (x - 0.05), y, z), (s * (x - 0.05), 0, z), r, 3 if far else 5)
    for i in range(2 if far else 4):
        c = -x + 0.05 + i * (BALCONY_W - 0.1) / (1 if far else 3)
        tube(white, (c, y, 0.2), (c, y, 1.05), 0.022, 4)


def stair_jali(far):
    """One floor of pierced screen blocks over a dark stair."""
    x, y, h = STAIR_W / 2, -0.2, FLOOR
    sheet("#3a3431", (-x, -0.02, 0), (STAIR_W, 0, 0), (0, 0, h))
    for s in (-1, 1):
        block(TRIM, tuple(sorted((s * x, s * (x - 0.14)))), (y - 0.04, 0), (0, h), 0 if far else 0.012, "YzZ")
    block(TRIM, (-x + 0.14, x - 0.14), (y - 0.04, 0), (0, 0.24), 0 if far else 0.012, "YxX")
    cols, rows = (4, 3) if far else (8, 9)
    w, z0 = STAIR_W - 0.28, 0.24
    for i in range(1, cols):
        c = -w / 2 + i * w / cols
        block(WALL, (c - 0.04, c + 0.04), (y, -0.03), (z0, h), 0, "YzZ")
    for j in range(1, rows):
        z = z0 + j * (h - z0) / rows
        block(WALL, (-w / 2, w / 2), (y, -0.03), (z - 0.04, z + 0.04), 0, "YxX")
    if not far:  # every other block is closed with a small lozenge
        for i, j in product(range(cols), range(rows)):
            if (i + j) % 2:
                continue
            c, z, r = -w / 2 + (i + 0.5) * w / cols, z0 + (j + 0.5) * (h - z0) / rows, 0.13
            shapes.panel(key(WALL), [(c - r, y + 0.05, z), (c, y + 0.05, z - r), (c + r, y + 0.05, z), (c, y + 0.05, z + r)])


def stair_slit(far):
    """Tall blind tower with one narrow glazed slit and a landing window beside it."""
    b = 0 if far else 0.015
    for a, c in ((-1.05, -0.93), (-0.27, -0.15)):
        block(TRIM, (a, c), (-0.18, 0), (0, FLOOR), b, "YzZ")
    for z in ((0.0,) if far else (0.0, 1.2, 2.4)):
        block(TRIM, (-0.93, -0.27), (-0.08, 0), (z, z + 0.07), 0, "YxX")
    for a, c, z0, z1 in ((0.45, 1.25, 1.52, 1.6), (0.45, 1.25, 2.4, 2.48), (0.37, 0.45, 1.52, 2.48), (1.25, 1.33, 1.52, 2.48)):
        block(TRIM, (a, c), (-0.14, 0), (z0, z1), b, "Y")
    block(SHADE, (-STAIR_W / 2, STAIR_W / 2), (-0.02, 0), (0.02, 0.06), 0, "YxX")  # pour line at each floor


def stair_slit_glass():
    pane(-0.93, -0.27, 0, FLOOR, -0.02)
    pane(0.45, 1.25, 1.6, 2.4, -0.02)


def stair_fins(far):
    """Upright fins in front of full glazing."""
    x, n = STAIR_W / 2, 6 if far else 11
    for i in range(n):
        c = -x + 0.05 + i * (STAIR_W - 0.1) / (n - 1)
        block(TRIM, (c - 0.045, c + 0.045), (-0.34, -0.03), (0, FLOOR), 0 if far else 0.01, "YzZ")
    block(FRAME, (-x, x), (-0.1, 0), (0, 0.22), 0, "YxX")


def stair_fins_glass():
    for i in range(3):
        pane(-STAIR_W / 2 + i * STAIR_W / 3, -STAIR_W / 2 + (i + 1) * STAIR_W / 3, 0, FLOOR, -0.012 - 0.004 * i)


def parapet_rail(far):
    """Low coping with a pipe rail for a roof people use."""
    block(TRIM, (-1, 1), (-0.07, 0.25), (0, 0.08), 0 if far else 0.02, "xX")
    for z in (0.35, 0.62):
        tube(STEEL, (-1, 0.09, z), (1, 0.09, z), 0.026, 3 if far else 5)
    for c in ((0,) if far else (-0.5, 0.5)):
        tube(STEEL, (c, 0.09, 0.08), (c, 0.09, 0.62), 0.026, 4)


def parapet_jali(far):
    """Row of pierced blocks under a second coping."""
    b = 0 if far else 0.015
    block(TRIM, (-1, 1), (-0.06, 0.26), (0, 0.08), b, "xX")
    n = 4 if far else 8
    for i in range(n):
        c = -1 + (i + 0.5) * 2 / n
        block(WALL, (c - 0.05, c + 0.05), (0.02, 0.16), (0.08, 0.46), 0, "zZ")
    block(TRIM, (-1, 1), (-0.09, 0.27), (0.46, 0.56), b, "xX")


def parapet_deep(far):
    """Flat roof slab that sails out past the wall and throws a deep shadow."""
    block(TRIM, (-1, 1), (-0.55, 0.29), (-0.02, 0.17), 0 if far else 0.025, "xX")
    block(SHADE, (-1, 1), (-0.5, -0.46), (-0.05, -0.02), 0, "xXZ")


def fin(far):
    """One floor of upright concrete fin between two bays."""
    block(TRIM, (-0.07, 0.07), (-0.42, 0), (0, FLOOR), 0 if far else 0.018, "YzZ")


def ac_unit(far):
    x, z0, z1, y0, y1 = 0.42, 0, 0.58, -0.44, -0.12
    block("#dcdad2", (-x, x), (y0, y1), (z0, z1), 0 if far else 0.025)
    for s in (-1, 1):
        block(STEEL, (s * 0.3 - 0.02, s * 0.3 + 0.02), (y0 - 0.02, 0), (-0.04, 0), 0, "Y")
    c, r, y = Vector((-0.1, y0 - 0.004, 0.29)), 0.23, Vector((0, -1, 0))
    n = 8 if far else 18
    rim = [c + Vector((math.cos(k * math.tau / n) * r, 0, math.sin(k * math.tau / n) * r)) for k in range(n)]
    shapes.add(key("#4a4c4e"), [c, *rim], [y] * (n + 1), [(0, k + 1, (k + 1) % n + 1) for k in range(n)])
    if far:
        return
    for k in range(3):  # wire guard
        rr = r * (k + 1) / 3
        pts = [c + Vector((math.cos(a * math.tau / 12) * rr, -0.012, math.sin(a * math.tau / 12) * rr)) for a in range(12)]
        for a in range(12):
            tube("#c9c7bf", pts[a], pts[(a + 1) % 12], 0.006, 3)
    for k in range(5):
        block("#a5a39b", (0.2, 0.37), (y0 - 0.006, y0), (0.12 + k * 0.08, 0.145 + k * 0.08), 0, "Y")
    tube("#e6e3da", (0.36, -0.2, 0.1), (0.36, -0.02, -0.5), 0.025, 5)


def drainpipe(far):
    """One floor of downpipe with its clamps."""
    y = -0.1
    tube("#a9a69c", (0, y, 0), (0, y, FLOOR), 0.055, 5 if far else 8)
    if far:
        return
    for z in (0.5, 2.3):
        lathe("#8f8c83", 0, y, [(0.055, z), (0.072, z), (0.072, z + 0.07), (0.055, z + 0.07)], 8)
        block("#8f8c83", (-0.02, 0.02), (y + 0.04, 0), (z, z + 0.07), 0, "yY")


def water_tank(far):
    """Black ribbed roof tank on three concrete blocks. Origin on the roof, in its middle."""
    n, body, z = 8 if far else 16, "#2c2e31", 0.3
    for a in range(3):
        x, y = math.cos(a * math.tau / 3) * 0.5, math.sin(a * math.tau / 3) * 0.5
        block(CONCRETE, (x - 0.18, x + 0.18), (y - 0.18, y + 0.18), (0, 0.31), 0 if far else 0.015, "zZ" if far else "z")
    if far:
        lathe(body, 0, 0, [(0.0, z), (0.88, z), (0.88, z + 1.15), (0.36, z + 1.42), (0.0, z + 1.5)], n)
        return
    profile = [(0.0, z), (0.84, z), (0.88, z + 0.05)]
    for k in range(4):
        lo, step = z + 0.05 + k * 0.275, 0.275
        profile += [(0.88, lo + step * 0.55), (0.84, lo + step * 0.65), (0.84, lo + step * 0.88), (0.88, lo + step)]
    profile += [(0.8, z + 1.28), (0.36, z + 1.42), (0.34, z + 1.5), (0.3, z + 1.53), (0.0, z + 1.55)]
    lathe(body, 0, 0, profile, n)
    tube("#d5d2c8", (0.86, 0, z + 0.2), (1.02, 0, z + 0.2), 0.03, 6)
    tube("#d5d2c8", (1.0, 0, z + 0.22), (1.0, 0, 0), 0.03, 6)


# name: (builder, the wall behind it). The wall is None if unbroken, "bare" if there is none, or the opening's (half width, low, high).
PARTS = {
    "window": (lambda: window(False), (WINDOW_W / 2, 0, WINDOW_H)),
    "window_far": (lambda: window(True), (WINDOW_W / 2, 0, WINDOW_H)),
    "window_glass": (window_glass, "bare"),
    "grille": (grille, "bare"),
    "door": (door, (DOOR_W / 2, 0, DOOR_H)),
    "door_glass": (door_glass, "bare"),
    "corridor": (lambda: corridor(False), (CORRIDOR_W / 2, 0, CORRIDOR_H)),
    "corridor_far": (lambda: corridor(True), (CORRIDOR_W / 2, 0, CORRIDOR_H)),
    "corridor_glass": (corridor_glass, "bare"),
    "balcony": (lambda: balcony(False), None),
    "balcony_far": (lambda: balcony(True), None),
    "stair": (lambda: stair(False), None),
    "stair_far": (lambda: stair(True), None),
    "stair_glass": (stair_glass, "bare"),
    "parapet": (parapet, "bare"),
    "sunshade": (sunshade, None),
    "ac_unit": (lambda: ac_unit(False), None),
    "ac_unit_far": (lambda: ac_unit(True), None),
    "drainpipe": (lambda: drainpipe(False), None),
    "drainpipe_far": (lambda: drainpipe(True), None),
    **{name + end: ((lambda make=make, far=bool(end): make(far)), hole) for name, make, hole in (
        ("tall", tall, (TALL_W / 2, 0, TALL_H)), ("punched", punched, (PUNCH_W / 2, 0, PUNCH_H)), ("grid", grid, (GRID_W / 2, 0, GRID_H)), ("vent", vent, (VENT_W / 2, 0, VENT_H)),
        ("glazing", glazing, None), ("balcony_bars", balcony_bars, None), ("balcony_jali", balcony_jali, None), ("balcony_box", balcony_box, None), ("balcony_tubes", balcony_tubes, None),
        ("stair_jali", stair_jali, None), ("stair_slit", stair_slit, None), ("stair_fins", stair_fins, None),
        ("parapet_rail", parapet_rail, "bare"), ("parapet_jali", parapet_jali, "bare"), ("parapet_deep", parapet_deep, "bare"), ("fin", fin, None),
    ) for end in ("", "_far")},
    "tall_glass": (lambda: pane(-TALL_W / 2, TALL_W / 2, 0, TALL_H, 0.17), "bare"),
    "punched_glass": (lambda: pane(-PUNCH_W / 2, PUNCH_W / 2, 0.1, PUNCH_H, PUNCH_DEEP - 0.03), "bare"),
    "grid_glass": (lambda: pane(-GRID_W / 2, GRID_W / 2, 0, GRID_H, 0.17), "bare"),
    "vent_glass": (lambda: pane(-VENT_W / 2, VENT_W / 2, 0, VENT_H, 0.18), "bare"),
    "glazing_glass": (glazing_glass, "bare"),
    "stair_slit_glass": (stair_slit_glass, "bare"),
    "stair_fins_glass": (stair_fins_glass, "bare"),
    "water_tank": (lambda: water_tank(False), "bare"),
    "water_tank_far": (lambda: water_tank(True), "bare"),
}
#: Most triangles a part may use.
BUDGET = {"_far": 140, "_glass": 60, "": 900}


# ---------------------------------------------------------------- baked ambient occlusion

def hemisphere(count):
    """Evenly spread directions around +Z, denser towards the normal."""
    out = []
    for i in range(count):
        r, a = math.sqrt((i + 0.5) / count), i * 2.399963
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))
    return out


RAYS, REACH, DARKEST = hemisphere(64), 1.1, 0.3


def wall_quads(hole):
    """The wall behind a part, so that parts darken where they meet it."""
    far = 6
    if hole is None:
        return [(-far, far, -far, far)]
    x, lo, hi = hole
    return [(-far, -x, -far, far), (x, far, -far, far), (-x, x, -far, lo), (-x, x, hi, far)]


def occlusion(verts, normals, faces, hole):
    points, polys = list(verts), list(faces)
    if hole != "bare":
        for x0, x1, z0, z1 in wall_quads(hole):
            k = len(points)
            points += [Vector((x0, 0, z0)), Vector((x1, 0, z0)), Vector((x1, 0, z1)), Vector((x0, 0, z1))]
            polys.append((k, k + 1, k + 2, k + 3))
    tree = BVHTree.FromPolygons(points, polys)
    middle = {}
    for f in faces:  # nudge corners into their own face, so rays do not start inside a neighbour
        c = sum((verts[i] for i in f), Vector()) / len(f)
        for i in f:
            middle.setdefault(i, c)
    out = []
    for i, (p, n) in enumerate(zip(verts, normals)):
        turn = Vector((0, 0, 1)).rotation_difference(n)
        start, blocked = p.lerp(middle.get(i, p), 0.03) + n * 0.006, 0
        for ray in RAYS:
            distance = tree.ray_cast(start, turn @ ray, REACH)[3]
            if distance is not None:
                blocked += 1 - distance / REACH
        out.append(DARKEST + (1 - DARKEST) * (1 - blocked / len(RAYS)) ** 1.4)
    return out


# ---------------------------------------------------------------- scene

def reset():
    shapes.parts.clear()
    old = bpy.data.collections.get(NAME)
    if old:
        for o in list(old.objects):
            bpy.data.objects.remove(o)
        bpy.data.collections.remove(old)
    for mesh in [m for m in bpy.data.meshes if not m.users]:
        bpy.data.meshes.remove(mesh)


def material():
    mat = bpy.data.materials.get("kit") or bpy.data.materials.new("kit")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    paint = next((n for n in nodes if n.type == "VERTEX_COLOR"), None) or nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Color"
    mat.node_tree.links.new(paint.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.85
    return mat


def finish():
    global part
    group = bpy.data.collections.new(NAME)
    bpy.context.scene.collection.children.link(group)
    mat = material()
    for slot, (name, (build, hole)) in enumerate(PARTS.items()):
        part = name
        shapes.parts.clear()
        build()
        verts, normals, faces, colours = [], [], [], []
        for k, (v, n, f) in shapes.parts.items():
            hex_colour = k.split("|")[1]
            low, *fade = hex_colour.split(">")  # panes run from one colour at the bottom to another at the top
            rgb = Vector(shapes.linear(low[:7])[:3])
            faces += [tuple(i + len(verts) for i in face) for face in f]
            verts += v
            normals += n
            for p in v:
                at = rgb.lerp(Vector(shapes.linear(fade[0])[:3]), (p.z - float(fade[1])) / (float(fade[2]) - float(fade[1]))) if fade else rgb
                colours.append((*at, 1.0 if hex_colour.endswith("*") else 0.0))
        dark = [1.0] * len(verts) if name.endswith("_glass") else occlusion(verts, normals, faces, hole)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        mesh.materials.append(mat)
        mesh.shade_smooth()
        mesh.normals_split_custom_set_from_vertices([tuple(n) for n in normals])
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i, ((r, g, b, a), k) in enumerate(zip(colours, dark)):
            layer.data[i].color = (r * k, g * k, b * k, a)
        mesh.color_attributes.active_color = layer
        if mesh.validate():
            raise RuntimeError(f"{name} has broken geometry")
        o = bpy.data.objects.new(name, mesh)
        group.objects.link(o)
        # Laid out in rows to look at; export puts them back on the origin.
        o.location = ((slot % 10) * 4.5, -(slot // 10) * 5, 0)
    bpy.context.view_layer.update()


def check():
    total = 0
    for o in bpy.data.collections[NAME].objects:
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        limit = next(v for k, v in BUDGET.items() if o.name.endswith(k))
        size = [round(v, 2) for v in o.dimensions]
        print(f"{o.name:16} {tris:4} triangles  {size}")
        assert tris <= limit, f"{o.name} uses {tris} triangles, more than {limit}"
        for p in o.data.polygons:
            assert all(p.normal.dot(o.data.corner_normals[i].vector) > 0 for i in p.loop_indices), f"flipped face in {o.name}"
        total += tris
    print("all parts", total, "triangles")


def export():
    objects = list(bpy.data.collections[NAME].objects)
    bpy.ops.object.select_all(action="DESELECT")
    places = [o.location.copy() for o in objects]
    for o in objects:
        o.location = (0, 0, 0)
        o.select_set(True)
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
        export_cameras=False, export_lights=False, export_animations=False, export_texcoords=False,
        export_vertex_color="ACTIVE", export_draco_mesh_compression_enable=False,
    )
    for o, p in zip(objects, places):
        o.location = p
    size = os.path.getsize(GLB)
    print("exported", size, "bytes")
    assert size < MAX_BYTES


def build():
    reset()
    finish()
    check()


if __name__ == "__main__":
    build()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    export()
