import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Flame, RefreshCw, DollarSign, Clock, ChevronLeft, ChevronRight,
  CheckCircle2, Search, Wallet, Users, TrendingUp, X, AlertCircle,
} from "lucide-react";
import { format } from "date-fns";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

const NETWORK_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  adtowall:    { bg: "bg-orange-500/10",  text: "text-orange-400",  dot: "bg-orange-400"  },
  adtogame:    { bg: "bg-orange-500/10",  text: "text-orange-400",  dot: "bg-orange-400"  },
  zadfly:      { bg: "bg-yellow-500/10",  text: "text-yellow-400",  dot: "bg-yellow-400"  },
  pixylabs:    { bg: "bg-pink-500/10",    text: "text-pink-400",    dot: "bg-pink-400"    },
  offery:      { bg: "bg-blue-500/10",    text: "text-blue-400",    dot: "bg-blue-400"    },
  adswedmedia: { bg: "bg-cyan-500/10",    text: "text-cyan-400",    dot: "bg-cyan-400"    },
  upwall:      { bg: "bg-green-500/10",   text: "text-green-400",   dot: "bg-green-400"   },
  ovnix:       { bg: "bg-violet-500/10",  text: "text-violet-400",  dot: "bg-violet-400"  },
  taskwall:    { bg: "bg-indigo-500/10",  text: "text-indigo-400",  dot: "bg-indigo-400"  },
  flexwall:    { bg: "bg-rose-500/10",    text: "text-rose-400",    dot: "bg-rose-400"    },
  playtime:    { bg: "bg-emerald-500/10", text: "text-emerald-400", dot: "bg-emerald-400" },
  custom:      { bg: "bg-slate-500/10",   text: "text-slate-400",   dot: "bg-slate-400"   },
};

const nc = (source: string) =>
  NETWORK_COLORS[(source ?? "").toLowerCase()] ?? { bg: "bg-slate-500/10", text: "text-slate-400", dot: "bg-slate-400" };

interface Conversion {
  id: number;
  amount: number;
  status: string;
  created_at: string;
  offer_name: string;
  source: string;
  network_name: string;
  user_display: string;
  user_email: string;
}

interface WalletWithdrawal {
  id: number;
  user_id: string;
  email: string;
  amount: number;
  method: string;
  created_at: string;
}

interface WalletOffer {
  offer_name: string;
  source: string;
  times_done: number;
  total_amount: number;
}

