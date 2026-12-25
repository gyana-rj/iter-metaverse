"""Three small dome tents in different colours. One is open, with a sleeping bag inside."""
import math

from shapes import DARK, ROPE, STEEL, Vector, Model, bar, linear, kit, loft, put, rounded
from smooth import ease

HALF, WIDE, HIGH = 1.3, 1.06, 1.24
POLES = (-0.62, 0.0, 0.62)
DOOR, TALL = 0.4, 0.92
HEM = (0.0, 0.13, 0.17)  # heights of the lowest rows, so the darker hem has a straight edge
N = 22


def outline(y):
    """Half width and height of the tent at y. The front (-y) stands steeper than the back."""
    t = min(1.0, abs(y) / HALF)
    lift = (1 - t ** (4.6 if y < 0 else 3)) ** 0.6
    # Cloth sinks a little between the poles.
    sag = 1 - 0.03 * min(1, min(abs(y - p) for p in POLES) / 0.3)
    return WIDE * (0.5 + 0.5 * lift) * sag, HIGH * lift * sag


def across(w, h):
    """An arch of N points from the right foot over the top to the left foot, with rows at the hem's heights."""
    right = [Vector((w * (1 - (z / h) ** (2 / 0.9)) ** 0.43, 0, z)) for z in HEM]
    first = math.asin(min(1, (HEM[-1] / h) ** (1 / 0.9)))
    n = N // 2 - len(HEM)
    for k in range(1, n + 1):
        a = first + (math.pi / 2 - first) * k / n
        right.append(Vector((w * abs(math.cos(a)) ** 0.86, 0, h * math.sin(a) ** 0.9)))
    return right + [Vector((-p.x, 0, p.z)) for p in reversed(right[:-1])]


def face(x, z, way):
    """The cloth of the front (way -1) or the back (way 1) at x, z."""
    near, far = 0.3, HALF
    for _ in range(20):
        mid = (near + far) / 2
        w, h = outline(way * mid)
        inside = h > z and abs(x / w) ** (2 / 0.86) + (z / h) ** (2 / 0.9) < 1
        near, far = (mid, far) if inside else (near, mid)
    return Vector((x, way * near, z))


def sheet(m, rows, colour, out):
    """Cloth over rows of points, all of one length."""
    q, verts, normals, faces = len(rows[0]), [p for r in rows for p in r], [], []
    for i, row in enumerate(rows):
        for k in range(q):
            n = (row[min(q - 1, k + 1)] - row[max(0, k - 1)]).cross(rows[min(len(rows) - 1, i + 1)][k] - rows[max(0, i - 1)][k])
            normals.append(n if n.length > 1e-8 and n.dot(out(row[k])) > 0 else -n if n.length > 1e-8 else out(row[k]))
            if i and k:
                a, b = (i - 1) * q + k, i * q + k
                faces += [(a - 1, a, b), (a - 1, b, b - 1)]
    m.add(verts, faces, normals, [colour(p) for p in verts])


