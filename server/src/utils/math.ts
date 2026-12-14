import { Point } from "../types/game.types";

/**
 * Calculate Euclidean distance between two points
 */
export function distanceSquared(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

/**
 * Squared distance to the closest point on a line segment
 */
export function distanceToSegmentSquared(p: Point, v: Point, w: Point): number {
  const l2 = distanceSquared(v, w);
  if (l2 === 0) return distanceSquared(p, v);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return distanceSquared(p, {
    x: v.x + t * (w.x - v.x),
    y: v.y + t * (w.y - v.y),
  });
}
