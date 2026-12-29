import { RoomManager } from "./core/RoomManager";
import { ConnectionManager } from "./network/ConnectionManager";
import { StateBroadcaster, type GameServer } from "./network/StateBroadcaster";
import { GAME_CONFIG } from "./config/game.config";
import { NETWORK_CONFIG } from "./config/network.config";

export function initializeGameServer(
  io: GameServer,
  rooms = new RoomManager(),
) {
  const broadcaster = new StateBroadcaster(io, rooms);
  const manager = new ConnectionManager(rooms, broadcaster);
  const ticksPerBroadcast = Math.max(
    1,
    Math.round(GAME_CONFIG.TICK_RATE / NETWORK_CONFIG.UPDATE_RATE),
  );
  rooms.onRoomTick = (id, room) => {
    if (room.getGameState().currentTick % ticksPerBroadcast === 0) {
      broadcaster.broadcastRoom(id, room);
    } else {
      broadcaster.flushDeaths(id, room);
    }
  };
  broadcaster.start();
  const connect = manager.handleConnection.bind(manager);
  io.on("connection", connect);
  return {
    rooms,
    stop() {
      rooms.onRoomTick = undefined;
      io.off("connection", connect);
      broadcaster.stop();
      rooms.stopAll();
    },
  };
}
