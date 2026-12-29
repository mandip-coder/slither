export class Controls {
  private controller = new AbortController();
  private keys = new Set<string>();
  private boostSources = new Set<string>();
  private finger?: number;
  private lastTap = 0;
  private origin = { x: 0, y: 0 };
  private pointer?: { x: number; y: number };
  get boost() {
    return this.boostSources.size > 0;
  }
  setBoost(source: string, active: boolean) {
    if (active) this.boostSources.add(source);
    else this.boostSources.delete(source);
  }
  reset() {
    this.keys.clear();
    this.boostSources.clear();
    this.pointer = undefined;
    this.finger = undefined;
    this.lastTap = 0;
  }
  constructor(
    canvas: HTMLCanvasElement,
    active: () => boolean,
    leave: () => void,
    releaseBoost: () => void,
  ) {
    const opt = { signal: this.controller.signal };
    const suspend = () => {
      this.reset();
      releaseBoost();
    };
    window.addEventListener("blur", suspend, opt);
    document.addEventListener("visibilitychange", suspend, opt);
    window.addEventListener(
      "keydown",
      (e) => {
        if (!active() || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code === "Escape") {
          leave();
          return;
        }
        if (e.code === "Space" && (e.target as Element)?.closest("button"))
          return;
        if (
          [
            "Space",
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
            "KeyW",
            "KeyA",
            "KeyS",
            "KeyD",
          ].includes(e.code)
        ) {
          e.preventDefault();
          if (e.code === "Space") this.setBoost("space", true);
          else {
            this.keys.add(e.code);
            this.pointer = undefined;
          }
        }
      },
      opt,
    );
    window.addEventListener(
      "keyup",
      (e) => {
        this.keys.delete(e.code);
        if (e.code === "Space") this.setBoost("space", false);
      },
      opt,
    );
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (!active() || e.button !== 0) return;
        canvas.setPointerCapture(e.pointerId);
        if (e.pointerType === "mouse") this.setBoost("mouse", true);
        else if (this.finger === undefined) {
          const now = performance.now();
          if (now - this.lastTap < 320) this.setBoost("doubletap", true);
          this.lastTap = now;
          this.finger = e.pointerId;
          this.origin = { x: e.clientX, y: e.clientY };
          this.pointer = undefined;
        }
      },
      opt,
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (!active()) return;
        if (e.pointerType === "mouse")
          this.pointer = { x: e.clientX, y: e.clientY };
        else if (e.pointerId === this.finger) {
          const dx = e.clientX - this.origin.x,
            dy = e.clientY - this.origin.y;
          if (Math.hypot(dx, dy) > 6) this.pointer = { x: dx, y: dy };
        }
      },
      opt,
    );
    const release = (e: PointerEvent) => {
      if (e.pointerType === "mouse") this.setBoost("mouse", false);
      if (e.pointerId === this.finger) {
        this.setBoost("doubletap", false);
        this.finger = undefined;
        this.pointer = undefined;
      }
    };
    canvas.addEventListener("pointerup", release, opt);
    canvas.addEventListener("pointercancel", release, opt);
    canvas.addEventListener("lostpointercapture", release, opt);
  }
  direction(screen: { x: number; y: number }, fallback: number) {
    const down = (key: string, code: string) =>
      Number(this.keys.has(key) || this.keys.has(code));
    let x = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
    let y = down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp");
    if (!x && !y && this.pointer) {
      x = this.pointer.x - (this.finger === undefined ? screen.x : 0);
      y = this.pointer.y - (this.finger === undefined ? screen.y : 0);
      if (Math.hypot(x, y) < 12) return fallback;
    }
    return x || y ? Math.atan2(y, x) : fallback;
  }
  close() {
    this.controller.abort();
  }
}
