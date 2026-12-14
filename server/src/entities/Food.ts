import { Point } from "../types/game.types";
import { GAME_CONFIG } from "../config/game.config";

export class Food {
  public id: string;
  public position: Point;
  public value: number;
  public radius: number;
  public color: string;

  constructor(
    id: string,
    position: Point,
    value: number = GAME_CONFIG.FOOD_VALUE,
    radius: number = GAME_CONFIG.FOOD_RADIUS,
    color: string = "#ffffff",
  ) {
    this.id = id;
    this.position = { ...position };
    this.value = value;
    this.radius = radius;
    this.color = color;
  }
}
