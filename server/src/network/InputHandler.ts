import type { GameState } from "../core/GameState";
import type { InputCommand } from "../types/network.types";
import { validInput } from "../utils/validation";

export class InputHandler {
  private pending = new Map<string, InputCommand>();
  handleInput(id: string, msg: unknown) {
    if (!validInput(msg) || msg.seq <= (this.pending.get(id)?.seq ?? 0))
      return false;
    this.pending.set(id, msg);
    return true;
  }
  processAllInputs(state: GameState) {
    for (const [id, cmd] of this.pending) {
      const player = state.players.get(id),
        snake = state.getSnakeByPlayerId(id);
      if (!player || !snake || cmd.seq <= player.ack) continue;
      snake.targetDirection = cmd.direction;
      snake.wantsBoost = cmd.isBoosting;
      player.ack = cmd.seq;
    }
    this.pending.clear();
  }
  removePlayer(id: string) {
    this.pending.delete(id);
  }
  getTotalQueuedInputs() {
    return this.pending.size;
  }
}
