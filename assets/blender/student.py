"""Builds the ITER student from scratch, saves student.blend and exports the game's student.glb.

Run it:  blender --background --python assets/blender/student.py

1.7 m tall, feet at z = 0, facing -Y (the game's +z). `_l` is the student's left, which is +X.
The game tints cloth, skin, jeans and cap; everything else keeps the colour painted here.
"""
import math
import os
import sys

import bpy
from mathutils import Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smooth  # noqa: E402
from smooth import BROW, CAP, CLOTH, FIXED, JEANS, LIP, PATTERN, SKIN, Part, bump, curve, ease, loft, other, oval, rounded, surface, tube  # noqa: E402

BLEND = os.path.join(smooth.HERE, "student.blend")
NAME = "STUDENT"
MAX_NEAR, MAX_FAR, MAX_BYTES = 6_000, 1_200, 500_000

# ---------------------------------------------------------------- skeleton

ARM = math.radians(42)  # the arms rest this far out from hanging
DOWN = Vector((math.sin(ARM), 0, -math.cos(ARM)))
OUT = Vector((math.cos(ARM), 0, math.sin(ARM)))
BACK = Vector((0, 1, 0))
SHOULDER = Vector((0.170, 0.004, 1.322))
UPPER, LOWER = 0.268, 0.25
ELBOW = SHOULDER + DOWN * UPPER
WRIST = ELBOW + DOWN * LOWER
HEAD = Vector((0, -0.004, 1.562))  # middle of the skull
HIP, KNEE, ANKLE = Vector((0.088, 0, 0.86)), Vector((0.094, -0.014, 0.475)), Vector((0.096, 0.012, 0.09))
BONES = {  # name: (parent, head, tail)
    "hips": (None, (0, 0, 0.92), (0, 0, 1.0)),
    "spine": ("hips", (0, 0, 1.0), (0, 0, 1.13)),
    "chest": ("spine", (0, 0, 1.13), (0, 0, 1.38)),
    "neck": ("chest", (0, 0.012, 1.38), (0, 0.008, 1.46)),
    "head": ("neck", (0, 0.008, 1.46), (0, 0.008, 1.69)),
    "eyes": ("head", (0, -0.09, 1.562), (0, -0.09, 1.59)),
}
for s, k in (("l", 1), ("r", -1)):
    side = lambda v: (v.x * k, v.y, v.z)
    BONES |= {
        f"shoulder_{s}": ("chest", (0.03 * k, 0.004, 1.35), side(SHOULDER)),
        f"upper_arm_{s}": (f"shoulder_{s}", side(SHOULDER), side(ELBOW)),
        f"lower_arm_{s}": (f"upper_arm_{s}", side(ELBOW), side(WRIST)),
        f"hand_{s}": (f"lower_arm_{s}", side(WRIST), side(WRIST + DOWN * 0.13)),
        f"upper_leg_{s}": ("hips", side(HIP), side(KNEE)),
        f"lower_leg_{s}": (f"upper_leg_{s}", side(KNEE), side(ANKLE)),
        f"foot_{s}": (f"lower_leg_{s}", side(ANKLE), side(ANKLE + Vector((0, -0.12, -0.06)))),
    }


def blend(*pairs):
    return {b: w for b, w in pairs if w > 0}


# ---------------------------------------------------------------- hoodie

def spine_weights(z):
    a, b = ease(0.9, 1.0, z), ease(1.06, 1.19, z)
    return blend(("hips", 1 - a), ("spine", a * (1 - b)), ("chest", a * b))


# z, half width, half depth, middle y, how far the sides drop, shade
TORSO = [
    (0.868, 0.142, 0.104, 0.004, 0, 0.6), (0.850, 0.158, 0.120, 0.004, 0, 0.8), (0.872, 0.163, 0.125, 0.004, 0, 0.84), (0.900, 0.160, 0.122, 0.004, 0, 0.8),
    (0.912, 0.168, 0.129, 0.003, 0, 0.95), (0.945, 0.178, 0.138, 0.002, 0, 1), (1.000, 0.170, 0.131, 0.002, 0, 1), (1.070, 0.161, 0.121, 0.003, 0, 1),
    (1.140, 0.164, 0.124, 0.002, 0, 1), (1.205, 0.170, 0.128, 0.002, 0, 1), (1.265, 0.172, 0.126, 0.004, 0, 1), (1.318, 0.166, 0.114, 0.006, 0.006, 1), (1.360, 0.140, 0.094, 0.010, 0.016, 1),
    (1.392, 0.105, 0.074, 0.012, 0.006, 0.95), (1.405, 0.062, 0.058, 0.012, 0, 0.7),
]
HOLE = 9, 12  # rows of TORSO the sleeve opens between
FAR_ROWS, FAR_HOLE = (1, 5, 7, 9, 12, 14), (3, 4)
# Along the arm from the shoulder joint: distance, radius out and in, radius front and back, shade
SLEEVE = [
    (0.040, 0.060, 0.070, 1), (0.085, 0.063, 0.066, 1), (0.15, 0.059, 0.061, 1), (0.218, 0.055, 0.058, 1), (0.247, 0.056, 0.058, 0.97), (0.268, 0.057, 0.058, 0.94), (0.292, 0.056, 0.057, 0.97),
    (0.35, 0.053, 0.056, 1), (0.43, 0.050, 0.053, 1), (0.462, 0.040, 0.042, 0.75), (0.472, 0.041, 0.043, 0.85), (0.502, 0.038, 0.040, 0.85),
]
FAR_SLEEVE = (1, 3, 5, 8, 11)


def arm_weights(t):
    joint, low = ease(0.0, 0.1, t), ease(UPPER - 0.042, UPPER + 0.042, t)
    return blend(("shoulder_l", 1 - joint), ("upper_arm_l", joint * (1 - low)), ("lower_arm_l", joint * low))


