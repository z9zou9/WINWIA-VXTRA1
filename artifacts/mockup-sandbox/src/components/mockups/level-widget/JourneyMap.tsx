import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Lock, Trophy, User, Sparkles, Star, Target } from "lucide-react";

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

function fmtPts(pts: number) {
  return pts.toLocaleString("en-US");
}

export function JourneyMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const currentNodeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current && currentNodeRef.current) {
      const container = containerRef.current;
      const node = currentNodeRef.current;
      const scrollPos = node.offsetTop - container.clientHeight / 2 + node.clientHeight / 2;
      container.scrollTop = scrollPos;
    }
  }, []);

  // Generate snake path
  const numNodes = LEVELS.length;
  const pathHeight = 1200;
  const segmentHeight = pathHeight / (numNodes - 1);
  const amplitude = 80;

  const getPos = (index: number) => {
    // Reverse index so level 1 is at the bottom, level 10 at the top
    const reversedIndex = numNodes - 1 - index;
    const y = reversedIndex * segmentHeight + 100; // +100 padding top
    // Sine wave offset
    const x = Math.sin((reversedIndex / (numNodes - 1)) * Math.PI * 3) * amplitude + 200;
    return { x, y };
  };

  // Generate SVG path string
  let pathD = "";
  for (let i = 0; i < numNodes; i++) {
    const p = getPos(i);
    if (i === 0) {
      pathD += `M ${p.x} ${p.y} `;
    } else {
      const prev = getPos(i - 1);
      const cpY = (p.y + prev.y) / 2;
      pathD += `C ${prev.x} ${cpY}, ${p.x} ${cpY}, ${p.x} ${p.y} `;
    }
  }

  // Calculate filled path length based on current progress
  const currentLvlIndex = MOCK.level - 1;
  const prevPos = getPos(currentLvlIndex);
  const nextPos = getPos(Math.min(currentLvlIndex + 1, numNodes - 1));
  const progressY = prevPos.y + (nextPos.y - prevPos.y) * (MOCK.progressPercent / 100);

  return (
    <div className="min-h-screen bg-zinc-950 p-6 flex items-start justify-center font-sans">
      <div className="w-full max-w-[440px] bg-zinc-900 rounded-[2rem] border border-zinc-800 shadow-2xl overflow-hidden flex flex-col h-[700px] relative">
        
        {/* Header Strip */}
        <div className="relative z-20 bg-zinc-900/90 backdrop-blur-md border-b border-zinc-800 px-6 py-4 shrink-0 flex items-center justify-between shadow-lg">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-zinc-400 text-xs font-bold tracking-widest uppercase">Current Rank</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ backgroundColor: MOCK.color + '20', color: MOCK.color }}>
                Lv {MOCK.level}
              </span>
            </div>
            <div className="text-2xl font-black text-white mt-1" style={{ textShadow: `0 0 12px ${MOCK.glow}` }}>
              {MOCK.name}
            </div>
          </div>
          <div className="text-right">
            <div className="text-zinc-400 text-xs font-bold tracking-widest uppercase mb-1">Progress</div>
            <div className="text-sm font-bold text-white">
              {fmtPts(MOCK.pointsIntoLevel)} / <span className="text-zinc-500">{fmtPts(MOCK.pointsForNextLevel)} pts</span>
            </div>
          </div>
        </div>

        {/* Scrollable Map Area */}
        <div 
          ref={containerRef}
          className="flex-1 overflow-y-auto relative scroll-smooth no-scrollbar"
          style={{ scrollBehavior: 'smooth' }}
        >
          <div className="relative w-full" style={{ height: pathHeight + 200 }}>
            
            {/* Background Pattern */}
            <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)', backgroundSize: '24px 24px' }}></div>

            {/* Path SVG */}
            <svg className="absolute top-0 left-0 w-full h-full pointer-events-none" viewBox={`0 0 400 ${pathHeight + 200}`} preserveAspectRatio="none">
              {/* Unfilled Path */}
              <path
                d={pathD}
                fill="none"
                stroke="#27272a"
                strokeWidth="16"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={pathD}
                fill="none"
                stroke="#18181b"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Filled Path (Masked) */}
              <mask id="path-mask">
                <rect x="0" y={progressY} width="400" height={pathHeight + 200 - progressY} fill="white" />
              </mask>
              <path
                d={pathD}
                fill="none"
                stroke={MOCK.color}
                strokeWidth="16"
                strokeLinecap="round"
                strokeLinejoin="round"
                mask="url(#path-mask)"
                style={{ filter: `drop-shadow(0 0 8px ${MOCK.color})` }}
              />
              <path
                d={pathD}
                fill="none"
                stroke="#fff"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
                mask="url(#path-mask)"
                className="opacity-50"
              />
            </svg>

            {/* Nodes */}
            {LEVELS.map((lvl, idx) => {
              const pos = getPos(idx);
              const isReached = MOCK.level >= lvl.level;
              const isCurrent = MOCK.level === lvl.level;
              const isMax = lvl.level === 10;
              const isLocked = !isReached;

              return (
                <div
                  key={lvl.level}
                  className="absolute transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center z-10"
                  style={{ left: pos.x, top: pos.y }}
                  ref={isCurrent ? currentNodeRef : null}
                >
                  {/* Label (floating beside) */}
                  <div className={`absolute whitespace-nowrap px-3 py-1.5 rounded-full font-bold text-xs shadow-lg backdrop-blur-md border ${pos.x > 200 ? 'right-full mr-4' : 'left-full ml-4'}`}
                       style={{
                         backgroundColor: isReached ? `${lvl.color}20` : 'rgba(39, 39, 42, 0.8)',
                         borderColor: isReached ? `${lvl.color}40` : 'rgba(63, 63, 70, 0.5)',
                         color: isReached ? lvl.color : '#71717a'
                       }}>
                    <div className="flex items-center gap-1.5">
                      {isLocked && <Lock size={10} className="opacity-50" />}
                      {lvl.level === 10 && <Target size={12} className="text-amber-400" />}
                      Lv {lvl.level} · {lvl.name}
                    </div>
                  </div>

                  {/* Current Node Avatar & Ring */}
                  {isCurrent && (
                    <motion.div 
                      className="absolute inset-0 z-0 rounded-full"
                      style={{ border: `2px solid ${MOCK.color}` }}
                      animate={{ scale: [1, 1.8], opacity: [1, 0] }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: "easeOut" }}
                    />
                  )}

                  {/* Node Button */}
                  <motion.div
                    whileHover={isReached ? { scale: 1.1 } : {}}
                    className={`relative w-14 h-14 rounded-full flex items-center justify-center z-10 shadow-xl border-4 ${isCurrent ? 'border-white' : isReached ? 'border-zinc-800' : 'border-zinc-800'}`}
                    style={{
                      background: isMax 
                        ? `linear-gradient(135deg, ${lvl.color}, #f59e0b)` 
                        : isReached 
                          ? `linear-gradient(135deg, ${lvl.color}, ${lvl.color}80)` 
                          : '#18181b',
                      boxShadow: isReached ? `0 0 20px ${lvl.glow}` : 'none'
                    }}
                  >
                    {isMax ? (
                      <div className="relative">
                        <Trophy size={24} className="text-white drop-shadow-md" />
                        <Sparkles size={12} className="absolute -top-2 -right-2 text-yellow-200 animate-pulse" />
                      </div>
                    ) : isCurrent ? (
                      <motion.div 
                        animate={{ y: [-3, 3] }}
                        transition={{ duration: 0.8, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
                        className="w-10 h-10 bg-zinc-900 rounded-full flex items-center justify-center border-2 border-white/20 shadow-inner"
                      >
                        <User size={18} className="text-white" />
                      </motion.div>
                    ) : isReached ? (
                      <Star size={20} className="text-white/90" />
                    ) : (
                      <Lock size={18} className="text-zinc-600" />
                    )}
                  </motion.div>

                  {/* Unlock AdToWall Aura for Level 10 */}
                  {isMax && (
                    <motion.div 
                      className="absolute top-full mt-3 flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 border border-amber-500/30 rounded-full text-[10px] font-bold text-amber-400 whitespace-nowrap"
                      animate={{ y: [0, -3, 0] }}
                      transition={{ duration: 2, repeat: Infinity }}
                    >
                      <Sparkles size={10} />
                      Unlocks AdToWall
                    </motion.div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Fade Gradient to look nice inside container */}
        <div className="absolute bottom-0 left-0 w-full h-12 bg-gradient-to-t from-zinc-900 to-transparent pointer-events-none z-20"></div>

        <style>{`
          .no-scrollbar::-webkit-scrollbar {
            display: none;
          }
          .no-scrollbar {
            -ms-overflow-style: none;
            scrollbar-width: none;
          }
        `}</style>
      </div>
    </div>
  );
}
