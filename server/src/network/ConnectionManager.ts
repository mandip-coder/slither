import type { GameState } from "../core/GameState";
import type { RoomManager } from "../core/RoomManager";
import { Player } from "../entities/Player";
import { Snake } from "../entities/Snake";
import { randomAngle, randomPosition, randomId } from "../utils/random";
import { distanceSquared } from "../utils/math";
import { validJoin, Bucket } from "../utils/validation";
import { NETWORK_CONFIG as N } from "../config/network.config";
import type { Client, StateBroadcaster } from "./StateBroadcaster";
import { perSegment } from "../utils/motion";

function spawnPoint(state: GameState) {
  let best = randomPosition(state.worldSize, 800),
    clearance = -1;
  for (let i = 0; i < 20; i++) {
    const pos = randomPosition(state.worldSize, 800);
    let closest = Infinity;
    for (const s of state.snakes.values()) {
      for (let j = s.trail.length - 1; j >= 0; j -= perSegment * 3)
        closest = Math.min(closest, distanceSquared(pos, s.trail[j]));
      if (closest <= clearance) break;
    }
    if (closest > clearance) {
      best = pos;
      clearance = closest;
    }
    if (clearance > 250 ** 2) break;
  }
  return best;
}
export class ConnectionManager {
  private sessions = new Map<string, Client>();
  constructor(
    private rooms: RoomManager,
    private network: StateBroadcaster,
  ) {}
  handleConnection(socket: Client) {
    // A random per-tab nonce replaces a half-open transport, never restores score.
    const key = socket.handshake.auth?.session;
    if (typeof key === "string" && /^[a-f0-9]{64}$/.test(key)) {
      this.sessions.get(key)?.disconnect(true);
      this.sessions.set(key, socket);
    }
    const events = new Bucket(100, 140),
      inputs = new Bucket(N.MAX_INPUT_RATE, 12),
      joins = new Bucket(1, 2),
      probes = new Bucket(5),
      sync = new Bucket(0.5, 1);
    const leave = () => {
      const { roomId, playerId } = socket.data;
      this.network.reset(socket.id);
      if (roomId) this.rooms.release(roomId, playerId);
      socket.data.roomId = socket.data.playerId = undefined;
    };
    socket.use((_, next) => {
      if (events.take()) next();
      else socket.disconnect(true);
    });
    socket.on("join-room", (msg) => {
      if (!joins.take() || socket.data.playerId)
        return socket.emit("join-error", "Wait a moment before joining again.");
      if (!validJoin(msg))
        return socket.emit("join-error", "Choose a valid name and skin.");
      const roomId = this.rooms.assign(msg.roomId);
      if (!roomId)
        return socket.emit(
          "join-error",
          "All arenas are full. Try again soon.",
        );
      const state = this.rooms.rooms.get(roomId)!.getGameState();
      const player = new Player(
        randomId("p"),
        socket.id,
        msg.playerName.trim(),
      );
      const snake = new Snake(
        state.nextId(),
        player.id,
        player.name,
        spawnPoint(state),
        randomAngle(),
        msg.skinId,
        msg.custom,
      );
      state.addPlayer(player);
      state.addSnake(snake);
      socket.data.playerId = player.id;
      socket.data.roomId = roomId;
      socket.emit("player-spawned", { playerId: player.id, snakeId: snake.id });
    });
    socket.on("input", (msg) => {
      const { roomId, playerId } = socket.data;
      if (roomId && inputs.take())
        this.rooms.rooms
          .get(roomId)
          ?.getInputHandler()
          .handleInput(playerId, msg);
    });
    socket.on("resync", () => {
      if (sync.take()) this.network.reset(socket.id);
    });
    socket.on("ping", () => {
      if (probes.take()) socket.emit("pong");
    });
    socket.on("leave", leave);
    socket.once("disconnect", () => {
      leave();
      if (this.sessions.get(key) === socket) this.sessions.delete(key);
    });
  }
}
