import { paintSnake } from "./SnakePainter";
import { snakeScale, wrapAngle } from "../../server/src/utils/motion";
import { GAME_CONFIG as G } from "../../server/src/config/game.config";
import { NETWORK_CONFIG as N } from "../../server/src/config/network.config";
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
    const r = 13;
    {
      const g = c.createRadialGradient(48, 48, 4, 48, 48, 48);
      g.addColorStop(0, color + "cc");
      g.addColorStop(0.32, color + "66");
      g.addColorStop(0.68, color + "1e");
      g.addColorStop(1, color + "00");
      c.fillStyle = g;
      c.fillRect(0, 0, 96, 96);
    }
    const g = c.createRadialGradient(44, 48 - r * 0.35, 1, 48, 48, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.35, color);
    g.addColorStop(0.85, color);
    g.addColorStop(1, color + "bb");
    c.beginPath();
    c.arc(48, 48, r, 0, tau);
    c.fillStyle = g;
    c.fill();
    circle(c, 45, 48 - r * 0.35, r * 0.28, "#ffffff99");
  });
}
export class Renderer {
  private ctx: Context;
  private minimap: HTMLCanvasElement | null = null;
  private minimapCtx: Context | null = null;
  private vignette?: HTMLCanvasElement;
  private vigW = 0;
  private vigH = 0;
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
  setMinimap(canvas: HTMLCanvasElement | null) {
    this.minimap = canvas;
    this.minimapCtx = canvas ? canvas.getContext("2d") : null;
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
    if (kill) this.shake = Math.max(this.shake, 8);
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
    // Classic slither.io deep charcoal hexagonal honeycomb grid.
    const hw = 48;
    const hh = Math.round(hw * Math.sqrt(3));
    const gridCanvas = document.createElement("canvas");
    gridCanvas.width = hw * 3;
    gridCanvas.height = hh;
    const gc = gridCanvas.getContext("2d")!;
    gc.fillStyle = "#0d1217";
    gc.fillRect(0, 0, gridCanvas.width, gridCanvas.height);
    const drawHex = (cx: number, cy: number, rad: number) => {
      gc.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + rad * Math.cos(a);
        const py = cy + rad * Math.sin(a);
        if (i === 0) gc.moveTo(px, py);
        else gc.lineTo(px, py);
      }
      gc.closePath();
      const hg = gc.createLinearGradient(cx, cy - rad, cx, cy + rad);
      hg.addColorStop(0, "#1c232d");
      hg.addColorStop(0.5, "#151b22");
      hg.addColorStop(1, "#11161d");
      gc.fillStyle = hg;
      gc.fill();
      gc.lineWidth = 2.4;
      gc.strokeStyle = "#090d12";
      gc.stroke();
    };
    const r = hw - 3;
    const centers = [
      [0, 0],
      [0, hh],
      [hw * 1.5, hh / 2],
      [hw * 3, 0],
      [hw * 3, hh],
      [hw * 1.5, -hh / 2],
      [hw * 1.5, hh * 1.5],
    ];
    for (const [cx, cy] of centers) drawHex(cx, cy, r);
    this.grid = this.ctx.createPattern(gridCanvas, "repeat")!;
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
    if (Number.isFinite(world.raw.x) && Number.isFinite(world.raw.y)) {
      this.particles.emit(
        world.raw.x,
        world.raw.y,
        world.local.look.particle,
        24,
        world.local.look.burst,
      );
    }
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
    const playback = world.remoteTime(now);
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
    const r = G.MAP_RADIUS;
    if (
      Math.hypot(this.x - r, this.y - r) + Math.hypot(halfW, halfH) >
      r - 60
    ) {
      c.beginPath();
      c.rect(this.x - halfW, this.y - halfH, halfW * 2, halfH * 2);
      c.moveTo(2 * r, r);
      c.arc(r, r, r, 0, tau);
      c.fillStyle = "#3a050bcc";
      c.fill("evenodd");
      for (const [width, color] of [
        [28, "#ff1f3a28"],
        [10, "#ff2244aa"],
        [4, "#ff3b5c"],
        [1.5, "#ffbcc4"],
      ] as const) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath();
        c.arc(r, r, r, 0, tau);
        c.stroke();
      }
    }
    this.visible = 0;
    for (const [, qx, qy, radius, color] of world.food.values()) {
      const bx = qx / N.COORD_SCALE,
        by = qy / N.COORD_SCALE;
      if (!this.inView(bx, by)) continue;
      this.visible++;
      const wobble = settings.motion && this.level.pulse;
      const x = wobble ? bx + Math.sin(now * 0.0022 + bx * 0.3) * 1.8 : bx;
      const y = wobble ? by + Math.cos(now * 0.0019 + by * 0.3) * 1.8 : by;
      const size =
        radius *
        0.115 *
        (wobble ? 1 + 0.14 * Math.sin(now * 0.0055 + bx * 0.2) : 1);
      if (this.level.glow)
        c.drawImage(
          this.sprites.get(color)!,
          x - size * 3.8,
          y - size * 3.8,
          size * 7.6,
          size * 7.6,
        );
      else circle(c, x, y, size, color);
    }
    for (const [, qx, qy, kind] of world.powerups) {
      const px = qx / N.COORD_SCALE;
      const py = qy / N.COORD_SCALE;
      if (!this.inView(px, py)) continue;
      const color = kind === 0 ? "#3bf0ff" : kind === 1 ? "#ffd84d" : "#6bff8b";
      const label = kind === 0 ? "M" : kind === 1 ? "2x" : "S";
      const pulse = 17 + (settings.motion ? Math.sin(now * 0.007) * 3 : 0);
      c.save();
      c.beginPath();
      c.arc(px, py, pulse, 0, tau);
      c.fillStyle = color + "2e";
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = color;
      c.stroke();
      circle(c, px, py, 10, color);
      c.fillStyle = "#0b1224";
      c.font = '900 11px "Nunito Variable",sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(label, px, py + 0.5);
      c.restore();
    }
    this.time = settings.motion ? now : 0;
    this.dt = dt;
    this.remoteJump = 0;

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
    if (!debug) {
      if (!this.vignette || this.vigW !== w || this.vigH !== h) {
        this.vigW = w;
        this.vigH = h;
        const vcv = (this.vignette = document.createElement("canvas"));
        vcv.width = 256;
        vcv.height = 256;
        const vc = vcv.getContext("2d")!;
        const vg = vc.createRadialGradient(128, 128, 72, 128, 128, 178);
        vg.addColorStop(0, "rgba(0,0,0,0)");
        vg.addColorStop(1, "rgba(0,0,0,0.44)");
        vc.fillStyle = vg;
        vc.fillRect(0, 0, 256, 256);
      }
      c.save();
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.drawImage(this.vignette, 0, 0, w, h);
      c.restore();
    }
    this.drawMinimap(world, pose, now, dpr);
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
  private drawMinimap(
    world: InterpolationManager,
    pose: Display,
    now: number,
    dpr: number,
  ) {
    const cv = this.minimap;
    const mc = this.minimapCtx;
    if (!cv || !mc) return;
    const size = cv.clientWidth || 136;
    const px = Math.round(size * dpr);
    if (cv.width !== px || cv.height !== px) cv.width = cv.height = px;
    mc.setTransform(dpr, 0, 0, dpr, 0, 0);
    mc.clearRect(0, 0, size, size);

    const c = size / 2;
    const rad = c - 4;

    // Circular radar background & concentric range rings.
    mc.save();
    mc.beginPath();
    mc.arc(c, c, rad, 0, tau);
    mc.clip();

    const bg = mc.createRadialGradient(c, c, 4, c, c, rad);
    bg.addColorStop(0, "rgba(22, 30, 42, 0.88)");
    bg.addColorStop(0.82, "rgba(13, 18, 26, 0.92)");
    bg.addColorStop(1, "rgba(58, 12, 20, 0.92)");
    mc.fillStyle = bg;
    mc.fillRect(0, 0, size, size);

    // Radar sector rings & N/S/E/W crosshairs.
    mc.strokeStyle = "rgba(135, 165, 205, 0.16)";
    mc.lineWidth = 1;
    for (const f of [0.35, 0.7]) {
      mc.beginPath();
      mc.arc(c, c, rad * f, 0, tau);
      mc.stroke();
    }
    mc.beginPath();
    mc.moveTo(c, c - rad);
    mc.lineTo(c, c + rad);
    mc.moveTo(c - rad, c);
    mc.lineTo(c + rad, c);
    mc.stroke();

    // Subtle visible viewport FOV circle around local camera.
    const camNx = ((this.x - G.MAP_RADIUS) / G.MAP_RADIUS) * (rad - 3);
    const camNy = ((this.y - G.MAP_RADIUS) / G.MAP_RADIUS) * (rad - 3);
    const fovR = Math.max(
      4,
      (Math.max(this.w, this.h) / (2 * this.zoom * G.MAP_RADIUS)) * (rad - 3),
    );
    mc.strokeStyle = "rgba(172, 250, 80, 0.22)";
    mc.lineWidth = 1;
    mc.beginPath();
    mc.arc(c + camNx, c + camNy, fovR, 0, tau);
    mc.stroke();

    // Rival snakes (tiered by size & #1 leader).
    const radar = world.radar;
    for (let i = 0; i + 2 < radar.length; i += 3) {
      let rx = (radar[i] / 255) * 2 - 1;
      let ry = (radar[i + 1] / 255) * 2 - 1;
      const dist = Math.hypot(rx, ry);
      if (dist > 0.96) {
        rx = (rx / dist) * 0.96;
        ry = (ry / dist) * 0.96;
      }
      const pxX = c + rx * (rad - 3);
      const pxY = c + ry * (rad - 3);
      const tier = radar[i + 2];
      if (tier === 3) {
        const pulse = 5.5 + Math.sin(now * 0.008) * 1.2;
        mc.strokeStyle = "rgba(255, 215, 72, 0.7)";
        mc.lineWidth = 1.4;
        mc.beginPath();
        mc.arc(pxX, pxY, pulse, 0, tau);
        mc.stroke();
        circle(mc, pxX, pxY, 3.2, "#ffd84d");
      } else if (tier === 2) {
        circle(mc, pxX, pxY, 2.7, "#ff9d42");
      } else if (tier === 1) {
        circle(mc, pxX, pxY, 2.1, "#94dcff");
      } else {
        circle(mc, pxX, pxY, 1.5, "rgba(218, 232, 250, 0.65)");
      }
    }
    for (const ping of world.deathPings) {
      const age = (now - ping.at) / 5000;
      if (age < 0 || age >= 1) continue;
      const pxX = c + ((ping.nx / 255) * 2 - 1) * (rad - 3);
      const pxY = c + ((ping.ny / 255) * 2 - 1) * (rad - 3);
      mc.strokeStyle = `rgba(255, 215, 72, ${(1 - age) * 0.85})`;
      mc.lineWidth = 1.6;
      mc.beginPath();
      mc.arc(pxX, pxY, 3 + ((now * 0.012) % 9), 0, tau);
      mc.stroke();
    }

    // Local player live position + crisp directional chevron.
    let lx = (pose.head.x - G.MAP_RADIUS) / G.MAP_RADIUS;
    let ly = (pose.head.y - G.MAP_RADIUS) / G.MAP_RADIUS;
    const lDist = Math.hypot(lx, ly);
    if (lDist > 0.96) {
      lx = (lx / lDist) * 0.96;
      ly = (ly / lDist) * 0.96;
    }
    const meX = c + lx * (rad - 3);
    const meY = c + ly * (rad - 3);
    circle(mc, meX, meY, 6, "rgba(180, 250, 64, 0.25)");
    mc.save();
    mc.translate(meX, meY);
    mc.rotate(pose.direction);
    mc.fillStyle = "#b4fa40";
    mc.strokeStyle = "#08121a";
    mc.lineWidth = 1.2;
    mc.beginPath();
    mc.moveTo(5.6, 0);
    mc.lineTo(-3.8, -3.5);
    mc.lineTo(-2.1, 0);
    mc.lineTo(-3.8, 3.5);
    mc.closePath();
    mc.fill();
    mc.stroke();
    mc.restore();
    mc.restore();

    // Outer radar bezel.
    mc.strokeStyle = "rgba(145, 168, 200, 0.55)";
    mc.lineWidth = 1.8;
    mc.beginPath();
    mc.arc(c, c, rad, 0, tau);
    mc.stroke();
  }
  private inView(x: number, y: number) {
    return (
      Math.abs(x - this.x) * this.zoom < this.w / 2 + 120 &&
      Math.abs(y - this.y) * this.zoom < this.h / 2 + 120
    );
  }
  private time = 0;
  private dt = 0;
  private crowded = false;
  private currentLeaderName = "";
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
    const scale = snakeScale(pose.mass ?? pose.length);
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
    const isLeader =
      !!this.currentLeaderName && t.name === this.currentLeaderName;
    const look =
      isLeader && t.look.accessory !== "Crown"
        ? { ...t.look, accessory: "Crown" as const }
        : t.look;
    paintSnake(c, body.points, body.count, look, pose.direction, {
      time: this.time,
      boost: t.boostLevel,
      detail: this.level.glow,
      shield: t.shield,
      gaze,
      scale,
    });
    if (!local && this.inView(x, y)) {
      const labelY = y - (G.HEAD_RADIUS * scale + 10);
      c.fillStyle = "#fff";
      c.textAlign = "center";
      c.font = '800 11px "Nunito Variable",sans-serif';
      c.strokeStyle = "#080c12";
      c.lineWidth = 2.6;
      c.lineJoin = "round";
      c.strokeText(t.name, x, labelY);
      c.fillText(t.name, x, labelY);
    }
    if (debug) {
      if (local) this.spacingError = body.spacingError();
      c.lineWidth = 0.6;
      c.strokeStyle = "#ffffffaa";
      c.beginPath();
      for (let i = 0; i < body.count; i += 2) {
        const p = body.points[i],
          r = (i === 0 ? G.HEAD_RADIUS : G.SEGMENT_RADIUS) * scale;
        c.moveTo(p.x + r, p.y);
        c.arc(p.x, p.y, r, 0, tau);
      }
      c.stroke();
      for (let i = 0; i < t.trail.length; i += 6)
        circle(c, t.trail[i].x, t.trail[i].y, 1, "#ff766c");
    }
  }
}