def folds(v, n):
    """A few big soft creases: bunched above the hem, across the waist and round the elbows."""
    x = abs(v.x)
    if x < 0.19:
        low = bump(v.z - 0.985, 0, 0.05, 1) * math.sin(v.z * 95 + v.x * 16 + v.y * 9)
        chest = bump(x - 0.13, v.z - 1.17, 0.05, 0.07) * math.sin(v.z * 60 + x * 70)
        return n * (0.0085 * low + 0.005 * chest)
    t = (Vector((x, v.y, v.z)) - SHOULDER).dot(DOWN)
    inner = 0.5 + 0.5 * -n.y  # sleeves crease inside the elbow
    return n * (0.0095 * bump(t - UPPER, 0, 0.06, 1) * math.sin(t * 150 + v.y * 25) * inner + 0.007 * bump(t - 0.41, 0, 0.035, 1) * math.sin(t * 190 + v.y * 40))


def hoodie(far):
    n, cols, sides = (10, 1, 6) if far else (20, 2, 14)  # armhole: 2 * cols columns wide
    rows = [TORSO[i] for i in FAR_ROWS] if far else TORSO
    low, high = FAR_HOLE if far else HOLE
    verts, weights, shades, faces = [], [], [], []
    for z, rx, ry, cy, drop, shade in rows:
        for p in oval((0, cy, z), (rx, 0, 0), (0, ry, 0), n, 0, 2.25):
            side = abs(p.x) / rx
            p.z -= drop * side ** 2 * 2
            w = spine_weights(p.z)
            hold = ease(1.2, 1.31, p.z) * ease(0.35, 1, side) * 0.6 * (1 - ease(1.37, 1.4, z) * 0.7)
            w = {b: v * (1 - hold) for b, v in w.items()}
            if hold:
                w["shoulder_l" if p.x > 0 else "shoulder_r"] = hold
            verts.append(p)
            weights.append(w)
            shades.append(shade)
    at = lambda row, k: row * n + k % n
    middles = 0, n // 2
    for i in range(len(rows) - 1):
        for k in range(n):
            if low <= i < high and any((k - m) % n in (*range(cols), *range(n - cols, n)) for m in middles):
                continue
            faces.append((at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)))
    # The armhole's edge, starting at the top and going round by the back, is the sleeve's first ring.
    edge = [(high, k) for k in range(0, cols + 1)] + [(i, cols) for i in range(high - 1, low, -1)] + [(low, k) for k in range(cols, -cols - 1, -1)]
    edge += [(i, -cols) for i in range(low + 1, high)] + [(high, k) for k in range(-cols, 0)]
    assert len(edge) == sides
    sleeve = [SLEEVE[i] for i in FAR_SLEEVE] if far else SLEEVE
    for s, m in ((1, 0), (-1, n // 2)):
        last = [at(i, m + k * s) for i, k in edge]
        for v in last:
            for b in list(weights[v]):
                weights[v][b] *= 0.65
            weights[v]["upper_arm_l" if s > 0 else "upper_arm_r"] = 0.35
        for t, a, b, shade in sleeve:
            first = len(verts)
            for p in oval(SHOULDER + DOWN * t, OUT * a, BACK * b, sides):
                verts.append(Vector((p.x * s, p.y, p.z)))
                w = arm_weights(t)
                weights.append(w if s > 0 else {other(k): v for k, v in w.items()})
                shades.append(shade)
            ring = list(range(first, first + sides))
            faces += [(last[k], last[(k + 1) % sides], ring[(k + 1) % sides], ring[k]) for k in range(sides)]
            last = ring
        faces.append(tuple(last))
    p = Part(verts, faces, weights, shades, CLOTH).used()
    if not far:
        relax(p, lambda v: 0.13 < abs(v.x) < 0.25 and v.z > 1.15, 2)
        push(p, folds)
    return p


def neighbours(p):
    out = [set() for _ in p.verts]
    for f in p.faces:
        for a, b in zip(f, f[1:] + f[:1]):
            out[a].add(b)
            out[b].add(a)
    return out


def relax(p, where, times):
    near = neighbours(p)
    for _ in range(times):
        p.verts = [v.lerp(sum((p.verts[j] for j in near[i]), Vector()) / len(near[i]), 0.5) if where(v) else v for i, v in enumerate(p.verts)]


def normals(p):
    out = [Vector() for _ in p.verts]
    for f in p.faces:
        a, b, c = (p.verts[i] for i in f[:3])
        n = (b - a).cross(c - a) + ((p.verts[f[3]] - c).cross(a - c) if len(f) > 3 else Vector())
        for i in f:
            out[i] += n
    return [n.normalized() for n in out]


def push(p, fn):
    p.verts = [v + fn(v, n) for v, n in zip(p.verts, normals(p))]


def hood(far):
    """Rolled round the neck and hanging down the back."""
    parts, steps, sides = [], (6 if far else 14), (4 if far else 7)
    rings, shade = [], []
    for i in range(steps):
        a = math.tau * i / steps  # 0 is the front
        b = (1 - math.cos(a)) / 2
        r = 0.064 + 0.020 * b
        side = Vector((math.sin(a), -math.cos(a), 0))
        middle = Vector((0, 0.010, 1.386 + 0.026 * b)) + Vector((side.x * (r + 0.012), side.y * r, 0))
        lean = 0.5 + 0.2 * b
        up = Vector((0, 0, math.cos(lean))) - side * math.sin(lean) * 0.6
        rings.append(oval(middle, side * (0.017 + 0.012 * b), up.normalized() * (0.026 + 0.018 * b), sides))
        shade.append(0.92)
    parts.append(loft(rings, [blend(("chest", 0.75), ("neck", 0.25))] * steps, shade, CLOTH, wrap=True))
    bag = [(1.408, 0.060, 0.022, 0.082), (1.385, 0.098, 0.034, 0.100), (1.345, 0.108, 0.038, 0.118), (1.300, 0.092, 0.036, 0.132), (1.262, 0.058, 0.028, 0.140), (1.245, 0.020, 0.012, 0.142)]
    if far:
        bag = bag[1::2]
    parts.append(loft([oval((0, y, z), (rx, 0, 0), (0, ry, 0), 6 if far else 10, 0, 2.2) for z, rx, ry, y in bag], "chest", 0.95, CLOTH))
    if not far:
        for s in (1, -1):
            path = [(0.026 * s, -0.078, 1.375), (0.031 * s, -0.113, 1.325), (0.033 * s, -0.139, 1.215)]
            parts.append(tube(path, [0.004, 0.0045, 0.0055], 4, (1, 0, 0), weights="chest", shade="#efeae0"))
    return parts


class Cloth:
    """The outside of the hoodie, for things that lie on it."""

    def __init__(self, part):
        self.tree, self.part = surface([part]), part
        self.kd = KDTree(len(part.verts))
        for i, v in enumerate(part.verts):
            self.kd.insert(v, i)
        self.kd.balance()

    def hit(self, origin, direction, lift):
        p, n, _, _ = self.tree.ray_cast(Vector(origin), Vector(direction).normalized())
        assert p, f"nothing under {origin}"
        if n.dot(Vector(direction)) > 0:
            n = -n
        return p + n * lift, n

    def weights(self, p):
        out, total = {}, 0
        for _, i, d in self.kd.find_n(p, 3):
            k = 1 / (d + 0.004)
            total += k
            for b, w in self.part.weights[i].items():
                out[b] = out.get(b, 0) + w * k
        return {b: w / total for b, w in out.items()}

    def sheet(self, points, cols, lift, rim, shade, region):
        """A patch lying on the cloth. `points` are ray starts and directions, row by row; the rim sinks to the cloth."""
        rows = len(points) // cols
        verts, shades = [], []
        for i, (o, d) in enumerate(points):
            r, c = divmod(i, cols)
            edge = r in (0, rows - 1) or c in (0, cols - 1)
            verts.append(self.hit(o, d, rim if edge else lift)[0])
            shades.append(shade * (0.8 if edge and rim < lift else 1))
        faces = [(r * cols + c, r * cols + c + 1, (r + 1) * cols + c + 1, (r + 1) * cols + c) for r in range(rows - 1) for c in range(cols - 1)]
        return Part(verts, faces, [self.weights(v) for v in verts], shades, region)


def pocket(cloth):
    rows = [(0.922, 0.112), (0.932, 0.106), (0.965, 0.103), (1.035, 0.070), (1.045, 0.064)]
    cols = [-1, -0.9, 0, 0.9, 1]
    return cloth.sheet([((w * c, -0.4, z), (0, 1, 0)) for z, w in rows for c in cols], len(cols), 0.011, -0.003, 0.93, CLOTH)


def patterns(cloth, far):
    """Stripes and checks as thin sheets, so their edges stay sharp."""
    n = 10 if far else 22
    around = lambda z: [((0.4 * math.cos(math.tau * k / n), 0.4 * math.sin(math.tau * k / n) + 0.004, z), (-math.cos(math.tau * k / n), -math.sin(math.tau * k / n), 0)) for k in range(n + 1)]
    lift = 0.006 if far else 0.0035
    stripes = [cloth.sheet(around(z - 0.015) + around(z + 0.015), n + 1, lift, lift, 1.0, PATTERN) for z in (1.075, 1.125, 1.175)]
    checks = []
    for i in range(0, 9, 2):
        x, z, m = -0.05 + (i % 3) * 0.05, 1.105 + (i // 3) * 0.05, 2 if far else 3
        checks.append(cloth.sheet([((x + 0.05 * (c / (m - 1) - 0.5), -0.4, z + 0.05 * (r / (m - 1) - 0.5)), (0, 1, 0)) for r in range(m) for c in range(m)], m, lift, lift, 1.0, PATTERN))
    return stripes, checks


# ---------------------------------------------------------------- backpack

PACK, PACK_DARK, TRIM = "#2f4468", "#22314d", "#d98a2b"


def backpack(cloth, far):
    body = rounded((-0.128, 0.128), (0.118, 0.232), (0.905, 1.262), 0.045, 1 if far else 2, weights="chest", shade=PACK)
    front = rounded((-0.098, 0.098), (0.215, 0.268), (0.925, 1.085), 0.026, 1, weights="chest", shade=PACK_DARK) if far else rounded((-0.098, 0.098), (0.215, 0.268), (0.925, 1.085), 0.024, 2, weights="chest", shade=PACK_DARK)
    if far:
        return [body, front]
    # Narrower at the top, and hugging the back.
    body.move(lambda v: (v.x * (1 - 0.12 * ease(1.1, 1.26, v.z)), v.y - 0.018 * ease(1.12, 1.26, v.z), v.z))
    zip_line = [(-0.099, 0.226, 1.07), (-0.097, 0.221, 1.165), (-0.06, 0.208, 1.23), (0.06, 0.208, 1.23), (0.097, 0.221, 1.165), (0.099, 0.226, 1.07)]
    out = [body, front, tube(zip_line, 0.0045, 4, (0, 1, 0), weights="chest", shade=TRIM)]
    out.append(tube([(-0.083, 0.264, 1.052), (0, 0.27, 1.056), (0.083, 0.264, 1.052)], 0.004, 4, (0, 1, 0), weights="chest", shade=TRIM))
    out.append(tube([(-0.036, 0.165, 1.24), (-0.034, 0.178, 1.283), (0, 0.183, 1.297), (0.034, 0.178, 1.283), (0.036, 0.165, 1.24)], [(0.006, 0.009)] * 5, 5, (0, 1, 0), weights="chest", shade=PACK_DARK))
    # Straps follow the cloth from the top of the pack, over the shoulder, down the chest and back under the arm.
    rays = [((0.088, y, 1.6), (0, 0, -1)) for y in (0.075, 0.015, -0.035)]
    rays += [((x, -0.4, z), (0, 1, 0)) for x, z in ((0.091, 1.325), (0.093, 1.25), (0.098, 1.16), (0.106, 1.085))]
    rays += [((0.27 * math.cos(a), 0.27 * math.sin(a), z), (-math.cos(a), -math.sin(a), 0)) for a, z in ((-0.75, 1.045), (-0.35, 1.012), (0.3, 0.975), (0.78, 0.958))]
    path = [cloth.hit(o, d, 0.007) for o, d in rays]
    path.insert(0, (Vector((0.082, 0.135, 1.285)), Vector((0, 0.3, 1))))
    path.append((Vector((0.105, 0.14, 0.95)), Vector((0.8, 0.5, 0))))
    rings, weights = [], []
    for i, (p, n) in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)][0] - path[max(i - 1, 0)][0]).normalized()
        across = d.cross(n).normalized()
        wide = 0.019 if i < 7 else 0.010
        lift = across.cross(d).normalized()
        lift = lift if lift.dot(n) > 0 else -lift
        rings.append([p - across * wide - lift * 0.010, p - across * wide * 0.8 + lift * 0.004, p + across * wide * 0.8 + lift * 0.004, p + across * wide - lift * 0.010])
        weights.append(cloth.weights(p) if 0 < i < len(path) - 1 else {"chest": 1.0})
    strap = loft(rings, weights, PACK_DARK, FIXED, closed=False)
    return out + [strap, strap.mirrored()]


