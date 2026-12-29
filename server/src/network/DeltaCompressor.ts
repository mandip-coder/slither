import { perSegment } from "../utils/motion";
import type { GameLoop } from "../core/GameLoop";
import type { Player } from "../entities/Player";
import type { Snake } from "../entities/Snake";
import type { Snapshot, Motion } from "../types/network.types";
import { NETWORK_CONFIG as N } from "../config/network.config";
import { SKINS } from "../config/cosmetics";

type SeenCell = { version: number; positions: Map<string, number> };
const quantize = (v: number) => Math.round(v * N.COORD_SCALE);
// One cursor per connected player. Advance only on ordered, writable sends.
export class DeltaCompressor {
  private tick: number | null = null;
  private steps = new Map<string, number>();
  private cells = new Map<number, SeenCell>();
  private board: unknown;
  build(room: GameLoop, player: Player, local: Snake): Snapshot {
    const grid = room.getSpatialGrid(),
      state = room.getGameState();
    const frame: Snapshot = {
      tick: state.currentTick,
      base: this.tick,
      ack: player.ack,
      snakes: [],
      added: [],
      food: [],
      removed: [],
      count: state.snakes.size,
      score: player.score,
      kills: player.kills,
      rank: player.rank,
    };
    const nearby = grid.getSnakesInRadius(local.head, N.VIEWPORT_RADIUS);
    nearby.add(local);
    const next = new Map<string, number>();
    for (const s of nearby) {
      const old = this.steps.get(s.id);
      if (old === undefined) {
        const index = Math.max(
          0,
          SKINS.findIndex((k) => k.id === s.skinId),
        );
        frame.added.push(
          s.custom ? [s.id, s.name, index, s.custom] : [s.id, s.name, index],
        );
      }
      const points: number[] = [];
      const count = old === undefined ? s.trail.length : s.distanceSteps - old;
      // Seed every sixth point on entry, plus the end. Subsequent samples are exact.
      for (
        let i = Math.max(0, s.trail.length - count);
        i < s.trail.length;
        i += old === undefined ? perSegment : 1
      ) {
        points.push(quantize(s.trail[i].x), quantize(s.trail[i].y));
      }
      if (old === undefined && (count - 1) % perSegment !== 0)
        points.push(quantize(s.head.x), quantize(s.head.y));
      const motion: Motion = [
        s.id,
        quantize(s.head.x),
        quantize(s.head.y),
        Math.round(s.direction * 10000),
        Math.round(s.length * 100),
        +s.isBoosting,
        +s.protected,
        s.trail.length,
        points,
        Math.round(s.mass * 100),
      ];
      frame.snakes.push(motion);
      next.set(s.id, s.distanceSteps);
    }
    for (const id of state.eliminated)
      if (this.steps.has(id)) (frame.eliminated ??= []).push(id);
    this.steps = next;
    // Unchanged cells reuse their cursor. Only diff food when the cell changes.
    const cells = new Map<number, SeenCell>();
    grid.visitFood(local.head, N.VIEWPORT_RADIUS, (key, cell) => {
      const prev = this.cells.get(key);
      if (prev?.version === cell.version) {
        cells.set(key, prev);
        return;
      }
      const positions = new Map<string, number>();
      for (const f of cell.items) {
        const x = quantize(f.position.x),
          y = quantize(f.position.y),
          packed = (x + 0x20000) * 0x100000 + (y + 0x20000);
        positions.set(f.id, packed);
        if (packed !== prev?.positions.get(f.id))
          frame.food.push([f.id, x, y, Math.round(f.radius * 10), f.color]);
      }
      cells.set(key, { version: cell.version, positions });
    });
    for (const [key, prev] of this.cells) {
      const current = cells.get(key);
      if (current !== prev)
        for (const id of prev.positions.keys())
          if (!current?.positions.has(id)) frame.removed.push(id);
    }
    this.cells = cells;
    const board = room.getScoreSystem().getLeaderboard();
    if (this.board !== board) {
      frame.leaderboard = board;
      this.board = board;
    }
    if (frame.base === null || state.currentTick % 3 === 0) {
      const leaderId = board[0]?.playerId;
      const radar: number[] = [];
      for (const s of state.snakes.values()) {
        if (!s.isAlive || s.id === local.id) continue;
        const nx = Math.max(
          0,
          Math.min(255, Math.round((s.head.x / state.worldSize.width) * 255)),
        );
        const ny = Math.max(
          0,
          Math.min(255, Math.round((s.head.y / state.worldSize.height) * 255)),
        );
        const tier =
          s.playerId === leaderId
            ? 3
            : s.mass >= 400
              ? 2
              : s.mass >= 140
                ? 1
                : 0;
        radar.push(nx, ny, tier);
      }
      frame.radar = radar;
    }
    if (state.powerups.size > 0) {
      frame.powerups = Array.from(state.powerups.values()).map((p) => [
        p.id,
        quantize(p.x),
        quantize(p.y),
        p.kind,
      ]);
    }
    if (local.magnetTicks > 0) {
      frame.activePowerup = [0, Math.ceil(local.magnetTicks / 60)];
    } else if (local.doubleTicks > 0) {
      frame.activePowerup = [1, Math.ceil(local.doubleTicks / 60)];
    } else if (local.bonusShieldTicks > 0) {
      frame.activePowerup = [2, Math.ceil(local.bonusShieldTicks / 60)];
    }
    const prevTick = this.tick ?? -1;
    const newKills = state.recentKills.filter((k) => k.tick > prevTick);
    if (newKills.length > 0) {
      frame.killFeed = newKills.map(({ killer, victim, bounty }) => ({
        killer,
        victim,
        ...(bounty ? { bounty: true } : {}),
      }));
    }
    const newPings = state.deathPings.filter((p) => p.tick > prevTick);
    if (newPings.length > 0) {
      frame.deathPings = newPings.flatMap((p) => [p.nx, p.ny]);
    }
    if (process.env.NODE_ENV === "development")
      frame.tickMs = room.getPerformanceMonitor().getAverageTickTime();
    this.tick = frame.tick;
    return frame;
  }
  get lastTick() {
    return this.tick;
  }
}
