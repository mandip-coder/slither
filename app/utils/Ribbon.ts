import type { Appearance } from "../../server/src/config/cosmetics";
import { GAME_CONFIG as G } from "../../server/src/config/game.config";
import type { Point } from "../../server/src/types/game.types";

// If a coil retraces itself, skip only the trailing portion already covered by
// the first arc. Test the centerline against actual line segments, not bounds.
// Leave the true tip, hit testing and debug samples untouched.
export function visibleArc(points: Point[], count: number) {
  if (count < 240) return count;
  const prefix = Math.min(192, Math.floor(count / 3));
  let segment = prefix - 1;
  for (let i = count - 1; i > prefix; i--) {
    const p = points[i];
    let found = false;
    for (let attempts = 0; attempts < prefix; attempts++) {
      const a = points[segment],
        b = points[segment + 1];
      const dx = b.x - a.x,
        dy = b.y - a.y,
        px = p.x - a.x,
        py = p.y - a.y;
      if (Math.abs(px) < 10 && Math.abs(py) < 10) {
        const t = Math.min(
          1,
          Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)),
        );
        if ((px - t * dx) ** 2 + (py - t * dy) ** 2 < 1.44) {
          found = true;
          break;
        }
      }
      if (--segment < 0) segment = prefix - 1;
    }
    if (!found) return Math.min(count, i + 2);
  }
  return prefix + 1;
}

// Batched ribbon fills avoid repeatedly tessellating thick dashed curves in crowded scenes.
// Scratch normals are shared across synchronous paints, bounded by the longest visible body.
let nx = new Float32Array(0),
  ny = new Float32Array(0);
export function paintRibbon(
  c: CanvasRenderingContext2D,
  points: Point[],
  count: number,
  look: Appearance,
  time: number,
  spacing: number,
  base: string | CanvasGradient,
  scale = 1,
) {
  count = visibleArc(points, count);
  if (nx.length < count) {
    nx = new Float32Array(count + 128);
    ny = new Float32Array(count + 128);
  }
  for (let i = 0; i < count; i++) {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(i + 1, count - 1)];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      k = 1 / (Math.sqrt(dx * dx + dy * dy) || 1);
    nx[i] = -dy * k;
    ny[i] = dx * k;
  }
  const r = G.SEGMENT_RADIUS * scale;
  const strip = (
    color: string | CanvasGradient,
    width: number,
    period = 0,
    length = 0,
    offset = 0,
    shift = 0,
  ) => {
    c.fillStyle = color;
    c.beginPath();
    for (let from = offset; from < count - 1; from += period || count) {
      const end = Math.min(count - 1, from + (length || count));
      const start = Math.max(0, from);
      if (end <= start) continue;
      for (let i = start; i <= end; i++) {
        const x = points[i].x + width * nx[i],
          y = points[i].y + width * ny[i] + shift;
        if (i === start) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      for (let i = end; i >= start; i--)
        c.lineTo(
          points[i].x - width * nx[i],
          points[i].y - width * ny[i] + shift,
        );
      c.closePath();
    }
    c.fill();
  };
  strip("#00000055", r + 2.2 * scale, 0, 0, 0, 4.5 * scale);
  strip("#080c12", r + 1.4);
  strip("#d2e4ff44", r + 0.35);
  strip(base, r - 0.65);
  const cycle = Math.round(30 / spacing);
  switch (look.pattern) {
    case "Bands":
      strip(look.secondary, r - 0.65, cycle, Math.floor(cycle * 0.48));
      break;
    case "Scales":
      strip(look.secondary, 5.5, 2, 1);
      strip(look.accent, 1.7, 2, 1);
      break;
    case "Spots":
      strip(look.secondary, 4, Math.round(20 / spacing), 1);
      break;
    case "Racer":
      strip(look.secondary, 4);
      strip(look.accent, 1.6, cycle, cycle - 1);
      break;
    case "Circuit":
      strip(look.secondary, r - 0.65, cycle, cycle - 2);
      strip(look.accent, 1.5, cycle, cycle - 1);
      break;
  }
  if (look.material === "Neon") strip(look.accent, 1.3);
  if (look.material === "Pulse")
    strip(
      look.accent,
      2,
      cycle,
      1,
      ((-Math.floor((time * 0.036) / spacing) % cycle) + cycle) % cycle,
    );
  strip(
    look.material === "Chrome" ? "#ffffff94" : "#ffffff30",
    1.45,
    0,
    0,
    0,
    -3.6,
  );
}
