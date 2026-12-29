import type { Track, Display } from "./InterpolationManager";
import type { Point } from "../../server/src/types/game.types";
import { stride } from "../../server/src/utils/motion";

// Reused for successive snakes. Points run head to tail in world units.
export class BodyPath {
  points: Point[] = [];
  count = 0;
  spacing = 5;
  length = 0;
  private push(x: number, y: number) {
    const p =
      this.points[this.count] ?? (this.points[this.count] = { x: 0, y: 0 });
    p.x = x;
    p.y = y;
    this.count++;
  }
  build(track: Track, pose: Display, spacing = 5) {
    this.count = 0;
    this.spacing = spacing;
    const limit = Math.max(0, (pose.size - 1) * stride);
    const { trail, history } = track;
    const extension = pose.extension;
    let i = trail.length - 1 - Math.ceil(pose.skip);
    let j = (extension?.length ?? 0) - 2;
    let x = pose.head.x,
      y = pose.head.y,
      travel = 0,
      next = spacing;
    this.push(x, y);
    // Consume the predicted arc first, then the contiguous authoritative trail.
    while ((j >= 0 || i >= -history.length) && travel < limit) {
      const p =
        j >= 0
          ? extension![j--]
          : i >= 0
            ? trail[i--]
            : history[history.length + i--];
      const dx = p.x - x,
        dy = p.y - y,
        d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.00001) continue;
      const end = Math.min(limit, travel + d);
      while (next <= end) {
        const t = (next - travel) / d;
        this.push(x + dx * t, y + dy * t);
        next += spacing;
      }
      const t = (end - travel) / d;
      x += dx * t;
      y += dy * t;
      travel = end;
    }
    if (travel - (next - spacing) > 0.0001) this.push(x, y);
    this.length = travel;
    return this;
  }
  get tail() {
    return this.points[this.count - 1];
  }
  spacingError() {
    let sum = 0;
    for (let i = 1; i < this.count - 1; i++) {
      const a = this.points[i - 1],
        b = this.points[i];
      sum += (Math.hypot(a.x - b.x, a.y - b.y) - this.spacing) ** 2;
    }
    return Math.sqrt(sum / Math.max(1, this.count - 2));
  }
}
