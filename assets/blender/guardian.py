"""The Guardian's costume on the student's skeleton, exported to guardian.glb: a long hooded coat, a short cape, shoulder plates, gloves, boots and a lantern staff.

Run it:  blender --background --python assets/blender/guardian.py

An original design. The gold wheel borrows from the stone wheels of the Sun Temple at Konark (eight broad spokes, eight thin ones, a beaded rim) and the
borders from Sambalpuri ikat (stepped diamonds and temple points). Nothing here is tinted but skin, brows and lips: face and hair stay the player's own.
Cape, coat panels and staff have bones of their own, which the game moves (apps/web/src/guardian/drape.ts). `_gold` pieces glow.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
import student  # noqa: E402
from smooth import FIXED, Part, ease, loft, oval, surface, tube  # noqa: E402
from student import BACK, DOWN, ELBOW, OUT, SHOULDER, UPPER, arm_weights, blend, leg_weights, spine_weights  # noqa: E402

NAME = "GUARDIAN"
MAX_NEAR, MAX_FAR, MAX_BYTES = 11_000, 2_600, 800_000
GREEN, DEEP, INSIDE, BLACK, LEATHER, WOOD = "#12382a", "#0c261c", "#0c1a14", "#151918", "#2a211b", "#4a3222"
GOLD, PALE, GLASS = "#c8912c", "#e8c069", "#fff0c4"

student.BONES |= {
    "cape_1": ("chest", (0, 0.105, 1.345), (0, 0.130, 1.21)),
    "cape_2": ("cape_1", (0, 0.140, 1.205), (0, 0.160, 1.07)),
    "cape_3": ("cape_2", (0, 0.170, 1.060), (0, 0.180, 0.93)),
    "coat_fl": ("hips", (0.088, 0, 0.87), (0.088, 0, 0.6)), "coat_fr": ("hips", (-0.088, 0, 0.87), (-0.088, 0, 0.6)),
    "coat_bl": ("hips", (0.088, 0.01, 0.87), (0.088, 0.01, 0.6)), "coat_br": ("hips", (-0.088, 0.01, 0.87), (-0.088, 0.01, 0.6)),
    "staff": (None, (0, 0, 1.05), (0, 0, 1.25)),
}
# Closer to the body than the hoodie, and drawn in at the belt.
student.TORSO = [
    (0.862, 0.150, 0.114, 0.004, 0, 0.7), (0.870, 0.153, 0.116, 0.004, 0, 0.8), (0.885, 0.152, 0.115, 0.004, 0, 0.84), (0.905, 0.150, 0.113, 0.004, 0, 0.9),
    (0.930, 0.150, 0.114, 0.003, 0, 0.95), (0.955, 0.153, 0.117, 0.002, 0, 1), (1.005, 0.154, 0.118, 0.002, 0, 1), (1.070, 0.155, 0.117, 0.003, 0, 1),
    (1.140, 0.161, 0.120, 0.002, 0, 1), (1.205, 0.168, 0.125, 0.002, 0, 1), (1.265, 0.171, 0.123, 0.004, 0, 1), (1.318, 0.166, 0.112, 0.006, 0.006, 1), (1.360, 0.140, 0.093, 0.010, 0.016, 1),
    (1.392, 0.100, 0.072, 0.012, 0.006, 0.95), (1.405, 0.060, 0.056, 0.012, 0, 0.7),
]
creases = student.folds
student.folds = lambda v, n: creases(v, n) * 0.5


def painted(part, colour):
    """Fixed colours in place of the game's tints, keeping the light and dark of the piece."""
    c = smooth.tone(colour)
    part.shades = [c * min(1.1, s.x) for s in part.shades]
    part.region = FIXED
    return part


def grid(fn, us, vs, weights, shade):
    """A sheet through fn(u, v), row by row."""
    n = len(us)
    verts = [Vector(fn(u, v)) for v in vs for u in us]
    faces = [(r * n + c, r * n + c + 1, (r + 1) * n + c + 1, (r + 1) * n + c) for r in range(len(vs) - 1) for c in range(n - 1)]
    part = Part(verts, faces, [weights(u, v) for v in vs for u in us])
    part.shades = [shade(u, v) for v in vs for u in us]
    return part


