import type { Display } from "./InterpolationManager";
import { NETWORK_CONFIG as N } from "../../server/src/config/network.config";
export const CAMERA = {
  follow: 14,
  zoom: 3.6,
  boost: 0.9,
  spawn: 1.08,
  reset: 80,
};
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  error = 0;
  private last?: { x: number; y: number };
  reset() {
    this.last = undefined;
  }
  update(p: Display, w: number, h: number, dt: number, motion: boolean) {
    const floor = Math.max(w, h) / (2 * (N.VIEWPORT_RADIUS - 80));
    // Noticeable slither.io-style auto zoom-out as the snake's mass and width grow.
    const mass = p.mass ?? p.length;
    const growth = Math.max(0, mass - 50);
    const baseZoom = w < 640 ? 1.24 : 1.58;
    const lengthScale = 1 / Math.pow(1 + growth / 150, 0.36);
    const target = Math.max(
      floor,
      baseZoom * lengthScale * (p.isBoosting && motion ? CAMERA.boost : 1),
    );
    const { x, y } = p.head;
    if (
      !this.last ||
      Math.hypot(x - this.last.x, y - this.last.y) > CAMERA.reset
    ) {
      this.x = x;
      this.y = y;
      this.zoom = target * (!this.last && motion ? CAMERA.spawn : 1);
      this.last = { x, y };
    } else if (dt > 0) {
      // Exact exponential follower for a target moving linearly across the frame.
      const u = CAMERA.follow * dt,
        k = -Math.expm1(-u),
        v = 1 - k / u;
      this.x += k * (this.last.x - this.x) + v * (x - this.last.x);
      this.y += k * (this.last.y - this.y) + v * (y - this.last.y);
      this.zoom = Math.max(
        floor,
        this.zoom + (target - this.zoom) * -Math.expm1(-dt * CAMERA.zoom),
      );
      this.last.x = x;
      this.last.y = y;
    }
    this.error = Math.hypot(x - this.x, y - this.y);
  }
}
