import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect, useCallback } from "react";
import {
  Ticket, Plus, Trash2, Copy, CheckCircle2, AlertCircle,
  RotateCcw, Filter, Download, ChevronDown, ChevronRight, Globe, Calendar,
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;

type Coupon = {
  id: number;
  code: string;
  amountUsd: string;
  isRedeemed: boolean;
  redeemedBy: string | null;
  redeemedByEmail: string | null;
  redeemedIp: string | null;
  redeemedAt: string | null;
  createdAt: string;
  userRedemptionCount: number;
};

type IpGroupCoupon = {
  id: number;
  code: string;
  amountUsd: string;
  redeemedAt: string | null;
  redeemedBy: string | null;
  redeemedByEmail: string | null;
};

type IpGroup = {
  ip: string;
  count: number;
  totalUsd: string;
  firstRedeemedAt: string | null;
  lastRedeemedAt: string | null;
  coupons: IpGroupCoupon[];
};

type RedemptionsByIp = {
  items: IpGroup[];
  date: string;
  totalRedemptions: number;
  uniqueIps: number;
};

function todayLocalIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ipColor(count: number): string {
  if (count >= 3) return "text-red-400";
  if (count === 2) return "text-emerald-400";
  return "text-gray-400";
}

function ipBadge(count: number): string {
  if (count >= 3) return "bg-red-500/15 text-red-400 ring-1 ring-red-500/30";
  if (count === 2) return "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30";
  return "bg-white/5 text-gray-400";
}

export default function AdminCoupons() {
  const [quantity, setQuantity] = useState("10");
  const [amountUsd, setAmountUsd] = useState("1.00");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genSuccess, setGenSuccess] = useState<string | null>(null);
  const [lastBatch, setLastBatch] = useState<{ code: string; amountUsd: string }[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | "unused" | "redeemed">("all");
  const [listLoading, setListLoading] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  // Today's redemptions grouped by IP
  const [byIpDate, setByIpDate] = useState<string>(todayLocalIso());
  const [byIp, setByIp] = useState<RedemptionsByIp | null>(null);
  const [byIpLoading, setByIpLoading] = useState(false);
  const [expandedIp, setExpandedIp] = useState<string | null>(null);

  const fetchByIp = useCallback(async () => {
    setByIpLoading(true);
    try {
      // Send the selected day's boundaries in the admin's LOCAL timezone so the
      // server returns the same calendar day the admin sees.
      const [y, m, d] = byIpDate.split("-").map(Number);
      const start = new Date(y, m - 1, d, 0, 0, 0, 0);
      const end = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
      const params = new URLSearchParams({
        from: start.toISOString(),
        to: end.toISOString(),
        date: byIpDate,
      });
      const res = await fetch(
        `${BASE}api/admin/coupons/redemptions-by-ip?${params.toString()}`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as RedemptionsByIp;
      setByIp(data);
    } catch {
      // keep stale data
    } finally {
      setByIpLoading(false);
    }
  }, [byIpDate]);

  useEffect(() => { fetchByIp(); }, [fetchByIp]);

  const fetchCoupons = useCallback(async () => {
    setListLoading(true);
    try {
      const res = await fetch(
        `${BASE}api/admin/coupons?page=${page}&limit=50&filter=${filter}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setCoupons(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch {
      // silently retain stale data
    } finally {
      setListLoading(false);
    }
  }, [page, filter]);

  useEffect(() => { fetchCoupons(); }, [fetchCoupons]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseInt(quantity);
    const amt = parseFloat(amountUsd);
    if (isNaN(qty) || qty < 1 || qty > 500) {
      setGenError("Quantity must be 1–500");
      return;
    }
    if (isNaN(amt) || amt <= 0 || amt > 1000) {
      setGenError("Amount must be $0.01–$1000");
      return;
    }
    setGenerating(true);
    setGenError(null);
    setGenSuccess(null);
    setLastBatch([]);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ quantity: qty, amountUsd: amt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to generate");
      setGenSuccess(`Generated ${data.count} coupon${data.count !== 1 ? "s" : ""} worth $${amt.toFixed(2)} each`);
      setLastBatch(data.coupons ?? []);
      fetchCoupons();
    } catch (err: any) {
      setGenError(err.message ?? "Unknown error");
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeleteId(id);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      fetchCoupons();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setDeleteId(null);
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const exportBatchCsv = () => {
    if (!lastBatch.length) return;
    const csv = "Code,Amount\n" + lastBatch.map(c => `${c.code},${parseFloat(c.amountUsd).toFixed(2)}`).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `coupons-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = Math.ceil(total / 50);

  return (
    <AppLayout title="Coupon Management">
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-8">

        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-violet-500/20 ring-1 ring-violet-500/40">
            <Ticket className="w-6 h-6 text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Coupon Management</h1>
            <p className="text-sm text-gray-400">Generate, track, and manage redeemable coupon codes</p>
          </div>
        </div>

        {/* Generate Form */}
        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm p-6">
          <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-400" /> Generate Coupons
          </h2>
          <form onSubmit={handleGenerate} className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[140px]">
              <label className="block text-xs text-gray-400 mb-1.5">Quantity (max 500)</label>
              <input
                type="number"
                value={quantity}
                onChange={e => setQuantity(e.target.value)}
                min={1}
                max={500}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30"
              />
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs text-gray-400 mb-1.5">Amount per Coupon (USD)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                <input
                  type="number"
                  value={amountUsd}
                  onChange={e => setAmountUsd(e.target.value)}
                  min={0.01}
                  max={1000}
                  step={0.01}
                  className="w-full bg-white/5 border border-white/10 rounded-lg pl-7 pr-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={generating}
              className="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {generating ? "Generating…" : "Generate"}
            </button>
          </form>

          {genError && (
            <div className="mt-4 flex items-center gap-2 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {genError}
            </div>
          )}

          {genSuccess && (
            <div className="mt-4 flex items-start gap-2 text-emerald-400 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p>{genSuccess}</p>
                {lastBatch.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-400">Generated codes (click to copy)</span>
                      <button
                        onClick={exportBatchCsv}
                        className="flex items-center gap-1.5 text-xs text-violet-400 hover:text-violet-300 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
                      {lastBatch.map(c => (
                        <button
                          key={c.code}
                          onClick={() => copyCode(c.code)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 hover:border-violet-500/40 text-white font-mono text-xs transition-colors"
                          title="Copy code"
                        >
                          {c.code}
                          {copiedCode === c.code
                            ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            : <Copy className="w-3 h-3 text-gray-500" />
                          }
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Today's Redemptions by IP */}
        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-violet-400" />
              <span className="text-sm font-medium text-white">Redemptions by IP</span>
              {byIp && (
                <span className="text-xs text-gray-500">
                  · {byIp.totalRedemptions} redemption{byIp.totalRedemptions !== 1 ? "s" : ""} from {byIp.uniqueIps} IP{byIp.uniqueIps !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                <Calendar className="w-3.5 h-3.5 text-gray-400" />
                <input
                  type="date"
                  value={byIpDate}
                  max={todayLocalIso()}
                  onChange={(e) => setByIpDate(e.target.value || todayLocalIso())}
                  className="bg-transparent text-xs text-white outline-none [color-scheme:dark]"
                />
              </div>
              <button
                onClick={() => setByIpDate(todayLocalIso())}
                className="px-3 py-1 rounded-lg bg-white/5 text-gray-400 hover:text-white text-xs font-medium transition-colors"
                title="Jump to today"
              >
                Today
              </button>
              <button
                onClick={fetchByIp}
                className="p-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white transition-colors"
                title="Refresh"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {byIpLoading && !byIp ? (
            <div className="p-8 text-center text-gray-500 text-sm">Loading…</div>
          ) : !byIp || byIp.items.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">
              No coupon redemptions on {byIp?.date ?? byIpDate}
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {byIp.items.map((g) => {
                const isOpen = expandedIp === g.ip;
                return (
                  <li key={g.ip}>
                    <button
                      onClick={() => setExpandedIp(isOpen ? null : g.ip)}
                      className="w-full flex items-center gap-3 px-6 py-3 hover:bg-white/5 transition-colors text-left"
                    >
                      {isOpen
                        ? <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                        : <ChevronRight className="w-4 h-4 text-gray-500 shrink-0" />
                      }
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-xs ${ipBadge(g.count)}`}
                      >
                        {g.ip}
                      </span>
                      <span className={`text-xs font-medium ${ipColor(g.count)}`}>
                        {g.count}× redeemed
                      </span>
                      <span className="ml-auto flex items-center gap-3 text-xs text-gray-400">
                        <span className="text-emerald-400 font-medium">${g.totalUsd}</span>
                        {g.lastRedeemedAt && (
                          <span className="hidden sm:inline text-gray-600">
                            last: {new Date(g.lastRedeemedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        )}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="px-6 pb-4 pt-1 bg-black/20">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-gray-500">
                              <th className="py-1.5 font-normal">Code</th>
                              <th className="py-1.5 font-normal">Amount</th>
                              <th className="py-1.5 font-normal">User</th>
                              <th className="py-1.5 font-normal text-right">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {g.coupons.map((c) => (
                              <tr key={c.id}>
                                <td className="py-1.5">
                                  <button
                                    onClick={() => copyCode(c.code)}
                                    className="flex items-center gap-1.5 font-mono text-white hover:text-violet-400 transition-colors"
                                  >
                                    {c.code}
                                    {copiedCode === c.code
                                      ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                      : <Copy className="w-3 h-3 text-gray-600" />
                                    }
                                  </button>
                                </td>
                                <td className="py-1.5 text-emerald-400 font-medium">
                                  ${parseFloat(c.amountUsd).toFixed(2)}
                                </td>
                                <td className="py-1.5 text-gray-300">
                                  {c.redeemedByEmail
                                    ?? (c.redeemedBy ? c.redeemedBy.slice(0, 10) + "…" : "—")}
                                </td>
                                <td className="py-1.5 text-right text-gray-500">
                                  {c.redeemedAt
                                    ? new Date(c.redeemedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
                                    : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Coupon List */}
        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-white">All Coupons</span>
              <span className="text-xs text-gray-500">({total} total)</span>
            </div>
            <div className="flex items-center gap-2">
              {(["all", "unused", "redeemed"] as const).map(f => (
                <button
                  key={f}
                  onClick={() => { setFilter(f); setPage(1); }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    filter === f
                      ? "bg-violet-600 text-white"
                      : "bg-white/5 text-gray-400 hover:text-white"
                  }`}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
              <button
                onClick={fetchCoupons}
                className="p-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white transition-colors"
                title="Refresh"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {listLoading ? (
            <div className="p-8 text-center text-gray-500 text-sm">Loading…</div>
          ) : coupons.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">No coupons found</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left">
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Code</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Amount</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Status</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Redeemed By</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">IP Address</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Created</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {coupons.map(c => (
                    <tr key={c.id} className="hover:bg-white/3 transition-colors">
                      <td className="px-4 py-3">
                        <button
                          onClick={() => copyCode(c.code)}
                          className="flex items-center gap-1.5 font-mono text-xs text-white hover:text-violet-400 transition-colors"
                        >
                          {c.code}
                          {copiedCode === c.code
                            ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            : <Copy className="w-3 h-3 text-gray-600" />
                          }
                        </button>
                      </td>
                      <td className="px-4 py-3 text-emerald-400 font-medium">${parseFloat(c.amountUsd).toFixed(2)}</td>
                      <td className="px-4 py-3">
                        {c.isRedeemed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 text-xs">
                            <CheckCircle2 className="w-3 h-3" /> Redeemed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs">
                            Unused
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-400">
                        {c.isRedeemed ? (
                          <>
                            <div className="font-medium text-gray-300">
                              {c.redeemedByEmail ?? c.redeemedBy?.slice(0, 10) + "…"}
                            </div>
                            {c.redeemedAt && (
                              <div className="text-gray-600 mt-0.5">{new Date(c.redeemedAt).toLocaleDateString()}</div>
                            )}
                          </>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {c.redeemedIp ? (
                          <div className="flex flex-col gap-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-xs w-fit ${ipBadge(c.userRedemptionCount)}`}
                              title={`This user has redeemed ${c.userRedemptionCount} coupon${c.userRedemptionCount !== 1 ? "s" : ""}`}
                            >
                              {c.redeemedIp}
                            </span>
                            {c.userRedemptionCount >= 2 && (
                              <span className={`text-xs ${ipColor(c.userRedemptionCount)}`}>
                                {c.userRedemptionCount}× redeemed
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        {!c.isRedeemed && (
                          <button
                            onClick={() => handleDelete(c.id)}
                            disabled={deleteId === c.id}
                            className="p-1.5 rounded-lg text-gray-600 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                            title="Delete coupon"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 px-6 py-4 border-t border-white/10">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white text-xs disabled:opacity-40 transition-colors"
              >
                Previous
              </button>
              <span className="text-xs text-gray-500">Page {page} of {totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white text-xs disabled:opacity-40 transition-colors"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