interface WalletResult {
  users: { id: string; email: string }[];
  pendingWithdrawals: WalletWithdrawal[];
  pendingOffers: WalletOffer[];
  totalPendingPayout: number;
  totalOffersValue: number;
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

// ── Wallet Search Section ─────────────────────────────────────────────────────
function WalletSearch() {
  const [address, setAddress] = useState("");
  const [query, setQuery]     = useState("");
  const [result, setResult]   = useState<WalletResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const search = useCallback(async (addr: string) => {
    const trimmed = addr.trim();
    if (!trimmed) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch(
        `${API_BASE}/admin/wallet-lookup?address=${encodeURIComponent(trimmed)}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      setResult(data);
    } catch {
      setError("Search failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setQuery(address);
    search(address);
  };

  const clear = () => {
    setAddress("");
    setQuery("");
    setResult(null);
    setError("");
    inputRef.current?.focus();
  };

  return (
    <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-border flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center shrink-0">
          <Search className="w-5 h-5 text-indigo-400" />
        </div>
        <div>
          <h2 className="font-bold text-lg">Wallet Address Search</h2>
          <p className="text-xs text-muted-foreground">
            Find all pending offers grouped by wallet address across all linked accounts
          </p>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Search bar */}
        <form onSubmit={handleSubmit} className="flex gap-3">
          <div className="flex-1 relative">
            <Wallet className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={address}
              onChange={e => setAddress(e.target.value)}
              placeholder="Enter wallet address (Binance ID, CWallet, USDT address…)"
              className="w-full pl-10 pr-4 py-3 bg-background border border-border rounded-2xl text-sm focus:outline-none focus:border-indigo-500 transition-colors font-mono"
            />
            {address && (
              <button
                type="button"
                onClick={clear}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={!address.trim() || loading}
            className="px-6 py-3 rounded-2xl font-semibold text-sm bg-indigo-500 text-white hover:bg-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2 shrink-0"
          >
            <Search className="w-4 h-4" />
            {loading ? "Searching…" : "Search"}
          </button>
        </form>

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-xl px-4 py-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* No results */}
        {result && result.users.length === 0 && (
          <div className="text-center py-10 text-muted-foreground">
            <Wallet className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No accounts found</p>
            <p className="text-sm mt-1">No withdrawals linked to <span className="font-mono text-foreground">"{query}"</span></p>
          </div>
        )}

        {/* Results */}
        {result && result.users.length > 0 && (
          <div className="space-y-6">
            {/* Summary cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-secondary/50 rounded-2xl border border-border p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/10 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4 text-indigo-400" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Linked accounts</p>
                  <p className="text-xl font-bold">{result.users.length}</p>
                </div>
              </div>
              <div className="bg-secondary/50 rounded-2xl border border-border p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-yellow-500/10 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-yellow-400" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Pending payouts</p>
                  <p className="text-xl font-bold">{result.pendingWithdrawals.length}</p>
                </div>
              </div>
              <div className="bg-secondary/50 rounded-2xl border border-border p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <DollarSign className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total pending payout</p>
                  <p className="text-xl font-bold text-primary">${result.totalPendingPayout.toFixed(2)}</p>
                </div>
              </div>
            </div>

            {/* Linked accounts */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                Accounts linked to <span className="font-mono text-foreground normal-case">{query}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {result.users.map(u => (
                  <span key={u.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-secondary border border-border text-xs font-medium">
                    <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
                    {u.email || u.id.substring(0, 10) + "…"}
                  </span>
                ))}
              </div>
            </div>

            {/* ── Pending Payouts (Withdrawals) ── */}
            <div className="rounded-2xl border border-border overflow-hidden">
              <div className="bg-secondary/50 border-b border-border px-5 py-3 flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-yellow-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Pending Payouts — withdrawal requests waiting for approval
                </span>
              </div>
              {result.pendingWithdrawals.length === 0 ? (
                <div className="px-5 py-8 text-center text-muted-foreground text-sm">
                  No pending withdrawal requests for this wallet address.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-secondary/30">
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Account</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Method</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {result.pendingWithdrawals.map(w => (
                      <tr key={w.id} className="hover:bg-secondary/30 transition-colors">
                        <td className="px-5 py-3 text-sm text-foreground">{w.email || w.user_id.substring(0, 10) + "…"}</td>
                        <td className="px-5 py-3">
                          <span className="text-xs font-bold uppercase text-muted-foreground">{w.method}</span>
                        </td>
                        <td className="px-5 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {w.created_at ? format(new Date(w.created_at), "MMM d, yyyy HH:mm") : "—"}
                        </td>
                        <td className="px-5 py-3 text-right font-black text-primary">${Number(w.amount).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-secondary/40">
                      <td colSpan={3} className="px-5 py-3 text-xs font-bold uppercase text-muted-foreground">Total pending payout</td>
                      <td className="px-5 py-3 text-right text-sm font-black text-primary">${result.totalPendingPayout.toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>

            {/* ── Offers they completed to earn this pending payout ── */}
            <div className="rounded-2xl border border-border overflow-hidden">
              <div className="bg-secondary/50 border-b border-border px-5 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Offers completed for this pending payout — conversions &amp; total · highest first
                  </span>
                </div>
                {result.pendingOffers.length > 0 && (
                  <span className="text-xs font-bold text-emerald-400">${result.totalOffersValue.toFixed(2)} total earned</span>
                )}
              </div>
              {result.pendingWithdrawals.length === 0 ? (
                <div className="px-5 py-8 text-center text-muted-foreground text-sm">
                  No pending payout — nothing to show here.
                </div>
              ) : result.pendingOffers.length === 0 ? (
                <div className="px-5 py-8 text-center text-muted-foreground text-sm">
                  No offer conversions found linked to this pending payout.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-secondary/30">
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">#</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Offer Name</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Network</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">Conversions</th>
                      <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Total Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {result.pendingOffers.map((offer, i) => {
                      const color = nc(offer.source);
                      const maxVal = result.pendingOffers[0]?.total_amount ?? 1;
                      const pct = maxVal > 0 ? (offer.total_amount / maxVal) * 100 : 0;
                      const name = decodeHtml(offer.offer_name);
                      return (
                        <tr key={i} className="hover:bg-secondary/30 transition-colors">
                          <td className="px-5 py-3 text-sm text-muted-foreground font-mono">{i + 1}</td>
                          <td className="px-5 py-3 max-w-[240px]">
                            <p className="text-sm font-semibold text-foreground truncate" title={name}>{name}</p>
                            <div className="mt-1.5 h-1 rounded-full bg-secondary overflow-hidden w-32">
                              <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${color.bg} ${color.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${color.dot}`} />
                              {offer.source}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-center">
                            <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 text-sm font-black">
                              {offer.times_done}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right font-black text-emerald-400">${Number(offer.total_amount).toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-secondary/40">
                      <td colSpan={3} className="px-5 py-3 text-xs font-bold uppercase text-muted-foreground">Total</td>
                      <td className="px-5 py-3 text-center text-sm font-black text-emerald-400">
                        {result.pendingOffers.reduce((s, o) => s + o.times_done, 0)}
                      </td>
                      <td className="px-5 py-3 text-right text-sm font-black text-emerald-400">${result.totalOffersValue.toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AdminLiveOffers() {
  const [items, setItems]         = useState<Conversion[]>([]);
  const [total, setTotal]         = useState(0);
  const [page, setPage]           = useState(0);
  const [period, setPeriod]       = useState("all");
  const [loading, setLoading]     = useState(true);
  const [spinning, setSpinning]   = useState(false);
  const [tab, setTab]             = useState<"live" | "wallet">("live");

  const LIMIT = 50;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  const load = useCallback(async (p: string, pg: number) => {
    setSpinning(true);
    try {
      const res = await fetch(
        `${API_BASE}/admin/live-offers?period=${p}&page=${pg}`,
        { credentials: "include" }
      );
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.conversions ?? []);
      setTotal(data.total ?? 0);
    } finally {
      setLoading(false);
      setTimeout(() => setSpinning(false), 600);
    }
  }, []);

  useEffect(() => { setPage(0); load(period, 0); }, [period, load]);
  useEffect(() => { load(period, page); }, [page, period, load]);

  useEffect(() => {
    const id = setInterval(() => { if (page === 0 && tab === "live") load(period, 0); }, 30_000);
    return () => clearInterval(id);
  }, [period, page, load, tab]);

  const totalRevenue = items.reduce((s, c) => s + Number(c.amount), 0);

  return (
    <AppLayout requireAdmin>
      <div className="space-y-8 pb-10">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-orange-500/10 flex items-center justify-center">
              <Flame className="w-6 h-6 text-orange-400" />
            </div>
            <div>
              <h1 className="text-4xl font-display font-bold mb-1">Live Offers</h1>
              <p className="text-muted-foreground">
                Every completed offer · wallet address search · real-time tracking
              </p>
            </div>
          </div>
          {tab === "live" && (
            <div className="flex items-center gap-3">
              <select
                value={period}
                onChange={e => setPeriod(e.target.value)}
                className="bg-background border border-border rounded-xl py-2.5 px-4 text-sm focus:outline-none focus:border-primary"
              >
                <option value="all">All Time</option>
                <option value="30d">Last 30 Days</option>
                <option value="7d">Last 7 Days</option>
              </select>
              <button
                onClick={() => load(period, page)}
                className="flex items-center gap-2 bg-secondary border border-border rounded-xl py-2.5 px-4 text-sm hover:bg-secondary/80 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${spinning ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-border pb-0">
          <button
            onClick={() => setTab("live")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors -mb-px ${
              tab === "live"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Flame className="w-4 h-4" />
            Live Completions
          </button>
          <button
            onClick={() => setTab("wallet")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors -mb-px ${
              tab === "wallet"
                ? "border-indigo-400 text-indigo-400"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Search className="w-4 h-4" />
            Wallet Address Search
          </button>
        </div>

        {tab === "wallet" ? (
          <WalletSearch />
        ) : (
          <>
            {/* Summary cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div className="bg-card rounded-2xl border border-border p-5 flex items-center gap-4 shadow">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Total Completions</p>
                  <p className="text-2xl font-bold font-display">{loading ? "—" : total.toLocaleString()}</p>
                </div>
              </div>
              <div className="bg-card rounded-2xl border border-border p-5 flex items-center gap-4 shadow">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
                  <DollarSign className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Revenue (this page)</p>
                  <p className="text-2xl font-bold font-display">{loading ? "—" : `$${totalRevenue.toFixed(2)}`}</p>
                </div>
              </div>
              <div className="bg-card rounded-2xl border border-border p-5 flex items-center gap-4 shadow">
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex items-center justify-center shrink-0">
                  <Flame className="w-5 h-5 text-orange-400" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Page</p>
                  <p className="text-2xl font-bold font-display">{page + 1} / {totalPages}</p>
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-xl">
              <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                  <span className="text-sm text-muted-foreground">
                    Showing {items.length} of {total.toLocaleString()} completions · auto-refreshes on page 1
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-secondary/50 border-b border-border">
                      <th className="px-5 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">ID</th>
                      <th className="px-5 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Offer</th>
                      <th className="px-5 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                      <th className="px-5 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Network</th>
                      <th className="px-5 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Amount</th>
                      <th className="px-5 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date & Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      Array(8).fill(0).map((_, i) => (
                        <tr key={i} className="border-b border-border/50">
                          {Array(6).fill(0).map((__, j) => (
                            <td key={j} className="px-5 py-4">
                              <div className="h-4 bg-secondary/60 rounded animate-pulse" style={{ width: j === 1 ? "70%" : j === 2 ? "55%" : "40%" }} />
                            </td>
                          ))}
                        </tr>
                      ))
                    ) : items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-16 text-center text-muted-foreground">
                          No completed offers found for this period.
                        </td>
                      </tr>
                    ) : (
                      items.map((c) => {
                        const color = nc(c.source);
                        const displayDate = c.created_at ? format(new Date(c.created_at), "MMM d, yyyy HH:mm") : "—";
                        return (
                          <tr key={c.id} className="border-b border-border/50 hover:bg-secondary/30 transition-colors">
                            <td className="px-5 py-4 text-sm text-muted-foreground font-mono">#{c.id}</td>
                            <td className="px-5 py-4 max-w-[220px]">
                              <p className="text-sm font-semibold text-foreground truncate" title={decodeHtml(c.offer_name ?? "")}>
                                {decodeHtml(c.offer_name ?? "")}
                              </p>
                            </td>
                            <td className="px-5 py-4">
                              <p className="text-sm font-medium text-foreground">{c.user_display}</p>
                              {c.user_email && c.user_email !== c.user_display && (
                                <p className="text-xs text-muted-foreground">{c.user_email}</p>
                              )}
                            </td>
                            <td className="px-5 py-4">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${color.bg} ${color.text}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${color.dot}`} />
                                {c.network_name}
                              </span>
                            </td>
                            <td className="px-5 py-4">
                              <span className="text-sm font-bold text-emerald-400">${Number(c.amount).toFixed(2)}</span>
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
                                <Clock className="w-3 h-3 shrink-0" />
                                {displayDate}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-6 py-4 border-t border-border">
                  <button
                    onClick={() => setPage(p => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-secondary border border-border hover:bg-secondary/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                  </button>
                  <span className="text-sm text-muted-foreground">
                    Page {page + 1} of {totalPages}
                  </span>
                  <button
                    onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                    disabled={page >= totalPages - 1}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-secondary border border-border hover:bg-secondary/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
