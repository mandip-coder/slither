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
const SPRITE_SIZE = 72;
const SPRITE_HALF = SPRITE_SIZE / 2;
const SPRITE_RAD = 24;
const SPRITE_SCALE = SPRITE_HALF / SPRITE_RAD;

const discCache = new Map<string, HTMLCanvasElement>();
const outlineCache = { sprite: null as HTMLCanvasElement | null };
const haloCache = new Map<string, HTMLCanvasElement>();
let shadowSprite: HTMLCanvasElement | null = null;
const paletteCache = new Map<string, string[]>();

// Reusable zero-allocation geometry buffers for Catmull-Rom smoothing & sampling.
let crX = new Float64Array(1024);
let crY = new Float64Array(1024);
let segX = new Float64Array(2048);
let segY = new Float64Array(2048);
let segD = new Float64Array(2048);

function ensureCurveBuffers(len: number) {
  if (crX.length < len) {
    const cap = Math.max(len * 2, 1024);
    crX = new Float64Array(cap);
    crY = new Float64Array(cap);
  }
}

function ensureSegBuffers(len: number) {
  if (segX.length < len) {
    const cap = Math.max(len * 2, 2048);
    segX = new Float64Array(cap);
    segY = new Float64Array(cap);
    segD = new Float64Array(cap);
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  if (clean.length < 6) return [120, 220, 140];
  const n = parseInt(clean.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

function getBandCycle(look: Appearance): string[] {
  const key = `${look.pattern}:${look.primary}:${look.secondary}:${look.accent}`;
  const cached = paletteCache.get(key);
  if (cached) return cached;

  let anchors: string[];
  switch (look.pattern) {
    case "Spectrum":
      anchors = [
        look.primary,
        "#ff9c36",
        "#ffeb59",
        "#66f891",
        "#47ceff",
        "#8160fd",
        look.secondary,
        look.primary,
      ];
      break;
    case "Gradient":
      anchors = [look.primary, look.secondary, look.primary];
      break;
    case "Bands":
      anchors = [
        look.primary,
        look.primary,
        look.secondary,
        look.accent,
        look.secondary,
        look.primary,
      ];
      break;
    case "Circuit":
      anchors = [
        look.primary,
        look.secondary,
        look.accent,
        look.secondary,
        look.primary,
      ];
      break;
    case "Spots":
      anchors = [look.primary, look.primary, look.secondary, look.primary];
      break;
    default:
      anchors = [look.primary];
  }

  const out: string[] = [];
  const sub = look.pattern === "Spectrum" || look.pattern === "Gradient" ? 4 : 3;
  for (let i = 0; i < anchors.length - 1; i++) {
    for (let s = 0; s < sub; s++) {
      out.push(mixHex(anchors[i], anchors[i + 1], s / sub));
    }
  }
  if (out.length === 0) out.push(look.primary);
  paletteCache.set(key, out);
  return out;
}

function getShadowSprite(): HTMLCanvasElement {
  if (shadowSprite) return shadowSprite;
  const cv = document.createElement("canvas");
  cv.width = cv.height = SPRITE_SIZE;
  const c = cv.getContext("2d")!;
  const g = c.createRadialGradient(
    SPRITE_HALF,
    SPRITE_HALF,
    SPRITE_RAD * 0.4,
    SPRITE_HALF,
    SPRITE_HALF,
    SPRITE_RAD * 1.4,
  );
  g.addColorStop(0, "rgba(0,0,0,0.4)");
  g.addColorStop(0.55, "rgba(0,0,0,0.16)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  shadowSprite = cv;
  return cv;
}

function getOutlineSprite(): HTMLCanvasElement {
  if (outlineCache.sprite) return outlineCache.sprite;
  const cv = document.createElement("canvas");
  cv.width = cv.height = SPRITE_SIZE;
  const c = cv.getContext("2d")!;
  c.beginPath();
  c.arc(SPRITE_HALF, SPRITE_HALF, SPRITE_RAD, 0, tau);
  c.fillStyle = "#070b11";
  c.fill();
  outlineCache.sprite = cv;
  return cv;
}

function getHaloSprite(color: string): HTMLCanvasElement {
  const cached = haloCache.get(color);
  if (cached) return cached;
  const cv = document.createElement("canvas");
  cv.width = cv.height = SPRITE_SIZE;
  const c = cv.getContext("2d")!;
  const g = c.createRadialGradient(
    SPRITE_HALF,
    SPRITE_HALF,
    SPRITE_RAD * 0.25,
    SPRITE_HALF,
    SPRITE_HALF,
    SPRITE_HALF,
  );
  g.addColorStop(0, color + "cc");
  g.addColorStop(0.45, color + "52");
  g.addColorStop(1, color + "00");
  c.fillStyle = g;
  c.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  haloCache.set(color, cv);
  return cv;
}

/**
 * Seamless 3D vertically-shaded sphere sprite WITHOUT dark perimeter ring,
 * so densely overlapping discs fuse into a silky smooth continuous slither tube.
 */
function getSeamlessDisc(
  color: string,
  material: Appearance["material"],
): HTMLCanvasElement {
  const key = color + "|" + material;
  const cached = discCache.get(key);
  if (cached) return cached;
  const cv = document.createElement("canvas");
  cv.width = cv.height = SPRITE_SIZE;
  const c = cv.getContext("2d")!;
  const cx = SPRITE_HALF;
  const cy = SPRITE_HALF;
  const r = SPRITE_RAD;

  // Vertical 3D cylindrical volume gradient (top highlight, pure mid, soft belly).
  // Edges stay smooth so adjacent circles have zero dark crescent seams.
  const body = c.createLinearGradient(cx, cy - r, cx, cy + r);
  if (material === "Chrome") {
    body.addColorStop(0, mixHex(color, "#ffffff", 0.56));
    body.addColorStop(0.35, mixHex(color, "#ffffff", 0.22));
    body.addColorStop(0.65, color);
    body.addColorStop(1, mixHex(color, "#081224", 0.26));
  } else if (material === "Neon") {
    body.addColorStop(0, mixHex(color, "#ffffff", 0.42));
    body.addColorStop(0.45, color);
    body.addColorStop(1, mixHex(color, "#0a1022", 0.16));
  } else {
    body.addColorStop(0, mixHex(color, "#ffffff", 0.24));
    body.addColorStop(0.42, color);
    body.addColorStop(1, mixHex(color, "#050912", 0.22));
  }

  c.beginPath();
  c.arc(cx, cy, r, 0, tau);
  c.fillStyle = body;
  c.fill();

  // Gentle glossy upper sheen.
  c.beginPath();
  c.ellipse(cx, cy - r * 0.44, r * 0.48, r * 0.18, 0, 0, tau);
  c.fillStyle =
    material === "Chrome" ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.12)";
  c.fill();

  discCache.set(key, cv);
  return cv;
}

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
  if (a.head === "Viper") {
    polygon(c, a.secondary, -8, -11, 4, -8, 9, 0, 4, 8, -8, 11, -6, 0);
  } else if (a.head === "Dragon") {
    for (const d of [-1, 1])
      polygon(c, a.accent, -2, 5 * d, -13, 12 * d, -8, 3 * d);
  }
  // Seamless head blend (no black neck-cutting border; outer contour was drawn in Pass A).
  const grad = c.createRadialGradient(-2, -3, 1, 0, 0, r);
  grad.addColorStop(0, mixHex(a.primary, "#ffffff", 0.22));
  grad.addColorStop(0.7, a.primary);
  grad.addColorStop(1, mixHex(a.primary, "#050912", 0.18));
  c.fillStyle = grad;
  c.beginPath();
  c.arc(0, 0, r, 0, tau);
  c.fill();

  if (a.head === "Visor") {
    c.fillStyle = "#141b38";
    c.beginPath();
    c.roundRect(-1, -9, 10, 18, 4);
    c.fill();
  } else if (a.head === "Dragon" || a.head === "Viper") {
    polygon(c, a.accent, -9, 0, -5, -3, 1, 0, -5, 3);
  }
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
    c.translate(2.8, d * 4.5);
    if (blink) c.scale(1, 0.14);
    dot(c, 0, 0, 4.45, "#0d111a");
    dot(c, 0, 0, 4.05, "white");
    const focus = Math.max(-1.1, Math.min(1.1, gaze * 2));
    dot(c, 0.7, focus, 3.15, a.iris);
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
      c.ellipse(1.05, focus, a.eyes === "Slit" ? 1.05 : 2.25, 2.55, 0, 0, tau);
      c.fill();
    }
    dot(c, 2.1, focus - 1.1, 1.0, "white");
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
  const radius = G.SEGMENT_RADIUS * scale;
  const first = points[0];

  // Arc-length-preserving 4-point Catmull-Rom midpoint subdivision:
  // produces silky C1 round curves without shrinking corners or tail length!
  const subCount = count * 2 - 1;
  ensureCurveBuffers(subCount);
  let out = 0;
  for (let i = 0; i < count; i++) {
    const p1 = points[i];
    crX[out] = p1.x;
    crY[out] = p1.y;
    out++;
    if (i < count - 1) {
      const p0 = points[Math.max(0, i - 1)];
      const p2 = points[i + 1];
      const p3 = points[Math.min(count - 1, i + 2)];
      crX[out] = (-p0.x + 9 * p1.x + 9 * p2.x - p3.x) * 0.0625;
      crY[out] = (-p0.y + 9 * p1.y + 9 * p2.y - p3.y) * 0.0625;
      out++;
    }
  }

  // Resample along Catmull-Rom centerline into tightly overlapping discs.
  const step = Math.max(2.0, radius * 0.36);
  ensureSegBuffers(Math.ceil((out * 6) / step) + 64);
  let segCount = 0;
  let totalArc = 0;
  let nextSample = step;
  let x = crX[0];
  let y = crY[0];
  segX[segCount] = x;
  segY[segCount] = y;
  segD[segCount] = 0;
  segCount++;

  for (let i = 1; i < out; i++) {
    const nx = crX[i];
    const ny = crY[i];
    const dx = nx - x;
    const dy = ny - y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-5) continue;
    const segEnd = totalArc + d;
    while (nextSample <= segEnd) {
      if (segCount >= segX.length) ensureSegBuffers(segCount * 2);
      const f = (nextSample - totalArc) / d;
      segX[segCount] = x + dx * f;
      segY[segCount] = y + dy * f;
      segD[segCount] = nextSample;
      segCount++;
      nextSample += step;
    }
    x = nx;
    y = ny;
    totalArc = segEnd;
  }
  if (totalArc - segD[segCount - 1] > 0.1) {
    if (segCount >= segX.length) ensureSegBuffers(segCount + 16);
    segX[segCount] = x;
    segY[segCount] = y;
    segD[segCount] = totalArc;
    segCount++;
  }

  // Resolve cached seamless disc sprites for this skin.
  const cycleSprites = getBandCycle(look).map((col) =>
    getSeamlessDisc(col, look.material),
  );
  const primarySprite = getSeamlessDisc(look.primary, look.material);
  const secondarySprite = getSeamlessDisc(look.secondary, look.material);
  const accentSprite = getSeamlessDisc(look.accent, look.material);

  const taperLen = radius * 3.2;
  const shadow = detail ? getShadowSprite() : null;
  const outline = getOutlineSprite();
  const halo =
    detail && (look.glow > 0 || boost > 0.04 || look.material === "Pulse")
      ? getHaloSprite(look.light)
      : null;

  c.save();

  // Pass A1: Ground drop shadows.
  if (shadow) {
    const shOff = 4.2 * scale;
    for (let k = segCount - 1; k >= 0; k -= 2) {
      const distFromTail = totalArc - segD[k];
      const taper =
        distFromTail < taperLen
          ? 0.44 + 0.56 * Math.sqrt(Math.max(0, distFromTail / taperLen))
          : 1;
      const r = radius * taper * 1.45;
      c.drawImage(shadow, segX[k] - r, segY[k] + shOff - r, r * 2, r * 2);
    }
  }

  // Pass A2: Outer glow / boost aura behind body.
  if (halo && (look.glow > 0 || boost > 0.04)) {
    const baseAlpha = look.glow * 0.055 + boost * 0.3;
    const pulseWave = boost > 0.04 || look.material === "Pulse";
    for (let k = segCount - 1; k >= 0; k -= 2) {
      const distFromTail = totalArc - segD[k];
      const taper =
        distFromTail < taperLen
          ? 0.44 + 0.56 * Math.sqrt(Math.max(0, distFromTail / taperLen))
          : 1;
      const wave = pulseWave
        ? 0.72 + 0.28 * Math.sin(segD[k] * 0.08 - time * 0.011)
        : 1;
      c.globalAlpha = Math.min(0.85, baseAlpha * wave);
      const hr = radius * taper * (1.75 + boost * 0.68);
      c.drawImage(halo, segX[k] - hr, segY[k] - hr, hr * 2, hr * 2);
    }
    c.globalAlpha = 1;
  }

  // Pass A3: Outer dark silhouette contour behind the entire body & head
  // (keeps outer edge crisp against dark hex grid with zero internal ring seams!).
  const rimPad = 1.4;
  for (let k = segCount - 1; k >= 0; k--) {
    const distFromTail = totalArc - segD[k];
    const taper =
      distFromTail < taperLen
        ? 0.44 + 0.56 * Math.sqrt(Math.max(0, distFromTail / taperLen))
        : 1;
    const or = (radius * taper + rimPad) * SPRITE_SCALE;
    c.drawImage(outline, segX[k] - or, segY[k] - or, or * 2, or * 2);
  }
  const headRim = (G.HEAD_RADIUS * scale + rimPad) * SPRITE_SCALE;
  c.drawImage(outline, first.x - headRim, first.y - headRim, headRim * 2, headRim * 2);

  // Pass B: Seamless 3D body discs drawn tail-to-head.
  const segSpan =
    look.pattern === "Scales" || look.pattern === "Racer"
      ? radius * 0.85
      : radius * 1.4;
  for (let k = segCount - 1; k >= 0; k--) {
    const d = segD[k];
    const distFromTail = totalArc - d;
    const taper =
      distFromTail < taperLen
        ? 0.44 + 0.56 * Math.sqrt(Math.max(0, distFromTail / taperLen))
        : 1;
    const r = radius * taper;
    const drawR = r * SPRITE_SCALE;

    let sprite = primarySprite;
    if (look.pattern === "Scales") {
      const m = Math.floor(d / segSpan) % 3;
      sprite = m === 0 ? primarySprite : m === 1 ? secondarySprite : accentSprite;
    } else if (look.pattern === "Racer") {
      sprite = Math.floor(d / segSpan) % 2 === 0 ? primarySprite : secondarySprite;
    } else if (cycleSprites.length > 1) {
      const idx = Math.floor(d / segSpan) % cycleSprites.length;
      sprite = cycleSprites[idx];
    }

    c.drawImage(sprite, segX[k] - drawR, segY[k] - drawR, drawR * 2, drawR * 2);

    // Classic slither.io boost energy wave traveling down the spine.
    if (detail && boost > 0.08 && halo) {
      const pulse = Math.sin(d * 0.1 - time * 0.015);
      if (pulse > 0.25) {
        c.globalAlpha = boost * (pulse - 0.25) * 0.52;
        const pr = r * 1.42;
        c.drawImage(halo, segX[k] - pr, segY[k] - pr, pr * 2, pr * 2);
        c.globalAlpha = 1;
      }
    }
  }

  // Optional decorative tail accessory scaled proportionally.
  if (look.tail !== "Round" && segCount >= 3) {
    const tailX = segX[segCount - 1];
    const tailY = segY[segCount - 1];
    const refIdx = Math.max(0, segCount - 4);
    const tailAngle = Math.atan2(tailY - segY[refIdx], tailX - segX[refIdx]);
    c.save();
    c.translate(tailX, tailY);
    c.rotate(tailAngle);
    c.scale(scale * 0.72, scale * 0.72);
    if (look.tail === "Sting") {
      polygon(c, look.secondary, -6, -6, 2, -5, 11, 0, 2, 5, -6, 6);
      polygon(c, look.accent, -2, -2.5, 11, 0, -2, 2.5);
    } else if (look.tail === "Comet") {
      dot(c, 0, 0, 6.5, look.secondary);
      dot(c, 1, 0, 4.5, look.accent);
      dot(c, 2, -1, 2, "#fff");
    } else if (look.tail === "Fork") {
      polygon(c, look.accent, -4, -6, 10, -8, 4, 0, 10, 8, -4, 6);
    }
    c.restore();
  }

  // Head and expressive slither.io eyes scaled smoothly by mass!
  c.translate(first.x, first.y);
  if (options.shield) {
    c.strokeStyle = "#acf4ffbd";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 0, 15 * scale, 0, tau);
    c.stroke();
  }
  c.rotate(direction);
  c.scale(scale, scale);
  head(c, look, time, options.gaze ?? 0);
  c.restore();
}