def steps(a, b, n):
    return [a + (b - a) * i / (n - 1) for i in range(n)]


# ---------------------------------------------------------------- cape

def cape(u, v, lift=0.0):
    """From the shoulders (v 0) to the hips (v 1); u runs from the right edge to the left."""
    a = math.radians(u * (84 - 30 * v))
    out = ease(0, 0.24, v)
    rx, ry = 0.095 + 0.098 * out + 0.045 * v, 0.080 + 0.050 * out + 0.075 * v
    fold = 0.010 * math.sin(u * 13) * ease(0.25, 1, v)
    z = 1.408 - 0.052 * out - 0.440 * max(0, v - 0.12) - 0.018 * (1 - u * u) * v + 0.02 * u * u * v
    return Vector((math.sin(a) * (rx + fold + lift), 0.004 + math.cos(a) * (ry + fold + lift), z + lift * (1 - out)))


def cape_weights(u, v):
    a, b, c = ease(0.10, 0.42, v), ease(0.40, 0.72, v), ease(0.68, 1.0, v)
    return blend(("chest", 1 - a), ("cape_1", a * (1 - b)), ("cape_2", a * b * (1 - c)), ("cape_3", a * b * c))


# ---------------------------------------------------------------- the coat below the belt

GAP = 11  # degrees open on each side of the front


def skirt(u, v, lift=0.0):
    """Round the hips from the front edge on the right (u -1) by the back to the left (u 1), from the belt to below the knee."""
    a = math.radians(180 - (180 - GAP * (1 + 0.9 * v)) * abs(u)) * (1 if u >= 0 else -1)  # 0 is the front
    fold = 0.010 * math.sin(u * 24) * ease(0.15, 1, v)
    rx, ry = 0.151 + 0.092 * v ** 0.8 + fold + lift, 0.115 + 0.105 * v ** 0.8 + fold + lift
    return Vector((math.sin(a) * rx, 0.004 - math.cos(a) * ry, 0.925 - 0.570 * v - 0.02 * v * math.cos(a)))


def skirt_weights(u, v):
    p = skirt(u, 0.5)
    left, front, on = ease(-0.07, 0.07, p.x), ease(0.09, -0.07, p.y), ease(0.03, 0.22, v)
    return blend(("hips", 1 - on), ("coat_fl", on * left * front), ("coat_fr", on * (1 - left) * front), ("coat_bl", on * left * (1 - front)), ("coat_br", on * (1 - left) * (1 - front)))


# ---------------------------------------------------------------- gold work

def laid(fn, weights, shapes, lift, shade=GOLD):
    """Flat shapes, given as lists of (u, v), lying a little above a sheet."""
    verts, faces, w = [], [], []
    for shape in shapes:
        faces.append(tuple(range(len(verts), len(verts) + len(shape))))
        verts += [fn(u, v, lift) for u, v in shape]
        w += [weights(u, v) for u, v in shape]
    return Part(verts, faces, w, shade)


def edge(fn, weights, path, r, sides=4, shade=GOLD):
    return tube([fn(u, v, 0.001) for u, v in path], r, sides, weights=[weights(u, v) for u, v in path], shade=shade)


def border(us, v0, v1, count):
    """Ikat: stepped diamonds in a row, with temple points between them and the hem."""
    a, b = us
    w, h, out = (b - a) / count, v1 - v0, []
    box = lambda x0, x1, y0, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    for i in range(count):
        c, m = a + (i + 0.5) * w, v0 + h * 0.42
        for k, (half, tall) in enumerate(((0.34, 0.09), (0.22, 0.20), (0.10, 0.31))):
            if k == 0:
                out.append(box(c - half * w, c + half * w, m - tall * h, m + tall * h))
            else:
                inner = (0.09, 0.20)[k - 1]
                out += [box(c - half * w, c + half * w, m + inner * h, m + tall * h), box(c - half * w, c + half * w, m - tall * h, m - inner * h)]
        out.append([(c - 0.5 * w - 0.17 * w, v1), (c - 0.5 * w + 0.17 * w, v1), (c - 0.5 * w, v1 - 0.30 * h)] if i else [(a, v1), (a + 0.17 * w, v1), (a, v1 - 0.30 * h)])
    return out


