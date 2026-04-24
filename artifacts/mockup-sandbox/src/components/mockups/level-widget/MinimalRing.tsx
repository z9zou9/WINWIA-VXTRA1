import React from "react";
import { motion } from "framer-motion";
import { Lock } from "lucide-react";

const MOCK = {
  level: 4,
  name: "Silver",
  color: "#cbd5e1",
  glow: "rgba(203,213,225,0.55)",
  currentPoints: 35,
  levelStartPoints: 30,
  nextLevelPoints: 50,
  pointsIntoLevel: 5,
  pointsForNextLevel: 20,
  progressPercent: 25,
  isMaxLevel: false,
  maxLevel: 10,
  unlockLevel: 10,
};

const LEVELS = [
  { level: 1, name: "Newbie", pts: 0, color: "#94a3b8", glow: "rgba(148,163,184,0.45)" },
  { level: 2, name: "Rookie", pts: 5, color: "#22d3ee", glow: "rgba(34,211,238,0.45)" },
  { level: 3, name: "Bronze", pts: 15, color: "#f97316", glow: "rgba(249,115,22,0.45)" },
  { level: 4, name: "Silver", pts: 30, color: "#cbd5e1", glow: "rgba(203,213,225,0.55)" },
  { level: 5, name: "Gold", pts: 50, color: "#facc15", glow: "rgba(250,204,21,0.55)" },
  { level: 6, name: "Platinum", pts: 75, color: "#a3e635", glow: "rgba(163,230,53,0.50)" },
  { level: 7, name: "Diamond", pts: 105, color: "#38bdf8", glow: "rgba(56,189,248,0.55)" },
  { level: 8, name: "Master", pts: 140, color: "#a855f7", glow: "rgba(168,85,247,0.55)" },
  { level: 9, name: "Elite", pts: 170, color: "#ec4899", glow: "rgba(236,72,153,0.55)" },
  { level: 10, name: "Legend", pts: 200, color: "#fbbf24", glow: "rgba(251,191,36,0.65)" },
];

function formatNumber(num: number) {
  return new Intl.NumberFormat("en-US").format(num);
}

export function MinimalRing() {
  const radius = 96;
  const strokeWidth = 6;
  const normalizedRadius = radius - strokeWidth * 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const strokeDashoffset = circumference - (MOCK.progressPercent / 100) * circumference;

  return (
    <div className="min-h-screen bg-neutral-950 p-6 flex items-start justify-center font-sans antialiased text-neutral-100">
      <div className="w-full max-w-[400px] flex flex-col items-center pt-12 pb-10">
        
        {/* Title */}
        <div className="text-neutral-500 uppercase tracking-[0.2em] text-[10px] font-semibold mb-12">
          Current Rank
        </div>

        {/* Ring & Number */}
        <div className="relative w-[220px] h-[220px] flex items-center justify-center mb-8">
          {/* Background Track */}
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            <circle
              stroke="rgba(255,255,255,0.06)"
              fill="transparent"
              strokeWidth={strokeWidth}
              r={normalizedRadius}
              cx="110"
              cy="110"
            />
            {/* Animated Progress */}
            <motion.circle
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset }}
              transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
              stroke={MOCK.color}
              fill="transparent"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference + " " + circumference}
              r={normalizedRadius}
              cx="110"
              cy="110"
            />
          </svg>

          {/* Center Content */}
          <div className="flex flex-col items-center justify-center mt-2">
            <span className="text-[84px] leading-none font-light tracking-tighter" style={{ color: MOCK.color }}>
              {MOCK.level}
            </span>
          </div>
        </div>

        {/* Status Info */}
        <div className="text-center mb-16">
          <h2 className="text-2xl font-medium tracking-tight mb-2 text-white">
            {MOCK.name}
          </h2>
          <div className="text-[11px] uppercase tracking-widest font-medium text-neutral-500">
            {formatNumber(MOCK.currentPoints)} / {formatNumber(MOCK.nextLevelPoints)} pts
          </div>
        </div>

        {/* Milestone Dots */}
        <div className="flex items-center justify-center gap-[10px] w-full">
          {LEVELS.map((lvl) => {
            const isReached = MOCK.level >= lvl.level;
            const isCurrent = MOCK.level === lvl.level;
            const isUnlock = lvl.level === MOCK.unlockLevel;

            return (
              <div
                key={lvl.level}
                className="relative flex items-center justify-center"
              >
                {isUnlock && (
                  <div className="absolute -top-6 text-neutral-600">
                    <Lock size={10} strokeWidth={2.5} />
                  </div>
                )}
                
                {isCurrent ? (
                  <motion.div
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: MOCK.color }}
                    animate={{ scale: [1, 1.4, 1], opacity: [1, 0.7, 1] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  />
                ) : (
                  <div
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${
                      isReached ? "bg-neutral-400" : "bg-neutral-800"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

      </div>
    </div>
  );
}
