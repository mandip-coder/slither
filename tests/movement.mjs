import { BodyPath } from "../build/tests/app/utils/BodyPath.js";
import { Camera } from "../build/tests/app/utils/Camera.js";
import {
  InterpolationManager,
  interpolate,
} from "../build/tests/app/utils/InterpolationManager.js";
import { Snake } from "../server/dist/entities/Snake.js";
import { DeltaCompressor } from "../server/dist/network/DeltaCompressor.js";
import { GameLoop } from "../server/dist/core/GameLoop.js";
import { GameState } from "../server/dist/core/GameState.js";
import { Player } from "../server/dist/entities/Player.js";
import { GAME_CONFIG as G } from "../server/dist/config/game.config.js";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const percentile = (a) =>
  +a.sort((x, y) => x - y)[Math.floor(a.length * 0.95)].toFixed(3);
export function replay(
  hz,
  rtt,
  mode = "straight",
  variation = 1,
  coupled = process.argv.includes("--coupled"),
  // Internet-style delivery: `spread` ms of jitter, and every `stallEvery`th
  // packet held back `stall` ms (phone Wi-Fi power saving, TCP retransmits).
  { spread, stall = 0, stallEvery = 0 } = {},
) {
  const state = new GameState(),
    room = new GameLoop(state);
  const p = new Player("a", "a", "Pilot");
  const s = new Snake("a", "a", "Pilot", { x: 1100, y: 2100 }, 0, "ice");
  state.addPlayer(p);
  state.addSnake(s);
  const sim = new InterpolationManager("a"),
    cursor = new DeltaCompressor();
  sim.rtt = rtt;
  const dt = 1000 / hz,
    step = 1000 / 60;
  const camera = new Camera(),
    body = new BodyPath(),
    tailError = [],
    cameraError = [],
    spacing = [];
  let priorEnd, priorCam;
  const queue = [],
    local = [],
    remote = [],
    correction = [],
    tail = [],
    turns = [];
  let old,
    other,
    priorTail,
    prev,
    seq = 0,
    lastSend = -1;
  const target = (t) => (mode === "turn" ? Math.sin(t * 0.004) * 1.8 : 0);
  const boost = (t) => mode === "boost" && t % 1600 < 690;
  // Optional closed timing model. Feed identical numbered commands to the
  // client and server, including reliable boost edges and render-rate quantization.
  const sent = [];
  if (coupled) {
    for (let n = 0; n < 12 * hz; n++) {
      const now = n * dt;
      if (now < rtt / 2) continue;
      const last = sent.at(-1);
      if (
        last &&
        now - last.at < step * 2 - 0.001 &&
        last.cmd.isBoosting === boost(now)
      )
        continue;
      sent.push({
        at: now,
        cmd: {
          seq: sent.length + 1,
          direction: target(now),
          isBoosting: boost(now),
        },
      });
    }
  }
  let applied = 0,
    command = 0;
  // Generate 20 Hz snapshots, coalesce skipped updates just as the broadcaster does.
  for (let tick = 0; tick < 720; tick++) {
    const t = tick * step;
    if (coupled) {
      while (applied < sent.length && sent[applied].at + rtt / 2 <= t + 0.001) {
        const { cmd } = sent[applied++];
        s.targetDirection = cmd.direction;
        s.wantsBoost = cmd.isBoosting;
        p.ack = cmd.seq;
      }
    } else if (tick % 2 === 0) {
      s.targetDirection = target(t - rtt / 2);
      s.wantsBoost = boost(t - rtt / 2);
      p.ack = Math.max(0, Math.floor((t - rtt / 2) / (step * 2)) + 1);
    }
    if (tick) s.move();
    state.currentTick = tick;
    if (tick % 3 || (tick % 72 === 30 && variation)) continue;
    const offset =
      variation *
      (spread ?? Math.min(9, rtt * 0.45)) *
      (Math.sin(tick * 2.3) + 0.32 * Math.sin(tick * 0.3));
    const late = stallEvery && (tick / 3) % stallEvery === 0 ? stall : 0;
    // TCP delivers in order: a held packet also holds the ones behind it.
    const at = Math.max(
      t + rtt / 2 + offset + late,
      queue[queue.length - 1]?.at ?? 0,
    );
    queue.push({ at, f: cursor.build(room, p, s) });
  }
  for (let n = 0; n < 12 * hz; n++) {
    const now = n * dt;
    while (queue.length && queue[0].at <= now) {
      const { at, f } = queue.shift();
      sim.apply(f, at);
      if (at > 1500) correction.push(sim.correction);
    }
    if (!sim.local) continue;
    sim.direction = target(now);
    sim.boost = boost(now);
    if (coupled) {
      // Catch up on commands sent before the first snapshot created the track.
      while (sent[command] && sent[command].at <= now + 0.001) {
        sim.remember(sent[command].cmd, sent[command].at);
        command++;
      }
    } else if (now - lastSend >= step * 2 - 0.001) {
      sim.remember(
        { seq: ++seq, direction: sim.direction, isBoosting: sim.boost },
        now,
      );
      lastSend = now;
    }
    const a = sim.predict(now);
    const b = interpolate(
      sim.local,
      sim.remoteTime?.(now) ?? now - sim.clockOffset - sim.delay,
    );
    const tip = sim.local.trail[0];
    body.build(sim.local, a);
    camera.update(a, 1440, 900, dt / 1000, true);
    const dx = (head, last) => Math.hypot(head.x - last.x, head.y - last.y);
    if (now > 1500) {
      const expected =
        (G.SNAKE_SPEED * (a.isBoosting ? G.BOOST_MULTIPLIER : 1) * dt) / 1000;
      tailError.push(Math.abs(dx(body.tail, priorEnd) - expected));
      cameraError.push(Math.abs(dx(camera, priorCam) - expected));
      spacing.push(body.spacingError());
      local.push(Math.abs(dx(a.head, old) - expected));
      remote.push(
        Math.abs(
          dx(b.head, other) -
            ((b.isBoosting ? G.BOOST_MULTIPLIER : 1) * G.SNAKE_SPEED * dt) /
              1000,
        ),
      );
      tail.push(dx(tip, priorTail));
      turns.push(
        Math.abs(
          Math.atan2(
            Math.sin(a.direction - prev),
            Math.cos(a.direction - prev),
          ),
        ),
      );
    }
    priorEnd = { ...body.tail };
    priorCam = { x: camera.x, y: camera.y };
    old = a.head;
    other = b.head;
    priorTail = tip;
    prev = a.direction;
  }
  assert.ok(local.every(Number.isFinite) && remote.every(Number.isFinite));
  return {
    hz,
    rtt,
    mode,
    local: percentile(local),
    remote: percentile(remote),
    correction: percentile(correction),
    rawTail: percentile(tail),
    turn: percentile(turns),
    tail: percentile(tailError),
    camera: percentile(cameraError),
    spacing: percentile(spacing),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const rows = [];
  for (const hz of [30, 60, 120, 144])
    for (const rtt of [20, 50, 100, 150, 250]) rows.push(replay(hz, rtt));
  for (const m of ["turn", "boost"]) {
    if (process.argv.includes("--all")) {
      for (const hz of [30, 60, 120, 144])
        for (const rtt of [20, 50, 100, 150, 250])
          rows.push(replay(hz, rtt, m));
    } else rows.push(replay(60, 100, m));
  }
  console.table(rows);
}
