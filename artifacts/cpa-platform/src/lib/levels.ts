// Mirror of artifacts/api-server/src/lib/userLevel.ts — these MUST stay in
// sync. The server is authoritative; this file exists only so the UI can
// render level data offline and as a fallback before the API responds.

export type LevelDef = {
  level: number;
  name: string;
  xpRequired: number;
  color: string;
  glow: string;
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
export const MIN_LEVEL_FOR_ADTOWALL = 10;

export type UserLevelInfo = {
  level: number;
  name: string;
  color: string;
  glow: string;
  currentXp: number;
  levelStartXp: number;
  nextLevelXp: number | null;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
  isMaxLevel: boolean;
};

export function levelDef(level: number): LevelDef {
  const L = LEVELS.find(x => x.level === level);
  return L ?? LEVELS[0]!;
}
