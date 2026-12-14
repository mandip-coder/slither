import { GAME_CONFIG as G } from "../config/game.config";
import type { Point } from "../types/game.types";

export interface Pose {
  head: Point;
  direction: number;
  length: number;
  isBoosting: boolean;
}
export const stride = G.SNAKE_SPEED / G.TICK_RATE;
export const perSegment = G.SEGMENT_SPACING / stride;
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
  const turn = G.TURN_SPEED * seconds;
  const diff = wrapAngle(target - pose.direction);
  pose.direction = wrapAngle(
    pose.direction + Math.max(-turn, Math.min(turn, diff)),
  );
  pose.isBoosting = boost && pose.length > G.MIN_LENGTH;
  if (pose.isBoosting)
    pose.length = Math.max(G.MIN_LENGTH, pose.length - G.BOOST_COST * seconds);
  const distance =
    G.SNAKE_SPEED * seconds * (pose.isBoosting ? G.BOOST_MULTIPLIER : 1);
  pose.head.x += Math.cos(pose.direction) * distance;
  pose.head.y += Math.sin(pose.direction) * distance;
}
