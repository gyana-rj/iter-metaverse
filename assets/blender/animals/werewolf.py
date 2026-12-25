"""The werewolf: a wolf that learned to stand, not a man in a skin. 2.3 m to the tips of its ears, hunched. Our own design, from the skeleton and
coat of real wolves: a narrow deep chest, a hock high off the ground, hair longest on neck and shoulders. The long hanging arms are from old prints."""
import math

from flesh import PLAIN, Body, Flesh, Vector, build, ease, eye, linear, rig, weigh
from fur import grow, head_uv, skin_uv, spike
from mathutils import noise
from smooth import tube

SPINE = {
    "root": ((0, 0.12, 1.04), (0, 0.04, 1.2), None), "spine": ((0, 0.04, 1.2), (0, -0.1, 1.45), "root"), "chest": ((0, -0.1, 1.45), (0, -0.36, 1.77), "spine"),
    "neck": ((0, -0.36, 1.77), (0, -0.53, 1.9), "chest"), "neck_up": ((0, -0.53, 1.9), (0, -0.66, 2.0), "neck"), "head": ((0, -0.66, 2.0), (0, -1.0, 1.93), "neck_up"),
}
BONES = SPINE | {
    "jaw": ((0, -0.755, 1.945), (0, -1.0, 1.9), "head"), "tail": ((0, 0.2, 1.05), (0, 0.4, 0.86), "root"), "tail_tip": ((0, 0.4, 0.86), (0, 0.52, 0.52), "tail"),
}
for s, k in (("_l", 1), ("_r", -1)):
    BONES |= {
        "ear" + s: ((k * 0.05, -0.7, 2.075), (k * 0.1, -0.66, 2.24), "head"),
        "fore_a" + s: ((k * 0.185, -0.3, 1.69), (k * 0.285, -0.15, 1.3), "chest"), "fore_b" + s: ((k * 0.285, -0.15, 1.3), (k * 0.27, -0.36, 0.91), "fore_a" + s),
        "fore_c" + s: ((k * 0.27, -0.36, 0.91), (k * 0.26, -0.42, 0.76), "fore_b" + s), "fore_d" + s: ((k * 0.26, -0.42, 0.76), (k * 0.255, -0.44, 0.58), "fore_c" + s),
        "hind_a" + s: ((k * 0.11, 0.12, 1.02), (k * 0.165, -0.12, 0.67), "root"), "hind_b" + s: ((k * 0.165, -0.12, 0.67), (k * 0.15, 0.18, 0.36), "hind_a" + s),
        "hind_c" + s: ((k * 0.15, 0.18, 0.36), (k * 0.15, 0.0, 0.04), "hind_b" + s), "hind_d" + s: ((k * 0.15, 0.0, 0.04), (k * 0.15, -0.16, 0.02), "hind_c" + s),
    }
SOOT, DARK, ASH, RUST, HIDE = (linear(c) for c in ("#191614", "#2c2623", "#5d544c", "#40312a", "#26201e"))
MOUTH, TOOTH, CLAW, NOSE = (linear(c) for c in ("#2a1512", "#b5a88c", "#4b443c", "#0f0d0d"))


def trunk(voxel):
    f = Flesh(voxel)
    f.add([(0.1, 1.05), (0.02, 1.2), (-0.06, 1.34)], [0.125, 0.098, 0.115], wide=[1.0, 0.98, 0.95], melt=0.07)  # hips and a hollow waist
    f.add([(-0.08, 1.38), (-0.18, 1.52), (-0.31, 1.68)], [0.142, 0.178, 0.15], wide=[0.92, 0.92, 1.02], melt=0.07)  # ribs, deeper than wide
    f.add([(-0.23, 1.38), (-0.35, 1.52), (-0.43, 1.66)], [0.055, 0.07, 0.07], wide=1.0, melt=0.07)  # keel of the breast
    f.add([(0.06, 1.33), (-0.03, 1.55), (-0.16, 1.76), (-0.3, 1.86)], [0.04, 0.05, 0.075, 0.075], wide=[0.8, 0.9, 1.3, 1.2], melt=0.07)  # back and hump
    f.add([(0.1, -0.12, 1.72), (0.18, -0.26, 1.72)], [0.07, 0.075], wide=0.8, melt=0.06, both=True)  # shoulder blades
    f.add([(-0.34, 1.78), (-0.5, 1.885), (-0.64, 1.985)], [0.13, 0.108, 0.082], wide=[0.95, 0.88, 0.9], melt=0.06)
    f.add([(0.16, 1.07), (0.28, 0.99), (0.4, 0.86), (0.48, 0.68), (0.52, 0.52)], [0.045, 0.045, 0.05, 0.042, 0.012], melt=0.03)
    return f


