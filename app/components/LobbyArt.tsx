import { useEffect, useRef } from "react";
type C = CanvasRenderingContext2D;
type Pair = [number, number];
const tau = Math.PI * 2;
function oval(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string | CanvasGradient,
  angle = 0,
) {
  c.beginPath();
  c.ellipse(x, y, w, h, angle, 0, tau);
  c.fillStyle = color;
  c.fill();
}
function star(c: C, x: number, y: number, r: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.beginPath();
  c.moveTo(0, -1.35);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(0.09, -0.11, 1, 0);
    c.rotate(Math.PI / 2);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.restore();
}
function face(c: C, colors: string[], flip: boolean) {
  const [light, base, dark, edge] = colors;
  c.save();
  if (flip) c.scale(-1, 1);
  c.rotate(flip ? 0.22 : -0.22);
  const g = c.createRadialGradient(-20, -38, 6, 0, 0, 86);
  g.addColorStop(0, light);
  g.addColorStop(0.46, base);
  g.addColorStop(0.84, dark);
  g.addColorStop(1, edge);
  oval(c, 0, 0, 83, 76, "#0c1036");
  oval(c, 0, -2, 79, 72, g);
  oval(c, 6, 28, 59, 36, "#ffffff36");
  oval(c, -24, -53, 25, 8, "#ffffff75", -0.29);
  oval(c, 4, -58, 6, 4, "#ffffff88");
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side === 1 ? 48 : -6, side === 1 ? -13 : -12);
    if (side === 1) c.scale(0.86, 0.9);
    oval(c, 0, 2, 26, 32, "#12133850");
    oval(c, 0, -1, 25, 30, "#fff");
    oval(c, 6, -2, 16.8, 22.5, "#141134");
    oval(c, 7, 9, 11, 8, "#343173");
    oval(c, 11, -12, 6.8, 7.6, "white");
    oval(c, 1, 2, 3.6, 4, "white");
    c.restore();
  }
  oval(c, -30, 19, 10, 5, "#ff8caa", 0.2);
  oval(c, 67, 13, 6, 4, "#ff8caa", -0.4);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(5, 27);
  c.quadraticCurveTo(27, 37, 49, 23);
  c.quadraticCurveTo(34, 64, 5, 27);
  c.fillStyle = "#201437";
  c.fill();
  c.strokeStyle = "#201437";
  c.lineWidth = 4;
  c.stroke();
  oval(c, 29, 39, 10, 4.8, "#ff668a", -0.03);
  c.restore();
}
// Uniform arc-length samples keep the overlapping scales even through bends.
function serpent(c: C, points: Pair[], colors: string[], flip = false) {
  const path: Pair[] = [];
  let last = points[0];
  for (let k = 0; k < points.length - 1; k += 3) {
    const [a, b, d, e] = points.slice(k, k + 4);
    for (let i = 0; i <= 350; i++) {
      const t = i / 350,
        u = 1 - t;
      const coord = (j: number) =>
        a[j] * u ** 3 +
        3 * b[j] * t * u * u +
        3 * d[j] * t * t * u +
        e[j] * t ** 3;
      const x = coord(0),
        y = coord(1);
      if (Math.hypot(x - last[0], y - last[1]) > 26) {
        path.push([x, y]);
        last = [x, y];
      }
    }
  }
  const [light, base, dark, edge] = colors;
  c.save();
  c.lineJoin = c.lineCap = "round";
  c.beginPath();
  c.moveTo(...points[0]);
  for (let k = 1; k < points.length; k += 3)
    c.bezierCurveTo(...points[k], ...points[k + 1], ...points[k + 2]);
  c.shadowColor = dark + "66";
  c.shadowBlur = 38;
  c.strokeStyle = "#090e30";
  c.lineWidth = 127;
  c.stroke();
  c.shadowBlur = 0;
  for (let i = 0; i < path.length; i++) {
    const [x, y] = path[i],
      r = 59;
    const grad = c.createRadialGradient(x - 12, y - 32, 2, x, y, r);
    grad.addColorStop(0, light);
    grad.addColorStop(0.38, base);
    grad.addColorStop(0.78, dark);
    grad.addColorStop(1, edge);
    oval(c, x, y, r, r, grad);
    if (i % 5 === 1) oval(c, x, y, r, r, "#16135830");
    if (i % 2 === 0) oval(c, x - 8, y - 39, 11, 6, "#ffffff4d", -0.23);
  }
  c.translate(...points[points.length - 1]);
  face(c, colors, flip);
  c.restore();
}
const lagoon = ["#befff6", "#31eddf", "#09abc8", "#1557ac"];
const candy = ["#ffc6f5", "#ff71c6", "#ed3586", "#a42373"];
function paint(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(devicePixelRatio, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const c = canvas.getContext("2d")!;
  c.scale(dpr, dpr);
  let seed = 823;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (w * h) / 5300; i++) {
    const x = random() * w,
      y = random() * h,
      r = random();
    if (r > 0.9) star(c, x, y, 3 + random() * 5, "#a8cfff99");
    else oval(c, x, y, r * 2, r * 2, "#9aafff60");
  }
  const mobile = w < 820;
  const scale = mobile
    ? Math.min(w / 780, 0.62)
    : Math.min((w - 465) / 880, h / 810, 1.6);
  if (!mobile) {
    c.save();
    c.translate(0, h * 0.61);
    c.scale(scale, scale);
    serpent(
      c,
      [
        [-160, 330],
        [5, 320],
        [259, 221],
        [146, 109],
        [59, 22],
        [155, -118],
        [285, -83],
      ],
      lagoon,
    );
    c.restore();
    c.save();
    c.translate(w, h * 0.38);
    c.scale(scale, scale);
    serpent(
      c,
      [
        [142, -315],
        [-8, -329],
        [-252, -190],
        [-139, -63],
        [-59, 27],
        [-140, 150],
        [-277, 122],
      ],
      candy,
      true,
    );
    c.restore();
  } else {
    c.save();
    c.translate(0, h * 0.19);
    c.scale(scale, scale);
    serpent(
      c,
      [
        [-165, 200],
        [-154, 52],
        [-20, -34],
        [80, -46],
      ],
      lagoon,
    );
    c.restore();
    c.save();
    c.translate(w, h * 0.81);
    c.scale(scale, scale);
    serpent(
      c,
      [
        [150, -168],
        [120, 6],
        [0, 75],
        [-75, 80],
      ],
      candy,
      true,
    );
    c.restore();
  }
  const palette = ["#ffe15a", "#a07aff", "#59e7ff", "#fd69aa", "#abfa54"];
  for (let i = 0; i < (w * h) / 19500; i++) {
    const x = random() * w,
      y = random() * h;
    if (
      y > h - 80 ||
      y < 83 ||
      (Math.abs(x - w / 2) < 255 && Math.abs(y - h / 2) < 300)
    )
      continue;
    if (
      !mobile &&
      ((x < 365 * scale && Math.abs(y - h * 0.61) < 240 * scale) ||
        (x > w - 360 * scale && Math.abs(y - h * 0.38) < 240 * scale))
    )
      continue;
    const r = 2.5 + random() ** 2 * 8,
      color = palette[i % palette.length];
    c.shadowColor = color;
    c.shadowBlur = r * 2;
    oval(c, x, y, r, r, color);
    c.shadowBlur = 0;
    oval(c, x - r * 0.25, y - r * 0.38, r * 0.33, r * 0.26, "#ffffffb5");
  }
  if (!mobile) {
    for (const [x, y, col] of [
      [0.29, 0.38, 0],
      [0.73, 0.62, 4],
      [0.23, 0.72, 1],
      [0.78, 0.22, 2],
    ]) {
      c.shadowBlur = 16;
      c.shadowColor = palette[col];
      star(c, w * x, y * h, 12, palette[col]);
      c.shadowBlur = 0;
    }
  }
}
export default function LobbyArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const observer = new ResizeObserver(() => paint(canvas));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas className="art" aria-hidden ref={ref} />;
}
