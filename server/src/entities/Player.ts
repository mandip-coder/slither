import type { Result } from "../types/network.types";
export class Player {
  score = 0;
  kills = 0;
  ack = 0;
  rank = 0;
  snakeId: string | null = null;
  result: Result | null = null;
  constructor(
    public id: string,
    public socketId: string,
    public name: string,
  ) {}
  setSnake(id: string) {
    this.snakeId = id;
    this.ack = this.score = this.kills = this.rank = 0;
    this.result = null;
  }
  removeSnake() {
    this.snakeId = null;
  }
  addScore(points: number) {
    this.score += points;
  }
}
