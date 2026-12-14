import type { GameState } from "../core/GameState";
import type { Snake } from "../entities/Snake";
import { SpatialGrid } from "./SpatialGrid";
import { distanceSquared, distanceToSegmentSquared } from "../utils/math";
import { GAME_CONFIG as G } from "../config/game.config";
import { perSegment, stride } from "../utils/motion";

export class CollisionSystem {
  name = "CollisionSystem";
  constructor(private grid: SpatialGrid) {}
  update(_dt: number, state: GameState) {
    this.grid.rebuild(state.snakes);
    // Evaluate all hits against one live set before applying any deaths.
    const hits = new Map<Snake, Snake>();
    for (const snake of state.snakes.values()) {
      if (!snake.isAlive || snake.protected) continue;
      for (const other of this.grid.getSnakesInRadius(
        snake.head,
        2 * G.HEAD_RADIUS,
      )) {
        if (other === snake || other.protected) continue;
        if (this.hits(snake, other)) {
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
      const reach =
        G.HEAD_RADIUS + G.FOOD_MAX_SIZE + 4 + stride * G.BOOST_MULTIPLIER;
      for (const item of this.grid.getFoodInRadius(snake.head, reach)) {
        if (
          distanceToSegmentSquared(item.position, snake.previous, snake.head) >
          (G.HEAD_RADIUS + item.radius) ** 2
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
  private hits(snake: Snake, other: Snake) {
    if (distanceSquared(snake.head, other.head) <= (2 * G.HEAD_RADIUS) ** 2)
      return true;
    const trail = other.trail;
    for (let i = trail.length - 1; i > 0; i -= perSegment) {
      if (
        distanceToSegmentSquared(
          snake.head,
          trail[i],
          trail[Math.max(0, i - perSegment)],
        ) <=
        (G.HEAD_RADIUS + G.SEGMENT_RADIUS) ** 2
      )
        return true;
    }
    return false;
  }
}
