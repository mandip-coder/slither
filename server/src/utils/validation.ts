import type { InputCommand, JoinRoomMessage } from "../types/network.types";
import { SKINS, validCustom } from "../config/cosmetics";
export function validJoin(msg: unknown): msg is JoinRoomMessage {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as JoinRoomMessage;
  const validRoom =
    m.roomId === undefined ||
    m.roomId === "main" ||
    (typeof m.roomId === "string" && /^[A-Z0-9]{4,8}$/.test(m.roomId));
  return (
    validRoom &&
    typeof m.playerName === "string" &&
    /^[a-zA-Z0-9 _-]{1,20}$/.test(m.playerName) &&
    !!m.playerName.trim() &&
    (m.custom === undefined || validCustom(m.custom)) &&
    SKINS.some((s) => s.id === m.skinId)
  );
}
export function validInput(msg: unknown): msg is InputCommand {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as InputCommand;
  return (
    Number.isSafeInteger(m.seq) &&
    m.seq > 0 &&
    Number.isFinite(m.direction) &&
    Math.abs(m.direction) <= Math.PI &&
    typeof m.isBoosting === "boolean"
  );
}
export class Bucket {
  private last = performance.now();
  private tokens: number;
  constructor(
    private rate: number,
    private burst = rate,
  ) {
    this.tokens = burst;
  }
  take(now = performance.now()) {
    this.tokens = Math.min(
      this.burst,
      this.tokens + ((now - this.last) * this.rate) / 1000,
    );
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}
