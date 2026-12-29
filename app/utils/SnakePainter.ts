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

const sphereCache = new Map<string, HTMLCanvasElement>();
const haloCache = new Map<string, HTMLCanvasElement>();
let shadowSprite: HTMLCanvasElement | null = null;
const spectrumCache = new Map<string, string[]>();

// Reusable zero-allocation geometry buffers for smooth curve generation.
let sxA = new Float64Array(512);
let syA = new Float64Array(512);
let sxB = new Float64Array(1024);
let syB = new Float64Array(1024);
let segX = new Float64Array(1024);
let segY = new Float64Array(1024);
let segD = new Float64Array(1024);

function ensureSmoothBuffers(len: number) {
  if (sxA.length < len) {
    const cap = Math.max(len * 2, 1024);
    sxA = new Float64Array(cap);
    syA = new Float64Array(cap);
  }
  if (sxB.length < len * 2 + 4) {
    const cap = Math.max(len * 4, 2048);
    sxB = new Float64Array(cap);
    syB = new Float64Array(cap);
  }
}

function ensureSegBuffers(len: number) {
  if (segX.length < len) {
    const cap = Math.max(len * 2, 1024);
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
  return (
    "#" +
    ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)
  );
}

function getSpectrumStops(look: Appearance): string[] {
  const key =
    look.pattern === "Spectrum"
      ? `S:${look.primary}:${look.secondary}`
      : `G:${look.primary}:${look.secondary}`;
  const cached = spectrumCache.get(key);
  if (cached) return cached;
  const anchors =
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
      : [look.primary, look.secondary, look.primary];
  const steps = 16;
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    const pos = (i / steps) * (anchors.length - 1);
    const idx = Math.floor(pos);
    const frac = pos - idx;
    out.push(
      mixHex(
        anchors[idx],
        anchors[Math.min(anchors.length - 1, idx + 1)],
        frac,
      ),
    );
  }
  spectrumCache.set(key, out);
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
    SPRITE_RAD * 0.45,
    SPRITE_HALF,
    SPRITE_HALF,
    SPRITE_RAD * 1.4,
  );
  g.addColorStop(0, "rgba(0,0,0,0.42)");
  g.addColorStop(0.55, "rgba(0,0,0,0.18)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  shadowSprite = cv;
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
    SPRITE_RAD * 0.2,
    SPRITE_HALF,
    SPRITE_HALF,
    SPRITE_HALF,
  );
  g.addColorStop(0, color + "dd");
  g.addColorStop(0.45, color + "55");
  g.addColorStop(1, color + "00");
  c.fillStyle = g;
  c.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  haloCache.set(color, cv);
  return cv;
}

