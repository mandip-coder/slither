import { useEffect, useRef } from "react";
import type { Appearance } from "../../server/src/config/cosmetics";
import { paintSnake } from "../utils/SnakePainter";
import type { Point } from "../../server/src/types/game.types";

type Mode = "gallery" | "editor" | "equipped";
export default function SnakePreview({
  look,
  mode,
  boost = false,
  motion = false,
}: {
  look: Appearance;
  mode: Mode;
  boost?: boolean;
  motion?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d")!;
    const editor = mode === "editor";
    const path: Point[] = Array.from({ length: 64 }, () => ({ x: 0, y: 0 }));
    let raf = 0,
      aim = 0,
      current = 0;
    const steer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      aim = Math.max(
        -1,
        Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2),
      );
      if (!motion) draw(0);
    };
    const reset = () => {
      aim = 0;
      if (!motion) draw(0);
    };
    function draw(now: number) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio, 2);
      const scale = Math.min(w / (editor ? 132 : 100), h / (editor ? 79 : 38));
      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      c.translate(w / 2, h / 2);
      c.scale(scale, scale);
      const phase = motion ? now * (boost ? 0.004 : 0.0015) : 0;
      current = motion ? current + (aim - current) * 0.12 : aim;
      let length = 0,
        lastX = 0,
        lastY = 0;
      for (let i = 0; i < path.length; i++) {
        const t = i / (path.length - 1),
          x = (0.5 - t) * (editor ? 98 : 70),
          y = editor
            ? Math.sin(t * 7.8 - 0.64 + Math.sin(phase) * 0.65) * 16 +
              Math.sin(phase + t * 4) * 2 +
              current * 13 * (1 - t) ** 3
            : Math.sin(t * 7.4 - 1.18 + Math.sin(phase) * 0.18) * 5.1;
        path[i].x = x;
        path[i].y = y;
        if (i) length += Math.hypot(x - lastX, y - lastY);
        lastX = x;
        lastY = y;
      }
      if (editor && boost && look.trail !== "None") {
        c.fillStyle = look.particle;
        for (let i = 0; i < 24; i++) {
          const x = 49 - ((i * 47 + phase * 12) % 109),
            y = Math.sin(i * 23.15) * 30;
          c.globalAlpha = 0.25 + (i % 3) * 0.22;
          if (look.trail === "Stars") {
            c.fillRect(x - 1.7, y - 0.36, 3.4, 0.72);
            c.fillRect(x - 0.36, y - 1.7, 0.72, 3.4);
          } else c.fillRect(x, y, look.trail === "Ribbon" ? 7 : 1.2, 0.85);
        }
        c.globalAlpha = 1;
      }
      const a = path[0],
        b = path[2];
      const heading = Math.atan2(a.y - b.y, a.x - b.x);
      if (length > 0)
        paintSnake(c, path, path.length, look, heading, {
          time: motion ? now : 0,
          boost: Number(boost),
          detail: true,
          gaze: current,
        });
    }
    function frame(now: number) {
      draw(now);
      raf = requestAnimationFrame(frame);
    }
    const observer = new ResizeObserver(() => draw(0));
    observer.observe(canvas);
    if (editor) {
      canvas.addEventListener("pointermove", steer);
      canvas.addEventListener("pointerleave", reset);
    }
    if (motion) raf = requestAnimationFrame(frame);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", steer);
      canvas.removeEventListener("pointerleave", reset);
    };
  }, [look, mode, boost, motion]);
  return <canvas aria-hidden ref={ref} className={"preview " + mode} />;
}
