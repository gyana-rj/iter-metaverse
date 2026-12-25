"""Small bat, 0.3 m across: a furry body and thin wings with fingers. The game folds the wings by how far out a point is."""
import math

from flesh import Body, Flesh, Vector, build, linear

FUR, SKIN = linear("#2b211b"), linear("#1c1513")


def make(group):
    f = Flesh(0.0035)
    f.add([(-0.03, 0.0), (0.0, 0.0), (0.035, -0.002)], [0.012, 0.0165, 0.009], melt=0.01)
    f.add([(0.008, -0.036, 0.008), (0.0115, -0.034, 0.024)], [0.0055, 0.002], melt=0.004, both=True)
    b = Body()
    b.add(*f.skin(110), "root", FUR, (0.999, 0.001))
    for k in (1, -1):
        # Leading edge, then the scalloped back edge between the finger tips.
        front = [(0.008, -0.02), (0.05, -0.042), (0.095, -0.03), (0.15, 0.012)]
        back = [(0.008, 0.032), (0.045, 0.026), (0.075, 0.046), (0.105, 0.03), (0.128, 0.044)]
        pts = [Vector((k * x, y, 0.0)) for x, y in front + back]
        b.add(pts, [(0, 4, 5), (0, 5, 1), (1, 5, 6), (1, 6, 7), (1, 7, 2), (2, 7, 8), (2, 8, 3)], "root", SKIN, (0.999, 0.001))
    build(group, "bat", b, shade=0, limit=200)
