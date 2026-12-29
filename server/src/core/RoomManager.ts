import { GameLoop } from "./GameLoop";
import { GameState } from "./GameState";
import { GAME_CONFIG } from "../config/game.config";
import { NETWORK_CONFIG } from "../config/network.config";
import { logger } from "../utils/logger";

function limit(value: string | undefined, fallback: number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 500) : fallback;
}
function botLimit(value: string | undefined, fallback: number) {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, 50) : fallback;
}
export class RoomManager {
  readonly rooms = new Map<string, GameLoop>();
  private serial = 0;
  public onRoomTick?: (id: string, room: GameLoop) => void;
  constructor(
    private capacity = limit(
      process.env.ROOM_CAPACITY,
      GAME_CONFIG.MAX_PLAYERS_PER_ROOM,
    ),
    private maxRooms = limit(process.env.MAX_ROOMS, NETWORK_CONFIG.MAX_ROOMS),
    private botTarget = botLimit(process.env.BOT_TARGET, 0),
  ) {}
  private humanCount(room: GameLoop) {
    return (
      room.getGameState().players.size - (room.getBotSystem()?.count ?? 0)
    );
  }
  assign(partyCode?: string) {
    if (partyCode && partyCode !== "main") {
      const id = "party-" + partyCode;
      const existing = this.rooms.get(id);
      if (existing) {
        return this.humanCount(existing) < this.capacity ? id : null;
      }
      if (this.rooms.size >= this.maxRooms + 10) return null;
      const room = new GameLoop(new GameState(), this.botTarget);
      room.onTick = () => this.onRoomTick?.(id, room);
      this.rooms.set(id, room);
      room.start();
      logger.info("Party room started", { id });
      return id;
    }
    for (const [id, room] of this.rooms) {
      if (id.startsWith("party-")) continue;
      if (this.humanCount(room) < this.capacity) return id;
    }
    if (this.rooms.size >= this.maxRooms) return null;
    const id = "arena-" + ++this.serial;
    const room = new GameLoop(new GameState(), this.botTarget);
    room.onTick = () => this.onRoomTick?.(id, room);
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
    if (this.humanCount(room) <= 0) {
      room.getBotSystem()?.clear(room.getGameState());
      room.stop();
      this.rooms.delete(id);
    }
  }
  stopAll() {
    for (const room of this.rooms.values()) room.stop();
    this.rooms.clear();
  }
}
