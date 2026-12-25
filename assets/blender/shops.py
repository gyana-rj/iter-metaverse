"""Builds the four campus shops and exports shops.glb: DAHI (ice), MAMAN MOMOS, BOOK ISLAND and GAYATRI, each with a simple version for far away, and the things their keepers hold.

Run it:  blender --background --python assets/blender/shops.py

Every shop is modelled at the origin: X runs along its front, Y into the shop (customers stand at Y < 0), Z up. packages/shared/src/shops.ts places
them and holds their solid parts. Signs, menus and every other word are drawn by the game (apps/web/src/shops/boards.ts), and so is the ice.

The fourth colour channel of each vertex holds (10 * finish + lamp) / 100: the finish is 0 matt, 1 steel, 2 glossy or wet, and lamp is how much light the
shop's own lamps throw there at night.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import Part, loft, oval, rounded, tube  # noqa: E402

NAME = "SHOPS"
MAX_BYTES, MAX_NEAR, MAX_FAR = 1_500_000, 12_500, 1_000
MATT, STEEL, GLOSS, BRIGHT = 0, 1, 2, 9
FAR = False  # while the simple versions are being made
rnd = random.Random(7)


# ---------------------------------------------------------------- pieces

def box(x0, x1, y0, y1, z0, z1, shade, finish=MATT):
    return smooth.block((x0, x1), (y0, y1), (z0, z1), shade=shade, region=finish)


def soft(x0, x1, y0, y1, z0, z1, r, shade, finish=MATT):
    return box(x0, x1, y0, y1, z0, z1, shade, finish) if FAR else rounded((x0, x1), (y0, y1), (z0, z1), r, 1, shade=shade, region=finish)


def drum(x, y, rows, shade, finish=MATT, n=14, caps=(True, True)):
    """Round thing standing at x, y, from (height, radius) rows."""
    return loft([oval((x, y, z), (r, 0, 0), (0, r, 0), 6 if FAR else n) for z, r in rows], shade=shade, region=finish, caps=caps)


def pipe(path, r, shade, finish=MATT, n=6):
    d = Vector(path[1]) - Vector(path[0])
    return tube(path, r, 4 if FAR else n, (0, 1, 0) if abs(d.normalized().z) > 0.9 else (0, 0, 1), shade=shade, region=finish)


def sheet(o, a, b, na, nb, shade, finish=MATT, lift=None):
    """A grid from corner `o` along `a` and `b`. `lift(i, j)` moves its points, `shade` may be a function of the point."""
    o, a, b = Vector(o), Vector(a), Vector(b)
    if FAR and not lift:
        na, nb = 1, 1
    verts = [o + a * (i / na) + b * (j / nb) + (Vector(lift(i / na, j / nb)) if lift else Vector()) for j in range(nb + 1) for i in range(na + 1)]
    p = Part(verts, [(j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i) for j in range(nb) for i in range(na)], shade=1.0 if callable(shade) else shade, region=finish)
    if callable(shade):
        p.shades = [shade(v) for v in p.verts]
    return p


def wall(x0, x1, y0, y1, z0, z1, shade):
    """A box whose large faces are split up, so that dirt and light can lie on them."""
    m = 0.55
    nx, ny, nz = (max(1, round(d / m)) for d in (x1 - x0, y1 - y0, z1 - z0))
    X, Y, Z = (x1 - x0, 0, 0), (0, y1 - y0, 0), (0, 0, z1 - z0)
    return [sheet((x0, y0, z0), X, Z, nx, nz, shade), sheet((x0, y1, z0), X, Z, nx, nz, shade), sheet((x0, y0, z0), Y, Z, ny, nz, shade), sheet((x1, y0, z0), Y, Z, ny, nz, shade), sheet((x0, y0, z1), X, Y, nx, ny, shade)]


def ball(x, y, z, r, shade, finish=MATT, flat=1.0, n=8):
    return loft([oval((x, y, z + r * flat * math.sin(a)), (r * math.cos(a), 0, 0), (0, r * math.cos(a), 0), n) for a in (math.radians(d) for d in (-70, -25, 25, 70))], shade=shade, region=finish)


def turned(parts, x, y, yaw):
    """Moves parts made round the origin to x, y and turns them."""
    c, s = math.cos(yaw), math.sin(yaw)
    for p in parts:
        p.move(lambda v: (x + c * v.x - s * v.y, y + s * v.x + c * v.y, v.z))
    return parts


def worn(parts, amount=1.0):
    """Dust near the ground, stains and uneven paint."""
    for p in parts:
        if p.region == BRIGHT:
            continue
        for i, v in enumerate(p.verts):
            n = noise.noise(v * 1.7) * 0.10 + noise.noise(v * 6.3 + Vector((3, 1, 7))) * 0.07
            low = 0.30 * math.exp(-max(0, v.z) / 0.16)
            k = 1 - amount * (0.05 + low) + amount * n
            p.shades[i] = p.shades[i] * k + Vector((0.030, 0.022, 0.013)) * amount * low
    return parts


# ---------------------------------------------------------------- DAHI, the ice shop

TEAL, RUST, TIN, JUTE, DUST, PLANK = "#2f8f97", "#8a4a2a", "#7f97a6", "#9a7a4c", "#d9b87e", "#7a5636"


def tin(x0, x1, y0, z0, y1, z1, shade, rust=1.0):
    """Corrugated roofing with rust along its edges."""
    waves = round((x1 - x0) / 0.17)
    n = 10 if FAR else waves * 4

    def paint(v):
        r = noise.noise(Vector((v.x * 2.2, v.y * 1.1, 4))) + 0.55 * smooth.ease(0.45, 0.0, min(v.y - y0, y1 - v.y))
        k = smooth.ease(0.25, 0.6, r * rust)
        return smooth.linear(shade).lerp(smooth.linear(RUST), k)
    p = sheet((x0, y0, z0), (x1 - x0, 0, 0), (0, y1 - y0, z1 - z0), n, 1 if FAR else 6, 1.0, STEEL if rust < 0.5 else MATT, lift=lambda a, b: (0, 0, 0 if FAR else 0.022 * math.sin(a * waves * math.tau)))
    p.shades = [paint(v) for v in p.verts]
    return p


def sacking(x0, x1, y0, y1, z, drop=0.0, n=9):
    """Wet jute, wrinkled, and hanging over the front by `drop`."""
    def lift(a, b):
        w = 0.014 * noise.noise(Vector((a * 7, b * 7, x0))) + 0.012
        hang = max(0, 0.22 - b) / 0.22 if drop else 0
        return (0.03 * noise.noise(Vector((b * 5, 2, x0))) * (abs(a - 0.5) * 2), hang * 0.10, w - drop * hang ** 0.8)
    p = sheet((x0, y0, z), (x1 - x0, 0, 0), (0, y1 - y0, 0), n, n, 1.0, MATT, lift)
    p.shades = [smooth.linear(JUTE) * (0.62 + 0.25 * noise.noise(v * 9) + (0.10 if i % 2 else 0)) for i, v in enumerate(p.verts)]
    return p


def heap(x, y, z, r, h):
    """A loose heap of sawdust."""
    p = loft([[Vector((x + math.cos(a) * q * (1 + 0.22 * noise.noise(Vector((math.cos(a) * 2 + x, math.sin(a) * 2, y)))), y + math.sin(a) * q * 0.8, z + h * (1 - q / r) ** 1.2)) for a in [math.tau * k / 11 for k in range(11)]] for q in (r, r * 0.72, r * 0.42, r * 0.12)], caps=(False, True))
    p.shades = [smooth.linear(DUST) * (0.85 + 0.35 * noise.noise(v * 23)) for v in p.verts]
    return p


def hook(x, y, z):
    return pipe([(x, y, z), (x, y, z - 0.16), (x, y - 0.035, z - 0.21), (x, y - 0.075, z - 0.19), (x, y - 0.085, z - 0.15)], 0.006, "#8d9298", STEEL, 5)


def tongs(x, y, z):
    """The big scissor tongs ice is carried with."""
    out = []
    for s in (1, -1):
        out.append(pipe([(x + 0.05 * s, y, z), (x + 0.10 * s, y, z - 0.10), (x - 0.01 * s, y, z - 0.26), (x - 0.17 * s, y, z - 0.42), (x - 0.15 * s, y, z - 0.58), (x - 0.06 * s, y, z - 0.63)], 0.0085, "#6f7378", STEEL, 5))
    return out


def dahi():
    big = [sheet((-1.9, -0.5, 0.05), (3.8, 0, 0), (0, 3.5, 0), 14, 13, lambda v: smooth.linear("#8f8d88") * (0.9 + 0.3 * noise.noise(v * 3))), box(-1.9, 1.9, -0.5, 3.0, 0, 0.049, "#85837e")]
    low, high = "#2f8f97", "#cfe4e2"
    for x0, x1, y0, y1 in ((-1.9, 1.9, 2.88, 3.0), (-1.9, -1.78, 1.5, 2.88), (1.78, 1.9, 1.5, 2.88)):
        big += wall(x0, x1, y0, y1, 0.05, 1.15, low) + wall(x0, x1, y0, y1, 1.15, 2.42, high)
    big += [tin(-2.1, 2.1, -0.48, 2.83, 3.2, 2.42, TIN)]
    big += [pipe([(x, 0.02, 0.05), (x, 0.02, 2.77)], 0.035, "#4b6a78", STEEL, 8) for x in (-1.82, 1.82)]
    big += [box(-1.95, 1.95, -0.02, 0.05, 2.70, 2.77, PLANK), box(-1.95, 1.95, 1.45, 1.52, 2.55, 2.61, PLANK)]
    # The board above the front, which the game writes on.
    big += [box(-1.86, 1.86, -0.56, -0.50, 2.32, 3.16, "#0e4a63"), box(-1.80, -1.74, -0.5, 0.02, 2.62, 2.66, PLANK), box(1.74, 1.80, -0.5, 0.02, 2.62, 2.66, PLANK)]
    # The bench a block is sawn on.
    big += [box(0.28, 1.62, 0.55, 1.30, 0.46, 0.54, PLANK)]
    if FAR:
        return big, []
    small = [box(x, x + 0.09, y, y + 0.09, 0.05, 0.46, PLANK) for x in (0.33, 1.48) for y in (0.60, 1.16)]
    small += [sacking(-1.72, 0.12, 0.12, 1.15, 0.055, n=12), sacking(-1.66, 0.02, 1.35, 2.45, 0.055, n=9), sacking(0.24, 1.66, 0.50, 1.34, 0.545, drop=0.20, n=10)]
    # Puddles on the floor, dark and shining.
    for x, y, r in ((0.55, 0.05, 0.62), (-0.75, -0.18, 0.50), (1.25, 1.75, 0.42), (-0.1, 1.22, 0.35), (1.35, -0.2, 0.3)):
        ring = [Vector((x + math.cos(a) * r * (1 + 0.35 * noise.noise(Vector((math.cos(a) * 1.6, math.sin(a) * 1.6, x * 3)))), y + math.sin(a) * r * 0.6, 0.0545)) for a in [math.tau * k / 18 for k in range(18)]]
        small.append(Part([*ring, Vector((x, y, 0.0545))], [(k, (k + 1) % 18, 18) for k in range(18)], shade="#3d4144", region=GLOSS))
    small += [heap(0.62, 0.42, 0.05, 0.27, 0.09), heap(1.30, 0.40, 0.05, 0.20, 0.06), heap(-1.35, 2.62, 0.05, 0.34, 0.24), heap(-0.78, 0.13, 0.05, 0.17, 0.035), heap(1.02, 1.05, 0.555, 0.15, 0.035)]
    for _ in range(70):  # loose chips of it everywhere
        x, y, a = rnd.uniform(-1.7, 1.75), rnd.uniform(-0.4, 2.5), rnd.uniform(0, 6)
        d = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(0.008, 0.02)
        q = Vector((x, y, 0.062))
        small.append(Part([q + d, q + Vector((-d.y, d.x, 0.004)), q - d], [(0, 1, 2)], shade=DUST))
    # A steel tub on a crate; the game fills it with cubes.
    for z in (0.08, 0.20, 0.32):
        small += [box(-1.72, -1.02, -0.32, -0.29, z, z + 0.09, "#b98d56"), box(-1.72, -1.02, 0.29, 0.32, z, z + 0.09, "#b98d56"), box(-1.72, -1.69, -0.29, 0.29, z, z + 0.09, "#a97e4a"), box(-1.05, -1.02, -0.29, 0.29, z, z + 0.09, "#a97e4a")]
    small += [box(-1.70, -1.04, -0.30, 0.30, 0.41, 0.43, "#b98d56")]
    small.append(drum(-1.37, 0.0, [(0.43, 0.22), (0.47, 0.235), (0.66, 0.305), (0.675, 0.32), (0.685, 0.31), (0.665, 0.295), (0.50, 0.23)], "#c9ced3", STEEL, 20, caps=(True, True)))
    small += [pipe([(-1.37 + 0.31 * s, -0.05, 0.60), (-1.37 + 0.36 * s, 0, 0.60), (-1.37 + 0.31 * s, 0.05, 0.60)], 0.008, "#aab0b6", STEEL, 5) for s in (1, -1)]
    # Hooks and tongs along the back wall.
    small.append(pipe([(-1.6, 2.80, 2.02), (1.6, 2.80, 2.02)], 0.014, "#6b7076", STEEL))
    small += [hook(x, 2.77, 2.02) for x in (-1.4, -1.15, -0.05, 0.2, 1.35)] + tongs(-0.6, 2.75, 1.99) + tongs(0.8, 2.75, 1.99)
    # A spare saw on the wall, a drum of water, a broom, a hose and the scale.
    small += [Part([(1.05, 2.86, 1.05), (1.68, 2.86, 1.28), (1.68, 2.86, 1.40), (1.05, 2.86, 1.30)], [(0, 1, 2, 3)], shade="#b8bdc2", region=STEEL), box(0.92, 1.07, 2.83, 2.87, 1.05, 1.31, PLANK)]
    small.append(drum(1.50, 2.52, [(0.05, 0.23), (0.10, 0.25), (0.33, 0.25), (0.35, 0.26), (0.37, 0.25), (0.62, 0.25), (0.66, 0.26), (0.67, 0.2)], "#2a62a8", GLOSS, 16))
    small += [pipe([(-1.66, 2.70, 0.35), (-1.60, 2.80, 1.55)], 0.013, "#b98d56"), loft([oval((-1.67, 2.68, z), (a, 0, 0), (0, 0.03, 0), 8) for z, a in ((0.06, 0.12), (0.2, 0.09), (0.38, 0.025))], shade="#a88b4e")]
    small.append(tube([(1.66 - 0.3 * t + 0.12 * math.sin(t * 5), 2.2 - 0.62 * t, 0.068) for t in [i / 3 for i in range(11)]], 0.013, 5, shade="#3f8a4a", region=GLOSS))
    small += [pipe([(-0.28, 1.45, 2.56), (-0.28, 1.45, 2.05)], 0.006, "#8d9298", STEEL, 5), loft([oval((-0.28, y, 1.92), (0.14, 0, 0), (0, 0, 0.14), 18) for y in (1.42, 1.48)], shade="#e9e4d6"), loft([oval((-0.28, y, 1.92), (0.152, 0, 0), (0, 0, 0.152), 18) for y in (1.43, 1.50)], shade="#b4291f", region=GLOSS), box(-0.285, -0.275, 1.412, 1.42, 1.92, 2.03, "#1c1c1c"), hook(-0.28, 1.45, 1.80)]
    # Sacks of sawdust against the left wall.
    small += [loft([oval((-1.50, 2.12, z), (a, 0, 0), (0, b, 0), 12, 0, 2.6) for z, a, b in ((0.05, 0.20, 0.16), (0.14, 0.24, 0.20), (0.36, 0.23, 0.19), (0.50, 0.19, 0.16), (0.55, 0.21, 0.18), (0.52, 0.17, 0.14))], shade="#c4ab7c"), heap(-1.50, 2.12, 0.50, 0.15, 0.06)]
    small += [box(-0.62, 0.62, 1.47, 1.51, 2.50, 2.54, "#d9dadb"), box(-0.58, 0.58, 1.44, 1.47, 2.47, 2.50, "#ffffff", BRIGHT)]
    return big, small


# ---------------------------------------------------------------- MAMAN MOMOS, the stall

RED, SAFFRON, CREAM, ALU = "#c02a20", "#f0a52a", "#f6ead0", "#c4c8cc"


def steamer(x, y, z, tiers, lid=True, r=0.25):
    """Aluminium pot with perforated trays stacked on it."""
    rows = [(z, r * 0.92), (z + 0.02, r), (z + 0.15, r), (z + 0.16, r * 1.06), (z + 0.175, r * 1.06)]
    parts = [drum(x, y, rows, ALU, STEEL, 20)]
    for i in range(tiers):
        a = z + 0.178 + i * 0.105
        parts.append(drum(x, y, [(a, r * 0.98), (a + 0.085, r * 0.98), (a + 0.088, r * 1.05), (a + 0.102, r * 1.05), (a + 0.102, r * 0.95), (a + 0.07, r * 0.95)], ALU, STEEL, 20))
        if not FAR:
            parts += [pipe([(x + s * r * 0.98, y - 0.05, a + 0.05), (x + s * (r + 0.05), y, a + 0.05), (x + s * r * 0.98, y + 0.05, a + 0.05)], 0.007, "#8d9298", STEEL, 5) for s in (1, -1)]
    top = z + 0.178 + tiers * 0.105
    if lid:
        parts += [p.move(lambda v: (v.x + x, v.y + y, v.z + top)) for p in lid_parts(r)]
    return parts, top


def lid_parts(r=0.25):
    return [drum(0, 0, [(0, r * 1.05), (0.02, r * 1.05), (0.05, r * 0.9), (0.085, r * 0.55), (0.10, r * 0.12)], ALU, STEEL, 20), drum(0, 0, [(0.098, 0.012), (0.12, 0.012), (0.125, 0.03), (0.145, 0.03), (0.152, 0.015)], "#26282b", GLOSS, 8)]


def momo(x, y, z, turn, shade="#f3e8cf", r=0.036):
    """A pleated dumpling."""
    n = 10
    ring = lambda q, h, p: [Vector((x + math.cos(a + turn) * q * (1 + p * (k % 2)), y + math.sin(a + turn) * q * (1 + p * (k % 2)), z + h)) for k, a in enumerate(math.tau * j / n for j in range(n))]
    return loft([ring(r * 0.8, 0, 0), ring(r * 1.05, r * 0.45, 0), ring(r * 0.72, r * 0.95, 0.14), ring(r * 0.18, r * 1.22, 0.3)], shade=shade, region=GLOSS)


def stool(x, y, shade):
    parts = [drum(x, y, [(0.42, 0.155), (0.445, 0.165), (0.455, 0.15)], shade, GLOSS, 14)]
    for a in (0.785, 2.356, 3.927, 5.498):
        c, s = math.cos(a), math.sin(a)
        parts.append(tube([(x + c * 0.12, y + s * 0.12, 0.43), (x + c * 0.17, y + s * 0.17, 0.0)], [(0.030, 0.012), (0.024, 0.012)], 4, (c, s, 0), shade=shade, region=GLOSS))
    parts.append(drum(x, y, [(0.17, 0.152), (0.20, 0.150)], shade, GLOSS, 14, caps=(False, False)))
    return parts


def awning(x0, x1, y0, z0, y1, z1, stripes, a, b, drop):
    """Striped cloth from a back edge (y1, z1) to a scalloped front edge."""
    parts, w, m = [], (x1 - x0) / stripes, 1 if FAR else 4
    for i in range(stripes):
        shade = a if i % 2 else b
        x = x0 + i * w
        sag = lambda s, t: (0, 0, -0.05 * math.sin(math.pi * t) - 0.012 * math.sin(math.pi * s))
        parts.append(sheet((x, y0, z0), (w, 0, 0), (0, y1 - y0, z1 - z0), 1 if FAR else 2, m, shade, MATT, sag))
        n = 2 if FAR else 6
        edge = [Vector((x + w * k / n, y0 - 0.004, z0)) for k in range(n + 1)]
        parts.append(Part([*edge, *(e - Vector((0, 0.01 * math.sin(k * 3 + i), drop * (0.55 + 0.45 * math.sin(math.pi * k / n)))) for k, e in enumerate(edge))], [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], shade=shade))
    return parts


def momos():
    big = [box(-1.5, 1.5, -0.1, 2.2, 0, 0.03, "#8c867c")]
    big += wall(-1.35, 1.35, 0.35, 1.0, 0.20, 0.90, RED) + [box(-1.352, 1.352, 0.348, 0.352, 0.80, 0.86, SAFFRON), box(-1.46, 1.46, 0.27, 1.08, 0.90, 0.94, ALU, STEEL)]
    big += [pipe([(x, y, 0.2 if y < 1.2 else 0.03), (x, y, z)], 0.02, "#d9d4c8", STEEL) for x in (-1.42, 1.42) for y, z in ((0.31, 2.36), (1.5, 2.58))]
    big += awning(-1.62, 1.62, -0.45, 2.28, 1.62, 2.62, 13, RED, CREAM, 0.17)
    big += [box(-1.5, 1.5, 0.20, 0.25, 2.50, 3.06, "#7d1712"), box(-1.4, -1.36, 0.2, 0.32, 2.3, 2.52, "#7d1712"), box(1.36, 1.4, 0.2, 0.32, 2.3, 2.52, "#7d1712")]
    # A tarpaulin behind, and a table in front of it.
    big += [sheet((-1.45, 2.15, 0.5), (2.9, 0, 0), (0, -0.55, 2.05), 12, 6, "#2c6aa0", MATT, lambda a, b: (0, 0.05 * math.sin(a * 19 + b * 3) * (1 - b), 0)), box(-1.2, 1.2, 1.78, 2.12, 0.72, 0.76, "#9c7748")]
    pot, _ = steamer(-1.02, 0.68, 1.03, 3)
    open_pot, top = steamer(-0.36, 0.68, 1.03, 2, lid=False)
    big += pot + open_pot
    if FAR:
        return big, []
    assert abs(top - 1.418) < 0.001  # the cook's lid rests here: apps/web/src/shops/keepers.ts
    small = [box(x, x + 0.05, y, y + 0.05, 0.03, 0.72, "#7a5636") for x in (-1.17, 1.12) for y in (1.8, 2.05)]
    for x in (-1.12, 1.12):  # cart wheels
        for y in (0.42, 0.93):
            small.append(loft([oval((x, y + d, 0.19), (r, 0, 0), (0, 0, r), 16) for d, r in ((-0.025, 0.13), (-0.025, 0.16), (0.025, 0.16), (0.025, 0.13))], shade="#23242a"))
            small.append(loft([oval((x, y + d, 0.19), (r, 0, 0), (0, 0, r), 10) for d, r in ((-0.03, 0.125), (0.03, 0.125))], shade=SAFFRON))
    for x in (-1.02, -0.36):  # burners
        small += [drum(x, 0.68, [(0.94, 0.16), (0.97, 0.17), (0.99, 0.10)], "#2a2b2e", MATT, 12), *(box(x + 0.19 * c - 0.012, x + 0.19 * c + 0.012, 0.68 + 0.19 * s - 0.012, 0.68 + 0.19 * s + 0.012, 0.94, 1.03, "#2a2b2e") for c, s in ((1, 0), (-1, 0), (0, 1), (0, -1))), drum(x, 0.68, [(0.995, 0.09), (1.015, 0.07)], "#4a86ff", BRIGHT, 10)]
    tray = [(0, 0)] + [(0.085, math.tau * k / 6) for k in range(6)] + [(0.175, math.tau * k / 12 + 0.2) for k in range(12)]
    small += [momo(-0.36 + math.cos(a) * d, 0.68 + math.sin(a) * d, top - 0.028, a * 1.7) for d, a in tray]
    small += [drum(-0.36, 0.68, [(top - 0.034, 0.236), (top - 0.03, 0.236)], "#8d8f8a", STEEL, 18)]
    # Chutney in a steel bowl with a ladle, mayonnaise, bottles, plates, a plate made up to show.
    small += [drum(0.22, 0.62, [(0.94, 0.09), (1.03, 0.15), (1.05, 0.155), (1.045, 0.145), (1.0, 0.12)], ALU, STEEL, 16), drum(0.22, 0.62, [(1.025, 0.138), (1.028, 0.138)], "#b81f12", GLOSS, 16), pipe([(0.20, 0.62, 1.03), (0.33, 0.70, 1.22)], 0.008, ALU, STEEL, 5)]
    for x, shade in ((0.44, "#c32217"), (0.53, "#f4efe0"), (0.62, "#3f8a3a")):
        small.append(drum(x, 0.86, [(0.94, 0.035), (1.09, 0.035), (1.11, 0.02), (1.15, 0.006)], shade, GLOSS, 9))
    for x, n in ((0.86, 9), (1.10, 6)):
        for i in range(n):
            z = 0.945 + i * 0.012
            small.append(drum(x + rnd.uniform(-0.006, 0.006), 0.80, [(z, 0.075), (z + 0.014, 0.10), (z + 0.016, 0.092)], "#efeadd" if i % 2 else "#dfe4e2", MATT, 12, caps=(True, False)))
    small.append(drum(0.98, 0.45, [(0.945, 0.08), (0.965, 0.115), (0.968, 0.105), (0.951, 0.075)], "#dfe4e2", MATT, 14))
    small += [momo(0.98 + math.cos(a) * 0.055, 0.45 + math.sin(a) * 0.055, 0.952, a, r=0.03) for a in (math.tau * k / 5 for k in range(5))] + [drum(0.98, 0.45, [(0.952, 0.025), (0.964, 0.02)], "#b81f12", GLOSS, 8)]
    # Under and behind: gas, water, flour, onions, a bin.
    small += [drum(1.18, 1.38, [(0.03, 0.14), (0.05, 0.155), (0.45, 0.155), (0.52, 0.12), (0.54, 0.05), (0.60, 0.05)], "#b3261d", GLOSS, 16), drum(1.18, 1.38, [(0.60, 0.10), (0.63, 0.10)], "#b3261d", GLOSS, 14, caps=(False, False)), tube([(1.18, 1.38, 0.6), (0.95, 1.25, 0.72), (0.55, 1.12, 0.62), (0.1, 1.02, 0.80)], 0.011, 5, shade="#e07b1f")]
    small += [drum(-0.95, 1.95, [(0.76, 0.12), (0.79, 0.135), (1.02, 0.135), (1.08, 0.05), (1.13, 0.04)], "#6fa9d8", GLOSS, 14), loft([oval((-0.45, 1.95, z), (a, 0, 0), (0, b, 0), 12, 0, 2.6) for z, a, b in ((0.76, 0.17, 0.11), (0.84, 0.19, 0.13), (1.0, 0.17, 0.12), (1.07, 0.12, 0.08), (1.10, 0.14, 0.09))], shade="#e9e2d0")]
    small += [box(0.1, 0.6, 1.82, 2.08, 0.76, 0.92, "#2f7d4f")] + [ball(0.16 + (k % 6) * 0.077, 1.87 + (k // 6) * 0.08, 0.94, 0.042, "#b0566a" if k % 3 else "#c98a4a", GLOSS, 0.85, 7) for k in range(18)]
    small += [drum(-1.25, 1.55, [(0.03, 0.15), (0.40, 0.17), (0.41, 0.16), (0.36, 0.155)], "#4d6b52", GLOSS, 12)]
    small += stool(0.62, -0.28, "#c8362b") + stool(1.16, -0.22, "#2f6fb5")
    # The menu on its stand.
    small += [box(-1.96, -1.54, -0.02 - 0.012, 0.012, 0.12, 1.10, "#3a2a1e").move(lambda v: (v.x, v.y - 0.10 + v.z * 0.16, v.z)), box(-1.96, -1.54, -0.012, 0.012, 0.0, 1.08, "#3a2a1e").move(lambda v: (v.x, v.y + 0.30 - v.z * 0.2, v.z))]
    small += [ball(-1.5 + 3 * (k + 0.5) / 9, -0.40, 2.08 - 0.045 * math.sin(k * 1.9) ** 2, 0.026, "#ffd9a0", BRIGHT, 1.2, 6) for k in range(9)] + [pipe([(-1.55, -0.40, 2.14), (0, -0.40, 2.09), (1.55, -0.40, 2.14)], 0.004, "#22201e", MATT, 4)]
    return big, small


# ---------------------------------------------------------------- BOOK ISLAND, the Xerox shop

OCHRE, BLUE, PAPER, SHELL, GREY = "#dda63a", "#1f4f8f", "#f4f1e8", "#dcdad2", "#8f959c"


def room(w, d, h, outside, inside, base):
    """Three walls and a flat roof that reaches out over the customers."""
    x = w / 2
    big = [sheet((-x, -0.05, 0.10), (w, 0, 0), (0, d, 0), 8, 7, "#9c968b"), box(-x - 0.05, x + 0.05, -0.12, d, 0, 0.099, base)]
    for a, b in ((-x, -x + 0.12), (x - 0.12, x)):
        big += wall(a, b, 0.12, d, 0.10, h, outside)
        s = a + 0.121 if a < 0 else b - 0.121
        big.append(sheet((s, 0.14, 0.10), (0, d - 0.26, 0), (0, 0, h - 0.1), 6, 6, inside))
    big += wall(-x, x, d - 0.12, d, 0.10, h, outside) + [sheet((-x + 0.12, d - 0.121, 0.10), (w - 0.24, 0, 0), (0, 0, h - 0.1), 7, 6, inside)]
    big += [box(-x - 0.12, x + 0.12, -0.62, d + 0.1, h, h + 0.11, "#c9c2b2")]
    return big


def copier(x, y, turn, tall=0.98):
    """A floor-standing photocopier, its front towards -Y before it is turned."""
    s = [soft(-0.32, 0.32, -0.30, 0.30, 0.0, tall - 0.14, 0.025, SHELL), box(-0.34, 0.34, -0.31, 0.31, tall - 0.14, tall - 0.03, "#eceae4")]
    if not FAR:
        s += [box(-0.30, 0.30, -0.309, -0.302, z, z + 0.004, "#77797c") for z in (0.12, 0.27, 0.42)] + [box(-0.08, 0.08, -0.316, -0.30, z, z + 0.018, "#6d7075") for z in (0.21, 0.36, 0.51)]
        s += [box(-0.30, 0.30, -0.20, 0.27, tall - 0.03, tall - 0.026, "#22282c", GLOSS), soft(-0.31, 0.31, -0.19, 0.29, tall - 0.012, tall + 0.045, 0.015, "#e4e2da")]
        s += [box(-0.18, 0.24, -0.02, 0.26, tall + 0.045, tall + 0.12, "#cfcdc6"), Part([(-0.16, 0.0, tall + 0.125), (0.10, 0.0, tall + 0.125), (0.10, 0.36, tall + 0.24), (-0.16, 0.36, tall + 0.24)], [(0, 1, 2, 3)], shade=PAPER)]
        s += [box(0.02, 0.31, -0.36, -0.29, tall - 0.10, tall - 0.045, "#2d3338", GLOSS), box(0.05, 0.16, -0.362, -0.355, tall - 0.09, tall - 0.055, "#7fd0e8", BRIGHT), box(0.24, 0.27, -0.364, -0.355, tall - 0.085, tall - 0.06, "#3fae4a", BRIGHT)]
        s += [box(-0.52, -0.32, -0.20, 0.20, 0.52, 0.535, "#b9b7b0")] + [box(-0.50 + k * 0.004, -0.33, -0.15, 0.15 - k * 0.004, 0.535 + k * 0.006, 0.540 + k * 0.006, PAPER) for k in range(4)]
    return turned(s, x, y, turn)


REAMS = ("#3d6fb0", "#c9463a", "#3f9a5a", "#e2b23c", "#7a4f9c")


def ream(x, y, z, shade, turn=0.0):
    return turned([box(-0.15, 0.15, -0.105, 0.105, z, z + 0.05, PAPER), box(-0.151, 0.151, -0.106, 0.106, z + 0.008, z + 0.043, shade)], x, y, turn)


def hanging(x, y, z, w, h, shade, lines=5):
    """A bundle of notes on the string: a clip and a few lines of writing."""
    s = [box(x - w / 2 + k * 0.004, x + w / 2 + k * 0.004, y + k * 0.006, y + k * 0.006 + 0.003, z - h - k * 0.007, z, PAPER if k else shade) for k in range(3)]
    s += [box(x - w * 0.38, x + w * (0.38 - 0.2 * ((k * 7) % 3) / 2), y - 0.002, y, z - 0.09 - k * h * 0.13, z - 0.075 - k * h * 0.13, "#39414f" if k else "#8c1f1a") for k in range(lines)]
    return s + [box(x - 0.018, x + 0.018, y - 0.008, y + 0.022, z - 0.02, z + 0.025, "#c9463a", GLOSS)]


def books():
    big = room(3.6, 3.2, 2.62, OCHRE, "#efe7d2", BLUE)
    big += wall(-1.80, -1.62, 0.02, 0.14, 0.10, 2.62, BLUE) + wall(1.62, 1.80, 0.02, 0.14, 0.10, 2.62, BLUE)
    big += [box(-1.84, 1.84, -0.70, -0.62, 2.50, 3.28, BLUE), box(-1.62, 1.62, 0.14, 0.42, 2.34, 2.62, GREY, STEEL)]
    big += [box(-1.62, 0.52, 0.22, 0.70, 0.10, 0.94, "#b07c46"), box(-1.64, 0.55, 0.18, 0.74, 0.94, 0.98, "#e4dfd2", GLOSS), box(-1.62, 0.52, 0.214, 0.22, 0.10, 0.22, "#5b3d25")]
    big += copier(1.08, 0.62, 0.0)
    if FAR:
        return big, []
    small = [box(-1.62, 1.62, 0.13, 0.145, 2.34 + k * 0.055, 2.352 + k * 0.055, "#6d7278", STEEL) for k in range(5)]
    small += copier(1.30, 2.05, -math.pi / 2)
    # Shelves of paper at the back.
    small += [box(-0.30, 1.0, 2.72, 3.08, z, z + 0.025, "#a77a49") for z in (0.55, 1.0, 1.45, 1.9)] + [box(x, x + 0.025, 2.72, 3.08, 0.1, 2.2, "#8d6238") for x in (-0.32, 0.34, 1.0)]
    for z in (0.10, 0.575, 1.025, 1.475, 1.925):
        for x in (-0.13, 0.19, 0.53, 0.84):
            for k in range(rnd.randint(2, 6)):
                small += ream(x, 2.88 + rnd.uniform(-0.015, 0.015), z + k * 0.052, REAMS[(int(x * 10) + int(z * 10)) % 5], rnd.uniform(-0.04, 0.04))
    # The computer, at its own desk on the left.
    small += [box(-1.66, -0.75, 1.95, 2.55, 0.76, 0.80, "#a77a49"), *(box(x, x + 0.05, y, y + 0.05, 0.1, 0.76, "#6d4a2a") for x in (-1.64, -0.82) for y in (1.98, 2.48))]
    small += turned([box(-0.27, 0.27, -0.02, 0.03, 0.94, 1.28, "#1f2226", GLOSS), box(-0.25, 0.25, -0.024, -0.02, 0.96, 1.26, "#bfe0f2", BRIGHT), box(-0.24, 0.10, -0.026, -0.024, 1.20, 1.24, "#2a5fa5", BRIGHT), box(-0.20, 0.02, -0.026, -0.024, 1.00, 1.17, "#ffffff", BRIGHT), box(-0.03, 0.03, 0.0, 0.05, 0.81, 0.96, "#1f2226"), box(-0.13, 0.13, -0.08, 0.10, 0.80, 0.815, "#1f2226")], -1.22, 2.36, -0.35)
    small += turned([box(-0.22, 0.22, -0.07, 0.07, 0.80, 0.82, "#2a2d31"), *(box(-0.205 + k * 0.034, -0.180 + k * 0.034, -0.055 + r * 0.036, -0.030 + r * 0.036, 0.82, 0.827, "#50555c") for k in range(12) for r in range(3))], -1.18, 2.08, -0.35) + [ball(-0.86, 2.1, 0.81, 0.032, "#2a2d31", GLOSS, 0.6, 7)]
    small += [box(-1.60, -1.40, 2.05, 2.50, 0.12, 0.56, "#2a2d31"), box(-1.42, -1.398, 2.07, 2.12, 0.46, 0.48, "#49d86a", BRIGHT)]
    # On the counter: the spiral binder with its lever, coils, a stapler, bound books and loose sheets.
    small += [soft(-0.62, -0.18, 0.34, 0.62, 0.98, 1.06, 0.015, "#3c5a7d"), soft(-0.60, -0.20, 0.48, 0.62, 1.06, 1.19, 0.03, "#4a6b92"), pipe([(-0.16, 0.55, 1.08), (-0.14, 0.52, 1.30), (-0.14, 0.40, 1.38)], 0.012, "#c4c8cc", STEEL), pipe([(-0.14, 0.44, 1.355), (-0.14, 0.37, 1.40)], 0.022, "#b4291f", GLOSS, 8), box(-0.58, -0.22, 0.36, 0.44, 1.06, 1.066, PAPER)]
    small += [box(-0.585 + k * 0.021, -0.575 + k * 0.021, 0.445, 0.455, 1.062, 1.075, "#23262a") for k in range(18)]
    for k, shade in enumerate(("#1d1f22", "#c9463a", "#3d6fb0", "#e9e6de", "#3f9a5a")):  # coils standing in a jar
        a = k * 1.3
        small.append(tube([(0.02 + 0.03 * math.cos(a), 0.60 + 0.03 * math.sin(a), 1.0), (0.02 + 0.055 * math.cos(a), 0.60 + 0.055 * math.sin(a), 1.34)], 0.011, 6, (0, 1, 0), shade=shade, region=GLOSS))
    small += [drum(0.02, 0.60, [(0.98, 0.05), (1.12, 0.055), (1.12, 0.05), (1.0, 0.046)], "#a9c7cf", GLOSS, 10)]
    for i, (x, shade) in enumerate(((-1.38, "#c9463a"), (-1.08, "#3d6fb0"), (-1.36, "#3f9a5a"))):
        z = 0.98 + (0.05 if i == 2 else 0)
        small += turned([box(-0.105, 0.105, -0.148, 0.148, z, z + 0.022, PAPER), box(-0.107, 0.107, -0.15, 0.15, z + 0.022, z + 0.027, shade, GLOSS), *(box(-0.116, -0.098, -0.14 + j * 0.022, -0.132 + j * 0.022, z - 0.002, z + 0.032, "#1d1f22") for j in range(13))], x, 0.46, 0.15 - i * 0.12)
    small += [Part([Vector((0.32 + c * 0.10 * math.cos(t) - d * 0.148 * math.sin(t), 0.44 + c * 0.10 * math.sin(t) + d * 0.148 * math.cos(t), 0.985 + i * 0.003)) for c, d in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], shade=PAPER) for i, t in enumerate((0.1, -0.2, 0.35, 0.02))]
    # Boxes and reams waiting by the wall outside, and the string of notes.
    for k in range(5):
        small += ream(1.50, -0.02 - 0.24, 0.0 + k * 0.052, REAMS[k % 5], rnd.uniform(-0.06, 0.06))
    small += [box(-1.72, -1.36, -0.46, -0.14, 0, 0.30, "#b58a58"), box(-1.72, -1.36, -0.31, -0.29, 0.30, 0.302, "#d9c08c")]
    small.append(pipe([(-1.75, -0.20, 2.28), (0, -0.20, 2.23), (1.75, -0.20, 2.28)], 0.004, "#e8e2d2", MATT, 4))
    tints = (PAPER, "#fbf0b8", "#d6e6f5", "#f7d6d2", PAPER, "#d9efd2", PAPER)
    small += [q for i, x in enumerate((-1.5, -1.2, -0.92, -0.6, -0.3, 0.55, 0.86, 1.18, 1.5)) for q in hanging(x, -0.20, 2.23 + 0.05 * (x / 1.75) ** 2, 0.20, 0.27 + 0.05 * (i % 3), tints[i % 7])]
    small += [box(-0.62, 0.62, 1.38, 1.43, 2.56, 2.60, "#d9dadb"), box(-0.58, 0.58, 1.35, 1.40, 2.53, 2.56, "#ffffff", BRIGHT)]
    return big, small


# ---------------------------------------------------------------- GAYATRI, stationery and cosmetics

PINK, MINT, PLUM = "#c94f86", "#dff0e4", "#6e1f4c"
BRIGHTS = ("#d8433b", "#f0a52a", "#3f9a5a", "#2f6fb5", "#8a4fa8", "#e2679b", "#22a3a8", "#f4efe0", "#1f2a44")


def bottle(x, y, z, kind, shade):
    """Something for the shelves. All labels are plain bands of colour."""
    if kind == 0:  # lotion
        return [drum(x, y, [(z, 0.026), (z + 0.12, 0.026), (z + 0.135, 0.012), (z + 0.165, 0.012)], shade, GLOSS, 6), drum(x, y, [(z + 0.035, 0.0268), (z + 0.09, 0.0268)], CREAM, GLOSS, 6, caps=(False, False))]
    if kind == 1:  # a jar of cream
        return [drum(x, y, [(z, 0.032), (z + 0.045, 0.032)], CREAM, GLOSS, 7), drum(x, y, [(z + 0.045, 0.035), (z + 0.068, 0.035)], shade, GLOSS, 7)]
    if kind == 2:  # a carton
        return [box(x - 0.028, x + 0.028, y - 0.02, y + 0.02, z, z + 0.14, shade, GLOSS), Part([(x - 0.028, y - 0.021, z + 0.05), (x + 0.028, y - 0.021, z + 0.05), (x + 0.028, y - 0.021, z + 0.085), (x - 0.028, y - 0.021, z + 0.085)], [(0, 1, 2, 3)], shade=CREAM)]
    if kind == 3:  # nail polish
        return [box(x - 0.014, x + 0.014, y - 0.014, y + 0.014, z, z + 0.04, shade, GLOSS), box(x - 0.007, x + 0.007, y - 0.007, y + 0.007, z + 0.04, z + 0.085, "#1c1a1f")]
    return [drum(x, y, [(z, 0.03), (z + 0.15, 0.03), (z + 0.155, 0.02)], shade, GLOSS, 6), drum(x, y, [(z + 0.155, 0.031), (z + 0.175, 0.031)], "#e9e6de", GLOSS, 6)]  # talc


def gayatri():
    big = room(3.8, 3.0, 2.62, PINK, MINT, PLUM)
    big += wall(-1.90, -1.70, 0.0, 0.14, 0.10, 2.62, CREAM) + wall(1.70, 1.90, 0.0, 0.14, 0.10, 2.62, CREAM)
    big += [box(-1.94, 1.94, -0.70, -0.62, 2.48, 3.30, PLUM), box(-1.70, 1.70, 0.14, 0.40, 2.36, 2.62, GREY, STEEL)]
    # The glass counter: a base, a frame and a top; the panes are one separate mesh.
    big += [box(-1.68, 0.92, 0.22, 0.72, 0.10, 0.32, PLUM), box(-1.70, 0.94, 0.20, 0.74, 0.96, 0.985, "#dfe6e4", STEEL), box(0.98, 1.68, 0.30, 0.95, 0.10, 0.80, "#e8d9c0"), box(0.96, 1.70, 0.28, 0.97, 0.80, 0.83, PLUM)]
    big += [box(-1.66, 1.66, 2.56, 2.88, 0.12, 0.70, "#e8d9c0")]
    if FAR:
        return big + [box(-1.6, 1.6, 2.6, 2.8, 0.75, 2.1, "#b98a8f")], []
    small = [box(-1.70, 1.70, 0.13, 0.145, 2.36 + k * 0.052, 2.372 + k * 0.052, "#6d7278", STEEL) for k in range(5)]
    small += [box(x, x + 0.025, y, y + 0.025, 0.32, 0.96, "#c4c8cc", STEEL) for x in (-1.70, -0.40, 0.915) for y in (0.20, 0.715)] + [box(-1.67, 0.91, 0.24, 0.70, 0.63, 0.64, "#cfdcd9", GLOSS)]
    # In the counter: notebooks and boxes below, pens, clips and small things above.
    for k in range(13):
        x = -1.55 + k * 0.19
        for j in range(rnd.randint(2, 5)):
            small += turned([box(-0.075, 0.075, -0.10, 0.10, 0.322 + j * 0.02, 0.338 + j * 0.02, BRIGHTS[(k + j * 2) % 9], GLOSS)], x, 0.44, rnd.uniform(-0.08, 0.08))
    for k in range(26):
        x = -1.60 + k * 0.057
        small.append(tube([(x, 0.27, 0.65), (x + rnd.uniform(-0.01, 0.01), 0.41, 0.655)], 0.0065, 3, shade=BRIGHTS[k % 9], region=GLOSS))
    small += [box(-1.62, -0.08, 0.255, 0.265, 0.64, 0.672, "#f4efe0"), box(-1.62, -0.08, 0.42, 0.43, 0.64, 0.672, "#f4efe0")]
    small += [q for k in range(9) for q in bottle(0.02 + k * 0.1, 0.34, 0.64, (3, 1, 3)[k % 3], BRIGHTS[(k * 4 + 1) % 9])] + [q for k in range(13) for q in bottle(-1.55 + k * 0.19, 0.57, 0.64, (1, 3, 2)[k % 3], BRIGHTS[(k * 5) % 9])]
    # On the counter: a stand of pens, notebooks, a stack of files.
    small += [box(-1.58, -1.22, 0.42, 0.64, 0.985, 1.02, "#1f2a44")]
    for k in range(18):
        x, y = -1.55 + (k % 9) * 0.0375, 0.48 + (k // 9) * 0.09
        small += [tube([(x, y, 1.01), (x, y + 0.015, 1.15)], 0.0065, 3, (0, 1, 0), shade=BRIGHTS[(k * 2) % 9], region=GLOSS)]
    for j in range(6):
        small += turned([box(-0.11, 0.11, -0.15, 0.15, 0.986 + j * 0.017, 1.0 + j * 0.017, BRIGHTS[(j * 4 + 2) % 9], GLOSS)], 0.66, 0.46, rnd.uniform(-0.15, 0.15))
    # Shelves of cosmetics.
    for row, z in enumerate((0.70, 1.03, 1.36, 1.69, 2.02)):
        small.append(box(-1.66, 1.66, 2.60, 2.86, z, z + 0.02, "#f0e4cf"))
        x = -1.58
        while x < 1.58:
            kind, shade, many = rnd.choice((0, 1, 2, 2, 4)), rnd.choice(BRIGHTS), rnd.randint(3, 5)  # the same thing side by side, as shops do
            for _ in range(many):
                if x > 1.6:
                    break
                small += bottle(x, 2.70 + rnd.uniform(-0.008, 0.008), z + 0.02, kind, shade)
                x += 0.088
            x += 0.045
    small += [box(x, x + 0.03, 2.58, 2.87, 0.7, 2.3, "#f0e4cf") for x in (-1.68, -0.56, 0.53, 1.65)]
    # Files standing on the left wall, the printer on the right with a sheet coming out.
    small += [box(-1.77, -1.45, 1.0, 2.2, z, z + 0.025, "#f0e4cf") for z in (0.75, 1.25)] + [box(-1.75, -1.50, 1.04 + k * 0.045, 1.075 + k * 0.045, z + 0.025, z + 0.34, BRIGHTS[(k * 5 + int(z * 4)) % 9], GLOSS) for z in (0.75, 1.25) for k in range(25) if (k + int(z * 4)) % 11]
    small += [soft(1.05, 1.60, 0.42, 0.86, 0.83, 1.02, 0.03, "#2b2f35", GLOSS), soft(1.09, 1.56, 0.48, 0.84, 1.02, 1.09, 0.025, "#3a3f46", GLOSS), box(1.16, 1.48, 0.30, 0.44, 0.865, 0.872, "#3a3f46"), Part([(1.21, 0.27, 0.878), (1.42, 0.27, 0.878), (1.42, 0.5, 0.895), (1.21, 0.5, 0.895)], [(0, 1, 2, 3)], shade=PAPER), box(1.12, 1.24, 0.415, 0.42, 0.96, 0.99, "#7fd0e8", BRIGHT)]
    # Strips of sachets hanging over the front, and a garland of marigolds.
    for i, x in enumerate((-1.52, -1.34, -1.16, 0.98, 1.16, 1.34, 1.52)):
        for k in range(6):
            a, b = 2.32 - k * 0.095, 0.02 * math.sin(k * 1.3 + i)
            small.append(Part([(x - 0.04, 0.03 + b, a), (x + 0.04, 0.03 + b, a), (x + 0.04, 0.045 + b, a - 0.045), (x - 0.04, 0.045 + b, a - 0.045), (x + 0.04, 0.03 + b, a - 0.088), (x - 0.04, 0.03 + b, a - 0.088)], [(0, 1, 2, 3), (3, 2, 4, 5)], shade=BRIGHTS[(i * 2 + 1) % 9] if k % 2 else BRIGHTS[(i * 2) % 9], region=GLOSS))
    for k in range(38):
        t = k / 37
        x = -1.68 + 3.36 * t
        small.append(ball(x, -0.02, 2.44 - 0.16 * abs(math.sin(t * math.pi * 3)), 0.032, "#f08a1d" if k % 5 else "#f5c431", MATT, 0.8, 5))
    small += [box(-0.62, 0.62, 1.38, 1.43, 2.56, 2.60, "#d9dadb"), box(-0.58, 0.58, 1.35, 1.40, 2.53, 2.56, "#ffffff", BRIGHT)]
    return big, small


# ---------------------------------------------------------------- what the keepers hold

def saw():
    """Its handle at the origin, the blade running away along -Y."""
    n = 26
    top = [Vector((0, -0.06 - 0.80 * k / n, 0.035 - 0.05 * k / n)) for k in range(n + 1)]
    low = [Vector((0, -0.06 - 0.80 * k / n, -0.075 + 0.030 * k / n - (0.014 if k % 2 else 0))) for k in range(n + 1)]
    blade = Part([*top, *low], [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], shade="#c3c8cc", region=STEEL)
    grip = tube([(0, -0.07, 0.045), (0, 0.02, 0.055), (0, 0.055, 0.0), (0, 0.02, -0.07), (0, -0.07, -0.075)], 0.014, 7, (1, 0, 0), shade="#8a5a33")
    return [blade, grip]


def bag():
    """A paper bag with a notebook showing."""
    return [loft([oval((0, 0, z), (a, 0, 0), (0, b, 0), 12, 0.39, 3.5) for z, a, b in ((0, 0.10, 0.055), (0.12, 0.105, 0.06), (0.24, 0.10, 0.05), (0.238, 0.094, 0.045), (0.05, 0.09, 0.045))], shade="#c79a62"), box(-0.07, 0.06, -0.01, 0.01, 0.06, 0.29, "#2f6fb5", GLOSS)]


def shutter(w, z1):
    """Rolled down over a front `w` wide."""
    n = 26
    rows = [(0.02 if k % 2 else 0.0, 0.10 + (z1 - 0.10) * k / n) for k in range(n + 1)]
    verts = [Vector((x, 0.12 + y, z)) for y, z in rows for x in (-w / 2, w / 2)]
    return [Part(verts, [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(n)], shade="#8f979d", region=STEEL), box(-w / 2, w / 2, 0.10, 0.15, 0.10, 0.16, "#5d646a", STEEL), box(-0.05, 0.05, 0.085, 0.11, 0.19, 0.24, "#b8923a", STEEL)]


# ---------------------------------------------------------------- everything

LAMPS = {  # x, y, z, strength
    "dahi": [(-0.4, 1.45, 2.45, 1.0), (0.4, 1.45, 2.45, 1.0), (0, -0.2, 2.2, 0.35)],
    "momos": [(-0.9, -0.2, 2.05, 0.55), (0, -0.2, 2.05, 0.55), (0.9, -0.2, 2.05, 0.55), (0, 1.1, 2.3, 0.8)],
    "books": [(-0.4, 1.38, 2.52, 1.0), (0.4, 1.38, 2.52, 1.0), (0, -0.3, 2.3, 0.4)],
    "gayatri": [(-0.4, 1.38, 2.52, 1.0), (0.4, 1.38, 2.52, 1.0), (0, -0.3, 2.3, 0.4)],
}


def finish(o, lamps):
    """Writes how much lamplight reaches every vertex next to its finish, then drops what nobody can see: the undersides and backs of small things."""
    mesh, extra, colour = o.data, o.data.attributes["_region"], o.data.color_attributes["Color"]
    for i, v in enumerate(mesh.vertices):
        kind = round(extra.data[i].value)
        lit = 0.0
        for x, y, z, power in lamps:
            d = Vector((x, y, z)) - v.co
            far = d.length
            lit += power * (0.35 + 0.65 * abs(v.normal.dot(d / far))) / (1 + 0.55 * far * far)
        colour.data[i].color = (*colour.data[i].color[:3], (9.0 if kind == BRIGHT else kind * 10 + min(4.0, lit)) / 100)
    mesh.attributes.remove(extra)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    walled = o.name in ("dahi", "books", "gayatri")
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 0.06 and (f.normal.z < -0.9 or (walled and f.normal.y > 0.9))], context="FACES")
    bm.to_mesh(mesh)
    bm.free()


if __name__ == "__main__":
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    mats = [smooth.material("shops", 0.8)]
    for name, build in (("dahi", dahi), ("momos", momos), ("books", books), ("gayatri", gayatri)):
        for FAR in (False, True):
            big, small = build()
            o = smooth.mesh_object(group, name + ("_far" if FAR else ""), worn(big) + worn(small, 0.45), mats, sharp=38, reach=0.5, strength=0.6)
            finish(o, LAMPS[name])
    FAR = False
    for name, parts in (("saw", saw()), ("lid", lid_parts()), ("bag", bag()), ("shutter_books", worn(shutter(3.24, 2.36), 0.6)), ("shutter_gayatri", worn(shutter(3.4, 2.38), 0.6))):
        finish(smooth.mesh_object(group, name, parts, mats, sharp=38, reach=0.1, strength=0.3), LAMPS["books"])
    # The glass of the counter, and one block of ice: a unit cube with soft, slightly uneven edges.
    panes = [sheet((-1.68, 0.205, 0.33), (2.6, 0, 0), (0, 0, 0.63), 1, 1, 1.0), sheet((-1.695, 0.21, 0.33), (0, 0.52, 0), (0, 0, 0.63), 1, 1, 1.0), sheet((0.935, 0.21, 0.33), (0, 0.52, 0), (0, 0, 0.63), 1, 1, 1.0)]
    smooth.mesh_object(group, "glass", panes, mats, reach=0.01, strength=0)
    cube = rounded((-0.5, 0.5), (-0.5, 0.5), (-0.5, 0.5), 0.07, 2)
    cube.move(lambda v: v * (1 + 0.035 * noise.noise(v * 3.1)))
    smooth.mesh_object(group, "ice", [cube], mats, sharp=80, reach=0.01, strength=0)
    tris = {o.name: smooth.triangles(o) for o in group.objects}
    print("triangles", tris)
    for shop in LAMPS:
        assert tris[shop] < MAX_NEAR and tris[f"{shop}_far"] < MAX_FAR, shop
    smooth.export(group, "shops.glb", MAX_BYTES)