def wheel(far=False):
    """The Konark wheel in a circle of radius 1: polygons of (x, y)."""
    at = lambda r, a: (r * math.sin(a), r * math.cos(a))
    n, out = (12 if far else 24), []
    band = lambda r0, r1: [[at(r0, math.tau * k / n), at(r1, math.tau * k / n), at(r1, math.tau * (k + 1) / n), at(r0, math.tau * (k + 1) / n)] for k in range(n)]
    out += band(0.90, 1.0) + ([] if far else band(0.70, 0.76))
    out.append([at(0.17, math.tau * k / 10) for k in range(10)])
    for k in range(8):
        a = math.tau * k / 8
        out.append([at(0.17, a - 0.20), at(0.40, a - 0.17), at(0.90, a - 0.045), at(0.90, a + 0.045), at(0.40, a + 0.17), at(0.17, a + 0.20)])
        if not far:
            b = a + math.tau / 16
            out.append([at(0.15, b - 0.10), at(0.72, b - 0.022), at(0.72, b + 0.022), at(0.15, b + 0.10)])
            out += [[at(0.79, c), at(0.83, c + 0.05), at(0.87, c), at(0.83, c - 0.05)] for c in (a + 0.2, a + 0.39, a + 0.585)]
    return out


def shoulders(far):
    """Three overlapping plates on each shoulder, dark with a gold edge."""
    plates, gold = [], []
    for i, (t, r) in enumerate(((-0.030, 0.083), (0.022, 0.089), (0.070, 0.088))):
        def lame(u, v, lift=0.0, t=t, r=r):
            a = math.radians(u * 84)
            q = r + lift + 0.010 * v - 0.014 * (1 - v) ** 2
            return SHOULDER + Vector((0, 0, 0.004)) + DOWN * (t + 0.062 * v) + OUT * math.cos(a) * q + BACK * math.sin(a) * q * 0.98
        w = lambda u, v, i=i: blend(("shoulder_l", 0.85 - 0.35 * i), ("upper_arm_l", 0.15 + 0.35 * i))
        us = steps(-1, 1, 5 if far else 9)
        plates.append(grid(lame, us, steps(0, 1, 2 if far else 3), w, lambda u, v, i=i: smooth.tone(BLACK) * (0.8 + 0.7 * v)))
        gold.append(edge(lame, w, [(u, 1) for u in us], 0.0042 if not far else 0.006, 3 if far else 4))
        if i == 1 and not far:
            gold.append(laid(lame, w, [[(x * 0.34, 0.52 + y * 0.40) for x, y in s] for s in wheel(True)], 0.003))
    return plates, gold


def limbs(far):
    """Gloves with cuffs, and tall boots, for the left side."""
    parts, gold, n = [], [], 6 if far else 12
    for p in student.hand(far):
        parts.append(painted(p, LEATHER))
    cuff = [(0.345, 0.061, 0.064), (0.350, 0.064, 0.067), (0.42, 0.054, 0.057), (0.50, 0.036, 0.040), (0.535, 0.027, 0.031)]
    parts.append(loft([oval(SHOULDER + DOWN * t, OUT * a, BACK * b, n) for t, a, b in cuff], [arm_weights(t) for t, *_ in cuff], LEATHER, caps=(False, False)))
    ring = lambda t, a, b, r: tube([p for p in (lambda o: o + o[:1])(oval(SHOULDER + DOWN * t, OUT * a, BACK * b, n))], r, 3 if far else 4, tuple(DOWN), weights=arm_weights_name(t), shade=GOLD)
    gold.append(ring(0.349, 0.064, 0.067, 0.0045))
    for p in student.shoe(far):
        p.shades = [smooth.tone(LEATHER) * (0.7 + 0.5 * min(1, v.z / 0.08)) for v in p.verts]
        parts.append(p)
    shaft = [(0.405, 0.071, 0.080, 0.095, -0.004), (0.400, 0.074, 0.083, 0.095, -0.004), (0.30, 0.066, 0.076, 0.095, 0.008), (0.18, 0.058, 0.066, 0.096, 0.012), (0.10, 0.054, 0.066, 0.096, 0.010), (0.06, 0.052, 0.070, 0.096, 0.006)]
    rings = [oval((x, y, z), (a, 0, 0), (0, b, 0), n) for z, a, b, x, y in shaft]
    parts.append(loft(rings, [leg_weights(z) if z > 0.12 else {"lower_leg_l": 0.4, "foot_l": 0.6} for z, *_ in shaft], [LEATHER] * 6, caps=(False, False)))
    gold.append(tube(rings[1] + rings[1][:1], 0.0045, 3 if far else 4, weights="lower_leg_l", shade=GOLD))
    return parts, gold


