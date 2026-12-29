import { GAME_CONFIG as G } from "../config/game.config";
import type { Point } from "../types/game.types";

export interface Pose {
  head: Point;
  direction: number;
  length: number;
  mass?: number;
  isBoosting: boolean;
}
export const stride = G.SNAKE_SPEED / G.TICK_RATE;
export const perSegment = G.SEGMENT_SPACING / stride;
export const MAX_SNAKE_SCALE = 3.0;
export function snakeScale(mass: number) {
  if (mass <= 50) return Math.max(0.78, 1 - (50 - mass) * 0.0055);
  return Math.min(MAX_SNAKE_SCALE, 1 + 0.58 * Math.log1p((mass - 50) / 68));
}
export function wrapAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
// One simulation tick. Fractional steps are only for the client's display.
export function advance(
  pose: Pose,
  target: number,
  boost: boolean,
  fraction = 1,
) {
  const seconds = fraction / G.TICK_RATE;
  const scale = snakeScale(pose.mass ?? pose.length);
  const turn = (G.TURN_SPEED / Math.pow(Math.max(1, scale), 0.55)) * seconds;
  const diff = wrapAngle(target - pose.direction);
  pose.direction = wrapAngle(
    pose.direction + Math.max(-turn, Math.min(turn, diff)),
  );
  pose.isBoosting = boost && pose.length > G.MIN_LENGTH;
  if (pose.isBoosting) {
    const cost = G.BOOST_COST * seconds;
    if (pose.mass !== undefined) {
      pose.mass = Math.max(G.MIN_LENGTH, pose.mass - cost);
      if (pose.mass < G.MAX_LENGTH)
        pose.length = Math.min(pose.length, pose.mass);
    } else {
      pose.length = Math.max(G.MIN_LENGTH, pose.length - cost);
    }
  }
  const distance =
    G.SNAKE_SPEED * seconds * (pose.isBoosting ? G.BOOST_MULTIPLIER : 1);
  pose.head.x += Math.cos(pose.direction) * distance;
  pose.head.y += Math.sin(pose.direction) * distance;
}
