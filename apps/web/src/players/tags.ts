export interface Box { x: number; y: number; w: number; h: number }
const ROWS = 3, GAP = 1.06;

/** How far to raise each name tag, in its own units, so none covers another; null hides it. Boxes come nearest first, `x` in the middle and `y` at the foot, up positive. */
export function stack(tags: readonly Box[]): (number | null)[] {
  const placed: Box[] = [];
  return tags.map((t) => {
    for (let y = t.y, turn = 0; turn <= tags.length; turn++) {
      const hit = placed.find((p) => Math.abs(p.x - t.x) < ((p.w + t.w) / 2) * GAP && y < p.y + p.h * GAP && p.y < y + t.h * GAP);
      if (!hit) { placed.push({ ...t, y }); return y - t.y; }
      y = hit.y + hit.h * GAP;
      // Any higher and nobody could tell whose it is.
      if (y - t.y > t.h * ROWS) return null;
    }
    return null;
  });
}