# ---------------------------------------------------------------- jeans and shoes

# z, half width, half depth, middle x, middle y, shade
LEG = [
    (0.735, 0.080, 0.091, 0.090, 0.004, 1), (0.65, 0.073, 0.082, 0.092, -0.002, 1), (0.55, 0.064, 0.071, 0.093, -0.010, 1.05), (0.505, 0.061, 0.067, 0.094, -0.014, 1.06),
    (0.474, 0.060, 0.065, 0.094, -0.015, 0.93), (0.440, 0.057, 0.063, 0.094, -0.010, 1.04), (0.36, 0.056, 0.066, 0.095, 0.004, 1), (0.24, 0.048, 0.056, 0.096, 0.012, 1),
    (0.155, 0.046, 0.052, 0.096, 0.014, 0.95), (0.125, 0.052, 0.058, 0.096, 0.012, 1.03), (0.100, 0.050, 0.057, 0.096, 0.016, 0.88), (0.070, 0.054, 0.064, 0.096, 0.016, 0.98),
]
FAR_LEG = (0, 2, 4, 6, 8, 11)


def leg_weights(z):
    a, b = ease(0.84, 0.72, z), ease(KNEE.z + 0.045, KNEE.z - 0.045, z)
    return blend(("hips", 1 - a), ("upper_leg_l", a * (1 - b)), ("lower_leg_l", a * b))