def tent(colour, trim, opened=False):
    def make(near=True):
        m, main, edge = Model(31), linear(colour), linear(trim)
        cloth = lambda p: (edge * 0.8 if p.z < 0.15 else main) * (0.74 + 0.26 * ease(0, 0.8, p.z))
        out = lambda p: Vector((p.x, p.y * 0.5, p.z + 0.1))
        ys = (-0.95, -0.78, -0.62, -0.31, 0.0, 0.31, 0.62, 0.78)
        ring = lambda y: [Vector((p.x, y, p.z)) for p in across(*outline(y))]
        sheet(m, [ring(y) for y in ys], cloth, out)
        door = [face(p.x, p.z, -1) for p in across(DOOR, TALL)]
        for way, start, end in ((-1, ring(ys[0]), door), (1, ring(ys[-1]), [face(p.x, p.z, 1) for p in across(0.3, 0.4)])):
            rows = [start] + [[face(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, way) for a, b in zip(start, end)] for t in (0.3, 0.6, 0.85)] + [end]
            sheet(m, rows, cloth, out)
            if way > 0 or not opened:
                middle = [face(p.x * 0.45, p.z * 0.75, way) for p in end]
                foot = [Vector((p.x * 0.05, face(0, 0.2, way).y, p.z * 0.35)) for p in end]
                sheet(m, [end, middle, foot], cloth if way > 0 else lambda p: edge * (0.6 + 0.35 * ease(0, 0.8, p.z)), out)
        zip_line = lambda pts: [p + Vector((0, -0.012, 0)) for p in pts]
        bar(m, zip_line(door), 0.012, DARK, 4, up=(0, -1, 0.3))
        if not opened:
            bar(m, zip_line([face(0, z, -1) for z in (0.02, 0.3, 0.6, 0.9)]), 0.009, DARK, 4, up=(1, 0, 0))
        else:
            # The rolled door, tied up at one side.
            roll = [face(-DOOR - 0.05, z, -1) + Vector((0, -0.04, 0)) for z in (0.1, 0.16, 0.4, 0.66, 0.74)]
            bar(m, roll, [0.02, 0.045, 0.052, 0.045, 0.02], main * 0.75, 8, up=(1, 0, 0), sharp=80)
            for p in (roll[1], roll[3]):
                bar(m, [p + Vector((0, 0, -0.012)), p + Vector((0, 0, 0.012))], 0.054, edge, 8, up=(1, 0, 0))
            m.add([(x, y, 0.02) for x, y in ((-0.7, -1.12), (0.7, -1.12), (0.98, -0.6), (0.98, 0.7), (0.6, 1.1), (-0.6, 1.1), (-0.98, 0.7), (-0.98, -0.6))], [(0, k, k + 1) for k in range(1, 7)], [(0, 0, 1)] * 8, linear("#4a5157"))
            bag(m)
        for y in POLES:  # poles show as a raised seam
            bar(m, [p * 1.008 + Vector((0, y, 0)) for p in across(*outline(y))[1:-1]], 0.012, edge, 4, up=(0, 1, 0))
        for x, y in ((-1, -1), (1, -1), (-1, 1), (1, 1)):  # guy lines and pegs
            top, peg = ring(0.62 * y)[7 if x > 0 else -8], Vector((x * 1.42, y * 1.32, 0.03))
            bar(m, [top, peg], 0.005, ROPE, 3)
            bar(m, [peg + Vector((x * 0.03, y * 0.03, 0.05)), peg - Vector((x * 0.03, y * 0.03, 0.09))], 0.009, STEEL, 4)
        return m
    return make


def bag(m):
    """A quilted sleeping bag with its top turned back, and a small pillow."""
    blue, lining, rings, colours = linear("#8c3b2e"), linear("#d8b98a"), [], []
    n = 15
    for i in range(n):
        y = -0.72 + 1.45 * i / (n - 1)
        puff = 1 + 0.13 * (i % 2)
        w, h = 0.33 * (0.78 + 0.22 * ease(-0.72, -0.1, y)) * (0.75 if i in (0, n - 1) else 1), 0.085 * puff * (0.5 if i in (0, n - 1) else 1)
        rings.append([Vector((0.18 + math.cos(math.tau * k / 12) * w, y, 0.09 + math.sin(math.tau * k / 12) * h)) for k in range(12)])
        colours += [blue * (0.7 if i % 2 == 0 else 1.0)] * 12
    part = loft(rings)
    put(m, part, lambda p: (lining if p.y > 0.42 and p.z > 0.1 else blue) * (0.75 + 0.3 * abs(math.sin((p.y + 0.72) / 1.45 * 14 * math.pi / 2))), 80)
    put(m, rounded((-0.02, 0.38), (0.5, 0.78), (0.14, 0.26), 0.055), linear("#d9d2c2"), 80)


PARTS = {"tent_open": tent("#d07a2c", "#5b4a3a", True), "tent_blue": tent("#2f6f8f", "#d9d3c4"), "tent_green": tent("#5d7f3a", "#c8b98f")}
if __name__ == "__main__":
    kit.show(PARTS, "CAMP")
