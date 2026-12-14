type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
  shape: string;
};
export class ParticleSystem {
  private active: Particle[] = [];
  private spare: Particle[] = [];
  limit = 100;
  emit(x: number, y: number, color: string, count: number, shape = "Spark") {
    while (count-- > 0 && this.active.length < this.limit) {
      const p = this.spare.pop() ?? {
        x,
        y,
        color,
        size: 0,
        shape,
        life: 0,
        vx: 0,
        vy: 0,
      };
      const angle = Math.random() * Math.PI * 2,
        speed = 50 + Math.random() * 200;
      p.shape = shape;
      p.x = x;
      p.y = y;
      p.color = color;
      p.size = 1 + Math.random() * 3;
      p.life = 1;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      this.active.push(p);
    }
  }
  draw(ctx: CanvasRenderingContext2D, dt: number) {
    const drag = Math.exp(-4 * dt);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.life -= dt * 1.85;
      if (p.life <= 0) {
        this.spare.push(p);
        this.active[i] = this.active[this.active.length - 1];
        this.active.pop();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      if (p.shape === "Confetti" || p.shape === "Ribbon") {
        ctx.fillRect(p.x, p.y, p.shape === "Ribbon" ? 7 : 3, 1.6);
        continue;
      }
      if (p.shape === "Stars" || p.shape === "Nova") {
        const w = p.size * p.life;
        ctx.fillRect(p.x - w, p.y - 0.6, w * 2, 1.2);
        ctx.fillRect(p.x - 0.6, p.y - w, 1.2, w * 2);
        continue;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