def jeans(far):
    n, inner = (8, 1) if far else (16, 3)
    seat = [(0.895, 0.138, 0.104), (0.80, 0.166, 0.122)] if far else [(0.900, 0.138, 0.104), (0.855, 0.151, 0.112), (0.802, 0.163, 0.120)]
    verts, weights, shades, faces = [], [], [], []
    for z, rx, ry in seat:
        for p in oval((0, 0.004, z), (rx, 0, 0), (0, ry, 0), n, 0, 2.2):
            if p.y > 0.05:
                p.y += 0.010 * bump(p.z - 0.83, 0, 0.05, 1)
            verts.append(p)
            up = (1 - ease(0.84, 0.76, p.z)) if not far or z > 0.85 else 0.7
            side = "upper_leg_l" if p.x > 0 else "upper_leg_r"
            keep = up + (1 - up) * (1 - ease(0.01, 0.05, abs(p.x)))
            weights.append(blend(("hips", keep), (side, 1 - keep)))
            shades.append(1.0)
    m = len(seat)
    faces += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(m - 1) for k in range(n)]
    ring, front, back = (m - 1) * n, n * 3 // 4, n // 4
    crotch = []
    for i in range(inner):
        y = 0.10 * (1 - 2 * (i + 1) / (inner + 1))
        crotch.append(len(verts))
        verts.append(Vector((0, y, 0.768)))
        weights.append({"hips": 1.0})
        shades.append(0.8)
    legs = [LEG[i] for i in FAR_LEG] if far else LEG
    sides = n // 2 + 1 + inner
    for s in (1, -1):
        last = [ring + (front + k * s) % n for k in range(n // 2 + 1)] + crotch
        for z, rx, ry, cx, cy, shade in legs:
            first = len(verts)
            for p in oval((cx, cy, z), (rx, 0, 0), (0, ry, 0), sides, math.radians(240), 2.1):
                if not far:
                    crease = bump(z - KNEE.z, 0, 0.05, 1) * math.sin(z * 210) * 0.0025 + bump(z - 0.12, 0, 0.04, 1) * math.sin(z * 150 + p.x * 40) * 0.003
                    p += (p - Vector((cx, cy, z))).normalized() * crease
                verts.append(Vector((p.x * s, p.y, p.z)))
                w = leg_weights(z)
                weights.append(w if s > 0 else {other(k): v for k, v in w.items()})
                shades.append(shade)
            now = list(range(first, first + sides))
            faces += [(last[k], last[(k + 1) % sides], now[(k + 1) % sides], now[k]) for k in range(sides)]
            last = now
        faces.append(tuple(last))
    return Part(verts, faces, weights, shades, JEANS)


def shoe(far):
    n = 8 if far else 14
    # Outline seen from above: narrow heel, wide ball of the foot, rounded toe.
    outline = []
    for k in range(n):
        a = math.tau * (k + 0.5) / n
        c, s = math.cos(a), math.sin(a)  # s = 1 is the heel
        q = (abs(c) ** 2.5 + abs(s) ** 2.5) ** -0.4
        c, s = c * q, s * q
        wide = 0.040 + 0.010 * ease(0.5, -0.4, s)
        outline.append(Vector((c * wide + (0.003 if s < 0 else 0), -0.043 + s * (0.128 if s < 0 else 0.118), 0)))
    collar = oval((0, 0.020, 0), (0.034, 0, 0), (0, 0.040, 0), n, math.pi / n)
    white, sole, upper = "#f4f1ea", "#fbfaf6", "#e7e3da"

    def height(d):
        return 0.030 + 0.030 * (1 - (1 - min(1, d / 0.3)) ** 2) + 0.034 * max(0, d - 0.3) ** 1.5 / 0.7 ** 1.5

    rings = [[p * 0.95 + Vector((0, 0, 0.0)) for p in outline], [p * 1.02 + Vector((0, 0, 0.007)) for p in outline], [p * 1.03 + Vector((0, 0, 0.028)) for p in outline], [p * 0.985 + Vector((0, 0, 0.031)) for p in outline]]
    shade = [sole, sole, sole, "#c9c4ba"]
    for d in ((0.3, 1) if far else (0.07, 0.22, 0.48, 0.78, 1)):
        rings.append([p.lerp(c, d) + Vector((0, 0, height(d))) for p, c in zip(outline, collar)])
        shade.append(white if d < 0.3 else upper)
    if far:
        rings, shade = [rings[0], rings[2], *rings[4:]], [sole, sole, white, upper]
    parts = [loft(rings, "foot_l", shade, FIXED)]
    if not far:
        tongue = lambda y: 0.030 + 0.054 * ease(-0.135, -0.035, y) + 0.006
        for i in range(3):
            y = -0.094 + i * 0.024
            z = tongue(y) + 0.011
            parts.append(tube([(-0.026, y + 0.003, z - 0.014), (0, y, z), (0.026, y + 0.003, z - 0.014)], 0.0045, 4, weights="foot_l", shade="#3a4356"))
        parts.append(tube([(0.043, 0.03, 0.060), (0.047, -0.015, 0.052), (0.053, -0.055, 0.042)], [0.006, 0.008, 0.003], 4, (0, 0, 1), weights="foot_l", shade="#3a4356"))
    turn = math.radians(6)
    place = lambda v: (ANKLE.x + v.x * math.cos(turn) - v.y * math.sin(turn), ANKLE.y - 0.012 + v.y * math.cos(turn) + v.x * math.sin(turn), v.z)
    return [p.move(place) for p in parts]


# ---------------------------------------------------------------- hands

def hand(far):
    at = lambda t, u=0.0, v=0.0: WRIST + DOWN * t + OUT * u + BACK * v
    palm = [(-0.03, 0.021, 0.024, 0), (0.0, 0.021, 0.025, 0), (0.03, 0.024, 0.036, 0), (0.062, 0.023, 0.042, -0.001), (0.085, 0.018, 0.040, -0.004)]
    sides = 6 if far else 8
    if far:
        palm = [palm[0], palm[3], (0.14, 0.014, 0.028, -0.02)]
    parts = [loft([oval(at(t, u), OUT * a, BACK * b, sides, 0, 2.4) for t, a, b, u in palm], "hand_l", 1.0, SKIN)]
    if far:
        return parts
    for v, long in ((-0.020, 1.0), (0.019, 0.93)):  # two fingers each, a little curled
        path = [(0.07, -0.001), (0.10, -0.007), (0.128, -0.020), (0.150, -0.038), (0.158, -0.047)]
        size = [(0.017, 0.0205), (0.0155, 0.0200), (0.014, 0.0185), (0.0115, 0.0155), (0.005, 0.008)]
        parts.append(loft([oval(at(0.07 + (t - 0.07) * long, u, v), OUT * a, BACK * b, 6, 0, 2.3) for (t, u), (a, b) in zip(path, size)], "hand_l", [1, 1, 1, 1, 0.96], SKIN))
    thumb = [(0.018, -0.004, -0.024, 0.015), (0.045, -0.012, -0.045, 0.0145), (0.070, -0.020, -0.053, 0.0125), (0.088, -0.027, -0.054, 0.0095), (0.095, -0.030, -0.053, 0.004)]
    parts.append(loft([oval(at(t, u, v), OUT * r, BACK * r, 6) for t, u, v, r in thumb], "hand_l", 1.0, SKIN))
    return parts


# ---------------------------------------------------------------- head

def head_point(d):
    """Where the skin is in a direction from the middle of the skull, relative to it."""
    p = 2.25
    a, b, c = 0.095, (0.100 if d.y < 0 else 0.106), 0.123
    r = (abs(d.x / a) ** p + abs(d.y / b) ** p + abs(d.z / c) ** p) ** (-1 / p)
    x, y, z = d * r
    low = ease(0.01, -0.12, z)
    front = ease(0.05, -0.05, y)
    x *= 1 - 0.23 * low ** 1.8
    if y > 0:
        z *= 1 - 0.30 * low * (y / 0.106)
        y *= 1 - 0.30 * low
    ax = abs(x)
    forward = 0.012 * bump(x, z + 0.106, 0.030, 0.022)                          # chin
    forward += 0.006 * bump(ax - 0.046, z + 0.036, 0.024, 0.024)                # cheeks
    forward += 0.004 * bump(ax - 0.030, z - 0.030, 0.030, 0.012)                # brow
    forward -= 0.009 * bump(ax - 0.036, z - 0.001, 0.019, 0.015)                # eye sockets
    forward += 0.021 * bump(x, z + 0.030, 0.0125, 0.0125) + 0.007 * bump(ax - 0.010, z + 0.034, 0.007, 0.008)  # nose tip and wings
    forward += 0.012 * bump(x, z + 0.008, 0.010, 0.022)                         # bridge
    forward += 0.0055 * bump(x, z + 0.066, 0.022, 0.010) - 0.003 * bump(x, z + 0.083, 0.02, 0.007)  # lips
    return Vector((x, y - forward * front, z))


def skull(far):
    tilt = math.radians(16)  # the pole sits on the tip of the nose, so the mesh is finest there
    turn = lambda v: Vector((v.x, v.y * math.cos(tilt) + v.z * math.sin(tilt), -v.y * -math.sin(tilt) + v.z * math.cos(tilt)))
    steps = (14, 38, 66, 96, 134) if far else (4.5, 9, 14, 20, 27, 35, 44, 55, 68, 83, 102, 126, 153)
    n = 8 if far else 20
    verts, faces = [HEAD + head_point(turn(Vector((0, -1, 0))).normalized())], []
    for deg in steps:
        t = math.radians(deg)
        for k in range(n):
            a = math.tau * (k + 0.5) / n
            verts.append(HEAD + head_point(turn(Vector((math.sin(t) * math.cos(a), -math.cos(t), math.sin(t) * math.sin(a))))))
    verts.append(HEAD + head_point(turn(Vector((0, 1, 0)))))
    m, last = len(steps), len(verts) - 1
    at = lambda i, k: 1 + i * n + k % n
    faces += [(0, at(0, k + 1), at(0, k)) for k in range(n)]
    faces += [(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)) for i in range(m - 1) for k in range(n)]
    faces += [(last, at(m - 1, k), at(m - 1, k + 1)) for k in range(n)]
    return Part(verts, faces, "head", 1.0, SKIN)


def neck(far):
    rows = [(1.375, 0.052, 0.054, 0.014), (1.425, 0.046, 0.049, 0.012), (1.475, 0.047, 0.050, 0.012), (1.51, 0.044, 0.046, 0.012)]
    w = [{"chest": 0.6, "neck": 0.4}, {"neck": 1.0}, {"neck": 0.4, "head": 0.6}, {"head": 1.0}]
    if far:
        rows, w = rows[::2], w[::2]
    return loft([oval((0, y, z), (a, 0, 0), (0, b, 0), 6 if far else 10) for z, a, b, y in rows], w, 0.95, SKIN, caps=(False, False))


def face(skin, far):
    """Eyes, brows, mouth and ears, laid on the skin."""
    def on(x, z, lift):
        p, _, _, _ = skin.ray_cast(HEAD + Vector((x, -0.3, z)), Vector((0, 1, 0)))
        return p + Vector((0, -lift, 0))

    def disc(cx, cz, rx, rz, lift, dome, n, shade, slant=0.0, weights="eyes", region=FIXED):
        rim = []
        for k in range(n):
            a = math.tau * k / n
            x, z = math.cos(a) * rx, math.sin(a) * rz
            rim.append(on(cx + x, cz + z + x * slant, lift))
        return Part([*rim, on(cx, cz, lift + dome)], [((k + 1) % n, k, n) for k in range(n)], weights, shade, region)

    parts = []
    if far:
        for s in (1, -1):
            parts.append(disc(0.036 * s, 0.001, 0.013, 0.015, 0.004, 0.002, 4, "#1d1512"))
        return parts
    for s in (1, -1):
        x = 0.0365 * s
        parts.append(disc(x, -0.0005, 0.0178, 0.0132, 0.0012, 0.0045, 10, "#f0ebe2", 0.10 * s))
        parts.append(disc(x - 0.0012 * s, 0.0006, 0.0118, 0.0126, 0.0048, 0.0016, 10, "#4a2a18"))
        parts.append(disc(x - 0.0012 * s, 0.0006, 0.0070, 0.0078, 0.0063, 0.0008, 8, "#0d0908"))
        parts.append(disc(x + 0.0030, 0.0046, 0.0030, 0.0032, 0.0074, 0.0004, 6, "#ffffff"))
        lash = [(-1.04, 0.02, 0.5), (-0.6, 0.70, 0.9), (0.05, 0.94, 1.1), (0.7, 0.72, 1.1), (1.16, 0.12, 0.5)]
        parts.append(tube([on(x + 0.0178 * s * a, 0.0132 * b + 0.0178 * a * 0.10, 0.0042) for a, b, _ in lash], [(0.0026, 0.0034 * k) for *_, k in lash], 4, (0, 0, 1), weights="eyes", shade="#17100d"))
        brow = [(-0.016, 0.0275, 0.75), (-0.004, 0.0315, 1.1), (0.010, 0.0325, 1.0), (0.023, 0.0275, 0.45)]
        parts.append(tube([on(x + a * s, z, 0.0015) for a, z, _ in brow], [(0.0036, 0.0046 * k) for *_, k in brow], 5, (0, 0, 1), weights="head", region=BROW))
        ear = [(-0.036, 0.003, 0.005), (-0.030, 0.008, 0.011), (-0.016, 0.011, 0.015), (0.004, 0.013, 0.021), (0.020, 0.012, 0.021), (0.030, 0.008, 0.014), (0.034, 0.002, 0.005)]
        rings = [oval(HEAD + Vector(((0.089 + 0.009 * ease(-0.03, 0.02, z)) * s, 0.014 + z * 0.22, z - 0.006)), Vector((0.75 * a * s, 0.45 * a, 0)), Vector((-0.35 * b * s, b, 0)), 7) for z, a, b in ear]
        shell = loft(rings, "head", 1.0, SKIN)
        for i, v in enumerate(shell.verts):  # the hollow of the ear
            q = v - HEAD - Vector((0.1 * s, 0.006, 0.0))
            if q.x * s > -0.004 and abs(q.z) < 0.026 and abs(q.y - q.z * 0.22) < 0.012:
                shell.shades[i] *= 0.68
        parts.append(shell)
    smile = [(-0.0225, -0.0635, 0.5), (-0.013, -0.0685, 0.9), (0, -0.0700, 1.0), (0.013, -0.0685, 0.9), (0.0225, -0.0635, 0.5)]
    parts.append(tube([on(x, z, 0.0004) for x, z, _ in smile], [(0.0016, 0.0019 * k) for *_, k in smile], 4, (0, 0, 1), weights="head", region=LIP))
    return parts


# ---------------------------------------------------------------- hair and cap

HAIR = "#2b1e18"


class Scalp:
    """Shells that follow the skull, described by the angle round the head (0 front, 90 left, 180 back) and the angle down from the crown."""

    def __init__(self, skin):
        self.skin = skin

    def point(self, round_, down, lift):
        a, t = math.radians(round_), math.radians(down)
        d = Vector((math.sin(a) * math.sin(t), -math.cos(a) * math.sin(t), math.cos(t)))
        centre = HEAD + Vector((0, 0, 0.005))
        p, _, _, _ = self.skin.ray_cast(centre + d * 0.4, -d)
        return p + d * lift

    def shell(self, edge, lift, n, rows, shade, region=FIXED, tuck=-0.004, start=None):
        """`edge(round)` is how far down it reaches, `lift(round, s)` how thick it is, s running from 0 at the crown to 1. `start(round)` leaves the crown out."""
        verts, shades, faces = [self.point(0, 0.01, lift(0, 0))], [shade(0, 0)], []
        for i in range(1, rows + 2):
            for k in range(n):
                r = 360 * k / n
                signed = (r + 180) % 360 - 180
                first = start(signed) if start else 0
                s = min(1, first + (1 - first) * (i - bool(start)) / (rows - bool(start)))
                verts.append(self.point(r, edge(signed) * s + (1.5 if i > rows else 0), tuck if i > rows else lift(signed, s)))
                shades.append(shade(signed, s))
        at = lambda i, k: 1 + i * n + k % n
        faces += [] if start else [(0, at(0, k), at(0, k + 1)) for k in range(n)]
        faces += [(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)) for i in range(rows) for k in range(n)]
        p = Part(verts, faces, "head", 1.0, region)
        p.shades = [smooth.tone(HAIR) * k if region == FIXED else smooth.tone(k) for k in shades]
        return p.used()

    def lock(self, path, wide, thick, shade=1.0, sides=5):
        """A tapering strand through (round, down, lift) points."""
        pts = [self.point(*p) for p in path]
        m = len(pts) - 1
        grow = [math.sin(math.pi * (0.22 + 0.76 * i / m)) for i in range(m + 1)]
        ups = [(p - HEAD).normalized() for p in pts]
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, m)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(ups[i]).normalized()
            rings.append(oval(p, side * wide * grow[i], side.cross(d) * thick * grow[i], sides))
        part = loft(rings, "head")
        part.shades = [smooth.tone(HAIR) * shade * (0.85 + 0.3 * i / (m * sides)) for i in range(len(part.verts))]
        return part


