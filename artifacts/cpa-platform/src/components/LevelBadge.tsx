import { motion, AnimatePresence } from "framer-motion";
import { Trophy, Lock, Sparkles, ChevronRight } from "lucide-react";
import type { UserLevelResponse } from "@/hooks/useUserLevel";
import { LEVELS } from "@/lib/levels";

type Props = {
  data: UserLevelResponse | null;
  loading?: boolean;
  levelUp?: boolean;
  variant?: "card" | "compact";
};

// Display layer: $1 = 1000 pts. Backend stores xpRequired in USD; we render in points.
function fmtPts(usd: number) {
  return `${Math.round(usd * 1000).toLocaleString("en-US")} pts`;
}

/**
 * Level + progress widget. Renders a hero card on the dashboard and shows the
 * full 10-step ladder at the bottom (current level highlighted). Animates the
 * progress bar fill and emits a celebration burst when `levelUp` is true.
 */
export function LevelBadge({ data, loading, levelUp, variant = "card" }: Props) {
  if (loading || !data) {
    return (
      <div
        className="rounded-3xl border p-6 animate-pulse"
        style={{ background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)" }}
      >
        <div className="h-16" />
      </div>
    );
  }

  const isMax = data.isMaxLevel;
  const currentColor = data.color;
  const currentGlow = data.glow;

  if (variant === "compact") {
    return (
      <div
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold"
        style={{
          background: `linear-gradient(135deg, ${currentColor}33, ${currentColor}11)`,
          border: `1px solid ${currentColor}55`,
          color: currentColor,
          boxShadow: `0 0 12px ${currentGlow}`,
        }}
      >
        <Trophy size={12} />
        Lv {data.level} · {data.name}
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="relative overflow-hidden rounded-3xl border p-5 sm:p-6"
      style={{
        background: `linear-gradient(135deg, ${currentColor}1a 0%, rgba(0,0,0,0.4) 60%)`,
        borderColor: `${currentColor}40`,
        boxShadow: `0 4px 24px ${currentGlow}, inset 0 1px 0 rgba(255,255,255,0.08)`,
      }}
    >
      {/* Animated background orb */}
      <motion.div
        className="absolute -top-20 -right-20 w-72 h-72 rounded-full pointer-events-none"
        style={{ background: `radial-gradient(circle, ${currentGlow} 0%, transparent 70%)` }}
        animate={{ scale: [1, 1.15, 1], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Level-up celebration burst */}
      <AnimatePresence>
        {levelUp && (
          <motion.div
            key="burst"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1.05 }}
            exit={{ opacity: 0, scale: 1.2 }}
            transition={{ duration: 0.6 }}
            className="absolute inset-0 pointer-events-none flex items-center justify-center"
          >
            <div
              className="px-4 py-2 rounded-full font-extrabold text-sm flex items-center gap-2"
              style={{
                background: `linear-gradient(135deg, ${currentColor}, #fff)`,
                color: "#000",
                boxShadow: `0 0 32px ${currentGlow}, 0 0 64px ${currentGlow}`,
              }}
            >
              <Sparkles size={14} /> Level Up! · {data.name}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative flex items-center gap-4">
        {/* Hex-style level chip */}
        <motion.div
          animate={levelUp ? { rotate: [0, -10, 10, -6, 6, 0], scale: [1, 1.18, 1] } : {}}
          transition={{ duration: 0.7 }}
          className="shrink-0 relative w-16 h-16 rounded-2xl flex flex-col items-center justify-center"
          style={{
            background: `linear-gradient(135deg, ${currentColor}, ${currentColor}cc)`,
            boxShadow: `0 8px 24px ${currentGlow}, inset 0 1px 0 rgba(255,255,255,0.4)`,
          }}
        >
          <Trophy size={14} className="text-white/90 mb-0.5" />
          <span className="text-xl font-black text-white leading-none">{data.level}</span>
        </motion.div>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-[10px] uppercase tracking-widest text-white/50 font-bold">Level {data.level} of {data.maxLevel}</span>
            {isMax && (
              <span className="text-[10px] uppercase tracking-widest font-bold" style={{ color: currentColor }}>
                MAX
              </span>
            )}
          </div>
          <h3 className="text-2xl font-black text-white leading-tight" style={{ textShadow: `0 0 16px ${currentGlow}` }}>
            {data.name}
          </h3>
          <p className="text-xs text-white/60 mt-0.5">
            {isMax
              ? `You've reached the highest rank — all offerwalls unlocked!`
              : `${fmtPts(data.xpIntoLevel)} / ${fmtPts(data.xpForNextLevel)} earned this level`}
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="relative mt-4 h-2.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${data.progressPercent}%` }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="h-full rounded-full relative overflow-hidden"
          style={{
            background: `linear-gradient(90deg, ${currentColor}, #fff, ${currentColor})`,
            backgroundSize: "200% 100%",
            boxShadow: `0 0 12px ${currentGlow}`,
          }}
        >
          {/* Shimmer */}
          <motion.div
            className="absolute inset-0"
            style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)" }}
            animate={{ x: ["-100%", "200%"] }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          />
        </motion.div>
      </div>

      {/* Next level hint */}
      {!isMax && data.nextLevelXp !== null && (
        <div className="mt-3 flex items-center justify-between text-[11px]">
          <span className="text-white/50">
            <span className="font-mono font-bold text-white/80">{fmtPts(data.currentXp)}</span> earned
          </span>
          <span className="flex items-center gap-1 text-white/60">
            Next: <span className="font-bold text-white">Lv {data.level + 1}</span>
            <ChevronRight size={11} />
            <span className="font-mono font-bold" style={{ color: currentColor }}>
              {fmtPts(data.nextLevelXp)}
            </span>
          </span>
        </div>
      )}

      {/* 10-step ladder */}
      <div className="mt-5 grid grid-cols-10 gap-1">
        {LEVELS.map(L => {
          const reached = data.level >= L.level;
          const isCurrent = data.level === L.level;
          const isUnlockGate = L.level === data.locks.adtowall.requiredLevel && !reached;
          return (
            <motion.div
              key={L.level}
              animate={isCurrent ? { scale: [1, 1.12, 1] } : {}}
              transition={{ duration: 1.6, repeat: Infinity }}
              className="relative aspect-square rounded-lg flex items-center justify-center text-[10px] font-black"
              style={{
                background: reached ? `linear-gradient(135deg, ${L.color}, ${L.color}aa)` : "rgba(255,255,255,0.04)",
                color: reached ? "#000" : "rgba(255,255,255,0.30)",
                border: isCurrent ? `1.5px solid #fff` : `1px solid ${reached ? `${L.color}77` : "rgba(255,255,255,0.06)"}`,
                boxShadow: isCurrent ? `0 0 12px ${L.color}` : reached ? `0 0 4px ${L.color}55` : "none",
              }}
              title={`${L.name} — ${fmtPts(L.xpRequired)}`}
            >
              {isUnlockGate ? <Lock size={9} /> : L.level}
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