def ribs(x, y, z):
    """Hollows between the ribs, and hips that show."""
    import numpy as np
    along = (z - 1.3) * 0.84 + (-0.02 - y) * 0.54
    return 0.0075 * np.sin(along * 88) * np.clip((along - 0.02) * 12, 0, 1) * np.clip((0.33 - along) * 12, 0, 1) * np.clip(np.abs(x) * 14 - 0.7, 0, 1) * np.clip((y + 0.36) * 9, 0, 1)


def arms(voxel):
    f = Flesh(voxel)
    f.add([(0.15, -0.25, 1.735), (0.215, -0.3, 1.66), (0.255, -0.215, 1.5)], [0.07, 0.088, 0.058], wide=0.85, melt=0.05, both=True)
    f.add([(0.25, -0.21, 1.52), (0.285, -0.15, 1.31)], [0.062, 0.043], melt=0.04, both=True)
    f.add([(0.285, -0.128, 1.315), (0.288, -0.165, 1.24)], [0.034, 0.05], melt=0.03, both=True)  # point of the elbow
    f.add([(0.288, -0.175, 1.24), (0.282, -0.27, 1.08), (0.27, -0.36, 0.915)], [0.055, 0.042, 0.03], wide=0.95, melt=0.035, both=True)
    f.add([(0.27, -0.365, 0.905), (0.262, -0.415, 0.775)], [0.031, 0.036], wide=[1.15, 1.6], melt=0.02, both=True)
    return f


def legs(voxel):
    f = Flesh(voxel)
    f.add([(0.09, 0.13, 1.03), (0.13, 0.03, 0.87), (0.165, -0.095, 0.69)], [0.125, 0.112, 0.062], wide=[0.78, 0.68, 0.8], melt=0.05, both=True)
    f.add([(0.12, 0.17, 0.95), (0.15, 0.05, 0.72)], [0.075, 0.045], wide=0.7, melt=0.05, both=True)
    f.add([(0.165, -0.105, 0.68), (0.162, 0.0, 0.55), (0.152, 0.165, 0.375)], [0.064, 0.062, 0.028], wide=[0.85, 0.8, 0.9], melt=0.035, both=True)
    f.add([(0.15, 0.205, 0.385), (0.15, 0.172, 0.33)], [0.024, 0.032], wide=0.85, melt=0.02, both=True)  # hock
    f.add([(0.15, 0.17, 0.33), (0.15, 0.075, 0.15), (0.15, 0.0, 0.055)], [0.029, 0.027, 0.034], wide=[0.95, 1.1, 1.35], melt=0.02, both=True)
    f.add([(0.15, 0.0, 0.045), (0.15, -0.07, 0.036)], [0.04, 0.032], wide=[1.4, 1.6], melt=0.02, both=True)
    return f


def lip(y):
    """Height of the mouth line."""
    return 1.948 + (y + 0.79) * 0.13


def skull(voxel):
    import numpy as np
    f = Flesh(voxel)
    f.add([(-0.67, 2.0), (-0.735, 2.018), (-0.8, 2.0)], [0.08, 0.088, 0.068], wide=[0.95, 1.0, 0.95], melt=0.03)
    f.add([(0.052, -0.71, 1.965), (0.04, -0.8, 1.965)], [0.05, 0.034], melt=0.03, both=True)  # cheeks
    f.add([(-0.8, 1.985), (-0.87, 1.968), (-0.96, 1.95), (-1.015, 1.944)], [0.056, 0.042, 0.0345, 0.029], wide=[0.95, 0.88, 0.92, 0.95], melt=0.02)
    f.add([(-0.8, 2.01), (-0.9, 1.99), (-1.0, 1.965)], [0.03, 0.02, 0.017], melt=0.02)  # bridge
    f.add([(0.022, -0.775, 2.055), (0.05, -0.805, 2.035)], [0.024, 0.019], melt=0.018, both=True)  # heavy brows
    f.add([(0.018, -0.98, 1.935), (0.02, -0.9, 1.94)], [0.021, 0.02], melt=0.015, both=True)  # lips
    return f, lambda x, y, z: np.where(y < -0.775, np.clip(lip(y) - z, 0, 1) * 2.2, 0) + 0.02 * np.exp(-(((np.abs(x) - 0.052) / 0.016) ** 2 + ((y + 0.822) / 0.02) ** 2 + ((z - 2.012) / 0.013) ** 2))


