import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { initializeGameServer } from "../server/dist/index.js";
import { Snake } from "../server/dist/entities/Snake.js";
import { Player } from "../server/dist/entities/Player.js";
import { GameLoop } from "../server/dist/core/GameLoop.js";
import { GameState } from "../server/dist/core/GameState.js";
import { DeltaCompressor } from "../server/dist/network/DeltaCompressor.js";
import { validJoin } from "../server/dist/utils/validation.js";
import {
  SKINS,
  equip,
  validCustom,
  resolveLook,
} from "../server/dist/config/cosmetics.js";
import { BodyPath } from "../build/tests/app/utils/BodyPath.js";
import { Camera } from "../build/tests/app/utils/Camera.js";
import { InterpolationManager } from "../build/tests/app/utils/InterpolationManager.js";
import { visibleArc } from "../build/tests/app/utils/Ribbon.js";
import { replay } from "./movement.mjs";
import { GAME_CONFIG as G } from "../server/dist/config/game.config.js";
import { NETWORK_CONFIG as N } from "../server/dist/config/network.config.js";
import { perSegment } from "../server/dist/utils/motion.js";


test("irregular arrival and skipped sends stay inside straight-line p95 error budgets", () => {
  for (const hz of [30, 60, 120, 144])
    for (const rtt of [20, 50, 100, 150, 250]) {
      const m = replay(hz, rtt);
      assert.ok(
        m.local < 0.09 &&
          m.remote < 0.05 &&
          m.correction < 0.2 &&
          m.tail < 0.09 &&
          m.camera < 0.05,
        JSON.stringify(m),
      );
    }
  for (const mode of ["turn", "boost"]) {
    const m = replay(60, 100, mode);
    assert.ok(
      m.local < 0.15 &&
        m.remote < 0.2 &&
        m.correction < 0.6 &&
        m.spacing < 0.04,
      JSON.stringify(m),
    );
  }
});

test("camera converges equally at all frame rates and resets after a teleport", () => {
  const distances = [];
  for (const hz of [30, 60, 120, 144]) {
    const cam = new Camera();
    for (let i = 0; i <= hz; i++)
      cam.update(
        { head: { x: (150 * i) / hz, y: 0 }, length: 50 },
        1280,
        720,
        1 / hz,
        true,
      );
    distances.push(cam.x);
    cam.update(
      { head: { x: 500, y: 400 }, length: 500 },
      1920,
      1080,
      1 / hz,
      true,
    );
    assert.equal(cam.x, 500);
    assert.ok(Number.isFinite(cam.zoom));
  }
  assert.ok(Math.max(...distances) - Math.min(...distances) < 1e-8);
});

test("catalog, minimal overrides and untrusted customization", () => {
  assert.ok(SKINS.length >= 12);
  assert.equal(new Set(SKINS.map((s) => s.id)).size, SKINS.length);
  for (const { look, id } of SKINS) {
    assert.ok(validCustom(look));
    assert.deepEqual(equip(id, look), { id });
    assert.deepEqual(equip(id, { ...look, primary: "#070707" }), {
      id,
      custom: { primary: "#070707" },
    });
  }
  assert.deepEqual(resolveLook({ id: "missing" }), SKINS[0].look);
  for (const custom of [
    null,
    [],
    false,
    { glow: 4 },
    { glow: -1 },
    { glow: 1.5 },
    { eyes: "" },
    { speed: 1 },
    { primary: "#aabbcc00" },
    { pattern: "Missing" },
    { head: {} },
    JSON.parse('{"__proto__":"x"}'),
  ]) {
    assert.equal(
      validJoin({ playerName: "Pilot", skinId: "prism", custom }),
      false,
    );
  }
});

test("sharp turns, angle wrapping, boost and maximum growth preserve identical physics and bounded path storage", () => {
  const a = new Snake("a", "a", "X", { x: 2000, y: 2000 }, 3, "gold");
  const b = new Snake("b", "b", "Y", { x: 2000, y: 2000 }, 3, "prism", {
    head: "Viper",
    primary: "#000000",
    glow: 3,
  });
  const path = new BodyPath();
  let prior = 0;
  for (let i = 0; i < 3600; i++) {
    for (const s of [a, b]) {
      s.targetDirection = s.direction + (i % 140 < 70 ? 0.42 : -0.42);
      s.wantsBoost = i < 240 && i % 60 < 20;
      if (i % 30 === 0) s.grow(60);
      s.move();
    }
    assert.deepEqual(a.head, b.head);
    assert.equal(a.length, b.length);
    if (i % 10 === 0) {
      path.build(
        { trail: b.trail, history: [] },
        { head: b.head, size: b.trail.length, skip: 0 },
      );
      assert.ok(path.count <= 1499 && path.length >= prior - 0.01);
      assert.ok(path.spacingError() < 0.04);
      prior = path.length;
    }
  }
  assert.equal(b.trail.length, 1 + (G.MAX_LENGTH - 1) * perSegment);
  assert.deepEqual(a.trail, b.trail);
  assert.ok(
    Math.abs(prior - (G.MAX_LENGTH - 1) * G.SEGMENT_SPACING) < 0.01,
  );
});

