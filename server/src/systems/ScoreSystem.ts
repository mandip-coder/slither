import type { GameState } from "../core/GameState";
import type { LeaderboardEntry } from "../types/game.types";
import { GAME_CONFIG as G } from "../config/game.config";
export class ScoreSystem {
  name = "ScoreSystem";
  private leaderboard: LeaderboardEntry[] = [];
  update(_dt: number, state: GameState) {
    if (state.currentTick % 12 !== 0) return;
    const active = Array.from(state.players.values())
      .filter((p) => p.snakeId)
      .sort((a, b) => b.score - a.score);
    active.forEach((p, i) => (p.rank = i + 1));
    this.leaderboard = active
      .slice(0, G.LEADERBOARD_SIZE)
      .map(({ id, name, score, rank }) => ({
        playerId: id,
        name,
        score,
        rank,
      }));
  }
  getLeaderboard() {
    return this.leaderboard;
  }
}
