import { Point, WorldSize } from "../types/game.types";

/**
 * Generate random integer between min (inclusive) and max (exclusive)
 */
export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min)) + min;
}

/**
 * Generate random float between min and max
 */
export function randomFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

/**
 * Generate random position within world bounds
 */
export function randomPosition(
  worldSize: WorldSize,
  margin: number = 100,
): Point {
  const radius = worldSize.width / 2 - margin;
  const angle = Math.random() * Math.PI * 2;
  // Use sqrt for uniform distribution in circle
  const r = radius * Math.sqrt(Math.random());

  return {
    x: worldSize.width / 2 + r * Math.cos(angle),
    y: worldSize.height / 2 + r * Math.sin(angle),
  };
}

/**
 * Generate random angle in radians
 */
export function randomAngle(): number {
  return randomFloat(0, Math.PI * 2);
}

/**
 * Generate random color in hex format
 */
export function randomId(prefix: string = ""): string {
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).substring(2, 9);
  return prefix
    ? `${prefix}-${timestamp}-${randomPart}`
    : `${timestamp}-${randomPart}`;
}

/**
 * Pick random element from array
 */
export function randomElement<T>(array: readonly T[]): T {
  return array[randomInt(0, array.length)];
}

/**
 * Shuffle array in place (Fisher-Yates)
 */
