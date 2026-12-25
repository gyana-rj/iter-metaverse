"""A bench: half a trunk, flat side up and worn smooth, resting in two short logs. 2.1 m long, for three."""
import math

from shapes import Model, Vector, cell, cut_log, linear, kit
from mathutils import noise

TOP, R, LONG = 0.45, 0.23, 1.05


def bench(near=True):
    m = Model(21)
    steps, round_side = 9, 9
    xs = [-LONG + 2 * LONG * i / (steps - 1) for i in range(steps)]
    bark = linear("#c4ad92")
    verts, normals, uvs, colours, faces = [], [], [], [], []
    for i, x in enumerate(xs):
        for k in range(round_side + 1):
            a = math.pi + math.pi * k / round_side
            r = R * (1 + 0.06 * noise.noise(Vector((x * 2, math.cos(a) * 2, math.sin(a) * 2))))
            verts.append((x, math.cos(a) * r, TOP + math.sin(a) * r * 0.95))
            normals.append((0, math.cos(a), math.sin(a)))
            uvs.append((2 + k / round_side, x * 0.9))
            colours.append(bark * (0.65 + 0.35 * abs(math.cos(a))))
            if i and k:
                q = round_side + 1
                faces += [((i - 1) * q + k - 1, (i - 1) * q + k, i * q + k), ((i - 1) * q + k - 1, i * q + k, i * q + k - 1)]
    m.add(verts, faces, normals, colours, uvs)
    # The seat: planed wood, a little dished and lighter where people sit.
    across, verts, normals, uvs, colours, faces = 6, [], [], [], [], []
    for i, x in enumerate(xs):
        for k in range(across + 1):
            y = -R + 2 * R * k / across
            sat = max(0, math.cos(x * math.pi * 2 / 0.68)) * (1 - (y / R) ** 2)
            verts.append((x, y * (1 + 0.05 * noise.noise(Vector((x * 2, 0, y)))), TOP - 0.012 * sat + (0.004 if abs(y) < R * 0.9 else -0.006)))
            normals.append((0, y * 1.2, 1))
            uvs.append(cell("planks", 0.02 + 0.22 * k / across, (x / LONG + 1) / 2))
            colours.append(linear("#e3c79c") * 1.7 * (0.85 + 0.3 * sat) * (0.7 if k in (0, across) else 1))
            if i and k:
                q = across + 1
                faces += [((i - 1) * q + k - 1, i * q + k - 1, i * q + k), ((i - 1) * q + k - 1, i * q + k, (i - 1) * q + k)]
    m.add(verts, faces, normals, colours, uvs)
    for x, way in ((-LONG, -1), (LONG, 1)):
        rim = [Vector((x, math.cos(math.pi + math.pi * k / 10) * R * 0.99, TOP + math.sin(math.pi + math.pi * k / 10) * R * 0.94)) for k in range(11)]
        m.add([(x + way * 0.003, 0, TOP - 0.07), *rim], [(0, k + 1, k + 2) for k in range(10)] + [(0, 11, 1)], [(way, 0, 0)] * 12, [linear("#b98f58")] + [linear("#8a6a42")] * 11)
    for x in (-0.68, 0.68):
        cut_log(m, (x, -0.3, 0.1), (x + 0.02, 0.3, 0.1), 0.125, int(x * 10) + 40, 9)
    return m


PARTS = {"bench": bench}
if __name__ == "__main__":
    kit.show(PARTS, "CAMP")
