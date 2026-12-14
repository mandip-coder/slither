import { GameLoop } from "./GameLoop";
import { GameState } from "./GameState";
import { GAME_CONFIG } from "../config/game.config";
import { NETWORK_CONFIG } from "../config/network.config";
import { logger } from "../utils/logger";

function limit(value: string | undefined, fallback: number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 500) : fallback;
}
export class RoomManager {
  readonly rooms = new Map<string, GameLoop>();
  private serial = 0;
  constructor(
    private capacity = limit(
      process.env.ROOM_CAPACITY,
      GAME_CONFIG.MAX_PLAYERS_PER_ROOM,
    ),
    private maxRooms = limit(process.env.MAX_ROOMS, NETWORK_CONFIG.MAX_ROOMS),
  ) {}
  assign() {
    for (const [id, room] of this.rooms)
      if (room.getGameState().players.size < this.capacity) return id;
    if (this.rooms.size >= this.maxRooms) return null;
    const id = "arena-" + ++this.serial;
    const room = new GameLoop(new GameState());
    this.rooms.set(id, room);
    room.start();
    logger.info("Room started", { id });
    return id;
  }
  release(id: string, playerId: string) {
    const room = this.rooms.get(id);
    if (!room) return;
    room.getInputHandler().removePlayer(playerId);
    room.getGameState().removePlayer(playerId);
    if (!room.getGameState().players.size) {
      room.stop();
      this.rooms.delete(id);
    }
  }
  stopAll() {
    for (const room of this.rooms.values()) room.stop();
    this.rooms.clear();
  }
}
