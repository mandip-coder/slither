import type { Display } from "./InterpolationManager";
import { NETWORK_CONFIG as N } from "../../server/src/config/network.config";
export const CAMERA = {
  follow: 14,
  zoom: 5,
  boost: 0.93,
  spawn: 1.1,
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
    const target = Math.max(
      floor,
      ((w < 640 ? 1.26 : 1.66) / (1 + Math.max(0, p.length - 50) * 0.0013)) *
        (p.isBoosting && motion ? CAMERA.boost : 1),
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
