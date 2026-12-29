import test from "node:test";
import { NETWORK_CONFIG as N } from "../server/dist/config/network.config.js";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { initializeGameServer } from "../server/dist/index.js";
import { RoomManager } from "../server/dist/core/RoomManager.js";
import { GameLoop } from "../server/dist/core/GameLoop.js";
import { GameState } from "../server/dist/core/GameState.js";
import { Player } from "../server/dist/entities/Player.js";
import { Snake } from "../server/dist/entities/Snake.js";
import { Food } from "../server/dist/entities/Food.js";
import {
  Bucket,
  validInput,
  validJoin,
} from "../server/dist/utils/validation.js";
import { StateBroadcaster } from "../server/dist/network/StateBroadcaster.js";
import { GAME_CONFIG as G } from "../server/dist/config/game.config.js";
import { DeltaCompressor } from "../server/dist/network/DeltaCompressor.js";
import {
  perSegment,
  snakeScale,
  stride,
} from "../server/dist/utils/motion.js";
import {
  InterpolationManager,
  interpolate,
} from "../build/tests/app/utils/InterpolationManager.js";
import { AdaptiveQuality } from "../build/tests/app/utils/settings.js";

function setup() {
  const state = new GameState(),
    room = new GameLoop(state);
  function add(id, x, y, direction = 0) {
    const p = new Player(id, id, id);
    const s = new Snake(id, id, id, { x, y }, direction, "ice");
    state.addPlayer(p);
    state.addSnake(s);
    return s;
  }
  const s = add("a", 2000, 2100);
  return { room, state, s, add, p: state.players.get("a") };
}
const join = { playerName: "Test", skinId: "ice" };
const input = { seq: 1, direction: 0, isBoosting: false };
test("fixed speed, exact spacing, bounded turn, deterministic boost and floor", () => {
  const { s } = setup();
  for (let i = 0; i < 60; i++) s.move();
  assert.equal(s.head.x, 2000 + G.SNAKE_SPEED);
  assert.equal(s.trail.length, 1 + (G.INITIAL_SNAKE_LENGTH - 1) * perSegment);
  assert.equal(
    s.trail.at(-1).x - s.trail.at(-1 - perSegment).x,
    G.SEGMENT_SPACING,
  );
  s.wantsBoost = true;
  for (let i = 0; i < 60; i++) s.move();
  assert.equal(
    s.head.x,
    2000 + G.SNAKE_SPEED + G.SNAKE_SPEED * G.BOOST_MULTIPLIER,
  );
  assert.ok(Math.abs(s.length - 48) < 1e-8);
  s.targetDirection = Math.PI;
  s.move();
  assert.ok(Math.abs(s.direction - G.TURN_SPEED / G.TICK_RATE) < 1e-8);
  s.length = 10;
  s.move();
  assert.equal(s.isBoosting, false);
  s.grow(5000);
  assert.equal(s.length, G.MAX_LENGTH);
});
test("reject malformed commands and unknown rooms, throttle bursts", () => {
  for (const v of [
    null,
    {},
    true,
    NaN,
    { ...input, seq: 0 },
    { ...input, direction: Infinity },
    { ...input, direction: 1e60 },
    { ...input, isBoosting: 1 },
  ])
    assert.equal(validInput(v), false);
  for (const v of [
    null,
    {},
    true,
    { ...join, playerName: " " },
    { ...join, skinId: "x" },
    { ...join, roomId: "arena-1" },
  ])
    assert.equal(validJoin(v), false);
  assert.ok(validJoin(join));
  const bucket = new Bucket(2, 2),
    now = performance.now();
  assert.ok(bucket.take(now));
  assert.ok(bucket.take(now));
  assert.ok(!bucket.take(now));
  assert.ok(bucket.take(now + 500));
});
test("newest combined input wins, stale sequence and authoritative fields ignored", () => {
  const { room, s, p } = setup(),
    handler = room.getInputHandler();
  handler.handleInput("a", { ...input, seq: 4, isBoosting: true });
  handler.handleInput("a", {
    ...input,
    seq: 5,
    score: 9999,
    speed: 9999,
    head: { x: 7, y: 7 },
  });
  assert.equal(handler.handleInput("a", { ...input, seq: 2 }), false);
  room.tick();
  assert.equal(p.ack, 5);
  assert.equal(s.head.x, 2000 + stride);
  assert.equal(p.score, 0);
  handler.handleInput("a", { ...input, seq: 3, isBoosting: true });
  room.tick();
  assert.equal(s.isBoosting, false);
  assert.equal(handler.getTotalQueuedInputs(), 0);
});
test("food is collected once, grows the trail, and feeds the same leaderboard score", () => {
  const { room, state, p, s } = setup(),
    f = new Food("sample", s.head, 3);
  state.addFood(f);
  room.getSpatialGrid().addFood(f);
  room.tick();
  assert.equal(s.length, 53);
  assert.equal(p.score, 6);
  assert.equal(room.getScoreSystem().getLeaderboard()[0].score, 6);
  assert.ok(!state.food.has(f.id));
  room.tick();
  assert.equal(p.score, 6);
  assert.equal(
    s.trail.length,
    1 + (G.INITIAL_SNAKE_LENGTH - 1) * perSegment + 1,
  );
});
test("spawn shield is symmetric, head-to-head is simultaneous, no self collision", () => {
  const { room, state, s, add } = setup(),
    b = add("b", 2015, 2100, Math.PI);
  s.ticks = 180;
  room.tick();
  assert.equal(state.snakes.size, 2);
  b.ticks = 180;
  room.tick();
  assert.equal(state.snakes.size, 0);
  assert.equal(state.players.get("a").result.killer, "b");
  assert.equal(state.players.get("b").result.killer, "a");
});
test("body hit awards a single KO, drops food, detaches victim and supports respawn", () => {
  const { room, state, p, s, add } = setup();
  const b = add("b", 1850, 2114, -Math.PI / 2);
  b.ticks = s.ticks = 180;
  room.tick();
  assert.equal(p.score, 100);
  assert.equal(p.kills, 1);
  assert.equal(state.players.get("b").snakeId, null);
  assert.equal(state.snakes.size, 1);
  assert.ok(state.food.size >= 50);
  room.tick();
  assert.equal(p.kills, 1);
  state.addSnake(new Snake("new", "b", "b", { x: 3200, y: 2400 }, 0, "ice"));
  assert.equal(state.players.get("b").result, null);
});
test("wall is fatal even during protection", () => {
  const { room, add, state } = setup();
  add("wall", 4999, 2500);
  room.tick();
  assert.equal(state.players.get("wall").result.killer, null);
});
test("body AOI, compact trails, moving food, stale rejection, bounded prediction, full resync", () => {
  const { room, state, p, s, add } = setup(),
    cursor = new DeltaCompressor();
  add("b", 3400, 2100);
  add("c", 4700, 2200);
  const f = new Food("a1", { x: 2045, y: 2100 }, 1, 4, "#ffffff");
  state.addFood(f);
  room.getSpatialGrid().addFood(f);
  room.tick();
  const start = cursor.build(room, p, s),
    world = new InterpolationManager(s.id);
  assert.equal(start.base, null);
  assert.equal(start.snakes.length, 2);
  assert.equal(world.apply(start, 100), "ok");
  assert.equal(world.local.trail.length, s.trail.length);
  assert.equal(interpolate(world.tracks.get("b"), -30).head.x, 3400 + stride);
  const oldX = world.food.get("a1")[1];
  world.direction = 1;
  world.boost = true;
  world.rtt = 90;
  const cmd = { ...input, direction: 1, isBoosting: true };
  world.remember(cmd, 105);
  const predicted = world.predict(125);
  assert.ok(predicted.direction > 0 && predicted.isBoosting);
  assert.ok(
    Math.hypot(predicted.head.x - s.head.x, predicted.head.y - s.head.y) < 30,
  );
  // A stalled connection extrapolates only through the replay window plus
  // the allowed packet gap, at boost speed.
  const window = 90 - (1000 / 60) * N.COMMAND_MARGIN_TICKS + N.MAX_PACKET_GAP_MS;
  assert.ok(
    Math.hypot(
      world.predict(2000).head.x - s.head.x,
      world.predict(2000).head.y - s.head.y,
    ) <=
      (window * G.SNAKE_SPEED * G.BOOST_MULTIPLIER) / 1000 + 2,
  );
  room.getInputHandler().handleInput("a", cmd);
  room.tick();
  room.tick();
  room.tick();
  const next = cursor.build(room, p, s);
  assert.equal(next.ack, 1);
  assert.equal(world.apply({ ...next, base: 999 }, 150), "gap");
  assert.equal(world.apply(next, 150), "ok");
  assert.equal(world.apply(start, 180), "stale");
  assert.notEqual(world.food.get("a1")?.[1], oldX);
  assert.equal(world.local.trail.length, s.trail.length);
  assert.ok(Math.abs(world.local.trail.at(-1).x - s.head.x) < 0.13);
  const b = world.tracks.get("b");
  assert.ok(
    interpolate(b, 41).head.x > 3400 + stride &&
      interpolate(b, 41).head.x < 3412,
  );
  assert.equal(interpolate(b, 9000).head.x, interpolate(b, 500).head.x);
  state.removePlayer("b");
  room.tick();
  assert.equal(world.apply(new DeltaCompressor().build(room, p, s), 260), "ok");
  assert.ok(!world.tracks.has("b"));
});
test("auto quality adapts to measured frame time without changing manual settings", () => {
  const q = new AdaptiveQuality();
  for (let i = 0; i < 100; i++) q.sample(33, "Auto");
  assert.equal(q.auto, 1);
  assert.equal(q.sample(10, "Ultra").dpr, 2.5);
  // A smooth 60 Hz screen must not climb back to the level that was too slow.
  for (let i = 0; i < 2000; i++) q.sample(16.7, "Auto");
  assert.equal(q.auto, 1);
  // Two smooth windows are needed to climb while below the ceiling.
  const touch = new AdaptiveQuality(true);
  assert.equal(touch.auto, 1);
  for (let i = 0; i < 2000; i++) touch.sample(16.7, "Auto");
  assert.equal(touch.auto, 2);
});
test("server allocates isolated rooms, enforces caps and stops empty loops", () => {
  const rooms = new RoomManager(1, 2);
  const a = rooms.assign(),
    room = rooms.rooms.get(a);
  room.getGameState().addPlayer(new Player("a", "a", "a"));
  const b = rooms.assign();
  assert.notEqual(a, b);
  rooms.rooms
    .get(b)
    .getGameState()
    .addPlayer(new Player("b", "b", "b"));
  assert.equal(rooms.assign(), null);
  rooms.release(a, "a");
  assert.equal(room.isActive(), false);
  rooms.stopAll();
  assert.equal(rooms.rooms.size, 0);
});
test(
  "real sockets join, acknowledge, resync, die, respawn, replace transport and leave cleanly",
  { timeout: 7000 },
  async (t) => {
    const http = createServer(),
      server = new Server(http),
      game = initializeGameServer(server);
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    function client() {
      return io("http://127.0.0.1:" + http.address().port, {
        auth: { session: "a".repeat(64) },
        transports: ["websocket"],
        forceNew: true,
        reconnection: false,
      });
    }
    const a = client();
    let b;
    t.after(() => {
      a.disconnect();
      b?.disconnect();
      game.stop();
      server.close();
    });
    await once(a, "connect");
    a.emit("join-room", { ...join, roomId: "unknown" });
    await once(a, "join-error");
    assert.equal(game.rooms.rooms.size, 0);
    a.emit("join-room", join);
    const [baseline] = await once(a, "game-state");
    assert.equal(baseline.count, 1);
    const room = [...game.rooms.rooms.values()][0];
    const state = room.getGameState();
    a.emit("input", null);
    a.emit("input", input);
    let delta;
    do {
      [delta] = await once(a, "delta-update");
    } while (delta.ack !== 1);
    a.emit("resync");
    assert.equal((await once(a, "game-state"))[0].base, null);
    state.snakes.values().next().value.die();
    const [result] = await once(a, "player-died");
    assert.ok(result.length >= 50);
    assert.equal(game.rooms.rooms.size, 0);
    await new Promise((r) => setTimeout(r, 1050));
    a.emit("join-room", join);
    await once(a, "game-state");
    const disconnected = once(a, "disconnect");
    b = client();
    await once(b, "connect");
    await disconnected;
    b.emit("join-room", join);
    await once(b, "game-state");
    assert.equal(game.rooms.rooms.size, 1);
    const replacement = [...game.rooms.rooms.values()][0];
    assert.equal(replacement.getGameState().players.size, 1);
    b.emit("leave");
    b.emit("ping");
    await once(b, "pong");
    assert.equal(replacement.isActive(), false);
    assert.equal(game.rooms.rooms.size, 0);
  },
);

