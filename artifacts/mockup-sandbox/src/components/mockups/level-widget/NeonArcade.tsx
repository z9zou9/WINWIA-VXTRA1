import React from "react";
import { motion } from "framer-motion";
import { Zap, Lock, Skull } from "lucide-react";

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

export function NeonArcade() {
  const isMax = MOCK.isMaxLevel;

  return (
    <div className="min-h-screen bg-background p-6 flex items-start justify-center font-mono">
      <div className="relative w-full max-w-[440px] overflow-hidden rounded-lg bg-[#0a001a] border-4 border-[#ff00ff] shadow-[0_0_20px_#ff00ff,inset_0_0_20px_#ff00ff] p-6 text-[#00ffff]">
        {/* CRT Scanline Overlay */}
        <div
          className="pointer-events-none absolute inset-0 z-50 opacity-20"
          style={{
            background: "repeating-linear-gradient(0deg, transparent, transparent 2px, #000 2px, #000 4px)",
          }}
        />

        {/* Glitching Title */}
        <motion.div
          animate={{
            x: [-2, 2, -2, 2, 0],
            opacity: [1, 0.8, 1, 0.9, 1],
          }}
          transition={{
            duration: 0.2,
            repeat: Infinity,
            repeatDelay: 3,
            ease: "linear",
          }}
          className="text-center mb-6"
        >
          <h2 className="text-xl md:text-2xl font-black tracking-widest text-[#ff00ff] drop-shadow-[0_0_8px_#ff00ff] uppercase">
            RANK {MOCK.level.toString().padStart(2, "0")} // {MOCK.name}
          </h2>
          <p className="text-xs text-[#ffff00] mt-2 tracking-widest uppercase drop-shadow-[0_0_4px_#ffff00]">
            High Score System
          </p>
        </motion.div>

        {/* Arcade Stats */}
        <div className="flex justify-between items-end mb-8 border-b-2 border-dashed border-[#00ffff]/30 pb-4">
          <div>
            <p className="text-[10px] text-[#ff00ff] uppercase tracking-widest mb-1">Current Pts</p>
            <motion.p
              animate={{ opacity: [1, 0.7, 1] }}
              transition={{ duration: 1.5, repeat: Infinity }}
              className="text-3xl font-black text-white drop-shadow-[0_0_10px_#fff]"
            >
              {MOCK.currentPoints.toLocaleString()}
            </motion.p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-[#00ffff] uppercase tracking-widest mb-1">Next Rank</p>
            <p className="text-xl font-bold text-[#00ffff] drop-shadow-[0_0_5px_#00ffff]">
              {isMax ? "MAX" : MOCK.nextLevelPoints.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Power Bar */}
        <div className="mb-6">
          <h3 className="text-xs text-[#ffff00] uppercase tracking-widest mb-3 flex items-center gap-2">
            <Zap size={14} className="text-[#ffff00]" /> Power Bar <Zap size={14} className="text-[#ffff00]" />
          </h3>
          <div className="flex gap-1 h-8">
            {LEVELS.map((lvl) => {
              const isPast = lvl.level < MOCK.level;
              const isCurrent = lvl.level === MOCK.level;
              const isFuture = lvl.level > MOCK.level;
              const isPremium = lvl.level === MOCK.unlockLevel;

              let bgColor = "#110022";
              let borderColor = "#330066";
              let shadow = "none";
              let content = null;

              if (isPast) {
                bgColor = "#ff00ff";
                borderColor = "#ff00ff";
                shadow = "0 0 10px #ff00ff";
              } else if (isCurrent) {
                bgColor = "#00ffff";
                borderColor = "#00ffff";
                shadow = "0 0 15px #00ffff";
              } else {
                bgColor = "#1a1a1a";
                borderColor = "#333";
              }

              return (
                <motion.div
                  key={lvl.level}
                  className="flex-1 flex justify-center items-center relative overflow-hidden"
                  style={{
                    backgroundColor: bgColor,
                    border: `2px solid ${borderColor}`,
                    boxShadow: shadow,
                  }}
                  animate={isCurrent ? { opacity: [1, 0.4, 1] } : {}}
                  transition={isCurrent ? { duration: 0.5, repeat: Infinity } : {}}
                >
                  {isPremium && (
                    <motion.div
                      animate={{ color: ["#ffff00", "#ff00ff", "#ffff00"] }}
                      transition={{ duration: 1, repeat: Infinity }}
                      className="absolute inset-0 flex items-center justify-center bg-black/50"
                    >
                      <Lock size={12} />
                    </motion.div>
                  )}
                </motion.div>
              );
            })}
          </div>
          
          <div className="flex justify-between items-center mt-2 px-1">
            <span className="text-[10px] text-[#ff00ff] tracking-widest">LVL 1</span>
            {isMax ? (
              <motion.span 
                animate={{ opacity: [1, 0, 1] }} 
                transition={{ duration: 0.8, repeat: Infinity }}
                className="text-[10px] text-[#ffff00] tracking-widest flex items-center gap-1 font-bold"
              >
                <Skull size={10} /> MAX LEVEL
              </motion.span>
            ) : (
              <span className="text-[10px] text-[#00ffff] tracking-widest">
                +{MOCK.pointsForNextLevel - MOCK.pointsIntoLevel} PTS TO {LEVELS[MOCK.level].name.toUpperCase()}
              </span>
            )}
            <span className="text-[10px] text-[#ffff00] tracking-widest relative">
              <motion.span
                 animate={{ opacity: [1, 0, 1] }}
                 transition={{ duration: 1.2, repeat: Infinity }}
                 className="absolute -top-4 -right-1 text-[8px] bg-[#ff00ff] text-white px-1 py-0.5 rounded shadow-[0_0_5px_#ff00ff]"
              >
                ADWALL
              </motion.span>
              LVL 10
            </span>
          </div>
        </div>

        {/* Insert Coin CTA */}
        <div className="text-center mt-10">
          <motion.div
            animate={{ opacity: [1, 0, 1] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: "steps(2)" }}
            className="inline-block border-2 border-[#ffff00] text-[#ffff00] px-6 py-2 text-sm tracking-[0.2em] uppercase font-bold shadow-[0_0_10px_#ffff00,inset_0_0_10px_#ffff00]"
          >
            {isMax ? "Game Completed" : "Insert Points to Continue"}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
