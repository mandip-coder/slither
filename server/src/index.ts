import { RoomManager } from "./core/RoomManager";
import { ConnectionManager } from "./network/ConnectionManager";
import { StateBroadcaster, type GameServer } from "./network/StateBroadcaster";

export function initializeGameServer(
  io: GameServer,
  rooms = new RoomManager(),
) {
  const broadcaster = new StateBroadcaster(io, rooms);
  const manager = new ConnectionManager(rooms, broadcaster);
  broadcaster.start();
  const connect = manager.handleConnection.bind(manager);
  io.on("connection", connect);
  return {
    rooms,
    stop() {
      io.off("connection", connect);
      broadcaster.stop();
      rooms.stopAll();
    },
  };
}
