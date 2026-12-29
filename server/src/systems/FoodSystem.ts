import { perSegment, snakeScale } from "../utils/motion";
import { GameState } from "../core/GameState";
import { ISystem } from "../types/game.types";
import { Food } from "../entities/Food";
import { randomPosition, randomElement, randomFloat } from "../utils/random";
import { GAME_CONFIG } from "../config/game.config";
import { distanceSquared } from "../utils/math";
import { SpatialGrid } from "./SpatialGrid";

/**
 * Food system - manages food spawning, cleanup, and death-to-food conversion
 */
export class FoodSystem implements ISystem {
  public name = "FoodSystem";
  private targetFoodCount: number;
  private spatialGrid: SpatialGrid;

  constructor(
    spatialGrid: SpatialGrid,
    targetFoodCount: number = GAME_CONFIG.FOOD_COUNT,
  ) {
    this.targetFoodCount = targetFoodCount;
    this.spatialGrid = spatialGrid;
  }

  update(deltaTime: number, gameState: GameState): void {
    // Process dead snakes (convert to food)
    this.processDeadSnakes(gameState);

    // Boosting snakes leave a trail of glowing pellets behind their tail
    this.dropBoostFood(gameState);

    // Apply magnet effect (food pulled to snakes)
    this.applyMagnetEffect(gameState, deltaTime);

    // Spawn new food if needed
    this.spawnFood(gameState);

    // Spawn rare arena power-ups (magnet, 2x score, shield)
    this.spawnPowerups(gameState);
  }

  private dropBoostFood(state: GameState): void {
    if (state.food.size >= GAME_CONFIG.FOOD_LIMIT) return;
    for (const snake of state.snakes.values()) {
      if (
        !snake.isAlive ||
        !snake.isBoosting ||
        snake.ticks % 18 !== 0 ||
        snake.trail.length < 2
      )
        continue;
      const tail = snake.trail[0];
      if (
        (tail.x - GAME_CONFIG.MAP_RADIUS) ** 2 +
          (tail.y - GAME_CONFIG.MAP_RADIUS) ** 2 >
        (GAME_CONFIG.MAP_RADIUS - 20) ** 2
      )
        continue;
      const drop = new Food(
        state.nextId(),
        {
          x: tail.x + randomFloat(-6, 6),
          y: tail.y + randomFloat(-6, 6),
        },
        GAME_CONFIG.FOOD_VALUE,
        randomFloat(GAME_CONFIG.FOOD_MIN_SIZE + 1, GAME_CONFIG.FOOD_MAX_SIZE + 1),
        randomElement(GAME_CONFIG.FOOD_COLORS),
      );
      state.addFood(drop);
      this.spatialGrid.addFood(drop);
      if (state.food.size >= GAME_CONFIG.FOOD_LIMIT) break;
    }
  }

  /**
   * Apply magnet effect: Food moves towards nearby snake heads
   */
  private applyMagnetEffect(gameState: GameState, deltaTime: number): void {
    const { snakes } = gameState;
    const baseMagnet = GAME_CONFIG.MAGNET_RADIUS;
    const pulled = new Set<string>();

    for (const snake of snakes.values()) {
      if (!snake.isAlive) continue;

      const head = snake.head;
      const magnetRadius =
        baseMagnet *
        (0.7 + 0.3 * snakeScale(snake.mass)) *
        (snake.magnetTicks > 0 ? 2.5 : 1);
      const magnetRadiusSq = magnetRadius * magnetRadius;

      // Query spatial grid for potential food items
      const nearbyFood = this.spatialGrid.getFoodInRadius(head, magnetRadius);

      for (const foodItem of nearbyFood) {
        if (pulled.has(foodItem.id)) continue;
        const distSq = distanceSquared(head, foodItem.position);

        if (distSq < magnetRadiusSq && distSq > 0.000001) {
          const dist = Math.sqrt(distSq);

          // Food is inside magnet radius!
          // Exponential pull: stronger as it gets closer
          // Formula: (1 - dist/radius)^2
          const factor = 1 - dist / magnetRadius;
          const pullStrength = factor * factor; // Quadratic ease-in for smoother start

          const maxSpeed = 600;
          const minSpeed = 50;
          const speed = minSpeed + (maxSpeed - minSpeed) * pullStrength;
          const step = Math.min(dist, speed * deltaTime);

          const dx = head.x - foodItem.position.x;
          const dy = head.y - foodItem.position.y;

          foodItem.position.x += (dx / dist) * step;
          foodItem.position.y += (dy / dist) * step;

          this.spatialGrid.moveFood(foodItem);
          pulled.add(foodItem.id);
        }
      }
    }
  }

