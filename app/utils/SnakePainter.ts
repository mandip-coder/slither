import { paintRibbon } from "./Ribbon";
import type { Point } from "../../server/src/types/game.types";
import type { Appearance } from "../../server/src/config/cosmetics";
import { GAME_CONFIG as G } from "../../server/src/config/game.config";

type C = CanvasRenderingContext2D;
type Options = {
  time: number;
  boost: number;
  detail: boolean;
  shield?: boolean;
  gaze?: number;
  scale?: number;
  meshSpacing?: number;
};
const tau = 2 * Math.PI;
function dot(c: C, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
function polygon(c: C, color: string, ...vertices: number[]) {
  c.beginPath();
  c.moveTo(vertices[0], vertices[1]);
  for (let i = 2; i < vertices.length; i += 2)
    c.lineTo(vertices[i], vertices[i + 1]);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}
function head(c: C, a: Appearance, time: number, gaze: number) {
  const r = G.HEAD_RADIUS;
  dot(c, 0, 0, r + 0.9, "#0a112b");
  if (a.head === "Viper") {
    polygon(c, a.secondary, -8, -11, 4, -8, 9, 0, 4, 8, -8, 11, -6, 0);
  } else if (a.head === "Dragon") {
    for (const d of [-1, 1])
      polygon(c, a.accent, -2, 5 * d, -13, 12 * d, -8, 3 * d);
  }
  dot(c, 0, 0, r, a.secondary);
  dot(c, 1, -0.7, r - 0.9, a.primary);
  if (a.head === "Visor") {
    c.fillStyle = "#141b38";
    c.beginPath();
    c.roundRect(-1, -9, 10, 18, 4);
    c.fill();
  } else if (a.head === "Dragon" || a.head === "Viper") {
    polygon(c, a.accent, -9, 0, -5, -3, 1, 0, -5, 3);
  } else dot(c, -4, -5, 2.1, "#ffffff88");
  if (a.accessory === "Crown") {
    polygon(
      c,
      "#ffb824",
      -6,
      -6,
      -12,
      -8,
      -10,
      -3,
      -14,
      0,
      -10,
      3,
      -12,
      8,
      -6,
      6,
    );
    polygon(
      c,
      "#fff275",
      -8,
      -6,
      -12,
      -8,
      -10,
      -3,
      -14,
      0,
      -10,
      3,
      -12,
      8,
      -8,
      6,
    );
    dot(c, -9, 0, 1.5, a.accent);
  } else if (a.accessory === "Fins") {
    for (const d of [-1, 1])
      polygon(c, a.accent, -2, d * 6, -7, d * 12, -14, d * 13, -8, d * 7);
  }
  const blink = time > 0 && time % 3970 < 85;
  for (const d of [-1, 1]) {
    c.save();
    c.translate(3, d * 4.45);
    if (blink) c.scale(1, 0.14);
    dot(c, 0, 0, 4.35, "#10132f");
    dot(c, 0, 0, 3.95, "white");
    const focus = Math.max(-1.1, Math.min(1.1, gaze * 2));
    dot(c, 0.65, focus, 3.15, a.iris);
    if (a.eyes === "Star") {
      polygon(
        c,
        "#151632",
        -2,
        0,
        0.1,
        -0.85,
        1,
        -3,
        1.85,
        -0.85,
        3.9,
        0,
        1.85,
        0.85,
        1,
        3,
        0.1,
        0.85,
      );
    } else {
      c.fillStyle = "#0b0d26";
      c.beginPath();
      c.ellipse(1, focus, a.eyes === "Slit" ? 1.05 : 2.2, 2.55, 0, 0, tau);
      c.fill();
    }
    dot(c, 2.1, focus - 1.1, 0.95, "white");
    if (a.eyes === "Fierce")
      polygon(c, "#121832", -4, -4 * d, 3, -1 * d, 5, -3 * d, -2, -5 * d);
    c.restore();
  }
}

export function paintSnake(
  c: C,
  points: Point[],
  count: number,
  look: Appearance,
  direction: number,
  options: Options,
) {
  if (count < 2) return;
  const { time, detail, boost } = options;
  const scale = options.scale ?? 1;
  const radius = G.SEGMENT_RADIUS * scale,
    w = radius * 2;
  const tip = points[count - 1],
    first = points[0];
  c.save();
  c.lineJoin = "round";
  c.lineCap = "round";
  let base: string | CanvasGradient = look.primary;
  if (look.pattern === "Gradient" || look.pattern === "Spectrum") {
    // Use the body extent to avoid a pinched or flipping gradient on a coil.
    let radiusSquared = 1;
    for (let i = 1; i < count; i++) {
      const p = points[i];
      radiusSquared = Math.max(
        radiusSquared,
        (p.x - first.x) ** 2 + (p.y - first.y) ** 2,
      );
    }
    const grad = c.createRadialGradient(
      first.x,
      first.y,
      0,
      first.x,
      first.y,
      Math.sqrt(radiusSquared),
    );
    const tones =
      look.pattern === "Spectrum"
        ? [
            look.primary,
            "#ff9c36",
            "#ffeb59",
            "#66f891",
            "#47ceff",
            "#8160fd",
            look.secondary,
          ]
        : [look.primary, look.secondary];
    tones.forEach((tone, i) => grad.addColorStop(i / (tones.length - 1), tone));
    base = grad;
  }
  if (options.meshSpacing)
    paintRibbon(c, points, count, look, time, options.meshSpacing, base, scale);
  else {
    // Smooth only inside the sample hull. Do not overshoot corners.
    const path = new Path2D();
    path.moveTo(first.x, first.y);
    for (let i = 1; i < count - 1; i++) {
      const a = points[i],
        b = points[i + 1];
      path.quadraticCurveTo(a.x, a.y, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
    }
    path.lineTo(tip.x, tip.y);
    const stroke = (
      color: string | CanvasGradient,
      width: number,
      dash: number[] = [],
      phase = 0,
    ) => {
      c.setLineDash(dash);
      c.lineDashOffset = phase;
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke(path);
    };
    if (detail) {
      // Soft dark drop shadow floats the snake over the dark hex tiles.
      c.save();
      c.translate(0, 4.5 * scale);
      stroke("#00000066", w + 4 * scale);
      c.restore();
    }
    if (detail && (look.glow || boost)) {
      c.globalAlpha = look.glow * 0.065 + boost * 0.24;
      stroke(look.light, w + (9 + boost * 10) * scale);
      c.globalAlpha = 1;
    }
    stroke("#080c12", w + 2.4);
    // Subtle rim keeps dark palettes readable against the dark hex background.
    stroke("#d2e4ff44", w + 0.5);
    stroke(base, w - 0.8);
    c.lineCap = "butt";
    switch (look.pattern) {
      case "Bands":
        stroke(look.secondary, w - 0.8, [12, 18]);
        stroke(look.accent, w - 0.8, [2, 28], -12);
        break;
      case "Circuit":
        stroke(look.secondary, w - 0.8, [20, 13]);
        stroke(look.accent, 2.4, [24, 9]);
        c.lineCap = "round";
        stroke(look.accent, 5, [0.1, 32.9], -23);
        break;
      case "Scales":
        c.lineCap = "round";
        stroke(look.secondary, 12, [0.2, 10]);
        stroke(look.primary, 9, [0.2, 10], -2);
        stroke(look.accent, 3, [0.2, 10], -4);
        break;
      case "Spots":
        c.lineCap = "round";
        stroke(look.secondary, 10, [0.1, 18]);
        stroke(look.accent, 5, [0.1, 18], -1);
        break;
      case "Racer":
        stroke(look.secondary, 8);
        stroke(look.accent, 3, [14, 6]);
        break;
    }
    c.lineCap = "round";
    if (detail) {
      c.save();
      c.translate(0, 1.7);
      stroke("#06092638", w - 4.5);
      c.restore();
      c.save();
      c.translate(0, -2.1);
      stroke("#ffffff2a", w - 6);
      if (look.material === "Chrome") stroke("#ffffffbb", 2.4, [14, 7, 3, 7]);
      else stroke("#ffffff55", 1.5, [8, 9]);
      c.restore();
    }
    if (look.material === "Neon") stroke(look.accent, 2.2);
    if (look.material === "Pulse") {
      stroke(look.accent, 4, [6, 25], time * 0.036);
      if (detail) stroke("#ffffffaa", 1.5, [4, 27], time * 0.036 - 1);
    }
    if (detail && boost > 0.04) {
      c.globalAlpha = boost * 0.75;
      stroke("#f6ffff", 2, [15, 32], time * 0.095);
      c.globalAlpha = 1;
    }
    c.setLineDash([]);
  }
  const prev = points[Math.max(0, count - 3)];
  c.save();
  c.translate(tip.x, tip.y);
  c.rotate(Math.atan2(tip.y - prev.y, tip.x - prev.x));
  if (look.tail === "Sting") {
    polygon(c, look.secondary, -7, -7, 2, -6, 11, 0, 2, 6, -7, 7);
    polygon(c, look.accent, -3, -3, 11, 0, -3, 3);
  } else if (look.tail === "Comet") {
    dot(c, 0, 0, 7, look.secondary);
    dot(c, 1, 0, 4.8, look.accent);
    dot(c, 2, -1, 2, "#fff");
  } else if (look.tail === "Fork") {
    polygon(c, look.accent, -4, -6, 10, -8, 4, 0, 10, 8, -4, 6);
  } else {
    dot(c, 0, 0, 6.9, look.secondary);
    dot(c, 0, -2, 2.5, "#ffffff55");
  }
  c.restore();
  c.translate(first.x, first.y);
  if (options.shield) {
    c.strokeStyle = "#acf4ffbd";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 0, 15 * scale, 0, tau);
    c.stroke();
  }
  c.rotate(direction);
  c.scale(scale, scale);
  head(c, look, time, options.gaze ?? 0);
  c.restore();
}
