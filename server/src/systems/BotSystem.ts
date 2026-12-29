import type { GameState } from "../core/GameState";
import { Player } from "../entities/Player";
import { Snake } from "../entities/Snake";
import type { ISystem } from "../types/game.types";
import { GAME_CONFIG as G } from "../config/game.config";
import { SKINS } from "../config/cosmetics";
import { randomAngle, randomElement, randomPosition } from "../utils/random";
import { distanceSquared } from "../utils/math";
import { perSegment, snakeScale, wrapAngle } from "../utils/motion";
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
  "Titan",
  "Apex",
  "Onyx",
  "Hydra",
];

interface BotBrain {
  offset: number;
  preferredTurn: 1 | -1;
  wanderPhase: number;
  wanderSpeed: number;
  wanderDir: number;
  aggression: number;
  boostTicks: number;
  evadeTicks: number;
  evadeDir: number;
}

const CANDIDATE_OFFSETS = [0, 0.38, -0.38, 0.78, -0.78, 1.22, -1.22, 1.75, -1.75];

function botSpawn(state: GameState) {
  let best = randomPosition(state.worldSize, 750);
  let clearance = -1;
  for (let i = 0; i < 14; i++) {
    const pos = randomPosition(state.worldSize, 750);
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
    if (clearance > 320 ** 2) break;
  }
  return best;
}

/**
 * Keeps live arenas feeling alive like slither.io by maintaining AI snakes
 * with natural gliding curves, forward ray-sector obstacle avoidance,
 * death-loot feasting, and opportunistic cut-offs.
 */