  /**
   * Convert dead snakes into food items
   * Each segment becomes a glowing food orb scaled by snake mass
   */
  private processDeadSnakes(state: GameState) {
    for (const snake of state.snakes.values()) {
      if (snake.isAlive) continue;
      const player = state.players.get(snake.playerId);
      if (player)
        player.result = {
          score: player.score,
          kills: player.kills,
          length: Math.floor(snake.mass),
          seconds: Math.floor(snake.ticks / GAME_CONFIG.TICK_RATE),
          killer: snake.killer,
        };
      const scale = snakeScale(snake.mass);
      const jitter = 6 * scale;
      for (
        let i = snake.trail.length - 1;
        i >= 0 && state.food.size < GAME_CONFIG.FOOD_LIMIT;
        i -= perSegment
      ) {
        const point = snake.trail[i];
        if (
          (point.x - GAME_CONFIG.MAP_RADIUS) ** 2 +
            (point.y - GAME_CONFIG.MAP_RADIUS) ** 2 >
          GAME_CONFIG.MAP_RADIUS ** 2
        )
          continue;
        const radius = randomFloat(
          (GAME_CONFIG.FOOD_MIN_SIZE + 2) * (0.75 + 0.25 * scale),
          (GAME_CONFIG.FOOD_MAX_SIZE + 4) * (0.75 + 0.25 * scale),
        );
        const drop = new Food(
          state.nextId(),
          {
            x: point.x + randomFloat(-jitter, jitter),
            y: point.y + randomFloat(-jitter, jitter),
          },
          Math.max(1, Math.floor(radius * 0.55)),
          Math.min(16, radius),
          randomElement(GAME_CONFIG.FOOD_COLORS),
        );
        state.addFood(drop);
        this.spatialGrid.addFood(drop);
      }
      if (snake.mass >= 120) {
        const nx = Math.max(
          0,
          Math.min(255, Math.round((snake.head.x / state.worldSize.width) * 255)),
        );
        const ny = Math.max(
          0,
          Math.min(255, Math.round((snake.head.y / state.worldSize.height) * 255)),
        );
        state.deathPings.push({ nx, ny, tick: state.currentTick });
        if (state.deathPings.length > 8) state.deathPings.shift();
      }
      state.eliminated.add(snake.id);
      state.removeSnake(snake.id);
    }
  }

  private spawnPowerups(state: GameState): void {
    while (state.recentKills.length > 0 && state.currentTick - state.recentKills[0].tick > 300) {
      state.recentKills.shift();
    }
    while (state.deathPings.length > 0 && state.currentTick - state.deathPings[0].tick > 300) {
      state.deathPings.shift();
    }
    if (state.powerups.size >= 3 || state.currentTick % 450 !== 150) return;
    const pos = this.findSafeSpawnPosition(state);
    if (!pos) return;
    const id = "pu-" + state.nextId();
    const kind = Math.floor(Math.random() * 3) as 0 | 1 | 2;
    state.powerups.set(id, { id, x: pos.x, y: pos.y, kind });
  }

  private spawnFood(gameState: GameState): void {
    const { food } = gameState;
    const currentCount = food.size;
    const needed = this.targetFoodCount - currentCount;

    // Limit spawning per tick to avoid lag spikes
    const maxSpawnPerTick = 20;
    const toSpawn = Math.min(needed, maxSpawnPerTick);

    for (let i = 0; i < toSpawn; i++) {
      const position = this.findSafeSpawnPosition(gameState);
      if (position) {
        const foodId = gameState.nextId();
        const radius = randomFloat(
          GAME_CONFIG.FOOD_MIN_SIZE,
          GAME_CONFIG.FOOD_MAX_SIZE,
        );
        const color = randomElement(GAME_CONFIG.FOOD_COLORS);

        const value = GAME_CONFIG.FOOD_VALUE;

        const newFood = new Food(foodId, position, value, radius, color);

        food.set(foodId, newFood);
        this.spatialGrid.addFood(newFood);
      }
    }
  }

  /**
   * Find a safe position to spawn food (not on snakes)
   */
  private findSafeSpawnPosition(
    gameState: GameState,
    maxAttempts: number = 10,
  ): { x: number; y: number } | null {
    const { worldSize, snakes } = gameState;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const position = randomPosition(worldSize, 50);
      let isSafe = true;

      // Quick check: only check snake heads (optimization)
      for (const snake of snakes.values()) {
        if (!snake.isAlive) continue;

        const head = snake.head;
        const dx = position.x - head.x;
        const dy = position.y - head.y;
        const distSq = dx * dx + dy * dy;
        const minDist = 100; // Minimum distance from snake head

        if (distSq < minDist * minDist) {
          isSafe = false;
          break;
        }
      }

      if (isSafe) {
        return position;
      }
    }

    // If we couldn't find a safe position, just return a random one
    return randomPosition(worldSize, 50);
  }
}
