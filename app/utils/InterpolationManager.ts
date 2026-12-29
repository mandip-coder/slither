import {
  SKINS,
  resolveLook,
  type Appearance,
} from "../../server/src/config/cosmetics";
import { GAME_CONFIG as G } from "../../server/src/config/game.config";
import { NETWORK_CONFIG as N } from "../../server/src/config/network.config";
import {
  advance,
  perSegment,
  snakeScale,
  stride,
  wrapAngle,
  type Pose,
} from "../../server/src/utils/motion";
import type {
  InputCommand,
  Snapshot,
  FoodData,
} from "../../server/src/types/network.types";
import type { Point } from "../../server/src/types/game.types";

type Sample = Pose & {
  time: number;
  steps: number;
  size: number;
  mass: number;
};
type Command = InputCommand & { at: number };
export interface Track {
  id: string;
  name: string;
  skin: number;
  look: Appearance;
  boostLevel: number;
  trailAt: number;
  previous?: Point;
  trail: Point[];
  history: Point[];
  shield: boolean;
  samples: Sample[];
}
export type Display = Pose & {
  skip: number;
  size: number;
  mass: number;
  extension?: Point[];
};
type ContactSegment = {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  limSq: number;
};

function pointSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return wx * wx + wy * wy;
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) {
    const dx = px - bx;
    const dy = py - by;
    return dx * dx + dy * dy;
  }
  const b = c1 / c2;
  const dx = px - (ax + b * vx);
  const dy = py - (ay + b * vy);
  return dx * dx + dy * dy;
}

function copyPose(s: Sample): Display {
  return {
    head: { ...s.head },
    direction: s.direction,
    length: s.length,
    mass: s.mass,
    isBoosting: s.isBoosting,
    skip: 0,
    size: s.size,
  };
}
export function interpolate(track: Track, time: number): Display {
  const samples = track.samples,
    last = samples[samples.length - 1];
  if (samples.length === 1 && time <= last.time) return copyPose(last);
  if (time >= last.time) {
    const result = copyPose(last);
    const ms = Math.min(time - last.time, N.MAX_EXTRAPOLATION_MS);
    if (ms <= 0) return result;
    const prev = samples.length >= 2 ? samples[samples.length - 2] : undefined;
    const spanSec = prev ? (last.time - prev.time) / 1000 : 0;
    const maxTurn = G.TURN_SPEED / Math.pow(snakeScale(last.mass), 0.55);
    const omega =
      spanSec > 0.001
        ? Math.max(
            -maxTurn,
            Math.min(maxTurn, wrapAngle(last.direction - prev!.direction) / spanSec),
          )
        : 0;
    const speed = G.SNAKE_SPEED * (last.isBoosting ? G.BOOST_MULTIPLIER : 1);
    const steps = Math.max(1, Math.ceil(ms / G.TICK_INTERVAL));
    const stepSec = ms / 1000 / steps;
    const extension: Point[] = [];
    for (let s = 0; s < steps; s++) {
      result.direction = wrapAngle(result.direction + omega * stepSec);
      result.head.x += Math.cos(result.direction) * speed * stepSec;
      result.head.y += Math.sin(result.direction) * speed * stepSec;
      extension.push({ ...result.head });
    }
    if (extension.length > 1) result.extension = extension;
    const desired = (last.length - 1) * perSegment + 1;
    result.size = Math.min(desired, last.size + (speed * (ms / 1000)) / stride);
    return result;
  }
  let i = samples.length - 1;
  while (i > 0 && samples[i].time > time) i--;
  const a = samples[i],
    b = samples[i + 1];
  const t = Math.max(0, (time - a.time) / (b.time - a.time));
  // A boost edge can be inside a packet. Recover its tick from the number of distance steps.
  const ticks = Math.round((b.time - a.time) / G.TICK_INTERVAL);
  const boosted = Math.max(0, Math.min(ticks, b.steps - a.steps - ticks));
  const elapsed = t * ticks;
  const extra = a.isBoosting
    ? Math.min(boosted, elapsed)
    : Math.max(0, elapsed - (ticks - boosted));
  const skip = Math.max(0, last.steps - a.steps - elapsed - extra);
  const index = track.trail.length - 1 - skip;
  const p = track.trail[Math.floor(index)] ?? a.head,
    q = track.trail[Math.ceil(index)] ?? b.head;
  const f = index - Math.floor(index);
  return {
    head: { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f },
    direction: a.direction + wrapAngle(b.direction - a.direction) * t,
    length: a.length + (b.length - a.length) * t,
    mass: a.mass + (b.mass - a.mass) * t,
    isBoosting: a.isBoosting ? elapsed < boosted : elapsed >= ticks - boosted,
    size: a.size + (b.size - a.size) * t,
    skip: Math.min(track.trail.length - 1, skip),
  };
}

