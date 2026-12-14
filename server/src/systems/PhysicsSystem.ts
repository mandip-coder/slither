import type { GameState } from "../core/GameState";
import { GAME_CONFIG as G } from "../config/game.config";
export class PhysicsSystem {
  name = "PhysicsSystem";
  update(_dt: number, state: GameState) {
    for (const snake of state.snakes.values()) {
      snake.move();
      const dx = snake.head.x - G.WORLD_WIDTH / 2,
        dy = snake.head.y - G.WORLD_HEIGHT / 2;
      if (dx * dx + dy * dy > G.MAP_RADIUS ** 2) snake.die();
    }
  }
}