def jawbone(voxel):
    import numpy as np
    f = Flesh(voxel)
    f.add([(0.036, -0.74, 1.935), (0.03, -0.82, 1.918), (0.012, -0.93, 1.905), (0.006, -0.985, 1.907)], [0.03, 0.024, 0.02, 0.0165], melt=0.02, both=True)
    f.add([(-0.76, 1.915), (-0.9, 1.898)], [0.03, 0.018], wide=1.3, melt=0.02)
    return f, lambda x, y, z: np.where(y < -0.775, np.clip(z - lip(y) + 0.002, 0, 1) * 2.2, 0)


def coat(v):
    x, y, z = abs(v.x), v.y, v.z
    patch = 0.5 + 0.5 * noise.noise(Vector((v.x * 7, v.y * 7, v.z * 4)))
    c = DARK.lerp(SOOT, 0.7 * patch)
    c = c.lerp(ASH, 0.5 * ease(-0.02, 0.1, (y + 0.36) * 0.75 + (z - 1.7) * 0.66) * ease(1.3, 1.6, z) * (0.4 + 0.6 * patch))  # grizzled along the back
    c = c.lerp(RUST, 0.5 * ease(0.09, 0.03, x) * ease(-0.2, -0.36, y) * ease(1.85, 1.6, z) * ease(1.1, 1.4, z))
    return c.lerp(SOOT, 0.75 * ease(0.62, 0.25, z) if y > -0.3 else 0.7 * ease(1.25, 0.95, z))


def face(v):
    x, y, z = abs(v.x), v.y, v.z
    c = coat(v).lerp(ASH, 0.42 * ease(-0.8, -0.9, y) * ease(2.0, 1.95, z)).lerp(SOOT, 0.6 * ease(1.975, 1.995, z) * ease(-0.8, -0.9, y))
    c = c.lerp(SOOT * 0.6, ease(0.03, 0.014, math.dist((x, y, z), (0.05, -0.825, 2.012))))
    if y < -0.79 and z < lip(y) + 0.006:
        c = MOUTH if x < 0.026 else SOOT * 0.6  # palate and dark lips
    return c.lerp(NOSE, ease(-1.018, -1.026, y) * ease(1.93, 1.94, z))


def chin(v):
    return MOUTH.lerp(SOOT, 0.3) if v.z > lip(v.y) - 0.012 and v.y < -0.77 else coat(v).lerp(ASH, 0.25)


def ear(k):
    """A leaf of skin with a torn edge. The left has two notches, the right has lost its tip."""
    base, way, front = Vector((k * 0.052, -0.695, 2.065)), Vector((k * 0.42, 0.28, 1)).normalized(), Vector((k * 0.45, -0.9, 0.05)).normalized()
    across, n, m = way.cross(front).normalized(), 7, 7
    out, faces, colours = [], [], []
    torn = {(6, 3): 0.35, (6, 4): 0.6, (0, 5): 0.3, (1, 5): 0.6} if k > 0 else {(6, 5): 0.2, (5, 5): 0.35, (0, 3): 0.55}
    for layer in (0, 1):
        for i in range(m + 1):
            t = i / m
            w = 0.05 * (1 - t ** 2.1) ** 0.9 + 0.003
            for j in range(n):
                a = (j / (n - 1) - 0.5) * 2.4
                high = t * 0.185 * (1 if k > 0 or i < m - 1 else 0.86 + 0.05 * ((j * 7) % 3))
                out.append(base + way * high + across * math.sin(a) * w * torn.get((j, i), 1) - front * (math.cos(a) * w * 0.65 + 0.004 * layer))
                colours.append(HIDE * 0.8 if not layer else SOOT)
        o = layer * (m + 1) * n
        for i in range(m):
            for j in range(n - 1):
                f = (o + i * n + j, o + i * n + j + 1, o + (i + 1) * n + j + 1, o + (i + 1) * n + j)
                faces.append(f if layer else f[::-1])
    return out, faces, colours