export class InterpolationManager {
  tracks = new Map<string, Track>();
  food = new Map<string, FoodData>();
  radar: number[] = [];
  powerups: [string, number, number, 0 | 1 | 2][] = [];
  leaderName = "";
  deathPings: { nx: number; ny: number; at: number }[] = [];
  frame?: Snapshot;
  received = 0;
  jitter = 0;
  clockOffset = 0;
  private delays: number[] = [];
  correction = 0;
  corrections = 0;
  interval = 0;
  private playedAt = 0;
  private playback = 0;
  private offset = { x: 0, y: 0, angle: 0 };
  raw = { x: 0, y: 0 };
  remoteTime(now: number) {
    const target = now - this.clockOffset - this.delay;
    const elapsed = now - this.playedAt;
    if (!this.playedAt || elapsed > 250) this.playback = target;
    else if (elapsed > 0) {
      const drift = target - (this.playback + elapsed);
      const limit = N.MAX_RATE_CHANGE;
      this.playback +=
        elapsed *
        (1 + Math.max(-limit, Math.min(limit, drift * N.PLAYBACK_GAIN)));
    }
    this.playedAt = now;
    return this.playback;
  }
  private commands: Command[] = [];
  private acknowledged?: Command;
  direction = 0;
  boost = false;
  rtt = 0;
  private replayRtt = 0;
  constructor(readonly id: string) {}
  get delay() {
    return Math.min(N.MAX_DELAY_MS, N.INTERPOLATION_MS + 2 * this.jitter);
  }
  get local() {
    return this.tracks.get(this.id);
  }
  remember(cmd: InputCommand, at: number) {
    this.commands.push({ ...cmd, at });
    if (this.commands.length > 64) this.commands.shift();
  }
  apply(frame: Snapshot, now: number) {
    const prior = this.frame;
    if (prior && frame.tick <= prior.tick) return "stale";
    if (frame.base !== null && frame.base !== prior?.tick) return "gap";
    // Pre-validate every snake id exists before mutating clocks, food, or tracks.
    const incomingIds = new Set(frame.added.map(([id]) => id));
    for (const [id] of frame.snakes) {
      const known =
        frame.base === null
          ? incomingIds.has(id)
          : this.tracks.has(id) || incomingIds.has(id);
      if (!known) return "gap";
    }
    const time = frame.tick * G.TICK_INTERVAL;
    const before = this.local ? this.predict(now) : null;
    // Adopt new probes only during reconciliation. A ping spike must not move
    // the head in the middle of a frame or outrun the command history.
    const targetRtt = Math.min(this.rtt, N.MAX_INPUT_LEAD_MS);
    this.replayRtt = prior
      ? this.replayRtt +
        Math.max(
          -N.RTT_SLEW_MS,
          Math.min(N.RTT_SLEW_MS, targetRtt - this.replayRtt),
        )
      : targetRtt;
    if (prior) {
      this.interval = now - this.received;
      const drift =
        now - this.received - (frame.tick - prior.tick) * G.TICK_INTERVAL;
      const absDrift = Math.min(200, Math.abs(drift));
      this.jitter +=
        (absDrift > this.jitter ? 0.1 : 0.03) * (absDrift - this.jitter);
    }
    // Average one-way delay, which input replay pairs with the ping time.
    // Late packets (stalls, retransmits) are network delay, not a clock change:
    // following them misaligns input replay and the snake jerks on turns. So
    // average the last two seconds without their latest quarter, and ease
    // toward that so the replay window never jumps.
    if (!prior) this.delays.length = 0;
    this.delays.push(now - time);
    if (this.delays.length > 2 * N.UPDATE_RATE) this.delays.shift();
    const sorted = [...this.delays].sort((a, b) => a - b);
    const kept = Math.ceil(sorted.length * 0.75);
    let target = 0;
    for (let i = 0; i < kept; i++) target += sorted[i] / kept;
    const slew = this.delays.length < 20 ? N.CLOCK_SLEW_MS * 3 : N.CLOCK_SLEW_MS;
    this.clockOffset =
      this.delays.length < 5
        ? target
        : this.clockOffset +
          Math.max(-slew, Math.min(slew, target - this.clockOffset));
    if (frame.base === null) {
      this.tracks.clear();
      this.food.clear();
    }
    for (const id of frame.removed) this.food.delete(id);
    for (const f of frame.food) this.food.set(f[0], f);
    for (const [id, name, skin, custom] of frame.added)
      this.tracks.set(id, {
        id,
        name,
        skin,
        look: SKINS[skin]
          ? resolveLook({ id: SKINS[skin].id, custom })
          : SKINS[0].look,
        boostLevel: 0,
        trailAt: 0,
        trail: [],
        history: [],
        samples: [],
        shield: false,
      });
    if (frame.radar) this.radar = frame.radar;
    for (const [
      id,
      x,
      y,
      angle,
      len,
      boost,
      shield,
      size,
      coords,
      mass,
    ] of frame.snakes) {
      const track = this.tracks.get(id);
      if (!track) return "gap";
      const { samples, trail } = track;
      for (let i = 0; i < coords.length; i += 2) {
        const x = coords[i] / N.COORD_SCALE,
          y = coords[i + 1] / N.COORD_SCALE;
        if (samples.length === 0 && i > 0) {
          const last = trail[trail.length - 1],
            span = Math.min(perSegment, size - trail.length);
          for (let j = 1; j < span; j++)
            trail.push({
              x: last.x + ((x - last.x) * j) / span,
              y: last.y + ((y - last.y) * j) / span,
            });
        }
        trail.push({ x, y });
      }
      // Retain old tail samples for delayed playback, even after the server trims.
      if (trail.length > size) {
        const removed = trail.length - size;
        for (let j = Math.max(0, removed - N.HISTORY_MARGIN); j < removed; j++)
          track.history.push(trail[j]);
        trail.splice(0, removed);
        if (track.history.length > N.HISTORY_MARGIN)
          track.history.splice(0, track.history.length - N.HISTORY_MARGIN);
      }
      track.shield = !!shield;
      const steps =
        (samples[samples.length - 1]?.steps ?? 0) + coords.length / 2;
      samples.push({
        head: { x: x / N.COORD_SCALE, y: y / N.COORD_SCALE },
        direction: angle / 10000,
        length: len / 100,
        mass: (mass ?? len) / 100,
        isBoosting: !!boost,
        time,
        steps,
        size,
      });
      if (samples.length > 8) samples.shift();
    }
    for (const [id, t] of this.tracks)
      if (t.samples[t.samples.length - 1]?.time !== time)
        this.tracks.delete(id);
    this.frame = frame;
    this.received = now;
    this.powerups = frame.powerups ?? [];
    if (frame.leaderboard) this.leaderName = frame.leaderboard[0]?.name ?? "";
    if (frame.deathPings) {
      for (let i = 0; i + 1 < frame.deathPings.length; i += 2) {
        this.deathPings.push({
          nx: frame.deathPings[i],
          ny: frame.deathPings[i + 1],
          at: now,
        });
      }
      if (this.deathPings.length > 8) {
        this.deathPings.splice(0, this.deathPings.length - 8);
      }
    }
    this.deathPings = this.deathPings.filter((p) => now - p.at < 5000);
    while (this.commands.length && this.commands[0].seq <= frame.ack)
      this.acknowledged = this.commands.shift();
    if (this.local && !prior)
      this.direction = wrapAngle(this.local.samples[0].direction);
    if (this.local && before) {
      this.offset = { x: 0, y: 0, angle: 0 };
      const after = this.predict(now);
      const x = before.head.x - after.head.x,
        y = before.head.y - after.head.y;
      this.correction = Math.hypot(x, y);
      if (this.correction > 1) this.corrections++;
      if (this.correction < N.RESET_ERROR)
        this.offset = {
          x,
          y,
          angle: wrapAngle(before.direction - after.direction),
        };
    }
    return "ok";
  }
  private collectObstacles(origin: Point, reach: number, headR: number) {
    const out: ContactSegment[] = [];
    if (this.playedAt <= 0 || this.local?.shield || this.tracks.size <= 1)
      return out;
    for (const t of this.tracks.values()) {
      if (t === this.local || t.shield || t.trail.length === 0) continue;
      const other = interpolate(t, this.playback);
      const otherScale = snakeScale(other.mass ?? other.length);
      const headLim = headR + G.HEAD_RADIUS * otherScale + 0.1;
      const bodyLim = headR + G.SEGMENT_RADIUS * otherScale + 0.1;
      const ox = origin.x,
        oy = origin.y;
      if (
        Math.abs(other.head.x - ox) <= reach + headLim &&
        Math.abs(other.head.y - oy) <= reach + headLim
      ) {
        out.push({
          ax: other.head.x,
          ay: other.head.y,
          bx: other.head.x,
          by: other.head.y,
          limSq: headLim * headLim,
        });
      }
      const box = reach + bodyLim;
      const bodyLimSq = bodyLim * bodyLim;
      const endIdx = Math.min(
        t.trail.length - 1,
        Math.max(0, t.trail.length - 1 - Math.floor(other.skip)),
      );
      const tailIdx = Math.max(0, endIdx - Math.ceil(other.size));
      let prev = other.head;
      for (let i = endIdx; i >= tailIdx; i -= perSegment) {
        const curr = t.trail[i];
        if (
          Math.max(prev.x, curr.x) >= ox - box &&
          Math.min(prev.x, curr.x) <= ox + box &&
          Math.max(prev.y, curr.y) >= oy - box &&
          Math.min(prev.y, curr.y) <= oy + box
        ) {
          out.push({
            ax: prev.x,
            ay: prev.y,
            bx: curr.x,
            by: curr.y,
            limSq: bodyLimSq,
          });
        }
        prev = curr;
        if (i > tailIdx && i - perSegment < tailIdx) {
          const tip = t.trail[tailIdx];
          if (
            Math.max(prev.x, tip.x) >= ox - box &&
            Math.min(prev.x, tip.x) <= ox + box &&
            Math.max(prev.y, tip.y) >= oy - box &&
            Math.min(prev.y, tip.y) <= oy + box
          ) {
            out.push({
              ax: prev.x,
              ay: prev.y,
              bx: tip.x,
              by: tip.y,
              limSq: bodyLimSq,
            });
          }
          break;
        }
      }
    }
    return out;
  }
  predict(now: number): Display {
    const samples = this.local!.samples;
    const latest = samples[samples.length - 1];
    const pose = copyPose(latest);
    // Replay unacknowledged steering from the estimated snapshot time.
    const age = Math.max(0, now - this.received);
    // Map a processed tick back to the sending client's input timeline.
    // Keep the input replay window separate from the network stall allowance.
    // Leave a small margin for commands that land on a tick boundary.
    const lead = Math.max(
      0,
      this.replayRtt - G.TICK_INTERVAL * N.COMMAND_MARGIN_TICKS,
    );
    const stamp = latest.time + this.clockOffset - lead;
    const horizon = Math.min(
      lead + N.MAX_PACKET_GAP_MS,
      Math.max(0, now - stamp),
    );
    const myScale = snakeScale(latest.mass);
    const headR = G.HEAD_RADIUS * myScale + 0.1;
    const maxDist =
      (horizon / 1000) * G.SNAKE_SPEED * G.BOOST_MULTIPLIER + 16;
    const obstacles = this.collectObstacles(latest.head, maxDist, headR);
    const wallR = G.MAP_RADIUS;
    const wallSq = wallR * wallR;
    const wallCheck =
      this.playedAt > 0 &&
      Math.hypot(latest.head.x - wallR, latest.head.y - wallR) + maxDist >
        wallR - 4;
    const penetrates = (x: number, y: number, fx: number, fy: number) => {
      if (wallCheck) {
        const rx = x - wallR,
          ry = y - wallR,
          frx = fx - wallR,
          fry = fy - wallR;
        const rSq = rx * rx + ry * ry;
        if (rSq > wallSq && rSq > frx * frx + fry * fry) return true;
      }
      for (let k = 0; k < obstacles.length; k++) {
        const o = obstacles[k];
        const dTo = pointSegmentDistSq(x, y, o.ax, o.ay, o.bx, o.by);
        if (dTo < o.limSq) {
          const dFrom = pointSegmentDistSq(fx, fy, o.ax, o.ay, o.bx, o.by);
          if (dTo < dFrom - 1e-6) return true;
        }
      }
      return false;
    };
    const extension: Point[] = [];
    let cmd = this.acknowledged,
      i = 0,
      arc = 0,
      clamped = false;
    for (let ms = 0; ms < horizon - 0.0001; ms += G.TICK_INTERVAL) {
      const slice = Math.min(G.TICK_INTERVAL, horizon - ms);
      const at = stamp + ms + slice;
      while (i < this.commands.length && this.commands[i].at <= at + 0.001)
        cmd = this.commands[i++];
      // Unsent pointer changes affect only the current partial step.
      const live = at >= now - 0.001;
      const px = pose.head.x,
        py = pose.head.y;
      advance(
        pose,
        live ? this.direction : (cmd?.direction ?? latest.direction),
        live ? this.boost : (cmd?.isBoosting ?? latest.isBoosting),
        slice / G.TICK_INTERVAL,
      );
      if (
        (wallCheck || obstacles.length > 0) &&
        penetrates(pose.head.x, pose.head.y, px, py)
      ) {
        let lo = 0,
          hi = 1;
        const dx = pose.head.x - px,
          dy = pose.head.y - py;
        for (let b = 0; b < 6; b++) {
          const mid = (lo + hi) * 0.5;
          if (penetrates(px + dx * mid, py + dy * mid, px, py)) hi = mid;
          else lo = mid;
        }
        pose.head.x = px + dx * lo;
        pose.head.y = py + dy * lo;
        arc += Math.hypot(pose.head.x - px, pose.head.y - py);
        if (lo > 0.05) extension.push({ ...pose.head });
        clamped = true;
        break;
      }
      arc += Math.hypot(pose.head.x - px, pose.head.y - py);
      extension.push({ ...pose.head });
    }
    const decay = Math.exp(-age / N.RECOVERY_MS);
    this.raw.x = pose.head.x;
    this.raw.y = pose.head.y;
    if (!clamped) {
      pose.head.x += this.offset.x * decay;
      pose.head.y += this.offset.y * decay;
      pose.direction = wrapAngle(pose.direction + this.offset.angle * decay);
      if (extension.length > 1 && arc > 1) {
        for (let k = 0; k < extension.length; k++) {
          const weight = (decay * (k + 1)) / extension.length;
          extension[k].x += this.offset.x * weight;
          extension[k].y += this.offset.y * weight;
        }
        pose.extension = extension;
      }
    } else {
      pose.direction = wrapAngle(pose.direction + this.offset.angle * decay);
      if (extension.length > 1 && arc > 1) pose.extension = extension;
    }
    // Growth holds the physical tail until enough history has accrued.
    // Accumulating true arc distance prevents tail rubberbanding on sharp turns.
    const desired = (pose.length - 1) * perSegment + 1;
    pose.size = Math.min(desired, latest.size + arc / stride);
    return pose;
  }
}
