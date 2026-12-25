"""Two weathered rocks with moss on top."""
import bmesh
from kit import Model, cell, linear, show
from mathutils import Vector, noise


def rock(near, seed, squash):
    m = Model(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3 if near else 1, radius=1)
    shift = Vector((seed * 3.7, seed * 1.9, seed))
    for v in bm.verts:
        d = v.co.normalized()
        # A few flat faces first, as if split, then rough weathering.
        r = 1.0
        for k in range(7):
            cut = Vector((noise.noise(shift + Vector((k * 5.1, 1, 2))), noise.noise(shift + Vector((3, k * 4.3, 1))), noise.noise(shift + Vector((2, 7, k * 6.7))))).normalized()
            r = min(r, 0.72 / max(0.01, d.dot(cut)) if d.dot(cut) > 0.72 else 1.0)
        r *= 1 + 0.16 * noise.noise(d * 1.6 + shift) + 0.06 * noise.noise(d * 5 + shift)
        v.co = Vector((d.x * r * squash[0], d.y * r * squash[1], d.z * r * squash[2] + squash[2] * 0.42))
    bm.normal_update()
    verts = [v.co.copy() for v in bm.verts]
    normals = [v.normal.copy() for v in bm.verts]
    shade = [linear("#c9c4ba") * (0.42 + 0.58 * max(0, min(1, v.z / squash[2]))) for v in verts]
    span = max(squash) * 2.4
    uv = [cell("stone", 0.5 + (v.x + 0.45 * v.z) / span, 0.5 + (v.y + 0.45 * v.z) / span) for v in verts]
    m.add(verts, [tuple(v.index for v in f.verts) for f in bm.faces], normals, shade, uv)
    bm.free()
    return m


PARTS = {"rock_a": lambda near: rock(near, 3, (1.0, 0.78, 0.62)), "rock_b": lambda near: rock(near, 11, (0.82, 0.95, 0.8))}
if __name__ == "__main__":
    show(PARTS)