HAIRLINE = [(0, 50), (24, 50), (42, 58), (57, 74), (64, 98), (77, 101), (86, 82), (100, 80), (116, 100), (142, 122), (180, 127)]
CAP_EDGE = [(0, 58), (45, 64), (90, 76), (130, 86), (180, 88)]
line = lambda keys: lambda r: curve(keys, abs(r))


def hair(scalp, style, capped, far):
    n, rows = (10, 3) if far else (24, 4 if capped else 6)
    under = lambda fn: (lambda r, s, edge: min(fn(r, s), 0.005 + 0.022 * ease(0, 10, edge * s - curve(CAP_EDGE, abs(r)) - 1))) if capped else (lambda r, s, edge: fn(r, s))
    parts = []
    streak = lambda r, s: 1 + 0.32 * math.sin(math.radians(r) * 11 + s * 4)
    if style == "short":
        def lift(r, s):
            top = ease(0.95, 0.45, s) * ease(150, 60, abs(r)) if abs(r) > 60 else 1
            quiff = 0.016 * bump(r - 14, s - 0.86, 44, 0.38)
            return 0.005 + 0.013 * (1 - s ** 3) * (0.55 + 0.45 * top) + quiff + 0.0030 * math.sin(math.radians(r) * 9 + s * 5) * ease(0.1, 0.6, s) * ease(1.05, 0.7, s)
        edge = line(HAIRLINE)
        if not far and not capped:
            for r0, r1, w in ((-34, -6, 0.017), (-16, 14, 0.020), (4, 34, 0.019), (24, 50, 0.015)):  # the swept fringe
                parts.append(scalp.lock([(r0 - 10, 24, 0.018), (r0, 38, 0.031), ((r0 + r1) / 2, 50, 0.029), (r1, 58, 0.012)], w, 0.011, 1.15))
    elif style == "wavy":
        keys = [(0, 50), (24, 50), (42, 62), (58, 88), (70, 112), (100, 118), (140, 134), (180, 138)]

        def lift(r, s):
            wave = 0.0065 * math.sin(s * 15 + math.sin(math.radians(r) * 5) * 1.8) * ease(0.15, 0.5, s)
            return 0.016 + 0.013 * ease(0.1, 0.75, s) * ease(1.15, 0.8, s) + wave + 0.0055 * math.sin(math.radians(r) * 9 + s * 6) * ease(0.1, 0.6, s)
        edge = line(keys)
        if not far:
            for r, d0, d1, w in ((62, 70, 122, 0.017), (-62, 70, 122, 0.017), (88, 84, 130, 0.019), (-88, 84, 130, 0.019), (118, 90, 142, 0.020), (-118, 90, 142, 0.020), (150, 95, 150, 0.021), (-150, 95, 150, 0.021), (180, 95, 152, 0.021))[2 if capped else 0:]:
                parts.append(scalp.lock([(r, d0, 0.014), (r + 6, d0 + (d1 - d0) * 0.4, 0.025), (r - 4, d0 + (d1 - d0) * 0.78, 0.017), (r + 5, d1, 0.007)], w, 0.012, 1.25))
            if not capped:
                for r0, r1, d in ((-20, 24, 62), (-4, 44, 70), (-26, -52, 74)):
                    parts.append(scalp.lock([(r0, 22, 0.020), ((r0 * 2 + r1) / 3, 40, 0.030), ((r0 + r1 * 2) / 3, 54, 0.024), (r1, d, 0.010)], 0.021, 0.012, 1.15))
    else:
        keys = [(0, 47), (20, 49), (42, 60), (58, 80), (68, 96), (78, 92), (88, 78), (104, 80), (118, 102), (140, 116), (180, 120)]

        def lift(r, s):
            part = -0.006 * bump(r + 14, 0, 7, 1) * ease(0.1, 0.4, s)
            return 0.004 + 0.012 * (1 - s ** 4) + part + 0.0022 * math.sin(math.radians(r) * 13 + s * 3) * ease(0.15, 0.6, s) * ease(1.05, 0.75, s)
        edge = line(keys)
        tail = [(0.116, 1.612, 0.018), (0.140, 1.618, 0.023), (0.166, 1.588, 0.031), (0.180, 1.530, 0.032), (0.176, 1.465, 0.027), (0.182, 1.405, 0.019), (0.204, 1.352, 0.005)]
        if far:
            tail = tail[::2]
        rings = [oval((0, y, z), (r * 1.12, 0, 0), Vector((0, 0.35, 0.94) if i < 2 else (0, 1, 0.1)) * r * 0.85, 5 if far else 10, 0.3) for i, (y, z, r) in enumerate(tail)]
        body = loft(rings, "head")
        body.shades = [smooth.tone(HAIR) * (1 + 0.32 * math.sin(i * 1.885)) for i in range(len(body.verts))]
        parts.append(body)
        if not far:
            parts.append(loft([oval((0, y, z), (0.0245, 0, 0), Vector((0, 0.45, 0.9)) * 0.0215, 10) for y, z in ((0.112, 1.608), (0.124, 1.614), (0.134, 1.615))], "head", "#b8433a", FIXED))
            for s in (1, -1):  # a loose strand in front of each ear
                parts.append(scalp.lock([(50 * s, 60, 0.008), (58 * s, 76, 0.011), (62 * s, 96, 0.010), (58 * s, 116, 0.007)], 0.0085, 0.006, 1.1))
    if far:  # so few rows cut the corners of the skull, which must not show through
        near = lift
        lift = lambda r, s: near(r, s) + 0.013
    thick = under(lift)
    under_cap = (lambda r: min(0.92, (curve(CAP_EDGE, abs(r)) - 9) / edge(r))) if capped else None
    parts.insert(0, scalp.shell(edge, lambda r, s: thick(r, s, edge(r)), n, rows, streak, start=under_cap))
    return parts