function getSphereSprite(
  color: string,
  material: Appearance["material"],
): HTMLCanvasElement {
  const key = color + "|" + material;
  const cached = sphereCache.get(key);
  if (cached) return cached;
  const cv = document.createElement("canvas");
  cv.width = cv.height = SPRITE_SIZE;
  const c = cv.getContext("2d")!;
  const cx = SPRITE_HALF;
  const cy = SPRITE_HALF;
  const r = SPRITE_RAD;

  // 3D sphere shading without hard inner ring lines (silky seamless slither skin).
  const body = c.createRadialGradient(
    cx - r * 0.22,
    cy - r * 0.26,
    r * 0.08,
    cx,
    cy,
    r,
  );
  if (material === "Chrome") {
    body.addColorStop(0, "#ffffff");
    body.addColorStop(0.28, mixHex(color, "#ffffff", 0.52));
    body.addColorStop(0.7, color);
    body.addColorStop(0.94, mixHex(color, "#060c18", 0.34));
    body.addColorStop(1, mixHex(color, "#03060c", 0.48));
  } else if (material === "Neon") {
    body.addColorStop(0, mixHex(color, "#ffffff", 0.55));
    body.addColorStop(0.5, color);
    body.addColorStop(0.88, mixHex(color, "#080d1a", 0.18));
    body.addColorStop(1, mixHex(color, "#04070e", 0.34));
  } else {
    body.addColorStop(0, mixHex(color, "#ffffff", 0.32));
    body.addColorStop(0.52, color);
    body.addColorStop(0.88, mixHex(color, "#050912", 0.2));
    body.addColorStop(1, mixHex(color, "#03060d", 0.38));
  }
  c.beginPath();
  c.arc(cx, cy, r, 0, tau);
  c.fillStyle = body;
  c.fill();

  // Subtle upper-left cylindrical sheen.
  c.beginPath();
  c.ellipse(
    cx - r * 0.18,
    cy - r * 0.34,
    r * 0.44,
    r * 0.2,
    -0.25,
    0,
    tau,
  );
  c.fillStyle =
    material === "Chrome" ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.16)";
  c.fill();

  sphereCache.set(key, cv);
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
  dot(c, 0, 0, r + 1.0, "#080c12");
  if (a.head === "Viper") {
    polygon(c, a.secondary, -8, -11, 4, -8, 9, 0, 4, 8, -8, 11, -6, 0);
  } else if (a.head === "Dragon") {
    for (const d of [-1, 1])
      polygon(c, a.accent, -2, 5 * d, -13, 12 * d, -8, 3 * d);
  }
  dot(c, 0, 0, r, a.secondary);
  dot(c, 0.8, -0.6, r - 0.8, a.primary);
  if (a.head === "Visor") {
    c.fillStyle = "#141b38";
    c.beginPath();
    c.roundRect(-1, -9, 10, 18, 4);
    c.fill();
  } else if (a.head === "Dragon" || a.head === "Viper") {
    polygon(c, a.accent, -9, 0, -5, -3, 1, 0, -5, 3);
  } else dot(c, -3.5, -4.8, 2.5, "#ffffff66");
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

  // Two Chaikin corner-cutting passes produce ultra-round C2 slither arcs
  // with pinned head and tail endpoints and zero sharp kinks.
  ensureSmoothBuffers(count);
  for (let i = 0; i < count; i++) {
    sxA[i] = points[i].x;
    syA[i] = points[i].y;
  }
  let curLen = count;
  let srcX = sxA;
  let srcY = syA;
  let dstX = sxB;
  let dstY = syB;

  for (let pass = 0; pass < 2; pass++) {
    ensureSmoothBuffers(curLen);
    dstX = pass === 0 ? sxB : sxA;
    dstY = pass === 0 ? syB : syA;
    let out = 0;
    dstX[out] = srcX[0];
    dstY[out] = srcY[0];
    out++;
    for (let i = 0; i < curLen - 1; i++) {
      const ax = srcX[i];
      const ay = srcY[i];
      const bx = srcX[i + 1];
      const by = srcY[i + 1];
      if (i > 0) {
        dstX[out] = ax * 0.75 + bx * 0.25;
        dstY[out] = ay * 0.75 + by * 0.25;
        out++;
      }
      if (i < curLen - 2) {
        dstX[out] = ax * 0.25 + bx * 0.75;
        dstY[out] = ay * 0.25 + by * 0.75;
        out++;
      }
    }
    dstX[out] = srcX[curLen - 1];
    dstY[out] = srcY[curLen - 1];
    out++;
    curLen = out;
    srcX = dstX;
    srcY = dstY;
  }

  // Resample along smoothed centerline into densely overlapping sphere centers.
  const step = Math.max(2.2, radius * 0.42);
  ensureSegBuffers(Math.ceil((curLen * 12) / step) + 64);
  let segCount = 0;
  let totalArc = 0;
  let nextSample = 0;
  let x = srcX[0];
  let y = srcY[0];
  segX[segCount] = x;
  segY[segCount] = y;
  segD[segCount] = 0;
  segCount++;
  nextSample = step;

  for (let i = 1; i < curLen; i++) {
    const nx = srcX[i];
    const ny = srcY[i];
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
  if (totalArc - segD[segCount - 1] > 0.25) {
    if (segCount >= segX.length) ensureSegBuffers(segCount + 16);
    segX[segCount] = x;
    segY[segCount] = y;
    segD[segCount] = totalArc;
    segCount++;
  }

  // Resolve cached sphere sprites for this skin look.
  const primarySprite = getSphereSprite(look.primary, look.material);
  const secondarySprite = getSphereSprite(look.secondary, look.material);
  const accentSprite = getSphereSprite(look.accent, look.material);
  const spectrumStops =
    look.pattern === "Gradient" || look.pattern === "Spectrum"
      ? getSpectrumStops(look).map((col) => getSphereSprite(col, look.material))
      : null;

  const taperLen = radius * 3.0;
  const shadow = detail ? getShadowSprite() : null;
  const halo =
    detail && (look.glow > 0 || boost > 0.04 || look.material === "Pulse")
      ? getHaloSprite(look.light)
      : null;

  c.save();

  // Pass 1: Ground drop shadows and boost / glow aura behind body.
  if (shadow) {
    const shOff = 4.2 * scale;
    for (let k = segCount - 1; k >= 0; k -= 2) {
      const distFromTail = totalArc - segD[k];
      const taper =
        distFromTail < taperLen
          ? 0.45 + 0.55 * Math.sqrt(Math.max(0, distFromTail / taperLen))
          : 1;
      const r = radius * taper * 1.45;
      c.drawImage(shadow, segX[k] - r, segY[k] + shOff - r, r * 2, r * 2);
    }
  }

  if (halo && (look.glow > 0 || boost > 0.04)) {
    const baseAlpha = look.glow * 0.055 + boost * 0.28;
    const pulseWave = boost > 0.04 || look.material === "Pulse";
    for (let k = segCount - 1; k >= 0; k -= 2) {
      const distFromTail = totalArc - segD[k];
      const taper =
        distFromTail < taperLen
          ? 0.45 + 0.55 * Math.sqrt(Math.max(0, distFromTail / taperLen))
          : 1;
      const wave = pulseWave
        ? 0.72 + 0.28 * Math.sin(segD[k] * 0.08 - time * 0.011)
        : 1;
      c.globalAlpha = Math.min(0.85, baseAlpha * wave);
      const hr = radius * taper * (1.75 + boost * 0.65);
      c.drawImage(halo, segX[k] - hr, segY[k] - hr, hr * 2, hr * 2);
    }
    c.globalAlpha = 1;
  }

  // Pass 2: Draw overlapping 3D shaded spheres from tail to head.
  const bandLen = radius * 2.2;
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
    if (spectrumStops) {
      const idx =
        Math.floor(d / (radius * 1.45)) % spectrumStops.length;
      sprite = spectrumStops[idx];
    } else {
      const band = Math.floor(d / bandLen);
      switch (look.pattern) {
        case "Bands":
          if (band % 3 === 1) sprite = secondarySprite;
          else if (band % 6 === 5) sprite = accentSprite;
          break;
        case "Circuit":
          if (band % 4 === 0) sprite = accentSprite;
          else if (band % 2 === 1) sprite = secondarySprite;
          break;
        case "Scales":
          if (k % 3 === 1) sprite = secondarySprite;
          else if (k % 6 === 2) sprite = accentSprite;
          break;
        case "Spots":
          if (band % 3 === 1) sprite = secondarySprite;
          else if (band % 6 === 4) sprite = accentSprite;
          break;
        case "Racer":
          if (k % 2 === 1) sprite = secondarySprite;
          break;
      }
    }

    c.drawImage(sprite, segX[k] - drawR, segY[k] - drawR, drawR * 2, drawR * 2);

    // Classic slither.io boost energy ripple running down the spine.
    if (detail && boost > 0.08 && halo) {
      const pulse = Math.sin(d * 0.1 - time * 0.015);
      if (pulse > 0.25) {
        c.globalAlpha = boost * (pulse - 0.25) * 0.55;
        const pr = r * 1.45;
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
