export class Controls {
  private controller = new AbortController();
  private keys = new Set<string>();
  private boostSources = new Set<string>();
  private finger?: number;
  private boostFinger?: number;
  private longPressTimer?: number;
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
  private clearLongPress() {
    if (this.longPressTimer !== undefined) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = undefined;
    }
  }
  reset() {
    this.keys.clear();
    this.boostSources.clear();
    this.clearLongPress();
    this.pointer = undefined;
    this.finger = undefined;
    this.boostFinger = undefined;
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
    canvas.addEventListener(
      "contextmenu",
      (e) => {
        if (active()) e.preventDefault();
      },
      opt,
    );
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
        if (!active()) return;
        if (e.pointerType === "mouse") {
          if (e.button !== 0 && e.button !== 2) return;
          canvas.setPointerCapture(e.pointerId);
          this.setBoost(e.button === 2 ? "rightclick" : "mouse", true);
          return;
        }
        if (e.button !== 0) return;
        canvas.setPointerCapture(e.pointerId);
        if (this.finger === undefined) {
          const now = performance.now();
          if (now - this.lastTap < 320) this.setBoost("doubletap", true);
          this.lastTap = now;
          this.finger = e.pointerId;
          this.origin = { x: e.clientX, y: e.clientY };
          this.pointer = undefined;
          this.clearLongPress();
          this.longPressTimer = window.setTimeout(() => {
            this.longPressTimer = undefined;
            if (active() && this.finger === e.pointerId)
              this.setBoost("longpress", true);
          }, 240);
        } else if (this.boostFinger === undefined) {
          this.boostFinger = e.pointerId;
          this.setBoost("secondfinger", true);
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
          const dist = Math.hypot(dx, dy);
          if (dist > 14) this.clearLongPress();
          if (dist > 6) this.pointer = { x: dx, y: dy };
        }
      },
      opt,
    );
    const release = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        if (e.button === 2) this.setBoost("rightclick", false);
        else if (e.button === 0) this.setBoost("mouse", false);
        else {
          this.setBoost("mouse", false);
          this.setBoost("rightclick", false);
        }
      }
      if (e.pointerId === this.finger) {
        this.clearLongPress();
        this.setBoost("longpress", false);
        this.setBoost("doubletap", false);
        this.finger = undefined;
        this.pointer = undefined;
      }
      if (e.pointerId === this.boostFinger) {
        this.setBoost("secondfinger", false);
        this.boostFinger = undefined;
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