def mane(v, n):
    """How long the hair is: shaggy on neck and shoulders, thin on belly and shins."""
    x, y, z = abs(v.x), v.y, v.z
    if y > 0.2 and z < 1.12:
        return 0.13 * ease(0.5, 0.62, z) + 0.08  # tail
    back = ease(-0.25, 0.4, n.y)
    long = 0.085 + 0.065 * ease(1.3, 1.6, z) + 0.08 * ease(1.45, 1.75, z) * back + 0.075 * ease(1.7, 1.85, z)
    return long * (0.75 if z < 1.35 and back < 0.5 else 1)


def limb(v, n):
    back = ease(-0.3, 0.6, n.y)
    if v.y < -0.02 and v.z > 0.8:  # arm: a fringe behind it, down to the wrist
        return 0.06 + 0.07 * back + 0.06 * ease(1.4, 1.6, v.z)
    return 0


def shank(v, n):
    back = ease(-0.3, 0.6, n.y)
    return 0 if v.z < 0.16 else 0.055 + 0.065 * back + 0.05 * ease(0.6, 0.9, v.z)


def pieces(b, fine, far=False):
    k = 0.2 if far else 1
    head = {"head": SPINE["head"], "neck_up": SPINE["neck_up"]}
    def part(flesh, dent, tris, bones, colour, hair=None, count=0, flow=None, **more):
        verts, faces = flesh.skin(int(tris * k), dent)
        w = weigh(verts, faces, bones) if isinstance(bones, dict) else [{bones: 1.0}] * len(verts)
        b.add(verts, faces, w, colour, head_uv if isinstance(bones, str) else skin_uv)
        if hair:
            if far:
                more |= {"rows": 2}
            grow(b, verts, faces, w, colour, int(count * (0.3 if far else 1)), (lambda v, n: hair(v, n) * 1.5) if far else hair, flow, **more)
    of = lambda *names: {n: BONES[n] for n in BONES if n.rstrip("lr").rstrip("_") in names or n in names}
    part(trunk(fine), ribs, 1700, SPINE | of("tail", "tail_tip"), coat, mane, 640, lambda v: (0, 0.5, -1) if v.y < 0.2 or v.z > 1.12 else (0, 0.5, -1), seed=3)
    part(arms(fine), None, 950, of("chest", "fore_a", "fore_b", "fore_c"), coat, limb, 310, lambda v: (0, 0.6, -1), seed=5)
    part(legs(fine), None, 1050, of("root", "hind_a", "hind_b", "hind_c", "hind_d"), coat, shank, 285, lambda v: (0, 0.7, -1), seed=7)
    f, dent = skull(fine * 0.62)
    part(f, dent, 1300, "head", face, lambda v, n: 0.03 * ease(-0.86, -0.8, v.y) + 0.085 * ease(-0.79, -0.7, v.y) * ease(2.09, 2.04, v.z), 170, lambda v: (v.x * 6, 1, -0.55), seed=9)
    f, dent = jawbone(fine * 0.62)
    part(f, dent, 380, "jaw", chin, lambda v, n: 0.06 * ease(-0.86, -0.8, v.y) if n.z < 0.2 else 0, 14, lambda v: (0, 0.7, -1), seed=11)


