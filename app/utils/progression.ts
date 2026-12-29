import type { Result } from "../../server/src/types/network.types";

export interface PlayerStats {
  bestScore: number;
  bestLength: number;
  bestKills: number;
  totalKills: number;
  totalGames: number;
  streakDays: number;
  lastDate: string;
}

export interface DailyMission {
  id: "score" | "kills" | "games";
  title: string;
  target: number;
  progress: number;
}

export interface ProgressionState {
  stats: PlayerStats;
  missionDate: string;
  missions: DailyMission[];
}

const STORAGE_KEY = "coil.progression";

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function yesterdayKey() {
  const d = new Date(Date.now() - 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function freshMissions(): DailyMission[] {
  return [
    { id: "score", title: "Earn 1,000 pts", target: 1000, progress: 0 },
    { id: "kills", title: "Get 3 KOs", target: 3, progress: 0 },
    { id: "games", title: "Play 3 rounds", target: 3, progress: 0 },
  ];
}

const defaultStats: PlayerStats = {
  bestScore: 0,
  bestLength: 0,
  bestKills: 0,
  totalKills: 0,
  totalGames: 0,
  streakDays: 0,
  lastDate: "",
};

export function readProgression(): ProgressionState {
  const today = todayKey();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      const stats: PlayerStats = {
        bestScore: Number(raw.stats?.bestScore) || 0,
        bestLength: Number(raw.stats?.bestLength) || 0,
        bestKills: Number(raw.stats?.bestKills) || 0,
        totalKills: Number(raw.stats?.totalKills) || 0,
        totalGames: Number(raw.stats?.totalGames) || 0,
        streakDays: Number(raw.stats?.streakDays) || 0,
        lastDate: typeof raw.stats?.lastDate === "string" ? raw.stats.lastDate : "",
      };
      const missions =
        raw.missionDate === today && Array.isArray(raw.missions)
          ? (raw.missions as DailyMission[])
          : freshMissions();
      return { stats, missionDate: today, missions };
    }
  } catch {}
  return { stats: { ...defaultStats }, missionDate: today, missions: freshMissions() };
}

export function recordRound(result: Result): {
  state: ProgressionState;
  newRecord: boolean;
} {
  const state = readProgression();
  const today = todayKey();
  const newRecord = result.score > state.stats.bestScore && result.score > 0;
  if (state.stats.lastDate !== today) {
    state.stats.streakDays =
      state.stats.lastDate === yesterdayKey() ? state.stats.streakDays + 1 : 1;
    state.stats.lastDate = today;
  }
  state.stats.bestScore = Math.max(state.stats.bestScore, result.score);
  state.stats.bestLength = Math.max(state.stats.bestLength, result.length);
  state.stats.bestKills = Math.max(state.stats.bestKills, result.kills);
  state.stats.totalKills += result.kills;
  state.stats.totalGames += 1;

  for (const m of state.missions) {
    if (m.id === "score") m.progress = Math.min(m.target, m.progress + result.score);
    else if (m.id === "kills") m.progress = Math.min(m.target, m.progress + result.kills);
    else if (m.id === "games") m.progress = Math.min(m.target, m.progress + 1);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  return { state, newRecord };
}

export function skinRequirement(skinId: string, stats: PlayerStats): string | null {
  if (skinId === "prism" && stats.bestScore < 600) return "600 Best Score";
  if (skinId === "volt" && stats.totalKills < 3) return "3 Total KOs";
  if (skinId === "toxic" && stats.totalGames < 5) return "5 Rounds";
  return null;
}