def cap(scalp, far):
    n, rows = (10, 3) if far else (22, 5)
    seam = lambda r, s: 0.86 if s >= 1 else 1.0
    lift = lambda r, s: 0.017 + 0.012 * (1 - s ** 2) * (0.5 + 0.5 * math.cos(math.radians(r)))
    dome = scalp.shell(line(CAP_EDGE), lift, n, rows, seam, CAP, 0.006)
    # The peak: a curved sheet pushed out from the front edge.
    m, steps = (4, 2) if far else (10, 3)
    top, low = [], []
    for j in range(steps + 1):
        f = j / steps
        for k in range(m + 1):
            r = -62 + 124 * k / m
            base = scalp.point(r, curve(CAP_EDGE, abs(r)) - 2, 0.015)
            q = math.cos(math.radians(r) * 90 / 62) ** 0.6 if abs(r) < 62 else 0
            p = base + Vector((0, -0.080 * f * q, -0.020 * f * q - 0.012 * (1 - q) * f))
            top.append(p)
            low.append(p - Vector((0, 0, 0.005 - 0.002 * f)))
    w = m + 1
    faces = [(j * w + k, j * w + k + 1, (j + 1) * w + k + 1, (j + 1) * w + k) for j in range(steps) for k in range(m)]
    rim = [steps * w + k for k in range(w)]
    faces += [tuple(i + len(top) for i in f[::-1]) for f in faces] + [(a, b, b + len(top), a + len(top)) for a, b in zip(rim, rim[1:])]
    peak = Part(top + low, faces, "head", [0.95] * len(top) + [0.6] * len(low), CAP)
    return [dome, peak]


