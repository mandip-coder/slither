import type { Outfit } from "../../server/src/config/cosmetics";
import { io, type Socket } from "socket.io-client";
import type {
  JoinRoomMessage,
  KillFeedItem,
  PowerupKind,
  ToServer,
  ToClient,
  Snapshot,
  Result,
} from "../../server/src/types/network.types";
import type { LeaderboardEntry } from "../../server/src/types/game.types";
import { GAME_CONFIG as G } from "../../server/src/config/game.config";
import { NETWORK_CONFIG as N } from "../../server/src/config/network.config";
import { wrapAngle } from "../../server/src/utils/motion";
import { Controls } from "./Controls";
import { Renderer } from "./Renderer";
import { AudioCue } from "./Audio";
import { InterpolationManager } from "./InterpolationManager";
import { defaults, type Settings } from "./settings";

export type Status = "lobby" | "joining" | "playing" | "reconnecting" | "dead";
export interface View {
  status: Status;
  connected: boolean;
  ping: number | null;
  error: string;
  result?: Result;
  board: LeaderboardEntry[];
  score: number;
  kills: number;
  rank: number;
  count: number;
  length: number;
  boost: boolean;
  shield: boolean;
  powerup?: { kind: PowerupKind; seconds: number };
  killFeed: KillFeedItem[];
  streak?: string;
  playerId: string;
  debug: string;
}
export const initial: View = {
  status: "lobby",
  connected: false,
  ping: null,
  error: "",
  board: [],
  score: 0,
  kills: 0,
  rank: 0,
  count: 0,
  length: 0,
  boost: false,
  shield: false,
  killFeed: [],
  playerId: "",
  debug: "",
};
export class GameClient {
  private socket: Socket<ToClient, ToServer>;
  private view = { ...initial };
  private world?: InterpolationManager;
  private join?: JoinRoomMessage;
  private renderer: Renderer;
  readonly controls: Controls;
  readonly audio = new AudioCue();
  private settings = defaults;
  private request = 0;
  private timeout?: number;
  private probes: number;
  private lastProbe = 0;
  private lastFrame = 0;
  private lastHud = 0;
  private seq = 0;
  private sentAt = -Infinity;
  private lastDir = Infinity;
  private lastBoost = false;
  private debug =
    process.env.NODE_ENV === "development" &&
    new URLSearchParams(location.search).has("debug");
  private timings: number[] = [];
  private changes: number[] = [];
  private jumps: number[] = [];
  private stats = {
    start: 0,
    frames: 0,
    updates: 0,
    rx: 0,
    tx: 0,
    inputs: 0,
    avg: 0,
    tick: 0,
  };
  private gap = false;
  private ended = 0;
  constructor(
    canvas: HTMLCanvasElement,
    private update: (v: View) => void,
  ) {
    this.renderer = new Renderer(canvas);
    this.controls = new Controls(
      canvas,
      () => this.view.status === "playing",
      () => this.leave(),
      () => {
        if (this.world && this.lastBoost && this.socket.connected)
          this.steer(this.world, performance.now());
      },
    );
    const session = Array.from(
      crypto.getRandomValues(new Uint8Array(32)),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("");
    // The web build talks to the server that served the page; the Android app
    // has no such server, so its build bakes in NEXT_PUBLIC_SERVER_URL.
    const options = {
      transports: ["websocket"],
      auth: { session },
      autoConnect: false,
    };
    const server = process.env.NEXT_PUBLIC_SERVER_URL;
    const socket = (this.socket = server ? io(server, options) : io(options));
    socket.on("connect", () => {
      this.patch({ connected: true, error: "" });
      this.probe();
      if (this.join) this.sendJoin();
    });
    socket.on("connect_error", () =>
      this.patch({ connected: false, error: "Server unavailable. Retrying…" }),
    );
    socket.on("disconnect", (reason) => {
      this.clear();
      if (reason === "io server disconnect") {
        this.join = undefined;
        this.patch({
          status: "lobby",
          connected: false,
          ping: null,
          error: "Session ended. Reconnect to play.",
        });
      } else
        this.patch({
          connected: false,
          ping: null,
          status: this.join ? "reconnecting" : "lobby",
        });
    });
    socket.on("pong", () => {
      const sample = Math.round(performance.now() - this.lastProbe);
      const prev = this.view.ping;
      const ping =
        prev === null
          ? sample
          : Math.round(
              prev + Math.max(-24, Math.min(32, sample - prev)) * 0.35,
            );
      if (this.world) this.world.rtt = ping;
      this.patch({ ping });
    });
    socket.on("join-error", (error) => {
      this.join = undefined;
      this.clear();
      this.patch({ status: "lobby", error });
    });
    socket.on("player-spawned", ({ playerId, snakeId }) => {
      if (!this.join) return;
      clearTimeout(this.timeout);
      this.world = new InterpolationManager(snakeId);
      this.world.rtt = this.view.ping ?? 0;
      this.view = { ...this.view, playerId };
    });
    socket.on("game-state", (f) => this.receive(f));
    socket.on("delta-update", (f) => this.receive(f));
    socket.on("player-died", (result) => {
      if (!this.world) return;
      this.join = undefined;
      this.ended = performance.now();
      this.renderer.explode(this.world);
      this.audio.death();
      navigator.vibrate?.(120);
      this.patch({ status: "dead", result, streak: undefined, powerup: undefined });
      clearTimeout(this.timeout);
      this.timeout = window.setTimeout(() => {
        this.clear();
        this.patch({ status: "lobby" });
      }, 650);
    });
    this.probes = window.setInterval(() => this.probe(), 600);
    socket.connect();
  }
  private probe() {
    if (this.socket.connected) {
      this.lastProbe = performance.now();
      this.socket.emit("ping");
    }
  }
  private patch(v: Partial<View>) {
    this.view = { ...this.view, ...v };
    this.update(this.view);
  }
  setMinimap(canvas: HTMLCanvasElement | null) {
    this.renderer.setMinimap(canvas);
  }
  configure(value: Settings) {
    this.settings = value;
    this.audio.configure(value);
  }
  play(playerName: string, { id: skinId, custom }: Outfit, roomId?: string) {
    if (this.join) return;
    this.audio.unlock();
    this.join = {
      playerName,
      skinId,
      custom,
      ...(roomId ? { roomId } : {}),
    };
    this.patch({
      status: "joining",
      error: "",
      board: [],
      killFeed: [],
      streak: undefined,
      powerup: undefined,
      result: undefined,
    });
    if (this.socket.connected) this.sendJoin();
    else this.socket.connect();
  }
  retry() {
    this.socket.connect();
  }
  private sendJoin() {
    if (!this.join) return;
    clearTimeout(this.timeout);
    this.socket.emit("join-room", this.join);
    this.timeout = window.setTimeout(() => {
      this.leave();
      this.patch({ error: "Joining took too long. Please try again." });
    }, 8000);
  }
  private receive(frame: Snapshot) {
    const world = this.world;
    if (!world || !this.join) return;
    const now = performance.now(),
      first = !world.frame,
      old = world.frame;
    if (world.frame?.tick === frame.base)
      for (const id of frame.eliminated ?? []) {
        const lost = world.tracks.get(id);
        if (lost) this.renderer.dissolve(lost);
      }
    const result = world.apply(frame, now);
    if (result === "gap" && !this.gap) {
      this.socket.emit("resync");
      this.gap = true;
    }
    if (result !== "ok" || !world.local) return;
    this.gap = false;
    if (this.debug) {
      if (this.changes.length < 240) this.changes.push(world.correction);
      this.stats.rx += JSON.stringify(frame).length;
      this.stats.updates++;
    }
    if (frame.leaderboard)
      this.view = { ...this.view, board: frame.leaderboard };
    if (frame.killFeed?.length) {
      this.view = {
        ...this.view,
        killFeed: [...this.view.killFeed, ...frame.killFeed].slice(-3),
      };
    }
    if (frame.activePowerup && !this.view.powerup) {
      this.audio.powerup();
      navigator.vibrate?.(35);
    }
    if (frame.kills > this.lastKills) {
      this.lastKills = frame.kills;
      if (frame.kills >= 2) {
        const names = [
          "",
          "",
          "DOUBLE KO!",
          "TRIPLE KO!",
          "RAMPAGE!",
          "UNSTOPPABLE!",
        ];
        this.streakText = names[Math.min(frame.kills, 5)];
        this.streakUntil = now + 2200;
        this.audio.streak(frame.kills);
        navigator.vibrate?.([35, 25, 55]);
      } else {
        navigator.vibrate?.(30);
      }
    }
    if (first) {
      this.lastKills = 0;
      this.streakText = undefined;
      clearTimeout(this.timeout);
      this.renderer.reset(now);
      this.controls.reset();
      this.lastFrame = now;
      this.lastHud = 0;
      this.stats.start = now;
      this.stats.tick = frame.tick;
      this.audio.spawn();
      this.patch({ status: "playing" });
      this.request = requestAnimationFrame(this.render);
    } else if (old && frame.score > old.score) {
      const kill = old.kills !== frame.kills;
      this.audio.pickup(kill);
      this.renderer.pickup(world.local, frame.score - old.score, now, kill);
    }
  }
  private lastKills = 0;
  private streakText?: string;
  private streakUntil = 0;
  private steer(world: InterpolationManager, now: number) {
    world.direction = this.controls.direction(
      this.renderer.screen,
      world.direction,
    );
    world.boost = this.controls.boost;
    this.audio.boost(
      world.boost && (world.local?.samples.at(-1)?.length ?? 0) > G.MIN_LENGTH,
    );
    const elapsed = now - this.sentAt;
    const changed = world.boost !== this.lastBoost;
    if (elapsed < 1000 / N.INPUT_RATE && !changed) return;
    if (
      !changed &&
      Math.abs(wrapAngle(world.direction - this.lastDir)) < 0.003 &&
      elapsed < 350
    )
      return;
    const cmd = {
      seq: ++this.seq,
      direction: world.direction,
      isBoosting: world.boost,
    };
    world.remember(cmd, now);
    this.socket.emit("input", cmd);
    this.sentAt = now;
    this.lastDir = cmd.direction;
    this.lastBoost = cmd.isBoosting;

    if (this.debug) {
      this.stats.tx += JSON.stringify(cmd).length;
      this.stats.inputs++;
    }
  }
  private render = (now: number) => {
    const world = this.world;
    if (!world?.local || !world.frame) return;
    const ms = Math.max(0.1, now - this.lastFrame);
    this.lastFrame = now;
    const dead = this.view.status === "dead";
    if (!dead) this.steer(world, now);
    this.renderer.draw(
      world,
      now,
      Math.min(0.1, ms / 1000),
      this.settings,
      dead,
      this.debug,
    );
    if (this.debug) this.measure(world, now, ms);
    if (!dead && now - this.lastHud >= 100) {
      const { score, kills, count, rank, activePowerup } = world.frame;
      const p = world.local.samples.at(-1)!;
      if (this.streakText && now > this.streakUntil) this.streakText = undefined;
      this.patch({
        score,
        kills,
        count,
        rank,
        length: Math.floor(p.mass ?? p.length),
        boost: p.isBoosting,
        shield: world.local.shield,
        powerup: activePowerup
          ? { kind: activePowerup[0], seconds: activePowerup[1] }
          : undefined,
        streak: this.streakText,
      });
      this.lastHud = now;
    }
    if (!dead || now - this.ended < 650)
      this.request = requestAnimationFrame(this.render);
  };
  private measure(w: InterpolationManager, now: number, ms: number) {
    const s = this.stats,
      sec = (now - s.start) / 1000;
    this.timings.push(ms);
    this.jumps.push(this.renderer.remoteJump);
    s.frames++;
    if (sec < 1) return;
    const mem = (
      performance as Performance & { memory?: { usedJSHeapSize: number } }
    ).memory;
    const fps = s.frames / sec;
    const avg = s.avg ? s.avg * 0.8 + fps * 0.2 : fps;
    const n = Math.round;
    function p95(xs: number[]) {
      const value = xs.sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] ?? 0;
      xs.length = 0;
      return value.toFixed(2);
    }
    this.view = {
      ...this.view,
      debug: [
        "FPS " + n(fps) + " / avg " + n(avg) + " / " + ms.toFixed(1) + " ms",
        "p95 frame " +
          p95(this.timings) +
          " ms / arrival " +
          n(w.interval) +
          " ms",
        "p95 correction " +
          p95(this.changes) +
          " / peer excess " +
          p95(this.jumps) +
          " u",
        "Body RMS " +
          this.renderer.spacingError.toFixed(3) +
          " / camera " +
          this.renderer.cameraError.toFixed(1) +
          " u",
        "RTT " + this.view.ping + " ms / jitter " + n(w.jitter) + " ms",
        "Sim " +
          n((w.frame!.tick - s.tick) / sec) +
          " Hz / " +
          (w.frame?.tickMs ?? 0).toFixed(2) +
          " ms",
        "Snapshots " +
          n(s.updates / sec) +
          "/s / inputs " +
          n(s.inputs / sec) +
          "/s",
        "RX " +
          n(s.rx / sec / 1000) +
          " / TX " +
          (s.tx / sec / 1000).toFixed(1) +
          " kB/s",
        "Players " + w.frame?.count + " / visible " + this.renderer.visible,
        "Buffer " +
          n(w.delay) +
          " ms / " +
          w.local?.samples.length +
          " samples",
        "Ack " +
          w.frame?.ack +
          " / " +
          this.seq +
          " / corrections " +
          w.corrections +
          " (" +
          w.correction.toFixed(1) +
          " u)",
        mem ? "JS heap " + n(mem.usedJSHeapSize / 1e6) + " MB" : "",
      ].join("\n"),
    };
    this.stats = {
      start: now,
      avg,
      tick: w.frame!.tick,
      updates: 0,
      frames: 0,
      inputs: 0,
      rx: 0,
      tx: 0,
    };
  }
  private clear() {
    this.audio.stopRound();
    cancelAnimationFrame(this.request);
    clearTimeout(this.timeout);
    this.controls.reset();
    this.world = undefined;
    this.seq = 0;
    this.sentAt = -Infinity;
    this.timings.length = this.changes.length = this.jumps.length = 0;
    this.lastDir = Infinity;
    this.lastBoost = false;
    this.gap = false;
  }
  leave() {
    this.clear();
    this.join = undefined;
    if (this.socket.connected) this.socket.emit("leave");
    this.patch({ status: "lobby", result: undefined });
  }
  close() {
    this.clear();
    clearInterval(this.probes);
    this.controls.close();
    this.audio.close();
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}