def hands(b, sides=5):
    for s, k in (("_l", 1), ("_r", -1)):
        for i in range(4):  # fingers that hang half curled
            at = Vector((k * (0.215 + i * 0.03), -0.425 + 0.012 * abs(i - 1.5), 0.77))
            long = (0.1, 0.118, 0.115, 0.092)[i]
            path = [at, at + Vector((k * (i - 1.5) * 0.007, -0.03, -long * 0.5)), at + Vector((k * (i - 1.5) * 0.01, -0.025, -long))]
            t = tube(path, [0.0165, 0.015, 0.012], sides, up=(0.1, 1, 0))
            b.add(t.verts, t.faces, "fore_d" + s, HIDE, PLAIN)
            v, f = spike(path[-1] + Vector((0, 0, 0.008)), (0, -0.25, -1), 0.062, 0.0095, (0, 0.75, 0.1), sides)
            b.add(v, f, "fore_d" + s, CLAW, PLAIN)
        at = Vector((k * 0.222, -0.38, 0.85))  # thumb
        t = tube([at, at + Vector((-k * 0.018, -0.045, -0.035)), at + Vector((-k * 0.012, -0.065, -0.075))], [0.015, 0.0135, 0.011], sides, up=(0.1, 1, 0))
        b.add(t.verts, t.faces, "fore_c" + s, HIDE, PLAIN)
        v, f = spike(at + Vector((-k * 0.012, -0.064, -0.07)), (0, -0.4, -1), 0.045, 0.008, (0, 0.6, 0), sides)
        b.add(v, f, "fore_c" + s, CLAW, PLAIN)
        for i in range(4):  # toes
            at = Vector((k * (0.105 + i * 0.03), -0.055 - 0.012 * (1.5 - abs(i - 1.5)), 0.03))
            t = tube([at, at + Vector((0, -0.035, 0.008)), at + Vector((0, -0.075, -0.008))], [0.02, 0.0205, 0.015], sides)
            b.add(t.verts, t.faces, "hind_d" + s, SOOT, PLAIN)
            v, f = spike(at + Vector((0, -0.07, -0.004)), (0, -1, 0.1), 0.052, 0.009, (0, 0, -0.8), sides)
            b.add(v, f, "hind_d" + s, CLAW, PLAIN)


def teeth(b):
    for k in (1, -1):
        for y, x, long, r in ((-0.985, 0.016, 0.034, 0.0065), (-1.005, 0.006, 0.012, 0.004), (-0.94, 0.021, 0.013, 0.005), (-0.915, 0.023, 0.014, 0.0055), (-0.885, 0.026, 0.017, 0.007), (-0.855, 0.029, 0.013, 0.006)):
            b.add(*spike((k * x, y, lip(y) + 0.006), (k * 0.05, 0.05, -1), long, r, (0, 0.3, 0), 4, 2), "head", TOOTH, PLAIN)
        for y, x, long, r in ((-0.97, 0.013, 0.028, 0.006), (-0.985, 0.005, 0.01, 0.0035), (-0.925, 0.018, 0.012, 0.005), (-0.895, 0.022, 0.013, 0.0055), (-0.865, 0.026, 0.013, 0.006)):
            b.add(*spike((k * x, y, lip(y) - 0.01), (0, 0, 1), long, r, (0, 0.3, 0), 4, 2), "jaw", TOOTH, PLAIN)


def make(group):
    armature = rig(group, "werewolf_rig", BONES)
    b = Body()
    pieces(b, 0.0085)
    for k, s in ((1, "_l"), (-1, "_r")):
        v, f, c = ear(k)
        n = len(b.colours)
        b.add(v, f, "ear" + s, HIDE, PLAIN)
        b.colours[n:] = c
    hands(b)
    teeth(b)
    build(group, "werewolf", b, armature, 15000, shade=0.8, reach=0.22)
    b = Body()
    pieces(b, 0.013, far=True)
    for k, s in ((1, "_l"), (-1, "_r")):
        base, tip = Vector((k * 0.055, -0.69, 2.06)), Vector((k * 0.125, -0.64, 2.23 if k > 0 else 2.19))
        b.add([base + Vector((-0.045, 0, 0)), base + Vector((0.045, 0, 0)), base + Vector((0, 0.04, 0)), tip], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], "ear" + s, SOOT, PLAIN)
    hands(b, 3)
    build(group, "werewolf_far", b, armature, 4500, shade=0.8, reach=0.22)
    eyes = Body()
    for k in (1, -1):
        eyes.add(*eye((k * 0.047, -0.818, 2.013), 0.0108, (k * 0.62, -0.75, 0.05), 8, 5), "head", linear("#96621f"), PLAIN)
    build(group, "werewolf_eyes", eyes, shade=0)