# ---------------------------------------------------------------- everything

def armature(group):
    data = bpy.data.armatures.new(NAME)
    rig = bpy.data.objects.new("student_rig", data)
    group.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, head, tail) in BONES.items():
        b = data.edit_bones.new(name)
        b.head, b.tail = head, tail
        b.align_roll(Vector((0, 1, 0)) if abs((b.tail - b.head).normalized().y) < 0.7 else Vector((0, 0, 1)))
        if parent:
            b.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.show_in_front = True
    return rig


STYLES = "short", "wavy", "long"


def build():
    bpy.context.view_layer.objects.active = None
    group = smooth.reset(NAME)
    rig = armature(group)
    mats = [smooth.material("hoodie", 0.92), smooth.material("body", 0.8)]
    for far in (False, True):
        tail = "_far" if far else ""
        top = hoodie(far)
        cloth, skin = Cloth(top), skull(far)
        tree = surface([skin])
        scalp = Scalp(tree)
        pair = lambda parts: [*parts, *(p.mirrored() for p in parts)]
        body = [top, *hood(far), *([] if far else [pocket(cloth)]), jeans(far), *pair(shoe(far)), *pair(hand(far)), skin, neck(far), *face(tree, far), *backpack(cloth, far)]
        make = lambda name, parts, around, **kw: smooth.mesh_object(group, name + tail, parts, mats, around, slot=lambda p: 0 if p.region == CLOTH else 1, armature=rig, **kw)
        make("student", body, hair(scalp, "short", False, far), reach=0.22, strength=0.8)
        stripes, checks = patterns(cloth, far)
        make("stripes", stripes, body, reach=0.05)
        make("checks", checks, body, reach=0.05)
        for style in STYLES:
            make(f"hair_{style}", hair(scalp, style, False, far), [skin], reach=0.1, strength=0.55, bone="head")
            make(f"hair_{style}_cap", hair(scalp, style, True, far), [skin, *cap(scalp, far)], reach=0.1, strength=0.55, bone="head")
        make("cap", cap(scalp, far), [skin], reach=0.1, strength=0.6, bone="head")
    bpy.context.view_layer.update()
    return group


