// Single source of truth for the user-level system.
// XP = totalEarned (lifetime USD earned across all conversions). Each level
// requires a higher cumulative XP. Level 10 unlocks premium offerwalls
// (currently AdToWall).
//
// IMPORTANT: keep this list in sync with the LEVELS array on the frontend
// (artifacts/cpa-platform/src/lib/levels.ts) — both must agree on thresholds,
// names, and colors so server gating and client display never diverge.

export type LevelDef = {
  level: number;       // 1..10
  name: string;
  xpRequired: number;  // totalEarned in USD needed to reach this level
  color: string;       // hex, used for badges/progress bars
  glow: string;        // rgba glow for animations
};

export const LEVELS: LevelDef[] = [
  { level: 1,  name: "Newbie",   xpRequired: 0,    color: "#94a3b8", glow: "rgba(148,163,184,0.45)" },
  { level: 2,  name: "Rookie",   xpRequired: 0.5,  color: "#22d3ee", glow: "rgba(34,211,238,0.45)" },
  { level: 3,  name: "Bronze",   xpRequired: 1.5,  color: "#f97316", glow: "rgba(249,115,22,0.45)" },
  { level: 4,  name: "Silver",   xpRequired: 3.5,  color: "#cbd5e1", glow: "rgba(203,213,225,0.55)" },
  { level: 5,  name: "Gold",     xpRequired: 7.5,  color: "#facc15", glow: "rgba(250,204,21,0.55)" },
  { level: 6,  name: "Platinum", xpRequired: 15,   color: "#a3e635", glow: "rgba(163,230,53,0.50)" },
  { level: 7,  name: "Diamond",  xpRequired: 30,   color: "#38bdf8", glow: "rgba(56,189,248,0.55)" },
  { level: 8,  name: "Master",   xpRequired: 60,   color: "#a855f7", glow: "rgba(168,85,247,0.55)" },
  { level: 9,  name: "Elite",    xpRequired: 120,  color: "#ec4899", glow: "rgba(236,72,153,0.55)" },
  { level: 10, name: "Legend",   xpRequired: 250,  color: "#fbbf24", glow: "rgba(251,191,36,0.65)" },
];

export const MAX_LEVEL = 10;

// AdToWall is locked until the user reaches this level.
export const MIN_LEVEL_FOR_ADTOWALL = 10;

export type UserLevelInfo = {
  level: number;
  name: string;
  color: string;
  glow: string;
  currentXp: number;       // totalEarned
  levelStartXp: number;    // xp at the start of the current level
  nextLevelXp: number | null;  // xp needed to reach next level (null at max)
  xpIntoLevel: number;     // currentXp - levelStartXp
  xpForNextLevel: number;  // nextLevelXp - levelStartXp (0 at max)
  progressPercent: number; // 0..100 within the current level (100 at max)
  isMaxLevel: boolean;
};

export function computeLevel(totalEarnedRaw: number | string | null | undefined): UserLevelInfo {
  const totalEarned = Number(totalEarnedRaw);
  const xp = isFinite(totalEarned) && totalEarned > 0 ? totalEarned : 0;

  // Find the highest level whose xpRequired the user has met.
  let current = LEVELS[0]!;
  for (const L of LEVELS) {
    if (xp >= L.xpRequired) current = L;
    else break;
  }
  const next = LEVELS[current.level] ?? null; // LEVELS is 1-indexed by `level`, so next is at index = current.level
  const isMax = current.level >= MAX_LEVEL;

  const levelStartXp = current.xpRequired;
  const nextLevelXp = next?.xpRequired ?? null;
  const xpIntoLevel = Math.max(0, xp - levelStartXp);
  const xpForNextLevel = isMax ? 0 : Math.max(0, (nextLevelXp ?? 0) - levelStartXp);
  const progressPercent = isMax
    ? 100
    : xpForNextLevel > 0
      ? Math.min(100, (xpIntoLevel / xpForNextLevel) * 100)
      : 100;

  return {
    level: current.level,
    name: current.name,
    color: current.color,
    glow: current.glow,
    currentXp: xp,
    levelStartXp,
    nextLevelXp,
    xpIntoLevel,
    xpForNextLevel,
    progressPercent,
    isMaxLevel: isMax,
  };
}
