import type { GameState } from "../core/GameState";
import type { Snake } from "../entities/Snake";
import { SpatialGrid } from "./SpatialGrid";
import { distanceToSegmentSquared } from "../utils/math";
import { GAME_CONFIG as G } from "../config/game.config";
import {
  MAX_SNAKE_SCALE,
  perSegment,
  snakeScale,
  stride,
} from "../utils/motion";

const HIT_PAD = 0.7;

export class CollisionSystem {
  name = "CollisionSystem";
  constructor(private grid: SpatialGrid) {}
  update(_dt: number, state: GameState) {
    this.grid.rebuild(state.snakes);
    // Evaluate all hits against one live set before applying any deaths.
    const hits = new Map<Snake, Snake>();
    for (const snake of state.snakes.values()) {
      if (!snake.isAlive || snake.protected) continue;
      const headR = G.HEAD_RADIUS * snakeScale(snake.mass) + HIT_PAD;
      const queryR =
        headR +
        G.HEAD_RADIUS * MAX_SNAKE_SCALE +
        HIT_PAD +
        stride * G.BOOST_MULTIPLIER;
      for (const other of this.grid.getSnakesInRadius(snake.head, queryR)) {
        if (other === snake || other.protected) continue;
        if (this.hits(snake, other, headR)) {
          hits.set(snake, other);
          break;
        }
      }
    }
    let leaderId: string | undefined;
    let topScore = 0;
    for (const p of state.players.values()) {
      if (p.snakeId && p.score > topScore) {
        topScore = p.score;
        leaderId = p.id;
      }
    }
    for (const [snake, killer] of hits) {
      snake.die(killer.name);
      const bounty = Boolean(leaderId && snake.playerId === leaderId && killer.playerId !== leaderId);
      const player = state.players.get(killer.playerId);
      if (player && !hits.has(killer)) {
        player.kills++;
        player.addScore(G.POINTS_PER_KILL + (bounty ? G.BOUNTY_BONUS : 0));
      }
      state.recentKills.push({
        killer: killer.name,
        victim: snake.name,
        bounty,
        tick: state.currentTick,
      });
      if (state.recentKills.length > 12) state.recentKills.shift();
    }
    for (const snake of state.snakes.values()) {
      if (!snake.isAlive) continue;
      const headR = G.HEAD_RADIUS * snakeScale(snake.mass);
      const reach =
        headR + G.FOOD_MAX_SIZE + 4 + stride * G.BOOST_MULTIPLIER;
      const mult = snake.doubleTicks > 0 ? 2 : 1;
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
          ?.addScore(item.value * G.POINTS_PER_FOOD * mult);
      }
      if (state.powerups.size > 0) {
        const pickSq = (headR + 18) ** 2;
        for (const [pid, pu] of state.powerups) {
          if (distanceToSegmentSquared(pu, snake.previous, snake.head) <= pickSq) {
            state.powerups.delete(pid);
            if (pu.kind === 0) snake.magnetTicks = G.POWERUP_DURATION_TICKS;
            else if (pu.kind === 1) snake.doubleTicks = G.POWERUP_DURATION_TICKS;
            else snake.bonusShieldTicks = Math.round(G.POWERUP_DURATION_TICKS * 0.5);
          }
        }
      }
    }
  }
  private hits(snake: Snake, other: Snake, headR: number) {
    const otherScale = snakeScale(other.mass);
    const otherHeadR = G.HEAD_RADIUS * otherScale + HIT_PAD;
    if (
      distanceToSegmentSquared(other.head, snake.previous, snake.head) <=
      (headR + otherHeadR) ** 2
    )
      return true;
    const bodyHitSq = (headR + G.SEGMENT_RADIUS * otherScale + HIT_PAD) ** 2;
    const mid = {
      x: (snake.previous.x + snake.head.x) * 0.5,
      y: (snake.previous.y + snake.head.y) * 0.5,
    };
    const trail = other.trail;
    for (let i = trail.length - 1; i > 0; i -= perSegment) {
      const a = trail[i];
      const b = trail[Math.max(0, i - perSegment)];
      if (
        distanceToSegmentSquared(mid, a, b) <= bodyHitSq ||
        distanceToSegmentSquared(snake.head, a, b) <= bodyHitSq
      )
        return true;
    }
    return false;
  }
}
