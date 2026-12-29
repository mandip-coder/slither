import type { Custom } from "../config/cosmetics";
import { GAME_CONFIG as G } from "../config/game.config";
import type { Point } from "../types/game.types";
import { advance, perSegment, stride, wrapAngle } from "../utils/motion";

export class Snake {
  head: Point;
  previous: Point;
  targetDirection: number;
  length: number = G.INITIAL_SNAKE_LENGTH;
  mass: number = G.INITIAL_SNAKE_LENGTH;
  isAlive = true;
  isBoosting = false;
  wantsBoost = false;
  ticks = 0;
  magnetTicks = 0;
  doubleTicks = 0;
  bonusShieldTicks = 0;
  killer: string | null = null;
  // Fixed distance samples, oldest first. The counter survives tail trimming.
  trail: Point[] = [];
  distanceSteps = 0;
  constructor(
    public id: string,
    public playerId: string,
    public name: string,
    position: Point,
    public direction: number,
    public skinId: string,
    public readonly custom?: Custom,
    initialMass: number = G.INITIAL_SNAKE_LENGTH,
  ) {
    this.head = { ...position };
    this.previous = { ...position };
    this.direction = wrapAngle(direction);
    this.targetDirection = this.direction;
    this.mass = Math.min(G.MAX_MASS, Math.max(G.MIN_LENGTH, initialMass));
    this.length = Math.min(G.MAX_LENGTH, this.mass);
    const steps = Math.round((this.length - 1) * perSegment);
    const reversed: Point[] = [{ x: position.x, y: position.y }];
    let bx = position.x;
    let by = position.y;
    let backDir = wrapAngle(this.direction + Math.PI);
    const cx = G.WORLD_WIDTH / 2;
    const cy = G.WORLD_HEIGHT / 2;
    const safeR = G.MAP_RADIUS - 120;
    for (let i = 1; i <= steps; i++) {
      const distC = Math.hypot(bx - cx, by - cy);
      if (distC > safeR) {
        const toCenter = Math.atan2(cy - by, cx - bx);
        const diff = wrapAngle(toCenter - backDir);
        backDir = wrapAngle(backDir + Math.max(-0.08, Math.min(0.08, diff)));
      }
      bx += stride * Math.cos(backDir);
      by += stride * Math.sin(backDir);
      reversed.push({ x: bx, y: by });
    }
    this.trail = reversed.reverse();
  }
  get protected() {
    return this.ticks < G.SHIELD_TICKS || this.bonusShieldTicks > 0;
  }
  move() {
    if (!this.isAlive) return;
    this.ticks++;
    if (this.magnetTicks > 0) this.magnetTicks--;
    if (this.doubleTicks > 0) this.doubleTicks--;
    if (this.bonusShieldTicks > 0) this.bonusShieldTicks--;
    this.previous.x = this.head.x;
    this.previous.y = this.head.y;
    advance(this, this.targetDirection, this.wantsBoost);
    if (this.isBoosting)
      this.trail.push({
        x: (this.head.x + this.previous.x) / 2,
        y: (this.head.y + this.previous.y) / 2,
      });
    this.distanceSteps += this.isBoosting ? 2 : 1;
    this.trail.push({ ...this.head });
    const limit = 1 + Math.round((this.length - 1) * perSegment);
    if (this.trail.length > limit)
      this.trail.splice(0, this.trail.length - limit);
  }
  grow(amount = 1) {
    this.mass = Math.min(G.MAX_MASS, this.mass + amount);
    this.length = Math.min(G.MAX_LENGTH, this.length + amount);
  }
  die(killer: string | null = null) {
    this.isAlive = false;
    this.killer = killer;
  }
}
