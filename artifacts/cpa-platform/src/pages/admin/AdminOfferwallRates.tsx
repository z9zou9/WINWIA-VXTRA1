import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { Gauge, Save, RotateCcw, Info, AlertCircle, CheckCircle2 } from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

type RatesMap = Record<string, number>;

const NETWORK_LABELS: Record<string, { name: string; color: string }> = {
  adtowall:    { name: "AdTowall",    color: "#06b6d4" },
  offery:      { name: "Offery",      color: "#00f0c8" },
  pixylabs:    { name: "Pixylabs",    color: "#f97316" },
  adswedmedia: { name: "Adswedmedia", color: "#3b82f6" },
  ovnix:       { name: "Ovnix",       color: "#f59e0b" },
  zadfly:      { name: "Zadfly",      color: "#a855f7" },
  taskwall:    { name: "Taskwall",    color: "#1da1f2" },
  upwall:      { name: "UpWall",      color: "#22c55e" },
  playtime:    { name: "Playtime",    color: "#a855f7" },
  clickwall:   { name: "Clickwall",   color: "#f97316" },
  flexwall:    { name: "FlexWall",    color: "#ec4899" },
  mmwall:      { name: "MMWall",      color: "#0ea5e9" },
  adtogame:    { name: "AdToGame",    color: "#10b981" },
};

function clampPct(v: number): number {
  if (!isFinite(v)) return 100;
  return Math.max(0, Math.min(100, Math.round(v * 100) / 100));
}

export default function AdminOfferwallRates() {
  const [saved, setSaved] = useState<RatesMap>({});
  const [draft, setDraft] = useState<RatesMap>({});
  const [networks, setNetworks] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/admin/offerwall-rates`, { credentials: "include" })
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load rates");
        return r.json() as Promise<{ rates: RatesMap; networks: string[] }>;
      })
      .then(data => {
        setSaved(data.rates);
        setDraft(data.rates);
        setNetworks(data.networks);
        setLoading(false);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : "Could not load rates");
        setLoading(false);
      });
  }, []);

  const isDirty = networks.some(net => (saved[net] ?? 100) !== (draft[net] ?? 100));

  function updateRate(net: string, value: number) {
    setDraft(prev => ({ ...prev, [net]: clampPct(value) }));
  }

  function resetRow(net: string) {
    setDraft(prev => ({ ...prev, [net]: saved[net] ?? 100 }));
  }

  function resetAll() {
    setDraft(saved);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const changed: RatesMap = {};
      for (const net of networks) {
        const s = saved[net] ?? 100;
        const d = draft[net] ?? 100;
        if (s !== d) changed[net] = d;
      }
      if (Object.keys(changed).length === 0) { setSaving(false); return; }
      const res = await fetch(`${API_BASE}/admin/offerwall-rates`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rates: changed }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "Failed to save");
      }
      const data = await res.json() as { rates: RatesMap };
      setSaved(data.rates);
      setDraft(data.rates);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppLayout requireAdmin>
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">

        {/* Header */}
        <div className="flex items-center gap-3 mb-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
            style={{ background: "linear-gradient(135deg,#06b6d4,#a855f7)" }}
          >
            <Gauge size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-white truncate">Offerwall Rates</h1>
            <p className="text-sm text-white/50">
              Set the percentage of each offerwall payout that users receive
            </p>
          </div>
        </div>

        {/* Info banner */}
        <div
          className="flex items-start gap-3 p-4 rounded-xl"
          style={{ background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.25)" }}
        >
          <Info size={16} className="text-cyan-400 mt-0.5 shrink-0" />
          <p className="text-xs text-white/70 leading-relaxed">
            Each network's percentage is applied to every postback before crediting the user. Example:
            set <span className="font-mono text-white/90">AdToGame to 70%</span> and a $1.00 conversion
            credits the user $0.70. Default is <span className="font-mono text-white/90">100%</span>
            {" "}(full payout). Changes take effect immediately for all new conversions.
          </p>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-12 text-white/40 text-sm">
            Loading rates…
          </div>
        )}

        {/* Error */}
        {error && (
          <div
            className="flex items-start gap-3 p-3 rounded-lg"
            style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.30)" }}
          >
            <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
            <p className="text-xs text-red-300">{error}</p>
          </div>
        )}

        {/* Rate rows */}
        {!loading && networks.length > 0 && (
          <div className="space-y-2">
            {networks.map(net => {
              const meta = NETWORK_LABELS[net] ?? { name: net, color: "#94a3b8" };
              const d = draft[net] ?? 100;
              const s = saved[net] ?? 100;
              const rowDirty = s !== d;
              const trackColor =
                d >= 90 ? "#22c55e" :
                d >= 60 ? "#06b6d4" :
                d >= 30 ? "#f59e0b" :
                "#ef4444";
              return (
                <div
                  key={net}
                  className="p-3 rounded-xl transition-colors"
                  style={{
                    background: rowDirty ? "rgba(168,85,247,0.06)" : "rgba(255,255,255,0.03)",
                    border: `1px solid ${rowDirty ? "rgba(168,85,247,0.30)" : "rgba(255,255,255,0.06)"}`,
                  }}
                >
                  <div className="flex items-center gap-3">
                    {/* Color swatch + name */}
                    <div className="flex items-center gap-2.5 w-36 shrink-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}80` }}
                      />
                      <span className="text-sm font-bold text-white truncate">{meta.name}</span>
                    </div>

                    {/* Slider */}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={d}
                      onChange={e => updateRate(net, Number(e.target.value))}
                      className="flex-1 accent-cyan-400"
                      style={{ accentColor: trackColor }}
                    />

                    {/* Number input */}
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={d}
                        onChange={e => updateRate(net, Number(e.target.value))}
                        className="w-16 px-2 py-1 rounded-md text-sm font-mono text-right bg-black/40 border border-white/10 text-white focus:border-cyan-400/60 focus:outline-none"
                      />
                      <span className="text-sm font-bold" style={{ color: trackColor }}>%</span>
                    </div>

                    {/* Reset */}
                    <button
                      onClick={() => resetRow(net)}
                      disabled={!rowDirty}
                      className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      title="Reset row"
                    >
                      <RotateCcw size={14} />
                    </button>
                  </div>

                  {/* Preview line */}
                  <div className="ml-[156px] mt-1.5 text-[10px] text-white/40 font-mono">
                    $1.00 payout → user gets <span className="text-white/70">${(d / 100).toFixed(2)}</span>
                    {rowDirty && (
                      <span className="ml-2 text-purple-400">(was ${(s / 100).toFixed(2)})</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Save bar */}
        {!loading && (
          <div className="sticky bottom-4 flex items-center justify-end gap-3 pt-2">
            {savedToast && (
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                <CheckCircle2 size={14} /> Saved
              </div>
            )}
            <button
              onClick={resetAll}
              disabled={!isDirty || saving}
              className="px-3 py-2 rounded-xl text-xs font-bold text-white/70 hover:text-white border border-white/10 hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Discard
            </button>
            <button
              onClick={handleSave}
              disabled={!isDirty || saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all"
              style={{
                background: isDirty
                  ? "linear-gradient(135deg, #06b6d4, #a855f7)"
                  : "rgba(255,255,255,0.08)",
                opacity: !isDirty || saving ? 0.5 : 1,
                cursor: !isDirty || saving ? "not-allowed" : "pointer",
                boxShadow: isDirty ? "0 4px 24px rgba(168,85,247,0.35)" : "none",
              }}
            >
              <Save size={15} />
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        )}

      </div>
    </AppLayout>
  );
}
