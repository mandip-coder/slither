import { logger } from "../utils/logger";
import type { Server, Socket } from "socket.io";
import type { ToServer, ToClient } from "../types/network.types";
import type { GameLoop } from "../core/GameLoop";
import type { RoomManager } from "../core/RoomManager";
import { NETWORK_CONFIG as N } from "../config/network.config";
import { DeltaCompressor } from "./DeltaCompressor";

export type GameServer = Server<ToServer, ToClient>;
export type Client = Socket<ToServer, ToClient>;
export class StateBroadcaster {
  private timer?: NodeJS.Timeout;
  private sent = 0;
  private skipped = 0;
  private lastReport = performance.now();
  private cursors = new Map<string, DeltaCompressor>();
  constructor(
    private io: GameServer,
    private manager: RoomManager,
  ) {}
  start() {
    if (this.timer) return;
    const interval = 1000 / N.UPDATE_RATE;
    let next = performance.now() + interval;
    const pump = () => {
      const now = performance.now();
      if (now >= next) {
        this.broadcast();
        next += interval;
        if (next <= now) next = now + interval;
      }
      this.timer = setTimeout(pump, Math.max(1, next - performance.now()));
    };
    pump();
  }
  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.cursors.clear();
  }
  reset(id: string) {
    this.cursors.delete(id);
  }
  flushDeaths(roomId: string, room: GameLoop) {
    const state = room.getGameState();
    for (const player of state.players.values()) {
      if (!player.result) continue;
      const socket = this.io.sockets.sockets.get(player.socketId);
      if (!socket) continue;
      socket.emit("player-died", player.result);
      this.reset(socket.id);
      this.manager.release(roomId, player.id);
      socket.data.roomId = socket.data.playerId = undefined;
    }
  }
  broadcastRoom(roomId: string, room: GameLoop) {
    const state = room.getGameState();
    let hadSkipped = false;
    for (const player of state.players.values()) {
      const socket = this.io.sockets.sockets.get(player.socketId);
      if (!socket) continue;
      if (player.result) {
        socket.emit("player-died", player.result);
        this.reset(socket.id);
        this.manager.release(roomId, player.id);
        socket.data.roomId = socket.data.playerId = undefined;
        continue;
      }
      if (!socket.conn.transport.writable) {
        this.skipped++;
        hadSkipped = true;
        continue;
      }
      const local = state.getSnakeByPlayerId(player.id);
      if (!local) continue;
      let cursor = this.cursors.get(socket.id);
      if (cursor?.lastTick === state.currentTick) continue;
      if (!cursor)
        this.cursors.set(socket.id, (cursor = new DeltaCompressor()));
      const frame = cursor.build(room, player, local);
      this.sent++;
      socket.emit(frame.base === null ? "game-state" : "delta-update", frame);
    }
    if (!hadSkipped) state.eliminated.clear();
  }
  broadcast() {
    for (const [roomId, room] of this.manager.rooms) {
      this.broadcastRoom(roomId, room);
    }
    const now = performance.now();
    if (now - this.lastReport >= 30000) {
      if (this.sent || this.skipped)
        logger.info("Snapshot totals", {
          rooms: this.manager.rooms.size,
          sent: this.sent,
          skipped: this.skipped,
        });
      this.sent = this.skipped = 0;
      this.lastReport = now;
    }
  }
}
