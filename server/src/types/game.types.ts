import type { GameState } from "../core/GameState";
export interface Point {
  x: number;
  y: number;
}
export interface WorldSize {
  width: number;
  height: number;
}
export interface LeaderboardEntry {
  playerId: string;
  name: string;
  score: number;
  rank: number;
}
export interface ISystem {
  name: string;
  update(deltaTime: number, gameState: GameState): void;
}
export interface TickMetric {
  tickNumber: number;
  totalTime: number;
  systemTimes: Map<string, number>;
  timestamp: number;
}
export interface PerformanceStats {
  averageTickTime: number;
  minTickTime: number;
  maxTickTime: number;
  slowTickCount: number;
  totalTicks: number;
}
