import { createServer, get } from "node:http";
import { once } from "node:events";
import { Server } from "socket.io";
import { GameState } from "../server/dist/core/GameState.js";
import { GameLoop } from "../server/dist/core/GameLoop.js";
import { Player } from "../server/dist/entities/Player.js";
import { Snake } from "../server/dist/entities/Snake.js";
import { DeltaCompressor } from "../server/dist/network/DeltaCompressor.js";
import { SKINS } from "../server/dist/config/cosmetics.js";

// Loopback-only visual stress scene. Use the actual production client and protocol,
// but keep every head in view by bypassing deaths and scripting circular paths.
export async function crowd(origin) {
  const http = createServer((req, res) =>
      get(origin + req.url, (upstream) => {
        res.writeHead(upstream.statusCode, upstream.headers);
        upstream.pipe(res);
      }),
    ),
    server = new Server(http);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const url = "http://127.0.0.1:" + http.address().port;
  server.on("connection", (socket) => {
    let timer;
    socket.on("ping", () => socket.emit("pong"));
    socket.on("leave", () => clearInterval(timer));
    socket.on("disconnect", () => clearInterval(timer));
    socket.on("join-room", () => {
      clearInterval(timer);
      const state = new GameState(),
        room = new GameLoop(state),
        cursor = new DeltaCompressor();
      for (let i = 0; i < 13; i++) {
        const id = String(i);
        const x = i ? 2250 + ((i - 1) % 4) * 165 : 2500,
          y = i ? 2350 + Math.floor((i - 1) / 4) * 150 : 2500;
        const snake = new Snake(
          id,
          id,
          SKINS[i % 12].name,
          { x, y },
          0,
          SKINS[i % 12].id,
          { glow: 3 },
        );
        state.addPlayer(new Player(id, id, id));
        state.addSnake(snake);
        if (!process.argv.includes("--short") && (i === 2 || i === 7))
          snake.grow(450);
        for (let j = 0; j < 3100; j++) {
          snake.targetDirection = snake.direction + 0.05;
          snake.move();
        }
        snake.wantsBoost = i % 2 === 1 && i !== 7;
      }
      socket.emit("player-spawned", { playerId: "0", snakeId: "0" });
      timer = setInterval(() => {
        for (let j = 0; j < 3; j++) {
          for (const snake of state.snakes.values()) {
            snake.targetDirection =
              snake.direction + (snake.wantsBoost ? 0.1 : 0.05);
            snake.move();
          }
          state.currentTick++;
        }
        room.getSpatialGrid().rebuild(state.snakes);
        const frame = cursor.build(
          room,
          state.players.get("0"),
          state.snakes.get("0"),
        );
        socket.emit(frame.base === null ? "game-state" : "delta-update", frame);
      }, 50);
    });
  });
  return { url, close: () => server.close() };
}