test("blocked transport skips sends without advancing the snapshot base", () => {
  const { room, p } = setup();
  const frames = [];
  const socket = {
    id: p.socketId,
    conn: { transport: { writable: true } },
    emit: (event, s) => frames.push([event, s]),
  };
  const io = { sockets: { sockets: new Map([[p.socketId, socket]]) } };
  const network = new StateBroadcaster(io, {
    rooms: new Map([["test", room]]),
  });
  room.tick();
  network.broadcast();
  socket.conn.transport.writable = false;
  for (let i = 0; i < 6; i++) {
    room.tick();
    network.broadcast();
  }
  assert.equal(frames.length, 1);
  socket.conn.transport.writable = true;
  network.broadcast();
  assert.equal(frames[1][1].base, 1);
  assert.equal(frames[1][1].snakes[0][8].length, 12);
  network.reset(p.socketId);
  room.tick();
  network.broadcast();
  assert.equal(frames[2][0], "game-state");
  network.stop();
});
test("self crossing stays legal and trail memory is bounded through a long turn", () => {
  const { s, room } = setup();
  for (let i = 0; i < 600; i++) {
    s.targetDirection = s.direction + 0.13;
    room.tick();
  }
  assert.equal(s.isAlive, true);
  assert.ok(s.trail.length <= 1 + (G.MAX_LENGTH - 1) * perSegment);
  assert.ok(s.trail.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});
test("snake mass scales body girth and authoritative collision radius", () => {
  assert.equal(snakeScale(50), 1);
  assert.ok(snakeScale(250) > 1.5);
  assert.ok(snakeScale(1000) > 2.4);
  const { room, state, s, add } = setup();
  s.grow(950);
  assert.equal(s.length, 500);
  assert.equal(s.mass, 1000);
  // Segment radius at mass 1000 is ~2.5x * 8 = ~20, plus baby head 10 => ~30 reach.
  const b = add("b", 1900, 2124, -Math.PI / 2);
  b.ticks = s.ticks = 180;
  room.tick();
  assert.equal(state.players.get("b").snakeId, null);
  assert.equal(state.players.get("a").kills, 1);
});
test("bot-enabled room spawns live bots with preserved scores and radar data", () => {
  const state = new GameState(),
    room = new GameLoop(state, 6),
    cursor = new DeltaCompressor();
  const p = new Player("h", "h", "Human");
  const s = new Snake("h", "h", "Human", { x: 2500, y: 2500 }, 0, "ice");
  state.addPlayer(p);
  state.addSnake(s);
  for (let i = 0; i < 100; i++) room.tick();
  assert.ok(state.snakes.size >= 4);
  const f = cursor.build(room, p, s);
  assert.ok(Array.isArray(f.radar) && f.radar.length >= 9);
  assert.ok(room.getScoreSystem().getLeaderboard().length >= 2);
});
test("collision clamps deep predicted penetration during network latency and detects swept hits", () => {
  const { room, state, s, add } = setup();
  // Enemy snake oriented vertically along x = 2050 crossing y = 2100.
  const b = add("b", 2050, 2120, Math.PI / 2);
  s.ticks = b.ticks = 180;
  room.tick();
  const p = state.players.get("a");
  const cursor = new DeltaCompressor();
  const world = new InterpolationManager(s.id);
  world.rtt = 240;
  world.apply(cursor.build(room, p, s), 100);
  world.remoteTime(100);
  world.direction = 0;
  world.boost = true;
  world.remember({ seq: 1, direction: 0, isBoosting: true }, 100);
  const blocked = world.predict(340);
  // Head must stop near visual body surface (x <= 2050 - 18 + 0.5) instead of plowing through x=2050.
  assert.ok(blocked.head.x < 2034, `expected surface clamp, got x=${blocked.head.x}`);
  // Turning away must remain free instead of sticking.
  world.direction = Math.PI;
  world.remember({ seq: 2, direction: Math.PI, isBoosting: false }, 120);
  const escaped = world.predict(340);
  assert.ok(escaped.head.x <= blocked.head.x);
  // Server swept check also catches a boosting head stepping past an enemy segment.
  s.wantsBoost = true;
  for (let i = 0; i < 12 && s.isAlive; i++) room.tick();
  assert.equal(s.isAlive, false);
});
