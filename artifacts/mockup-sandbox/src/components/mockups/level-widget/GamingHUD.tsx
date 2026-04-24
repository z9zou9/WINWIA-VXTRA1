import React from "react";
import { motion } from "framer-motion";
import { Lock, Target, Shield, Triangle } from "lucide-react";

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

export function GamingHUD() {
  const currentLevelInfo = MOCK;
  const isMax = currentLevelInfo.isMaxLevel;
  const color = currentLevelInfo.color;
  const glow = currentLevelInfo.glow;

  const hexPoints = "50 0, 100 25, 100 75, 50 100, 0 75, 0 25";

  return (
    <div className="min-h-screen bg-[#050505] p-6 flex items-start justify-center font-mono text-slate-300">
      {/* Widget Container */}
      <div className="w-full max-w-[440px] relative">
        {/* Decorative corner brackets */}
        <div className="absolute -top-2 -left-2 w-4 h-4 border-t-2 border-l-2 border-slate-700"></div>
        <div className="absolute -top-2 -right-2 w-4 h-4 border-t-2 border-r-2 border-slate-700"></div>
        <div className="absolute -bottom-2 -left-2 w-4 h-4 border-b-2 border-l-2 border-slate-700"></div>
        <div className="absolute -bottom-2 -right-2 w-4 h-4 border-b-2 border-r-2 border-slate-700"></div>

        {/* Main Panel */}
        <div
          className="relative bg-[#0a0a0a] border border-slate-800 p-6 overflow-hidden"
          style={{
            boxShadow: \`0 0 40px \${glow}22, inset 0 0 20px rgba(0,0,0,0.8)\`,
          }}
        >
          {/* Scanline effect */}
          <div className="absolute inset-0 pointer-events-none opacity-10"
               style={{
                 backgroundImage: "repeating-linear-gradient(to bottom, transparent 0%, rgba(255,255,255,0.1) 1px, transparent 2px)",
                 backgroundSize: "100% 4px"
               }}
          ></div>

          {/* Header row */}
          <div className="flex justify-between items-start mb-6 relative z-10">
            <div>
              <div className="flex items-center gap-2 text-[10px] tracking-[0.2em] text-slate-500 mb-1">
                <Target size={12} className="text-slate-400" />
                <span>USER.STATUS.ACTIVE</span>
              </div>
              <h2 className="text-xs tracking-widest text-slate-400">
                CLASS: <span style={{ color, textShadow: \`0 0 10px \${glow}\` }} className="font-bold">{currentLevelInfo.name} Knight</span>
              </h2>
            </div>
            <div className="text-right">
              <div className="text-[10px] tracking-[0.2em] text-slate-500 mb-1">RANK</div>
              <div className="text-lg font-bold" style={{ color, textShadow: \`0 0 10px \${glow}\` }}>
                {currentLevelInfo.level} <span className="text-slate-600 text-sm">/ {currentLevelInfo.maxLevel}</span>
              </div>
            </div>
          </div>

          {/* Hex Emblem & Stats */}
          <div className="flex items-center gap-6 mb-8 relative z-10">
            {/* Hexagon Level Emblem */}
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
              <motion.svg
                viewBox="0 0 100 100"
                className="absolute inset-0 w-full h-full drop-shadow-xl"
                style={{ filter: \`drop-shadow(0 0 8px \${glow})\` }}
                animate={{ rotate: 360 }}
                transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
              >
                <polygon points={hexPoints} fill="#111" stroke={color} strokeWidth="2" strokeDasharray="5,5" />
              </motion.svg>
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full scale-[0.85]">
                <polygon points={hexPoints} fill={\`url(#hexGradient)\`} stroke={color} strokeWidth="1.5" />
                <defs>
                  <linearGradient id="hexGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={\`\${color}44\`} />
                    <stop offset="100%" stopColor="#000000" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="relative z-10 flex flex-col items-center">
                <Shield size={16} style={{ color }} className="mb-1" />
                <span className="text-2xl font-bold leading-none" style={{ color, textShadow: \`0 0 8px \${glow}\` }}>
                  {currentLevelInfo.level}
                </span>
              </div>
            </div>

            {/* Stats */}
            <div className="flex-1 space-y-3">
              <div className="flex justify-between items-end border-b border-slate-800 pb-1">
                <span className="text-[10px] tracking-widest text-slate-500">XP.CURRENT</span>
                <span className="text-lg font-bold text-white">{currentLevelInfo.currentPoints.toLocaleString()} <span className="text-xs text-slate-500 font-normal">PTS</span></span>
              </div>
              {!isMax && (
                <div className="flex justify-between items-end border-b border-slate-800 pb-1">
                  <span className="text-[10px] tracking-widest text-slate-500">XP.REQUIRED</span>
                  <span className="text-lg font-bold text-white">{currentLevelInfo.nextLevelPoints.toLocaleString()} <span className="text-xs text-slate-500 font-normal">PTS</span></span>
                </div>
              )}
            </div>
          </div>

          {/* XP Bar */}
          <div className="mb-6 relative z-10">
            <div className="flex justify-between text-[10px] tracking-widest mb-2">
              <span style={{ color }}>{currentLevelInfo.name.toUpperCase()}</span>
              {!isMax && <span className="text-slate-500">NEXT: {(LEVELS.find(l => l.level === currentLevelInfo.level + 1)?.name || "MAX").toUpperCase()}</span>}
            </div>
            
            <div className="relative h-4 bg-slate-900 border border-slate-800 overflow-hidden"
                 style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 8px 100%, 0 100%)" }} // Slight angled notch
            >
              {/* Tick marks */}
              <div className="absolute inset-0 flex justify-between px-1 opacity-20 pointer-events-none z-10">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="w-px h-full bg-white"></div>
                ))}
              </div>

              {/* Animated fill */}
              <motion.div
                className="absolute top-0 left-0 bottom-0 h-full flex items-center justify-end pr-1"
                style={{ 
                  background: \`linear-gradient(90deg, transparent, \${color})\`,
                  boxShadow: \`0 0 10px \${glow}\`,
                  width: \`\${currentLevelInfo.progressPercent}%\`
                }}
                initial={{ width: "0%" }}
                animate={{ width: \`\${currentLevelInfo.progressPercent}%\` }}
                transition={{ duration: 1.5, ease: "easeOut" }}
              >
                {/* Blade tip / Notch highlight */}
                <div className="w-1 h-full bg-white opacity-80" style={{ boxShadow: \`0 0 8px #fff\` }}></div>
              </motion.div>
            </div>
          </div>

          {/* Footer - Premium Unlocks */}
          <div className="relative p-3 border border-slate-800 bg-[#0a0a0a] mt-4 flex items-center justify-between overflow-hidden group z-10">
            {/* Shimmer on footer */}
            <motion.div
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white to-transparent opacity-[0.03]"
              animate={{ x: ["-100%", "200%"] }}
              transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
            />
            
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-8 h-8 rounded bg-slate-900 flex items-center justify-center border border-slate-800">
                <Lock size={14} className="text-slate-500" />
              </div>
              <div>
                <div className="text-[10px] text-slate-500 tracking-widest">▲ SYSTEM ALERT</div>
                <div className="text-xs text-slate-300 mt-0.5 tracking-wide uppercase">
                  Level {currentLevelInfo.unlockLevel} Unlocks <span className="text-[#fbbf24] font-bold">AdToWall</span>
                </div>
              </div>
            </div>
            
            <div className="relative z-10 opacity-50 group-hover:opacity-100 transition-opacity">
              <Triangle size={14} className="rotate-90 text-slate-500" fill="currentColor" />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