test("identity is sent on visibility entry only, restored on reentry and removed on elimination", () => {
  const state = new GameState(),
    loop = new GameLoop(state),
    cursor = new DeltaCompressor();
  const player = new Player("a", "a", "a");
  const a = new Snake("a", "a", "a", { x: 1800, y: 2000 }, 0, "gold");
  const b = new Snake("b", "b", "b", { x: 2000, y: 2000 }, 0, "volt", {
    eyes: "Slit",
  });
  state.addPlayer(player);
  state.addSnake(a);
  state.addSnake(b);
  const world = new InterpolationManager("a");
  function frame() {
    state.currentTick++;
    loop.getSpatialGrid().rebuild(state.snakes);
    const f = cursor.build(loop, player, a);
    assert.equal(world.apply(f, state.currentTick * 17), "ok");
    return f;
  }
  assert.equal(frame().added.length, 2);
  assert.equal(world.tracks.get("b").look.eyes, "Slit");
  assert.deepEqual(frame().added, []);
  a.head.x = 4400;
  assert.equal(frame().eliminated, undefined);
  assert.ok(!world.tracks.has("b"));
  a.head.x = 1800;
  assert.deepEqual(frame().added, [["b", "b", 10, { eyes: "Slit" }]]);
  b.die();
  state.eliminated.add(b.id);
  assert.deepEqual(frame().eliminated, ["b"]);
  assert.ok(!world.tracks.has("b"));
});

test(
  "two real sockets receive validated remote looks on baseline and resync",
  { timeout: 6000 },
  async (t) => {
    const http = createServer(),
      server = new Server(http),
      game = initializeGameServer(server);
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const connect = () =>
      io("http://127.0.0.1:" + http.address().port, {
        forceNew: true,
        transports: ["websocket"],
        reconnection: false,
        autoConnect: false,
      });
    const a = connect(),
      b = connect();
    t.after(() => {
      a.disconnect();
      b.disconnect();
      game.stop();
      server.close();
    });
    a.connect();
    b.connect();
    await Promise.all([once(a, "connect"), once(b, "connect")]);
    const join = {
      playerName: "A",
      skinId: "prism",
      custom: { primary: "#112233", accessory: "Crown" },
    };
    a.emit("join-room", { ...join, custom: { glow: 42 } });
    await once(a, "join-error");
    a.emit("join-room", join);
    const [start] = await once(a, "game-state");
    assert.deepEqual(start.added[0][3], join.custom);
    b.emit("join-room", {
      playerName: "B",
      skinId: "gold",
      custom: { tail: "Comet" },
    });
    await once(b, "game-state");
    const state = [...game.rooms.rooms.values()][0].getGameState();
    const [one, two] = [...state.snakes.values()];
    // Keep both players inside the subscribed area independent of random spawning.
    const dx = one.head.x - two.head.x,
      dy = one.head.y - two.head.y + 100;
    for (const p of [two.head, ...two.trail]) {
      p.x += dx;
      p.y += dy;
    }
    const frames = Promise.all([once(a, "game-state"), once(b, "game-state")]);
    a.emit("resync");
    b.emit("resync");
    for (const [f] of await frames) {
      assert.deepEqual(f.added.find((row) => row[1] === "A")[3], join.custom);
      assert.deepEqual(f.added.find((row) => row[1] === "B")[3], {
        tail: "Comet",
      });
    }
    assert.deepEqual((await once(b, "delta-update"))[0].added, []);
  },
);

test("ribbon culling skips only retraced tails and preserves a diverging tip", () => {
  const points = Array.from({ length: 1000 }, (_, i) => ({
    x: Math.sin(i * 0.15) * 50,
    y: Math.cos(i * 0.15) * 50,
  }));
  assert.ok(visibleArc(points, points.length) < 300);
  points.at(-1).x += 200;
  assert.equal(visibleArc(points, points.length), points.length);
});

test("matched input timing preserves high-latency turns and boost edges at 30 to 144 Hz", () => {
  for (const hz of [30, 60, 120, 144])
    for (const rtt of [20, 50, 100, 150, 250])
      for (const mode of ["turn", "boost"]) {
        const m = replay(hz, rtt, mode, 1, true);
        assert.ok(
          m.local < 0.3 && m.remote < 0.24 && m.correction < 2,
          JSON.stringify(m),
        );
      }
});
test("internet latency, jitter and stalls keep turns smooth", () => {
  // Phones on a distant server: high ping, jitter, and packets held back by
  // Wi-Fi power saving. A stall must not be mistaken for a clock change.
  const nets = [
    [270, { spread: 20 }],
    [320, { spread: 35, stall: 160, stallEvery: 25 }],
    [450, { spread: 50, stall: 220, stallEvery: 20 }],
  ];
  for (const [rtt, net] of nets)
    for (const mode of ["straight", "turn"]) {
      const m = replay(60, rtt, mode, 1, true, net);
      assert.ok(
        m.local < 0.6 && m.tail < 0.7 && m.camera < 0.6 && m.correction < 5,
        JSON.stringify({ rtt, ...net, ...m }),
      );
    }
});
test("RTT changes cannot teleport the head and an interrupted connection stops extrapolating", () => {
  const state = new GameState(),
    room = new GameLoop(state),
    cursor = new DeltaCompressor();
  const player = new Player("a", "a", "a"),
    snake = new Snake("a", "a", "a", { x: 2500, y: 2500 }, 0, "ice");
  state.addPlayer(player);
  state.addSnake(snake);
  const world = new InterpolationManager("a");
  world.rtt = 250;
  world.boost = true;
  world.apply(cursor.build(room, player, snake), 1000);
  const initial = world.predict(1010);
  world.rtt = 5;
  assert.deepEqual(world.predict(1010).head, initial.head);
  assert.deepEqual(world.predict(1500).head, world.predict(8000).head);
  const window = 250 - (1000 / 60) * N.COMMAND_MARGIN_TICKS + N.MAX_PACKET_GAP_MS;
  assert.ok(
    world.predict(8000).head.x - snake.head.x <=
      (window * G.SNAKE_SPEED * G.BOOST_MULTIPLIER) / 1000 + 2,
  );
});
