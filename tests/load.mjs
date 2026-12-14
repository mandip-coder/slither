import { fork } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { initializeGameServer } from "../server/dist/index.js";
import { GameLoop } from "../server/dist/core/GameLoop.js";
import { StateBroadcaster } from "../server/dist/network/StateBroadcaster.js";

const [count, seconds, profile = "local"] = process.argv.slice(2);
const n = Number(count || 10),
  duration = Number(seconds || 10);
const round = (x) => Math.round(x * 100) / 100;
const p95 = (xs) =>
  round(xs.sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] || 0);
if (process.send) {
  // Separate process so server CPU and event loop measurements exclude clients.
  console.log = console.debug = console.warn = () => {};
  let seed = 12345;
  Math.random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const http = createServer(),
    server = new Server(http, { transports: ["websocket"] });
  const lag = monitorEventLoopDelay({ resolution: 10 });
  let ticks = [],
    broadcasts = [],
    cpu,
    start,
    heap = [],
    rooms = new Set();
  function measure(proto, key, list) {
    const orig = proto[key];
    proto[key] = function (...args) {
      const t = performance.now();
      const result = orig.apply(this, args);
      if (start) list.push(performance.now() - t);
      if (key === "tick") rooms.add(this.getGameState());
      return result;
    };
  }
  measure(GameLoop.prototype, "tick", ticks);
  measure(StateBroadcaster.prototype, "broadcast", broadcasts);
  // Stress scenarios may exceed the deployment default. Limit changes to this child.
  process.env.MAX_ROOMS ??= String(
    Math.max(2, Math.ceil(n / Number(process.env.ROOM_CAPACITY || 50))),
  );
  initializeGameServer(server);
  http.listen(0, "127.0.0.1", () => process.send(http.address().port));
  const sample = () => {
    global.gc?.();
    heap.push(round(process.memoryUsage().heapUsed / 1e6));
  };
  process.on("message", (msg) => {
    if (msg === "start") {
      sample();
      if (duration >= 60) setInterval(sample, 30000);
      lag.enable();
      cpu = process.cpuUsage();
      start = performance.now();
    } else {
      const elapsed = (performance.now() - start) / 1000,
        usage = process.cpuUsage(cpu);
      const players = [...rooms].map((s) => s.players.size);
      lag.disable();
      sample();
      process.send(
        {
          players,
          stepsPerRoomSec: round(ticks.length / elapsed / rooms.size),
          tickP95ms: p95(ticks),
          broadcastP95ms: p95(broadcasts),
          loopP95ms: round(lag.percentile(95) / 1e6),
          cpuPct: round((usage.user + usage.system) / 10000 / elapsed),
          heapMB: heap,
        },
        () => process.exit(),
      );
    }
  });
  process.on("disconnect", () => process.exit());
} else {
  const child = fork(
    new URL(import.meta.url),
    [String(n), String(duration), profile],
    { execArgv: ["--expose-gc"] },
  );
  const [port] = await once(child, "message");
  let bytes = 0,
    frames = 0,
    joins = 0,
    deaths = 0,
    active = false,
    first = [],
    ping = [],
    acks = [],
    running = true;
  const clients = [];
  const delay = profile === "high" ? 120 : profile === "moderate" ? 45 : 0;
  const jitter = delay ? delay / 2 : 0;
  const later = (fn) =>
    delay ? setTimeout(fn, delay + jitter * (Math.random() * 2 - 1)) : fn();
  for (let i = 0; i < n; i++) {
    const socket = io("http://127.0.0.1:" + port, {
      transports: ["websocket"],
      forceNew: true,
    });
    clients.push(socket);
    let joined,
      seq = 0,
      lastPong,
      sent = new Map();
    const join = () => {
      joined = performance.now();
      seq = 0;
      sent.clear();
      socket.emit("join-room", {
        playerName: "bot" + i,
        skinId: "ice",
        roomId: "main",
      });
    };
    socket.on("connect", join);
    socket.on("player-died", () => {
      deaths++;
      if (running) setTimeout(join, 550);
    });
    socket.on("pong", () => {
      if (active) ping.push(performance.now() - lastPong);
    });
    socket.onAny((event, data) => {
      if (active) bytes += Buffer.byteLength(JSON.stringify([event, data]));
      if (event === "game-state" && joined) {
        first.push(performance.now() - joined);
        joins++;
        joined = 0;
      }
      if (active && (event === "game-state" || event === "delta-update")) {
        frames++;
        later(() => {
          if (sent.has(data.ack)) {
            acks.push(performance.now() - sent.get(data.ack));
            sent.delete(data.ack);
          }
        });
      }
    });
    socket.steer = () => {
      if (!socket.connected || (profile === "high" && Math.random() < 0.08))
        return;
      const input = {
        type: "direction-change",
        timestamp: Date.now(),
        seq: ++seq,
        direction: Math.sin(performance.now() / 1400 + i) * Math.PI,
        isBoosting: i % 7 === 0 && seq % 100 < 20,
      };
      if (sent.size >= 64) sent.delete(sent.keys().next().value);
      sent.set(seq, performance.now());
      later(() => {
        if (socket.connected) socket.volatile.emit("input", input);
      });
    };
    socket.probe = () => {
      if (socket.connected) {
        lastPong = performance.now();
        socket.emit("ping");
      }
    };
  }
  const steering = setInterval(() => clients.forEach((s) => s.steer()), 50);
  const probes = setInterval(() => clients.forEach((s) => s.probe()), 1000);
  await sleep(2200);
  active = true;
  child.send("start");
  const begin = performance.now();
  if (profile === "high") {
    setTimeout(() => clients[0].io.engine?.close(), duration * 400);
    setTimeout(() => {
      const stream = clients.at(-1).io.engine?.transport.ws?._socket;
      stream?.pause();
      setTimeout(() => stream?.resume(), 1200);
    }, duration * 600);
  }
  await sleep(duration * 1000);
  const elapsed = (performance.now() - begin) / 1000;
  running = active = false;
  clearInterval(steering);
  clearInterval(probes);
  child.send("finish");
  const [metrics] = await once(child, "message");
  clients.forEach((s) => s.disconnect());
  console.log(
    JSON.stringify({
      n,
      duration,
      profile,
      joins,
      deaths,
      initialP95ms: p95(first),
      kBpsEach: round(bytes / 1000 / n / elapsed),
      updatesEach: round(frames / n / elapsed),
      pingP95ms: p95(ping),
      ackP95ms: acks.length ? p95(acks) : null,
      ...metrics,
    }),
  );
  if (joins < n || !frames) process.exitCode = 1;
}