def arm_weights_name(t):
    return "lower_arm_l" if t > UPPER else "upper_arm_l"


# ---------------------------------------------------------------- hood

def cowl(far):
    """The hood when it is down: the student's, a little fuller, in the coat's green."""
    return [painted(p, GREEN) for p in student.hood(far)[:2]]


def raised(scalp, far):
    """The hood when it is up. It leaves the face free from the brow to the chin."""
    n, rows = (12, 4) if far else (28, 7)
    keys = [(0, 41), (26, 45), (46, 60), (62, 92), (74, 124), (92, 140), (130, 150), (180, 154)]
    rim = lambda r: smooth.curve(keys, abs(r))
    lift = lambda r, s: 0.036 + 0.016 * s * ease(110, 20, abs(r)) + 0.030 * smooth.bump(abs(r) - 180, s - 0.35, 60, 0.35) + (0.006 if far else 0)
    shell = scalp.shell(rim, lift, n, rows, lambda r, s: 1.0, FIXED, 0.020)
    shell.shades = [smooth.tone(GREEN) for _ in shell.verts]
    lip = [scalp.point(r, rim(r), lift(r, 1) + 0.001) for r in steps(-92, 92, 9 if far else 21)]
    gold = tube(lip, 0.0045, 3 if far else 4, weights="head", shade=GOLD)
    # The cloth between the hood and the shoulders, closed in front below the chin.
    ring = [(1.475, 0.088, 0.092, 0.020), (1.440, 0.092, 0.095, 0.018), (1.405, 0.108, 0.095, 0.014), (1.372, 0.142, 0.106, 0.010)]
    if far:
        ring = ring[::3]
    throat = loft([[p + Vector((0, 0, 0.055 * ease(0.0, 0.09, p.y) - 0.045 * ease(0.0, -0.09, p.y) * (1 if z > 1.42 else 0.3))) for p in oval((0, y, z), (a, 0, 0), (0, b, 0), 10 if far else 20)] for z, a, b, y in ring],
                  [blend(("head", h), ("neck", 0.3), ("chest", 0.7 - h)) for h in ((0.7, 0.45, 0.1, 0) if not far else (0.7, 0))], GREEN, caps=(False, False))
    return [shell, throat], [gold]


# ---------------------------------------------------------------- staff

