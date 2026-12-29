import type { Point } from "../types/game.types";
import type { Snake } from "../entities/Snake";
import type { Food } from "../entities/Food";
import { GAME_CONFIG } from "../config/game.config";
import { PERFORMANCE_CONFIG } from "../config/performance.config";
import { perSegment } from "../utils/motion";

export interface FoodCell {
  items: Set<Food>;
  version: number;
}
export class SpatialGrid {
  private bodies = new Map<number, Set<Snake>>();
  private food = new Map<number, FoodCell>();
  private locations = new Map<string, number>();
  private change = 0;
  constructor(
    private size: number = PERFORMANCE_CONFIG.SPATIAL_GRID_CELL_SIZE,
  ) {}
  private key(p: Point) {
    return Math.floor(p.x / this.size) + 1024 * Math.floor(p.y / this.size);
  }
  private visit(p: Point, r: number, fn: (k: number) => void) {
    for (
      let y = Math.floor((p.y - r) / this.size);
      y <= Math.floor((p.y + r) / this.size);
      y++
    )
      for (
        let x = Math.floor((p.x - r) / this.size);
        x <= Math.floor((p.x + r) / this.size);
        x++
      )
        fn(x + y * 1024);
  }
  rebuild(snakes: Map<string, Snake>) {
    for (const set of this.bodies.values()) set.clear();
    for (const snake of snakes.values()) {
      if (!snake.isAlive) continue;
      let last = NaN;
      for (let i = snake.trail.length - 1; i >= 0; i -= perSegment) {
        const k = this.key(snake.trail[i]);
        if (k === last) continue;
        last = k;
        let cell = this.bodies.get(k);
        if (!cell) this.bodies.set(k, (cell = new Set()));
        cell.add(snake);
      }
    }
  }
  getSnakesInRadius(p: Point, r: number) {
    const snakes = new Set<Snake>();
    this.visit(p, r + GAME_CONFIG.SEGMENT_SPACING, (k) =>
      this.bodies.get(k)?.forEach((s) => {
        if (s.isAlive) snakes.add(s);
      }),
    );
    return snakes;
  }
  addFood(item: Food) {
    const key = this.key(item.position);
    let cell = this.food.get(key);
    if (!cell) this.food.set(key, (cell = { items: new Set(), version: 0 }));
    cell.items.add(item);
    cell.version = ++this.change;
    this.locations.set(item.id, key);
  }
  moveFood(item: Food) {
    const oldKey = this.locations.get(item.id);
    const newKey = this.key(item.position);
    if (oldKey === newKey) {
      const cell = this.food.get(newKey);
      if (cell) cell.version = ++this.change;
      return;
    }
    this.removeFood(item.id);
    this.addFood(item);
  }
  removeFood(id: string) {
    const k = this.locations.get(id);
    if (k === undefined) return;
    const cell = this.food.get(k)!;
    for (const item of cell.items)
      if (item.id === id) {
        cell.items.delete(item);
        break;
      }
    cell.version = ++this.change;
    this.locations.delete(id);
  }
  visitFood(p: Point, r: number, fn: (k: number, cell: FoodCell) => void) {
    this.visit(p, r, (k) => {
      const cell = this.food.get(k);
      if (cell?.items.size) fn(k, cell);
    });
  }
  getFoodInRadius(p: Point, r: number) {
    const result: Food[] = [];
    this.visitFood(p, r, (_, cell) => {
      for (const f of cell.items) {
        if ((p.x - f.position.x) ** 2 + (p.y - f.position.y) ** 2 <= r * r)
          result.push(f);
      }
    });
    return result;
  }
}
