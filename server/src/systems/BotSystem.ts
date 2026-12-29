import type { GameState } from "../core/GameState";
import { Player } from "../entities/Player";
import { Snake } from "../entities/Snake";
import type { ISystem } from "../types/game.types";
import { GAME_CONFIG as G } from "../config/game.config";
import { SKINS } from "../config/cosmetics";
import { randomAngle, randomElement, randomPosition } from "../utils/random";
import { distanceSquared } from "../utils/math";
import { perSegment, wrapAngle } from "../utils/motion";
import type { SpatialGrid } from "./SpatialGrid";

const BOT_NAMES = [
  "Viper",
  "Slinky",
  "Noodle",
  "Shadow",
  "Nova",
  "Zappy",
  "Cosmo",
  "Flash",
  "Ghost",
  "Blaze",
  "Frost",
  "Venom",
  "Orbit",
  "Mamba",
  "Cobra",
  "Comet",
  "Neon",
  "Dash",
  "Ziggy",
  "Pixel",
];

function botSpawn(state: GameState) {
  let best = randomPosition(state.worldSize, 700);
  let clearance = -1;
  for (let i = 0; i < 12; i++) {
    const pos = randomPosition(state.worldSize, 700);
    let closest = Infinity;
    for (const s of state.snakes.values()) {
      for (let j = s.trail.length - 1; j >= 0; j -= perSegment * 4) {
        closest = Math.min(closest, distanceSquared(pos, s.trail[j]));
      }
      if (closest <= clearance) break;
    }
    if (closest > clearance) {
      best = pos;
      clearance = closest;
    }
    if (clearance > 280 ** 2) break;
  }
  return best;
}

/**
 * Keeps live arenas feeling alive like slither.io by maintaining AI snakes
 * up to a target population (replacing bots as real players join).
 */
export class BotSystem implements ISystem {
  public name = "BotSystem";
  private botIds = new Set<string>();
  private thinkOffset = new Map<string, number>();

  constructor(
    private grid: SpatialGrid,
    private targetPopulation = 12,
  ) {}

  update(_dt: number, state: GameState): void {
    // Clean up bots that died and were removed by FoodSystem.
    for (const id of this.botIds) {
      const player = state.players.get(id);
      if (!player || !player.snakeId || !state.snakes.has(player.snakeId)) {
        state.removePlayer(id);
        this.botIds.delete(id);
        this.thinkOffset.delete(id);
      }
    }

    const humanCount = state.players.size - this.botIds.size;
    // Do not keep bots running in an empty room.
    if (humanCount <= 0) return;

    // Remove excess bots as real players fill up the arena.
    while (state.players.size > this.targetPopulation && this.botIds.size > 0) {
      const first = this.botIds.values().next().value!;
      state.removePlayer(first);
      this.botIds.delete(first);
      this.thinkOffset.delete(first);
    }

    // Spawn at most one bot per tick to avoid frame spikes.
    if (state.players.size < this.targetPopulation && state.currentTick % 15 === 0) {
      this.spawnBot(state);
    }

    for (const id of this.botIds) {
      const snake = state.getSnakeByPlayerId(id);
      if (!snake || !snake.isAlive) continue;
      const offset = this.thinkOffset.get(id) ?? 0;
      if ((state.currentTick + offset) % 6 !== 0) continue;
      this.steerBot(snake, state);
    }
  }

  isBot(playerId: string): boolean {
    return this.botIds.has(playerId);
  }

  get count(): number {
    return this.botIds.size;
  }

  clear(state: GameState): void {
    for (const id of this.botIds) state.removePlayer(id);
    this.botIds.clear();
    this.thinkOffset.clear();
  }

  private spawnBot(state: GameState): void {
    const playerId = "bot-" + state.nextId();
    const name = randomElement(BOT_NAMES) + Math.floor(Math.random() * 90 + 10);
    const skin = randomElement(SKINS);
    const player = new Player(playerId, "bot:" + playerId, name);
    const snake = new Snake(
      state.nextId(),
      playerId,
      name,
      botSpawn(state),
      randomAngle(),
      skin.id,
    );
    // Slight varied initial length so the arena has small and medium snakes right away.
    snake.grow(Math.floor(Math.random() * 65));
    state.addPlayer(player);
    state.addSnake(snake);
    this.botIds.add(playerId);
    this.thinkOffset.set(playerId, Math.floor(Math.random() * 6));
  }

  private steerBot(snake: Snake, _state: GameState): void {
    const cx = G.WORLD_WIDTH / 2;
    const cy = G.WORLD_HEIGHT / 2;
    const dxCenter = cx - snake.head.x;
    const dyCenter = cy - snake.head.y;
    const distFromCenter = Math.hypot(dxCenter, dyCenter);

    // Priority 1: Turn smoothly away from the arena boundary.
    if (distFromCenter > G.MAP_RADIUS - 260) {
      snake.targetDirection = Math.atan2(dyCenter, dxCenter);
      snake.wantsBoost = distFromCenter > G.MAP_RADIUS - 120 && snake.length > 25;
      return;
    }

    // Priority 2: Avoid nearby rival snake segments.
    let avoidX = 0;
    let avoidY = 0;
    const lookAhead = 140;
    const nearbySnakes = this.grid.getSnakesInRadius(snake.head, lookAhead);
    for (const other of nearbySnakes) {
      if (other === snake || !other.isAlive) continue;
      for (let i = other.trail.length - 1; i >= 0; i -= perSegment * 2) {
        const pt = other.trail[i];
        const dx = snake.head.x - pt.x;
        const dy = snake.head.y - pt.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < lookAhead * lookAhead && dSq > 1) {
          const weight = 1 / dSq;
          avoidX += dx * weight;
          avoidY += dy * weight;
        }
      }
    }

    if (avoidX !== 0 || avoidY !== 0) {
      snake.targetDirection = Math.atan2(avoidY, avoidX);
      snake.wantsBoost = snake.length > 35 && Math.random() < 0.08;
      return;
    }

    // Priority 3: Seek nearest high-value glowing food orb.
    const foodSearch = 280;
    const nearbyFood = this.grid.getFoodInRadius(snake.head, foodSearch);
    let bestScore = -1;
    let targetX = 0;
    let targetY = 0;
    for (const f of nearbyFood) {
      const dx = f.position.x - snake.head.x;
      const dy = f.position.y - snake.head.y;
      const d = Math.hypot(dx, dy);
      if (d < 10) continue;
      const value = f.value * 1.4 + f.radius * 0.2;
      const score = value / (d + 40);
      if (score > bestScore) {
        bestScore = score;
        targetX = f.position.x;
        targetY = f.position.y;
      }
    }

    if (bestScore > 0) {
      snake.targetDirection = Math.atan2(
        targetY - snake.head.y,
        targetX - snake.head.x,
      );
      snake.wantsBoost = bestScore > 0.045 && snake.length > 35;
      return;
    }

    // Priority 4: Gentle organic wandering.
    const wander = (Math.random() - 0.5) * 0.55;
    snake.targetDirection = wrapAngle(snake.direction + wander);
    snake.wantsBoost = false;
  }
}