export class BotSystem implements ISystem {
  public name = "BotSystem";
  private botIds = new Set<string>();
  private brains = new Map<string, BotBrain>();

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
        this.brains.delete(id);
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
      this.brains.delete(first);
    }

    // Spawn bots gradually so the arena populates immediately without tick spikes.
    if (state.players.size < this.targetPopulation && state.currentTick % 12 === 0) {
      this.spawnBot(state);
    }

    for (const id of this.botIds) {
      const snake = state.getSnakeByPlayerId(id);
      const brain = this.brains.get(id);
      if (!snake || !snake.isAlive || !brain) continue;
      if ((state.currentTick + brain.offset) % 2 !== 0) continue;
      this.steerBot(snake, brain);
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
    this.brains.clear();
  }

  private spawnBot(state: GameState): void {
    const playerId = "bot-" + state.nextId();
    const name = randomElement(BOT_NAMES) + Math.floor(Math.random() * 90 + 10);
    const skin = randomElement(SKINS);
    const player = new Player(playerId, "bot:" + playerId, name);
    const dir = randomAngle();
    const snake = new Snake(
      state.nextId(),
      playerId,
      name,
      botSpawn(state),
      dir,
      skin.id,
    );
    // Realistic slither.io size ecosystem: small agile snakes, medium hunters, and thick bosses.
    const roll = Math.random();
    const extraMass =
      roll < 0.42
        ? Math.floor(Math.random() * 45)
        : roll < 0.8
          ? 110 + Math.floor(Math.random() * 190)
          : 420 + Math.floor(Math.random() * 680);
    if (extraMass > 0) snake.grow(extraMass);
    state.addPlayer(player);
    state.addSnake(snake);
    if (extraMass > 0) player.addScore(extraMass * G.POINTS_PER_FOOD);
    this.botIds.add(playerId);
    this.brains.set(playerId, {
      offset: Math.floor(Math.random() * 2),
      preferredTurn: Math.random() < 0.5 ? 1 : -1,
      wanderPhase: Math.random() * Math.PI * 2,
      wanderSpeed: 0.04 + Math.random() * 0.05,
      wanderDir: dir,
      aggression: Math.random(),
      boostTicks: 0,
      evadeTicks: 0,
      evadeDir: dir,
    });
  }

  private steerBot(snake: Snake, brain: BotBrain): void {
    const scale = snakeScale(snake.mass);
    const headR = G.HEAD_RADIUS * scale;
    const lookAhead = 175 + (snake.isBoosting ? 75 : 0) + scale * 32;
    const cx = G.WORLD_WIDTH / 2;
    const cy = G.WORLD_HEIGHT / 2;
    const dxCenter = cx - snake.head.x;
    const dyCenter = cy - snake.head.y;
    const distFromCenter = Math.hypot(dxCenter, dyCenter);

    if (brain.boostTicks > 0) brain.boostTicks--;
    if (brain.evadeTicks > 0) brain.evadeTicks--;

    // 1. Smoothly steer inward before hitting the circular boundary.
    if (distFromCenter > G.MAP_RADIUS - 320) {
      const toCenter = Math.atan2(dyCenter, dxCenter);
      const urgency = Math.min(
        1,
        (distFromCenter - (G.MAP_RADIUS - 320)) / 200,
      );
      const blended = wrapAngle(
        snake.direction + wrapAngle(toCenter - snake.direction) * (0.4 + 0.6 * urgency),
      );
      snake.targetDirection = blended;
      snake.wantsBoost = distFromCenter > G.MAP_RADIUS - 130 && snake.mass > 35;
      return;
    }

    // 2. Collect nearby threat points (rival segments + predicted enemy heads).
    const threats: Array<{ x: number; y: number; r: number }> = [];
    let huntTarget: { angle: number; dist: number } | null = null;
    const nearbySnakes = this.grid.getSnakesInRadius(snake.head, lookAhead + 80);
    for (const other of nearbySnakes) {
      if (other === snake || !other.isAlive) continue;
      const otherScale = snakeScale(other.mass);
      const segPad = headR + G.SEGMENT_RADIUS * otherScale + 22;

      // Project rival head slightly forward so bots dodge incoming boosters.
      const leadDist = other.isBoosting ? 42 : 20;
      const hx = other.head.x + Math.cos(other.direction) * leadDist;
      const hy = other.head.y + Math.sin(other.direction) * leadDist;
      threats.push({ x: hx, y: hy, r: headR + G.HEAD_RADIUS * otherScale + 30 });

      const step = Math.max(perSegment, perSegment * 2);
      for (let i = other.trail.length - 1; i >= 0; i -= step) {
        const pt = other.trail[i];
        const dx = pt.x - snake.head.x;
        const dy = pt.y - snake.head.y;
        if (dx * dx + dy * dy <= (lookAhead + segPad) ** 2) {
          threats.push({ x: pt.x, y: pt.y, r: segPad });
        }
      }

      // Check cut-off / hunt opportunity if aggressive & big enough.
      if (brain.aggression > 0.55 && snake.mass > 80 && !other.protected) {
        const hdx = other.head.x - snake.head.x;
        const hdy = other.head.y - snake.head.y;
        const hd = Math.hypot(hdx, hdy);
        if (hd > 95 && hd < 270) {
          // Aim slightly ahead of rival's nose to cut across their lane.
          const cutX = other.head.x + Math.cos(other.direction) * 85 - snake.head.x;
          const cutY = other.head.y + Math.sin(other.direction) * 85 - snake.head.y;
          const cutAngle = Math.atan2(cutY, cutX);
          if (Math.abs(wrapAngle(cutAngle - snake.direction)) < 1.05) {
            if (!huntTarget || hd < huntTarget.dist) {
              huntTarget = { angle: cutAngle, dist: hd };
            }
          }
        }
      }
    }

    // Score candidate steering angles against forward threats & wall.
    const scoreAngle = (angle: number): number => {
      const fx = Math.cos(angle);
      const fy = Math.sin(angle);
      let clearance = lookAhead;
      for (let i = 0; i < threats.length; i++) {
        const t = threats[i];
        const rx = t.x - snake.head.x;
        const ry = t.y - snake.head.y;
        const proj = rx * fx + ry * fy;
        if (proj < -12 || proj > lookAhead) continue;
        const perp = Math.abs(rx * -fy + ry * fx);
        if (perp < t.r) {
          const hitDist = Math.max(0, proj - t.r * 0.5);
          if (hitDist < clearance) clearance = hitDist;
        }
      }
      // Also check projected boundary distance.
      const endX = snake.head.x + fx * lookAhead;
      const endY = snake.head.y + fy * lookAhead;
      const endR = Math.hypot(endX - cx, endY - cy);
      if (endR > G.MAP_RADIUS - 70) {
        clearance = Math.min(clearance, Math.max(0, G.MAP_RADIUS - 70 - distFromCenter));
      }
      return clearance;
    };

    const straightClear = scoreAngle(snake.direction);
    const dangerDist = 135 + scale * 25;

    // 3. Evade smoothly if our forward lane is blocked.
    if (straightClear < dangerDist) {
      let bestAngle = snake.direction + brain.preferredTurn * 1.1;
      let bestScore = -Infinity;
      for (const offset of CANDIDATE_OFFSETS) {
        if (offset === 0) continue;
        const cand = wrapAngle(snake.direction + offset);
        const clear = scoreAngle(cand);
        // Prefer committing to preferredTurn and minimizing violent flips.
        const turnBonus =
          Math.sign(offset) === brain.preferredTurn ? 12 : 0;
        const continuity =
          brain.evadeTicks > 0 &&
          Math.abs(wrapAngle(cand - brain.evadeDir)) < 0.7
            ? 24
            : 0;
        const total = clear + turnBonus + continuity - Math.abs(offset) * 14;
        if (total > bestScore) {
          bestScore = total;
          bestAngle = cand;
        }
      }
      brain.evadeTicks = 8;
      brain.evadeDir = bestAngle;
      snake.targetDirection = bestAngle;
      // Only boost away if immediate threat is very close and escape lane is wide open.
      snake.wantsBoost =
        straightClear < 75 &&
        bestScore > 125 &&
        snake.mass > 32;
      return;
    }

    // 4. Seek glowing food orbs (strongly prioritizing big death-loot orbs!).
    const foodSearch = 380;
    const nearbyFood = this.grid.getFoodInRadius(snake.head, foodSearch);
    let bestFoodScore = -1;
    let bestFoodAngle = snake.direction;
    let bestFoodDist = Infinity;
    let bestFoodValue = 0;

    for (const f of nearbyFood) {
      const dx = f.position.x - snake.head.x;
      const dy = f.position.y - snake.head.y;
      const d = Math.hypot(dx, dy);
      if (d < 12) continue;
      const angle = Math.atan2(dy, dx);
      const turnCost = Math.abs(wrapAngle(angle - snake.direction));
      // Prefer food roughly ahead so snakes glide smoothly into orbs.
      const forwardFactor = 1 / (1 + turnCost * 0.85);
      const worth = Math.pow(f.value, 1.35) + f.radius * 0.15;
      const score = (worth * forwardFactor) / (d + 50);
      if (score > bestFoodScore) {
        bestFoodScore = score;
        bestFoodAngle = angle;
        bestFoodDist = d;
        bestFoodValue = f.value;
      }
    }

    // Feast on big death-loot trails with a burst of boost when safe!
    if (bestFoodScore > 0 && (bestFoodValue >= 2 || bestFoodScore > 0.012)) {
      if (scoreAngle(bestFoodAngle) > 135) {
        snake.targetDirection = bestFoodAngle;
        const feastBoost =
          bestFoodValue >= 3 &&
          bestFoodDist > 45 &&
          bestFoodDist < 300 &&
          Math.abs(wrapAngle(bestFoodAngle - snake.direction)) < 0.7 &&
          snake.mass > 45;
        if (feastBoost) brain.boostTicks = Math.max(brain.boostTicks, 6);
        snake.wantsBoost = brain.boostTicks > 0 && snake.mass > 35;
        return;
      }
    }

    // 5. Opportunistic cut-off move if safe ahead.
    if (huntTarget && scoreAngle(huntTarget.angle) > 145 && snake.mass > 90) {
      snake.targetDirection = huntTarget.angle;
      brain.boostTicks = Math.max(brain.boostTicks, 8);
      snake.wantsBoost = snake.mass > 55;
      return;
    }

    // 6. Smooth organic gliding/wandering (sweeping curves, zero white-noise jitter).
    brain.wanderPhase += brain.wanderSpeed;
    const curve =
      Math.sin(brain.wanderPhase) * 0.065 +
      Math.sin(brain.wanderPhase * 0.37) * 0.035;
    brain.wanderDir = wrapAngle(snake.direction + curve);
    snake.targetDirection = brain.wanderDir;
    snake.wantsBoost = brain.boostTicks > 0 && snake.mass > 45;
  }
}
