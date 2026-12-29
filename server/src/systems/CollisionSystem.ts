import type { GameState } from "../core/GameState";
import type { Snake } from "../entities/Snake";
import { SpatialGrid } from "./SpatialGrid";
import { distanceSquared, distanceToSegmentSquared } from "../utils/math";
import { GAME_CONFIG as G } from "../config/game.config";
import {
  MAX_SNAKE_SCALE,
  perSegment,
  snakeScale,
  stride,
} from "../utils/motion";

export class CollisionSystem {
  name = "CollisionSystem";
  constructor(private grid: SpatialGrid) {}
  update(_dt: number, state: GameState) {
    this.grid.rebuild(state.snakes);
    // Evaluate all hits against one live set before applying any deaths.
    const hits = new Map<Snake, Snake>();
    for (const snake of state.snakes.values()) {
      if (!snake.isAlive || snake.protected) continue;
      const headR = G.HEAD_RADIUS * snakeScale(snake.mass);
      const queryR = headR + G.HEAD_RADIUS * MAX_SNAKE_SCALE;
      for (const other of this.grid.getSnakesInRadius(snake.head, queryR)) {
        if (other === snake || other.protected) continue;
        if (this.hits(snake, other, headR)) {
          hits.set(snake, other);
          break;
        }
      }
    }
    for (const [snake, killer] of hits) {
      snake.die(killer.name);
      const player = state.players.get(killer.playerId);
      if (player && !hits.has(killer)) {
        player.kills++;
        player.addScore(G.POINTS_PER_KILL);
      }
    }
    for (const snake of state.snakes.values()) {
      if (!snake.isAlive) continue;
      const headR = G.HEAD_RADIUS * snakeScale(snake.mass);
      const reach =
        headR + G.FOOD_MAX_SIZE + 4 + stride * G.BOOST_MULTIPLIER;
      for (const item of this.grid.getFoodInRadius(snake.head, reach)) {
        if (
          distanceToSegmentSquared(item.position, snake.previous, snake.head) >
          (headR + item.radius) ** 2
        )
          continue;
        state.removeFood(item.id);
        this.grid.removeFood(item.id);
        snake.grow(item.value);
        state.players
          .get(snake.playerId)
          ?.addScore(item.value * G.POINTS_PER_FOOD);
      }
    }
  }
  private hits(snake: Snake, other: Snake, headR: number) {
    const otherScale = snakeScale(other.mass);
    const otherHeadR = G.HEAD_RADIUS * otherScale;
    if (
      distanceSquared(snake.head, other.head) <=
      (headR + otherHeadR) ** 2
    )
      return true;
    const bodyHitSq = (headR + G.SEGMENT_RADIUS * otherScale) ** 2;
    const trail = other.trail;
    for (let i = trail.length - 1; i > 0; i -= perSegment) {
      if (
        distanceToSegmentSquared(
          snake.head,
          trail[i],
          trail[Math.max(0, i - perSegment)],
        ) <= bodyHitSq
      )
        return true;
    }
    return false;
  }
}