def check(group):
    tris = {o.name: smooth.triangles(o) for o in group.objects if o.type == "MESH"}
    print("triangles", tris)
    for tail, limit in (("", MAX_NEAR), ("_far", MAX_FAR)):
        most = tris["student" + tail] + max(tris["stripes" + tail], tris["checks" + tail]) + max(max(tris[f"hair_{s}{tail}"], tris[f"hair_{s}_cap{tail}"] + tris["cap" + tail]) for s in STYLES)
        print("fullest outfit" + tail, most)
        assert most < limit, f"{most} triangles, over {limit}"
    body = group.objects["student"]
    points = [v.co for v in body.data.vertices]
    low, high = min(p.z for p in points), max(v.co.z for v in group.objects["hair_short"].data.vertices)
    print("feet", round(low, 4), "top of hair", round(high, 3), "skull", round(max(p.z for p in points), 3))
    assert abs(low) < 0.002 and 1.66 < high < 1.74
    for o in group.objects:
        if o.type == "MESH":
            assert o.parent_bone or all(v.groups and abs(sum(g.weight for g in v.groups) - 1) < 0.02 for v in o.data.vertices), f"{o.name} has loose vertices"
            assert len({p.material_index for p in o.data.polygons}) <= 2


if __name__ == "__main__":
    students = build()
    check(students)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    smooth.export(students, "student.glb", MAX_BYTES, export_skins=True, export_influence_nb=4, export_rest_position_armature=True)
