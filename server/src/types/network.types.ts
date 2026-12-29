import type { Custom } from "../config/cosmetics";
import type { LeaderboardEntry } from "./game.types";
export interface InputCommand {
  seq: number;
  direction: number;
  isBoosting: boolean;
}
export interface JoinRoomMessage {
  playerName: string;
  skinId: string;
  custom?: Custom;
  roomId?: string;
}
export interface Spawn {
  playerId: string;
  snakeId: string;
}
export interface Result {
  score: number;
  kills: number;
  length: number;
  seconds: number;
  killer: string | null;
}
export type FoodData = [
  id: string,
  x: number,
  y: number,
  radius: number,
  color: string,
];
export type PowerupKind = 0 | 1 | 2; // 0: Magnet, 1: 2x Score, 2: Shield
export type PowerupData = [
  id: string,
  x: number,
  y: number,
  kind: PowerupKind,
];
export interface KillFeedItem {
  killer: string;
  victim: string;
  bounty?: boolean;
}
export type Motion = [
  id: string,
  x: number,
  y: number,
  direction: number,
  length: number,
  boost: number,
  shield: number,
  trailSize: number,
  points: number[],
  mass?: number,
];
export type Identity = [
  id: string,
  name: string,
  skin: number,
  custom?: Custom,
];
export interface Snapshot {
  tick: number;
  base: number | null;
  ack: number;
  snakes: Motion[];
  added: Identity[];
  food: FoodData[];
  removed: string[];
  eliminated?: string[];
  count: number;
  score: number;
  kills: number;
  rank: number;
  leaderboard?: LeaderboardEntry[];
  radar?: number[];
  powerups?: PowerupData[];
  activePowerup?: [kind: PowerupKind, seconds: number];
  killFeed?: KillFeedItem[];
  deathPings?: number[];
  tickMs?: number;
}
export interface ToServer {
  "join-room": (msg: JoinRoomMessage) => void;
  input: (cmd: InputCommand) => void;
  leave: () => void;
  ping: () => void;
  resync: () => void;
}
export interface ToClient {
  "player-spawned": (spawn: Spawn) => void;
  "player-died": (result: Result) => void;
  "game-state": (snapshot: Snapshot) => void;
  "delta-update": (snapshot: Snapshot) => void;
  "join-error": (message: string) => void;
  pong: () => void;
}
