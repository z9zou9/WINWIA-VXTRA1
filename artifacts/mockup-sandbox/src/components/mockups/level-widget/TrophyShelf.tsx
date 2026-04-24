import React from "react";
import { motion } from "framer-motion";
import { Lock, Crown, Trophy, Sparkles, ChevronRight, Medal } from "lucide-react";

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
  { level: 1,  name: "Newbie",   pts: 0,   color: "#94a3b8", glow: "rgba(148,163,184,0.45)" },
  { level: 2,  name: "Rookie",   pts: 5,   color: "#22d3ee", glow: "rgba(34,211,238,0.45)"  },
  { level: 3,  name: "Bronze",   pts: 15,  color: "#f97316", glow: "rgba(249,115,22,0.45)"  },
  { level: 4,  name: "Silver",   pts: 30,  color: "#cbd5e1", glow: "rgba(203,213,225,0.55)" },
  { level: 5,  name: "Gold",     pts: 50,  color: "#facc15", glow: "rgba(250,204,21,0.55)"  },
  { level: 6,  name: "Platinum", pts: 75,  color: "#a3e635", glow: "rgba(163,230,53,0.50)"  },
  { level: 7,  name: "Diamond",  pts: 105, color: "#38bdf8", glow: "rgba(56,189,248,0.55)"  },
  { level: 8,  name: "Master",   pts: 140, color: "#a855f7", glow: "rgba(168,85,247,0.55)"  },
  { level: 9,  name: "Elite",    pts: 170, color: "#ec4899", glow: "rgba(236,72,153,0.55)"  },
  { level: 10, name: "Legend",   pts: 200, color: "#fbbf24", glow: "rgba(251,191,36,0.65)"  },
];

function fmtPts(pts: number) {
  return pts.toLocaleString("en-US");
}