def staff(far):
    """Grip at the bone, foot on the ground: a wooden pole, a Konark wheel for its head, and a lantern hung in the wheel."""
    n = 5 if far else 8
    wood = [(0.0, 0.010), (0.03, 0.013), (0.5, 0.0145), (1.0, 0.0155), (1.5, 0.0145), (1.80, 0.013)]
    pole = [tube([(0, 0, z) for z, _ in wood], [r for _, r in wood], n, (0, 1, 0), weights="staff", shade=WOOD)]
    band = lambda z0, z1, r: loft([oval((0, 0, z), (q, 0, 0), (0, q, 0), n) for z, q in ((z0, r * 0.8), (z0 + 0.004, r), (z1 - 0.004, r), (z1, r * 0.8))], "staff", GOLD)
    gold = [band(0, 0.055, 0.017), band(1.72, 1.80, 0.020)] + ([] if far else [band(0.86, 0.885, 0.019), band(1.20, 1.225, 0.019), band(1.55, 1.57, 0.018)])
    if not far:
        pole.append(loft([oval((0, 0, z), (r, 0, 0), (0, r, 0), n) for z, r in ((0.885, 0.017), (0.90, 0.0185), (1.185, 0.0185), (1.20, 0.017))], "staff", LEATHER))
    c, big = Vector((0, 0, 1.93)), 0.132
    round_ = lambda r, k: [c + Vector((math.sin(math.tau * i / k) * r, 0, math.cos(math.tau * i / k) * r)) for i in range(k)]
    m = 12 if far else 28
    hoop = round_(big, m)
    gold.append(tube(hoop + hoop[:1], (0.0075, 0.011), 4 if far else 6, (0, 1, 0), weights="staff", shade=GOLD))
    if not far:
        thin = round_(big * 0.80, m)
        gold.append(tube(thin + thin[:1], 0.0035, 4, (0, 1, 0), weights="staff", shade=PALE))
        for i in range(16):
            a, long = math.tau * i / 16, 0.44 if i % 2 == 0 and i else 0.70
            d = Vector((math.sin(a), 0, math.cos(a)))
            gold.append(tube([c + d * big * long, c + d * big * 0.97], [0.0062 if i % 2 == 0 else 0.003, 0.0045 if i % 2 == 0 else 0.0022], 4, (0, 1, 0), weights="staff", shade=GOLD))
        gold.append(smooth.loft([oval((0, 0, z), (r, 0, 0), (0, r, 0), 6) for z, r in ((2.066, 0.013), (2.085, 0.017), (2.125, 0.002))], "staff", GOLD))
    glass = [(-0.044, 0.024), (-0.030, 0.034), (0.022, 0.034), (0.036, 0.022)]
    gold.append(loft([oval(c + Vector((0, 0, z)), (r, 0, 0), (0, r, 0), n) for z, r in glass], "staff", GLASS))
    for z0, z1, r0, r1 in ((0.034, 0.058, 0.036, 0.008), (-0.054, -0.042, 0.020, 0.036)):
        pole.append(loft([oval(c + Vector((0, 0, z)), (r, 0, 0), (0, r, 0), n) for z, r in ((z0, r0), (z1, r1))], "staff", BLACK))
    return pole, gold


# ---------------------------------------------------------------- everything

