import { paintSnake } from "./SnakePainter";
import { wrapAngle } from "../../server/src/utils/motion";
import { GAME_CONFIG as G } from "../../server/src/config/game.config";
import { Camera } from "./Camera";
import { BodyPath } from "./BodyPath";
import { PERFORMANCE_CONFIG } from "../../server/src/config/performance.config";
import { AdaptiveQuality, bodyDetail, levels, type Settings } from "./settings";
import {
  interpolate,
  type Display,
  type InterpolationManager,
  type Track,
} from "./InterpolationManager";
import { ParticleSystem } from "./ParticleSystem";

const tau = 2 * Math.PI;
type Context = CanvasRenderingContext2D;
function circle(c: Context, x: number, y: number, r: number, color: string) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = color;
  c.fill();
}
function tile(size: number, paint: (c: Context) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!);
  return canvas;
}
function sprite(color: string) {
  return tile(96, (c) => {
    const r = 14;
    {
      const g = c.createRadialGradient(48, 48, 8, 48, 48, 48);
      g.addColorStop(0, color + "90");
      g.addColorStop(0.55, color + "25");
      g.addColorStop(1, color + "00");
      c.fillStyle = g;
      c.fillRect(0, 0, 96, 96);
    }
    const g = c.createRadialGradient(42, 48 - r * 0.44, 1, 48, 48, r);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.25, color);
    g.addColorStop(0.76, color);
    g.addColorStop(1, "#253053");
    c.beginPath();
    c.arc(48, 48, r, 0, tau);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = color + "a6";
    c.lineWidth = 2;
    c.stroke();
    circle(c, 46, 48 - r * 0.44, r * 0.25, "#ffffff55");
  });
}
export class Renderer {
  private ctx: Context;
  private quality = new AdaptiveQuality(
    matchMedia("(pointer: coarse)").matches,
  );
  private level = levels[this.quality.auto];
  private sprites = new Map<string, HTMLCanvasElement>();
  private grid: CanvasPattern;
  private zoom = 1;
  private x = 0;
  private y = 0;
  private w = 0;
  private h = 0;
  private camera = new Camera();
  private body = new BodyPath();
  spacingError = 0;
  remoteJump = 0;
  get cameraError() {
    return this.camera.error;
  }
  private shake = 0;
  private born = 0;
  private award?: {
    x: number;
    y: number;
    text: string;
    at: number;
    color: string;
  };
  pickup(t: Track, points: number, at: number, kill: boolean) {
    const head = t.trail.at(-1)!;
    this.award = {
      ...head,
      at,
      text: kill ? "KO  +" + points : "+" + points,
      color: t.look.particle,
    };
    this.particles.emit(
      head.x,
      head.y,
      t.look.particle,
      kill ? 28 : 7,
      kill ? t.look.burst : "Spark",
    );
  }
  dissolve(t: Track) {
    const step = Math.max(6, Math.ceil(t.trail.length / 26));
    for (let i = t.trail.length - 1; i >= 0; i -= step) {
      const p = t.trail[i];
      if (this.inView(p.x, p.y))
        this.particles.emit(p.x, p.y, t.look.particle, 3, t.look.burst);
    }
  }
  visible = 0;
  particles = new ParticleSystem();
  screen = { x: 0, y: 0 };
  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    // Seamless rhombus lattice with small guide stars at fixed world positions.
    const grid = tile(384, (c) => {
      const wash = c.createRadialGradient(192, 192, 5, 192, 192, 185);
      wash.addColorStop(0, "#12244a");
      wash.addColorStop(1, "#0d1836");
      c.fillStyle = wash;
      c.fillRect(0, 0, 384, 384);
      for (let y = 0; y <= 384; y += 48)
        for (let x = 0; x <= 384; x += 48) {
          if ((x + y) % 96) continue;
          c.beginPath();
          c.moveTo(x - 48, y);
          c.lineTo(x, y - 48);
          c.lineTo(x + 48, y);
          c.lineWidth = 0.8;
          c.strokeStyle = "#526fa938";
          c.stroke();
          circle(c, x, y, 1.25, "#334c7c");
        }
      for (let i = 0; i < 75; i++)
        circle(
          c,
          (i * 233.2) % 384,
          (i * i * 74.6) % 384,
          0.38 + (i % 3) * 0.12,
          "#99beff55",
        );
      for (let i = 0; i < 6; i++) {
        const x = 19 + i * 63,
          y = 17 + ((i * i * 85) % 336);
        c.fillStyle = "#abcfff55";
        c.fillRect(x - 2.5, y - 0.5, 5, 1);
        c.fillRect(x - 0.5, y - 2.5, 1, 5);
      }
    });
    this.grid = this.ctx.createPattern(grid, "repeat")!;
    for (const color of G.FOOD_COLORS) this.sprites.set(color, sprite(color));
  }
  reset(now: number) {
    this.camera.reset();
    this.crowded = false;
    this.born = now;
    this.award = undefined;
    this.shake = 0;
    this.particles = new ParticleSystem();
  }
  explode(world: InterpolationManager) {
    if (!world.local) return;
    this.dissolve(world.local);
    this.shake = 6;
  }
  draw(
    world: InterpolationManager,
    now: number,
    dt: number,
    settings: Settings,
    dead: boolean,
    debug: boolean,
  ) {
    if (!world.local) return;
    const c = this.ctx,
      canvas = this.canvas,
      w = (this.w = innerWidth),
      h = (this.h = innerHeight);
    this.level = this.quality.sample(dt * 1000, settings.quality);
    this.crowded =
      world.tracks.size >=
      (this.crowded ? bodyDetail.crowdExit : bodyDetail.crowdEnter);
    const busy = this.crowded && settings.quality === "Auto";
    this.particles.limit = settings.motion
      ? busy
        ? Math.min(bodyDetail.busyParticles, this.level.particles)
        : this.level.particles
      : 0;
    const dpr = Math.min(
      devicePixelRatio,
      this.level.dpr,
      Math.sqrt(8e6 / (w * h)),
    );
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const pose = world.predict(now);
    if (!dead) this.camera.update(pose, w, h, dt, settings.motion);
    this.x = this.camera.x;
    this.y = this.camera.y;
    this.zoom = this.camera.zoom;
    this.screen.x = w / 2 + (pose.head.x - this.x) * this.zoom;
    this.screen.y = h / 2 + (pose.head.y - this.y) * this.zoom;
    this.shake *= Math.exp(-dt * 9);
    const shake = settings.motion ? this.shake : 0;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(w / 2 + Math.sin(now) * shake, h / 2 + Math.cos(now) * shake);
    c.scale(this.zoom, this.zoom);
    c.translate(-this.x, -this.y);
    const halfW = w / 2 / this.zoom + 12,
      halfH = h / 2 / this.zoom + 12;
    c.fillStyle = this.grid;
    c.fillRect(this.x - halfW, this.y - halfH, 2 * halfW, 2 * halfH);
    if (!busy && this.level.pulse && settings.motion) {
      c.fillStyle = "#9adfff";
      for (let i = 0; i < 18; i++) {
        c.globalAlpha = 0.18 + 0.14 * Math.sin(now * 0.001 + i);
        const x =
          this.x +
          (((i * 151 + 10000 - this.x * 0.22) % w) - w / 2) / this.zoom;
        const y =
          this.y + (((i * 73 + 10000 - this.y * 0.22) % h) - h / 2) / this.zoom;
        c.fillRect(x, y, 1.7, 1.7);
      }
      c.globalAlpha = 1;
    }
    const r = G.MAP_RADIUS;
    if (
      Math.hypot(this.x - r, this.y - r) + Math.hypot(halfW, halfH) >
      r - 40
    ) {
      c.beginPath();
      c.rect(this.x - halfW, this.y - halfH, halfW * 2, halfH * 2);
      c.moveTo(2 * r, r);
      c.arc(r, r, r, 0, tau);
      c.fillStyle = "#450e35aa";
      c.fill("evenodd");
      for (const [width, color] of [
        [18, "#ff375533"],
        [6, "#ff3369"],
        [2, "#ffaaa1"],
      ] as const) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath();
        c.arc(r, r, r, 0, tau);
        c.stroke();
      }
      c.setLineDash([9, 12]);
      c.lineDashOffset = settings.motion ? -now * 0.025 : 0;
      c.beginPath();
      c.arc(r, r, r - 19, 0, tau);
      c.stroke();
      c.setLineDash([]);
      c.lineDashOffset = 0;
    }
    this.visible = 0;
    for (const [, qx, qy, radius, color] of world.food.values()) {
      const x = qx / 4,
        y = qy / 4;
      if (!this.inView(x, y)) continue;
      this.visible++;
      const size =
        radius *
        0.1 *
        (settings.motion && this.level.pulse
          ? 1 + 0.085 * Math.sin(now * 0.004 + x)
          : 1);
      if (this.level.glow)
        c.drawImage(
          this.sprites.get(color)!,
          x - size * 3.5,
          y - size * 3.5,
          size * 7,
          size * 7,
        );
      else circle(c, x, y, size, color);
    }
    this.time = settings.motion ? now : 0;
    this.dt = dt;
    this.remoteJump = 0;
    const playback = world.remoteTime(now);

    for (const t of world.tracks.values()) {
      if (t === world.local) continue;
      this.snake(t, interpolate(t, playback), false, debug);
    }
    if (!dead) {
      this.snake(world.local, pose, true, debug);
      if (settings.motion && now - this.born < 650) {
        c.globalAlpha = 1 - (now - this.born) / 650;
        c.beginPath();
        c.arc(pose.head.x, pose.head.y, 16 + (now - this.born) * 0.085, 0, tau);
        c.lineWidth = 1.5;
        const look = world.local.look;
        c.strokeStyle = look.light;
        if (look.spawn === "Halo") c.setLineDash([5, 4]);
        if (look.spawn === "Flash") {
          c.fillStyle = look.light + "33";
          c.fill();
        }
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
      }
    }
    if (this.award && settings.motion && !dead) {
      const { at, x, y, color, text } = this.award;
      const t = Math.max(0, (now - at) / 520);
      if (t >= 1) this.award = undefined;
      else {
        c.globalAlpha = Math.min(1, (1 - t) * 2);
        c.fillStyle = "#effffa";
        c.textAlign = "center";
        c.font = '900 12px "Nunito Variable",sans-serif';
        c.fillText(text, x, y - 19 - t * 26);
        if (t < 0.45) {
          c.strokeStyle = color;
          c.lineWidth = 1.2;
          c.beginPath();
          c.arc(x, y, 18 - 31 * t, 0, tau);
          c.stroke();
        }
        c.globalAlpha = 1;
      }
    }
    this.particles.draw(c, dt);
    if (debug) {
      const step = PERFORMANCE_CONFIG.SPATIAL_GRID_CELL_SIZE;
      c.lineWidth = 1;
      c.strokeStyle = "#83ff9566";
      for (
        let x = Math.floor((this.x - halfW) / step) * step;
        x < this.x + halfW;
        x += step
      )
        for (
          let y = Math.floor((this.y - halfH) / step) * step;
          y < this.y + halfH;
          y += step
        )
          c.strokeRect(x, y, step, step);
      const server = world.local.trail.at(-1)!;
      circle(c, server.x, server.y, 4, "#ff4444");
      circle(c, world.raw.x, world.raw.y, 3, "#ffd600");
      circle(c, pose.head.x, pose.head.y, 1.8, "#00ffff");
      c.strokeStyle = "#afffea";
      c.strokeRect(this.x - 4, this.y - 4, 8, 8);
    }
  }
  private inView(x: number, y: number) {
    return (
      Math.abs(x - this.x) * this.zoom < this.w / 2 + 65 &&
      Math.abs(y - this.y) * this.zoom < this.h / 2 + 65
    );
  }
  private time = 0;
  private dt = 0;
  private crowded = false;
  private snake(t: Track, pose: Display, local: boolean, debug: boolean) {
    const c = this.ctx;
    const { x, y } = pose.head;
    if (debug && !local && t.previous) {
      this.remoteJump = Math.max(
        this.remoteJump,
        Math.max(
          0,
          Math.hypot(x - t.previous.x, y - t.previous.y) -
            this.dt * G.SNAKE_SPEED * (pose.isBoosting ? 2 : 1),
        ),
      );
    }
    t.previous = pose.head;
    const ramp = 1 - Math.exp(-this.dt * 16);
    t.boostLevel += (Number(pose.isBoosting) - t.boostLevel) * ramp;
    if (
      !local &&
      !this.inView(x, y) &&
      !t.trail.some((p, i) => i % 6 === 0 && this.inView(p.x, p.y))
    )
      return;
    this.visible++;
    const body = this.body.build(
      t,
      pose,
      this.level.glow && !this.crowded ? bodyDetail.near : bodyDetail.reduced,
    );
    if (
      pose.isBoosting &&
      this.time - t.trailAt > 45 &&
      t.look.trail !== "None"
    ) {
      const p = body.points[Math.min(5, body.count - 1)];
      if (this.inView(p.x, p.y))
        this.particles.emit(
          p.x,
          p.y,
          t.look.particle,
          local ? 2 : 1,
          t.look.trail,
        );
      t.trailAt = this.time;
    }
    const neck = body.points[Math.min(2, body.count - 1)];
    const gaze = wrapAngle(pose.direction - Math.atan2(y - neck.y, x - neck.x));
    paintSnake(c, body.points, body.count, t.look, pose.direction, {
      time: this.time,
      boost: t.boostLevel,
      detail: this.level.glow,
      shield: t.shield,
      gaze,
      meshSpacing:
        body.count > bodyDetail.maxCurvePoints ||
        this.crowded ||
        !this.level.glow
          ? body.spacing
          : undefined,
    });
    if (!local && this.inView(x, y)) {
      c.fillStyle = "#fff";
      c.textAlign = "center";
      c.font = '800 11px "Nunito Variable",sans-serif';
      c.strokeStyle = "#09132c";
      c.lineWidth = 2.5;
      c.lineJoin = "round";
      c.strokeText(t.name, x, y - 20);
      c.fillText(t.name, x, y - 20);
    }
    if (debug) {
      if (local) this.spacingError = body.spacingError();
      c.lineWidth = 0.6;
      c.strokeStyle = "#ffffffaa";
      c.beginPath();
      for (let i = 0; i < body.count; i += 2) {
        const p = body.points[i],
          r = i === 0 ? G.HEAD_RADIUS : G.SEGMENT_RADIUS;
        c.moveTo(p.x + r, p.y);
        c.arc(p.x, p.y, r, 0, tau);
      }
      c.stroke();
      for (let i = 0; i < t.trail.length; i += 6)
        circle(c, t.trail[i].x, t.trail[i].y, 1, "#ff766c");
    }
  }
}