export function TrophyShelf() {
  const activeLevelData = LEVELS.find((l) => l.level === MOCK.level)!;
  const ptsToLegend = LEVELS[LEVELS.length - 1].pts - MOCK.currentPoints;

  return (
    <div className="min-h-screen bg-[#0f1115] text-slate-200 p-6 flex items-start justify-center font-sans">
      <div className="w-full max-w-[440px] flex flex-col gap-6 relative">
        
        {/* Background glows */}
        <div className="absolute top-10 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full blur-[100px] opacity-30 pointer-events-none" style={{ backgroundColor: MOCK.color }} />

        {/* Header */}
        <div className="text-center z-10">
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center justify-center gap-2">
            <Trophy className="w-5 h-5 text-yellow-400" />
            Trophy Cabinet
          </h2>
          <p className="text-sm text-slate-400 mt-1 font-medium">
            {MOCK.level} of {MOCK.maxLevel} Trophies Earned &bull; {fmtPts(ptsToLegend)} pts to Legend
          </p>
        </div>

        {/* Featured Active Card */}
        <div className="flex justify-center mt-4 z-10">
          <motion.div 
            initial={{ scale: 0.9, y: 20, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ type: "spring", bounce: 0.4 }}
            className="relative group cursor-pointer"
          >
            {/* Spotlight / Float animation */}
            <motion.div 
              animate={{ y: [-4, 4, -4] }}
              transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
              className="relative w-56 h-80 rounded-2xl border flex flex-col items-center justify-center overflow-hidden"
              style={{
                background: `linear-gradient(160deg, #1e293b 0%, #0f172a 100%)`,
                borderColor: `${activeLevelData.color}50`,
                boxShadow: `0 20px 40px -10px ${activeLevelData.glow}, inset 0 1px 0 rgba(255,255,255,0.1)`
              }}
            >
              {/* Inner gradient orb */}
              <div 
                className="absolute inset-0 opacity-40 mix-blend-color-dodge pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 50% 0%, ${activeLevelData.color} 0%, transparent 60%)`
                }}
              />

              {/* Shine sweep */}
              <motion.div
                className="absolute inset-0 pointer-events-none opacity-50"
                style={{
                  background: "linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.4) 25%, transparent 30%)",
                  backgroundSize: "200% 200%",
                }}
                animate={{ backgroundPosition: ["200% 0%", "-100% 0%"] }}
                transition={{ repeat: Infinity, duration: 3, ease: "linear", repeatDelay: 4 }}
              />

              <div className="absolute top-4 left-0 w-full flex justify-center">
                <div className="bg-black/50 backdrop-blur-md border border-white/10 px-3 py-1 rounded-full text-[10px] font-bold tracking-widest text-white/90 shadow-xl flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                  EQUIPPED
                </div>
              </div>

              {/* Gem / Icon */}
              <div className="relative mb-6">
                <motion.div
                  animate={{ rotateY: [0, 15, -15, 0] }}
                  transition={{ repeat: Infinity, duration: 5, ease: "easeInOut" }}
                  className="w-24 h-24 rounded-full flex items-center justify-center relative z-10"
                  style={{
                    background: `linear-gradient(135deg, ${activeLevelData.color}, ${activeLevelData.color}40)`,
                    boxShadow: `0 0 40px ${activeLevelData.glow}, inset 0 2px 10px rgba(255,255,255,0.5)`
                  }}
                >
                  <Medal className="w-12 h-12 text-white drop-shadow-md" />
                </motion.div>
                
                {/* Floor reflection */}
                <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-16 h-2 bg-black/40 blur-sm rounded-full" />
              </div>

              <div className="text-center relative z-10 px-6 w-full">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">Level {activeLevelData.level}</span>
                <h3 className="text-3xl font-black text-white mb-4 drop-shadow-lg" style={{ textShadow: `0 2px 10px ${activeLevelData.glow}` }}>{activeLevelData.name}</h3>
                
                {/* Progress bar inside card */}
                <div className="w-full bg-black/40 rounded-full h-1.5 overflow-hidden mb-2 shadow-inner border border-white/5">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: \`\${MOCK.progressPercent}%\` }}
                    transition={{ duration: 1, delay: 0.5 }}
                    className="h-full rounded-full relative"
                    style={{ backgroundColor: activeLevelData.color }}
                  >
                    <div className="absolute inset-0 bg-white/20" />
                  </motion.div>
                </div>
                <div className="flex justify-between text-[10px] font-medium text-slate-400 px-1">
                  <span>{fmtPts(MOCK.currentPoints)} pts</span>
                  <span>{fmtPts(MOCK.nextLevelPoints)} pts</span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>

        {/* Shelf: Horizontal scroll strip */}
        <div className="mt-4 relative z-10">
          <div className="flex items-center gap-3 overflow-x-auto pb-6 pt-2 px-2 -mx-2 snap-x snap-mandatory scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
            {LEVELS.map((lvl) => {
              const isReached = MOCK.level >= lvl.level;
              const isCurrent = MOCK.level === lvl.level;
              const isLegend = lvl.level === 10;

              if (isLegend) {
                return (
                  <div key={lvl.level} className="snap-center shrink-0 w-28 h-36 rounded-xl relative overflow-hidden flex flex-col items-center justify-center border-2 border-yellow-500/50 bg-gradient-to-br from-yellow-900/40 to-black p-2 opacity-90 hover:opacity-100 transition-opacity">
                    <div className="absolute top-0 left-0 w-full h-full bg-yellow-500/5 pointer-events-none" />
                    <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-yellow-500 text-black text-[8px] font-black px-2 py-0.5 rounded-sm shadow-lg tracking-widest uppercase whitespace-nowrap">
                      Unlock AdToWall
                    </div>
                    <Crown className="w-8 h-8 text-yellow-400 mb-2 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]" />
                    <div className="text-center">
                      <div className="text-[9px] font-bold text-yellow-500/70 uppercase">Level 10</div>
                      <div className="text-sm font-black text-yellow-400">Legend</div>
                    </div>
                    {!isReached && (
                      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center">
                        <Lock className="w-5 h-5 text-yellow-600/50" />
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div 
                  key={lvl.level}
                  className={\`snap-center shrink-0 w-24 h-32 rounded-xl relative flex flex-col items-center justify-center p-2 border transition-all duration-300 \${isCurrent ? 'ring-2 ring-white/20 ring-offset-2 ring-offset-[#0f1115]' : ''}\`}
                  style={{
                    background: isReached 
                      ? \`linear-gradient(145deg, \${lvl.color}15, rgba(0,0,0,0.6))\` 
                      : 'rgba(255,255,255,0.02)',
                    borderColor: isReached ? \`\${lvl.color}30\` : 'rgba(255,255,255,0.05)',
                    opacity: isReached ? 1 : 0.6
                  }}
                >
                  {isReached ? (
                    <>
                      <div 
                        className="w-10 h-10 rounded-full flex items-center justify-center mb-2 shadow-lg"
                        style={{
                          background: \`linear-gradient(135deg, \${lvl.color}, \${lvl.color}60)\`,
                          boxShadow: \`0 0 15px \${lvl.glow}\`
                        }}
                      >
                        <Trophy className="w-5 h-5 text-white" />
                      </div>
                      <div className="text-center">
                        <div className="text-[8px] font-bold text-slate-500 uppercase tracking-wider">Level {lvl.level}</div>
                        <div className="text-xs font-bold text-slate-200">{lvl.name}</div>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Locked Silhouette */}
                      <div className="w-10 h-10 rounded-full flex items-center justify-center mb-2 bg-white/5 border border-white/5 shadow-inner">
                        <span className="text-lg font-black text-white/10">{lvl.level}</span>
                      </div>
                      <div className="text-center">
                        <div className="text-[8px] font-bold text-slate-600 uppercase tracking-wider">Locked</div>
                        <div className="text-xs font-bold text-slate-500">{lvl.pts} pts</div>
                      </div>
                      <div className="absolute top-2 right-2">
                        <Lock className="w-3 h-3 text-slate-600" />
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