def build():
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    rig = student.armature(group)
    rig.name = "guardian_rig"
    mats = [smooth.material("guardian", 0.85)]
    pair = lambda parts: [*parts, *(p.mirrored() for p in parts)]
    for far in (False, True):
        tail = "_far" if far else ""
        make = lambda name, parts, around=(), **kw: smooth.mesh_object(group, name + tail, parts, mats, around, armature=rig, **kw)
        skin = student.skull(far)
        tree = surface([skin])
        top = painted(student.hoodie(far), GREEN)
        cloth = student.Cloth(top)
        arms, arm_gold = limbs(far)
        plates, plate_gold = shoulders(far)
        cu, cv, su, sv = (steps(-1, 1, 9), steps(0, 1, 5), steps(-1, 1, 13), steps(0, 1, 3)) if far else (steps(-1, 1, 29), steps(0, 1, 13), steps(-1, 1, 49), steps(0, 1, 9))
        back = grid(cape, cu, cv, cape_weights, lambda u, v: smooth.tone(DEEP) * (1.05 - 0.2 * v))
        panels = grid(skirt, su, sv, skirt_weights, lambda u, v: smooth.tone(GREEN) * (0.85 + 0.15 * (1 - v)))
        legs = painted(student.jeans(far), BLACK)
        n = 10 if far else 24
        belt = loft([oval((0, 0.004, z), (0.153 * k, 0, 0), (0, 0.1175 * k, 0), n, 0, 2.25) for z, k in ((0.898, 0.96), (0.898, 1.035), (0.945, 1.035), (0.945, 0.96))], [spine_weights(0.92)] * 4, LEATHER, caps=(False, False))
        body = [top, belt, legs, panels, back, *pair(arms), *pair(plates), skin, student.neck(far), *student.face(tree, far)]
        make("warden", body, reach=0.2, strength=0.6)

        gold = [*pair(arm_gold), *pair(plate_gold)]
        thick, m = (0.006, 3) if far else (0.0042, 4)
        gold.append(edge(cape, cape_weights, [(-1, v) for v in cv] + [(u, 1) for u in cu[1:-1]] + [(1, v) for v in cv[::-1]], thick, m))
        gold.append(edge(skirt, skirt_weights, [(-1, v) for v in sv] + [(u, 1) for u in su[1:-1]] + [(1, v) for v in sv[::-1]], thick, m))
        sun = [[(x * 0.27 / (0.72 + 0.28 * (0.585 - y * 0.205)), 0.585 - y * 0.205) for x, y in s] for s in wheel(far)]
        gold.append(laid(cape, cape_weights, sun, 0.008 if far else 0.005, PALE))
        buckle = [cloth.hit((x * 0.030, -0.4, 0.9215 + y * 0.030), (0, 1, 0), 0.0125)[0] for s in wheel(True) for x, y in s]
        faces, i = [], 0
        for s in wheel(True):
            faces.append(tuple(range(i, i + len(s))))
            i += len(s)
        gold.append(Part(buckle, faces, "hips", PALE))
        if not far:
            gold.append(laid(cape, cape_weights, border((-0.97, 0.97), 0.80, 0.97, 9), 0.006))
            gold.append(laid(skirt, skirt_weights, border((-0.985, 0.985), 0.83, 0.97, 21), 0.008))
            for s in (1, -1):  # the coat's two front edges, and a chain across the chest that holds the cape
                front = [cloth.hit((0.030 * s, -0.4, z), (0, 1, 0), 0.002) for z in (0.955, 1.02, 1.09, 1.16, 1.23, 1.29, 1.345)]
                gold.append(tube([p for p, _ in front], 0.0035, 4, (1, 0, 0), weights=[cloth.weights(p) for p, _ in front], shade=GOLD))
            chain = [cloth.hit((x, -0.4, 1.325 - 0.055 * (1 - (x / 0.115) ** 2)), (0, 1, 0), 0.006)[0] for x in steps(-0.115, 0.115, 13)]
            gold.append(tube(chain, 0.0036, 4, (0, 1, 0), weights="chest", shade=PALE))
        make("warden_gold", gold, reach=0.05, strength=0.15)

        make("cowl", cowl(far), body, reach=0.12, strength=0.6)
        up, rim = raised(student.Scalp(tree), far)
        make("hood_up", up, [skin], reach=0.12, strength=0.75)
        make("hood_up_gold", rim, reach=0.02, strength=0.1)
        pole, head = staff(far)
        make("rod", pole, reach=0.04, strength=0.3)
        make("rod_gold", head, reach=0.03, strength=0.1)
    bpy.context.view_layer.update()
    return group


def check(group):
    tris = {o.name: smooth.triangles(o) for o in group.objects if o.type == "MESH"}
    print("triangles", tris)
    for tail, limit in (("", MAX_NEAR), ("_far", MAX_FAR)):
        most = sum(tris[n + tail] for n in ("warden", "warden_gold", "hood_up", "hood_up_gold", "rod", "rod_gold"))
        print("costume" + tail, most)
        assert most < limit, f"{most} triangles, over {limit}"
    for o in group.objects:
        if o.type == "MESH":
            assert all(v.groups and abs(sum(g.weight for g in v.groups) - 1) < 0.02 for v in o.data.vertices), f"{o.name} has loose vertices"


if __name__ == "__main__":
    costume = build()
    check(costume)
    smooth.export(costume, "guardian.glb", MAX_BYTES, export_skins=True, export_influence_nb=4, export_rest_position_armature=True)
