import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { Gauge, Save, RotateCcw, Info, AlertCircle, CheckCircle2 } from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

type Rate = { offerCount: string; avgPayout: string };
type RatesMap = Record<string, Rate>;

const PARTNER_LABELS: Record<string, { name: string; color: string }> = {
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
};

export default function AdminOfferwallRates() {
  const [saved, setSaved] = useState<RatesMap>({});
  const [draft, setDraft] = useState<RatesMap>({});
  const [partnerIds, setPartnerIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/admin/offerwall-rates`, { credentials: "include" })
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load rates");
        return r.json() as Promise<{ rates: RatesMap; partnerIds: string[] }>;
      })
      .then(data => {
        setSaved(data.rates);
        setDraft(data.rates);
        setPartnerIds(data.partnerIds);
        setLoading(false);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : "Could not load rates");
        setLoading(false);
      });
  }, []);

  const isDirty = partnerIds.some(pid => {
    const s = saved[pid]; const d = draft[pid];
    return !s || !d || s.offerCount !== d.offerCount || s.avgPayout !== d.avgPayout;
  });

  function updateField(pid: string, field: keyof Rate, value: string) {
    setDraft(prev => ({
      ...prev,
      [pid]: { ...(prev[pid] ?? { offerCount: "", avgPayout: "" }), [field]: value },
    }));
  }

  function resetRow(pid: string) {
    setDraft(prev => ({ ...prev, [pid]: saved[pid] }));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      // Only send rows that actually changed.
      const changed: RatesMap = {};
      for (const pid of partnerIds) {
        const s = saved[pid]; const d = draft[pid];
        if (!d) continue;
        if (!s || s.offerCount !== d.offerCount || s.avgPayout !== d.avgPayout) {
          changed[pid] = d;
        }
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
              Edit the offer count and average payout shown on each offerwall card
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
            These are display-only badges that appear on the public offerwall page. They do not change
            actual payouts paid to users — they're marketing copy. Use short values like
            <span className="font-mono text-white/90"> "400+"</span> or
            <span className="font-mono text-white/90"> "$6.50"</span>.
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
        {!loading && partnerIds.length > 0 && (
          <div className="space-y-2">
            {partnerIds.map(pid => {
              const meta = PARTNER_LABELS[pid] ?? { name: pid, color: "#94a3b8" };
              const d = draft[pid] ?? { offerCount: "", avgPayout: "" };
              const s = saved[pid];
              const rowDirty = !s || s.offerCount !== d.offerCount || s.avgPayout !== d.avgPayout;
              return (
                <div
                  key={pid}
                  className="flex items-center gap-3 p-3 rounded-xl transition-colors"
                  style={{
                    background: rowDirty ? "rgba(168,85,247,0.06)" : "rgba(255,255,255,0.03)",
                    border: `1px solid ${rowDirty ? "rgba(168,85,247,0.30)" : "rgba(255,255,255,0.06)"}`,
                  }}
                >
                  {/* Color swatch + name */}
                  <div className="flex items-center gap-2.5 w-32 shrink-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}80` }}
                    />
                    <span className="text-sm font-bold text-white truncate">{meta.name}</span>
                  </div>

                  {/* Offer count */}
                  <div className="flex-1 min-w-0">
                    <label className="block text-[9px] uppercase tracking-wider text-white/40 mb-1">Offer count</label>
                    <input
                      type="text"
                      value={d.offerCount}
                      onChange={e => updateField(pid, "offerCount", e.target.value)}
                      maxLength={24}
                      placeholder="400+"
                      className="w-full px-2.5 py-1.5 rounded-md text-sm font-mono bg-black/40 border border-white/10 text-white focus:border-cyan-400/60 focus:outline-none"
                    />
                  </div>

                  {/* Avg payout */}
                  <div className="flex-1 min-w-0">
                    <label className="block text-[9px] uppercase tracking-wider text-white/40 mb-1">Avg payout</label>
                    <input
                      type="text"
                      value={d.avgPayout}
                      onChange={e => updateField(pid, "avgPayout", e.target.value)}
                      maxLength={24}
                      placeholder="$6.50"
                      className="w-full px-2.5 py-1.5 rounded-md text-sm font-mono bg-black/40 border border-white/10 text-white focus:border-emerald-400/60 focus:outline-none"
                    />
                  </div>

                  {/* Reset */}
                  <button
                    onClick={() => resetRow(pid)}
                    disabled={!rowDirty}
                    className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    title="Reset row"
                  >
                    <RotateCcw size={14} />
                  </button>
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
