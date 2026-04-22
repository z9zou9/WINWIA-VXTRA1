import { AppLayout } from "@/components/layout/AppLayout";
import { useAdminListWithdrawals, useAdminUpdateWithdrawalStatus } from "@workspace/api-client-react";
import { format } from "date-fns";
import {
  Check, X, Wallet, AlertTriangle, Clock, DollarSign, Eye,
  ArrowUpDown, ArrowUp, ArrowDown, SlidersHorizontal,
  ChevronDown, ChevronRight, Users, Layers, Copy, Search,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import React, { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { WithdrawalReviewModal } from "./WithdrawalReviewModal";

const METHODS = [
  { id: "",                   label: "All Methods" },
  { id: "binance",            label: "Binance" },
  { id: "cwallet",            label: "CWallet" },
  { id: "crypto_usdt_trc20",  label: "USDT TRC20" },
  { id: "crypto_usdt_bep20",  label: "USDT BEP20" },
  { id: "paypal",             label: "PayPal" },
  { id: "visa_gift_card",     label: "Visa Gift Card" },
];

type SortOrder = "" | "high" | "low";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }, [text]);
  return (
    <button
      onClick={handleCopy}
      title="Copy address"
      className="shrink-0 p-1 rounded transition-colors hover:bg-secondary"
      style={{ color: copied ? "var(--primary)" : "rgba(255,255,255,0.3)" }}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function methodLabel(method: string) {
  return METHODS.find(m => m.id === method)?.label
    ?? method.replace("crypto_", "").replace(/_/g, " ").toUpperCase();
}

// ── Single row ────────────────────────────────────────────────────────────────
interface RowProps {
  req: {
    id: number;
    createdAt: string;
    userEmail?: string | null;
    userId: string;
    amount: number;
    method: string;
    address: string;
    status: string;
  };
  isDuplicate?: boolean;
  onReview: (id: number) => void;
  onAction: (id: number, status: "approved" | "rejected") => void;
  indented?: boolean;
}

function WithdrawalRow({ req, isDuplicate, onReview, onAction, indented }: RowProps) {
  const isLarge = req.amount >= 50;
  return (
    <motion.tr
      key={req.id}
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      className={`hover:bg-secondary/30 transition-colors ${isLarge && req.status === "pending" ? "bg-orange-500/5" : ""} ${indented ? "bg-red-500/5" : ""}`}
    >
      <td className={`px-6 py-4 text-sm text-muted-foreground whitespace-nowrap ${indented ? "pl-12" : ""}`}>
        {format(new Date(req.createdAt), "MMM d, yyyy HH:mm")}
      </td>
      <td className="px-6 py-4">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-medium text-foreground">{req.userEmail || req.userId.substring(0, 8) + "…"}</p>
          {isDuplicate && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/20">
              <Users className="w-2.5 h-2.5" />
              MULTI-ACCT
            </span>
          )}
        </div>
      </td>
      <td className="px-6 py-4">
        <div className="flex items-center gap-2">
          <span className="font-bold text-foreground">${req.amount.toFixed(2)}</span>
          {isLarge && req.status === "pending" && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-bold bg-orange-500/15 text-orange-400">
              <AlertTriangle className="w-3 h-3" />
              Large
            </span>
          )}
        </div>
      </td>
      <td className="px-6 py-4">
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs font-bold uppercase">{methodLabel(req.method)}</p>
            <div className="flex items-center gap-1">
              <p className="text-xs font-mono text-muted-foreground max-w-[150px] truncate" title={req.address}>{req.address}</p>
              <CopyButton text={req.address} />
            </div>
          </div>
        </div>
      </td>
      <td className="px-6 py-4">
        <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
          req.status === "approved" ? "bg-primary/10 text-primary" :
          req.status === "rejected" ? "bg-destructive/10 text-destructive" :
          "bg-yellow-500/10 text-yellow-500"
        }`}>
          {req.status}
        </span>
      </td>
      <td className="px-6 py-4 text-right">
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => onReview(req.id)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all border hover:scale-105 active:scale-95"
            style={{ background: "rgba(99,102,241,0.10)", border: "1px solid rgba(99,102,241,0.25)", color: "#a5b4fc" }}
            title="AI-assisted review"
          >
            <Eye className="w-3.5 h-3.5" />
            Review
          </button>
          {req.status === "pending" && (
            <>
              <button onClick={() => onAction(req.id, "approved")} className="p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors border border-primary/20" title="Approve">
                <Check className="w-4 h-4" />
              </button>
              <button onClick={() => onAction(req.id, "rejected")} className="p-2 text-destructive hover:bg-destructive/10 rounded-lg transition-colors border border-destructive/20" title="Reject">
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </td>
    </motion.tr>
  );
}

// ── Group header row ──────────────────────────────────────────────────────────
interface GroupHeaderProps {
  address: string;
  method: string;
  count: number;
  totalAmount: number;
  pendingCount: number;
  expanded: boolean;
  onToggle: () => void;
  onBulkAction: (status: "approved" | "rejected") => void;
  latestDate: string;
}

function GroupHeaderRow({ address, method, count, totalAmount, pendingCount, expanded, onToggle, onBulkAction, latestDate }: GroupHeaderProps) {
  return (
    <tr
      className="border-y border-border cursor-pointer hover:bg-secondary/40 transition-colors"
      style={{ background: "rgba(255,255,255,0.03)" }}
      onClick={onToggle}
    >
      {/* Date */}
      <td className="px-6 py-4 text-sm text-muted-foreground whitespace-nowrap align-middle">
        {format(new Date(latestDate), "MMM d, yyyy HH:mm")}
      </td>

      {/* User / account info */}
      <td className="px-6 py-4 align-middle">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-secondary flex items-center justify-center shrink-0">
            {expanded
              ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
            }
          </div>
          <div>
            <span className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-muted-foreground" />
              {count} accounts
            </span>
            <p className="text-[11px] text-muted-foreground mt-0.5">same wallet address</p>
          </div>
        </div>
      </td>

      {/* Combined pending amount */}
      <td className="px-6 py-4 align-middle">
        <div>
          <span className="font-black text-lg text-foreground">${totalAmount.toFixed(2)}</span>
          <p className="text-[11px] text-yellow-400 font-semibold mt-0.5">{pendingCount} pending</p>
        </div>
      </td>

      {/* Method & address */}
      <td className="px-6 py-4 align-middle">
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs font-bold uppercase">{methodLabel(method)}</p>
            <div className="flex items-center gap-1">
              <p className="text-xs font-mono text-muted-foreground max-w-[150px] truncate" title={address}>{address}</p>
              <CopyButton text={address} />
            </div>
          </div>
        </div>
      </td>

      {/* Status summary */}
      <td className="px-6 py-4 align-middle">
        <span className="px-2 py-1 rounded text-xs font-bold uppercase bg-secondary text-muted-foreground border border-border">
          GROUPED
        </span>
      </td>

      {/* Bulk actions */}
      <td className="px-6 py-4 text-right align-middle" onClick={e => e.stopPropagation()}>
        {pendingCount > 0 ? (
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => onBulkAction("approved")}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25 transition-colors"
              title="Approve all pending"
            >
              <Check className="w-3.5 h-3.5" />
              All
            </button>
            <button
              onClick={() => onBulkAction("rejected")}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-destructive/15 text-destructive border border-destructive/30 hover:bg-destructive/25 transition-colors"
              title="Reject all pending"
            >
              <X className="w-3.5 h-3.5" />
              All
            </button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>
    </tr>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AdminWithdrawals() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [sortOrder, setSortOrder]       = useState<SortOrder>("");
  const [groupByAddress, setGroupByAddress] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery]   = useState("");

  const { data, isLoading } = useAdminListWithdrawals({ limit: 100 });
  const updateStatus = useAdminUpdateWithdrawalStatus();
  const [reviewId, setReviewId] = useState<number | null>(null);

  const handleAction = async (id: number, status: "approved" | "rejected") => {
    if (confirm(`Are you sure you want to mark this as ${status}?`)) {
      await updateStatus.mutateAsync({ withdrawalId: id, data: { status } });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/withdrawals"] });
    }
  };

  const handleBulkAction = async (ids: number[], status: "approved" | "rejected") => {
    if (confirm(`Bulk ${status} ${ids.length} withdrawal(s) from the same address?`)) {
      await Promise.all(ids.map(id => updateStatus.mutateAsync({ withdrawalId: id, data: { status } })));
      queryClient.invalidateQueries({ queryKey: ["/api/admin/withdrawals"] });
    }
  };

  const filtered = useMemo(() => {
    let items = data?.items ?? [];
    if (statusFilter) items = items.filter(r => r.status === statusFilter);
    if (methodFilter) items = items.filter(r => r.method === methodFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      items = items.filter(r =>
        r.address.toLowerCase().includes(q) ||
        (r.userEmail ?? "").toLowerCase().includes(q)
      );
    }
    if (sortOrder === "high") items = [...items].sort((a, b) => b.amount - a.amount);
    if (sortOrder === "low")  items = [...items].sort((a, b) => a.amount - b.amount);
    return items;
  }, [data, statusFilter, methodFilter, searchQuery, sortOrder]);

  // Compute which addresses appear more than once (for the badge in flat view)
  const duplicateAddresses = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of filtered) {
      const key = `${r.method}::${r.address}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return new Set(Object.entries(counts).filter(([, c]) => c > 1).map(([k]) => k));
  }, [filtered]);

  // Grouped data structure
  const groups = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const r of filtered) {
      const key = `${r.method}::${r.address}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    // Sort: groups with multiple accounts first
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [filtered]);

  const pendingItems = data?.items.filter(r => r.status === "pending") ?? [];
  const pendingTotal = pendingItems.reduce((s, r) => s + r.amount, 0);
  const largeCount   = pendingItems.filter(r => r.amount >= 50).length;

  // Count duplicate-address pending groups
  const multiAcctGroups = useMemo(() => {
    const allItems = data?.items ?? [];
    const counts: Record<string, number> = {};
    for (const r of allItems.filter(r => r.status === "pending")) {
      const key = `${r.method}::${r.address}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return Object.values(counts).filter(c => c > 1).length;
  }, [data]);

  const cycleSortOrder = () => setSortOrder(prev => prev === "" ? "high" : prev === "high" ? "low" : "");
  const SortIcon = sortOrder === "high" ? ArrowDown : sortOrder === "low" ? ArrowUp : ArrowUpDown;
  const sortLabel = sortOrder === "high" ? "High → Low" : sortOrder === "low" ? "Low → High" : "Amount";

  const toggleGroup = (key: string) =>
    setExpandedGroups(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  return (
    <AppLayout requireAdmin>
      <div className="space-y-8 pb-10">
        <div>
          <h1 className="text-4xl font-display font-bold mb-2">Withdrawal Queue</h1>
          <p className="text-muted-foreground">Review and process user cashout requests.</p>
        </div>

        {/* Summary bar */}
        {!isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-card rounded-2xl border border-border p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-yellow-500/10 flex items-center justify-center">
                <Clock className="w-5 h-5 text-yellow-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Pending requests</p>
                <p className="text-xl font-bold text-foreground">{pendingItems.length}</p>
              </div>
            </div>
            <div className="bg-card rounded-2xl border border-border p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <DollarSign className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total pending value</p>
                <p className="text-xl font-bold text-foreground">${pendingTotal.toFixed(2)}</p>
              </div>
            </div>
            <div className={`bg-card rounded-2xl border p-4 flex items-center gap-3 ${largeCount > 0 ? "border-orange-500/40 bg-orange-500/5" : "border-border"}`}>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${largeCount > 0 ? "bg-orange-500/15" : "bg-secondary"}`}>
                <AlertTriangle className={`w-5 h-5 ${largeCount > 0 ? "text-orange-400" : "text-muted-foreground"}`} />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Large requests (&gt;$50)</p>
                <p className={`text-xl font-bold ${largeCount > 0 ? "text-orange-400" : "text-foreground"}`}>{largeCount}</p>
              </div>
            </div>
            <div className={`bg-card rounded-2xl border p-4 flex items-center gap-3 ${multiAcctGroups > 0 ? "border-red-500/40 bg-red-500/5" : "border-border"}`}>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${multiAcctGroups > 0 ? "bg-red-500/15" : "bg-secondary"}`}>
                <Users className={`w-5 h-5 ${multiAcctGroups > 0 ? "text-red-400" : "text-muted-foreground"}`} />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Multi-account addresses</p>
                <p className={`text-xl font-bold ${multiAcctGroups > 0 ? "text-red-400" : "text-foreground"}`}>{multiAcctGroups}</p>
              </div>
            </div>
          </div>
        )}

        {/* ── Search bar ────────────────────────────────────────────── */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by wallet address or email…"
            className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/60 transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* ── Filter + Sort bar ─────────────────────────────────────── */}
        <div className="space-y-3">
          <div className="flex gap-2 flex-wrap items-center">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mr-1">Status</span>
            {["", "pending", "approved", "rejected"].map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                  statusFilter === s
                    ? s === "pending"   ? "bg-yellow-500 text-black border-yellow-500"
                    : s === "approved"  ? "bg-primary text-primary-foreground border-primary"
                    : s === "rejected"  ? "bg-destructive text-destructive-foreground border-destructive"
                    : "bg-foreground text-background border-foreground"
                    : "bg-card text-muted-foreground border-border hover:bg-secondary"
                }`}
              >
                {s === "" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mr-1 flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3" /> Method
            </span>
            {METHODS.map(m => (
              <button
                key={m.id}
                onClick={() => setMethodFilter(m.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                  methodFilter === m.id
                    ? "bg-indigo-500 text-white border-indigo-500"
                    : "bg-card text-muted-foreground border-border hover:bg-secondary"
                }`}
              >
                {m.label}
              </button>
            ))}

            <div className="w-px h-5 bg-border mx-1" />

            <button
              onClick={cycleSortOrder}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                sortOrder
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
                  : "bg-card text-muted-foreground border-border hover:bg-secondary"
              }`}
            >
              <SortIcon className="w-3.5 h-3.5" />
              {sortLabel}
            </button>

            <div className="w-px h-5 bg-border mx-1" />

            {/* Group toggle */}
            <button
              onClick={() => setGroupByAddress(v => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                groupByAddress
                  ? "bg-red-500/20 text-red-300 border-red-500/40"
                  : "bg-card text-muted-foreground border-border hover:bg-secondary"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Group by Address
            </button>
          </div>
        </div>

        {!isLoading && (
          <p className="text-xs text-muted-foreground -mt-4 flex items-center gap-2 flex-wrap">
            Showing <span className="font-semibold text-foreground">{filtered.length}</span> of{" "}
            <span className="font-semibold text-foreground">{data?.items.length ?? 0}</span> withdrawals
            {searchQuery.trim() && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary/10 text-primary font-semibold text-[11px] border border-primary/20">
                <Search className="w-3 h-3" />
                &ldquo;{searchQuery.trim()}&rdquo;
              </span>
            )}
            {groupByAddress && <span className="text-red-400 font-semibold">· grouped by wallet address</span>}
          </p>
        )}

        <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-secondary/50 border-b border-border">
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                    <button onClick={cycleSortOrder} className="flex items-center gap-1.5 hover:text-foreground transition-colors">
                      Amount
                      <SortIcon className={`w-3.5 h-3.5 ${sortOrder ? "text-emerald-400" : ""}`} />
                    </button>
                  </th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Method & Address</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Loading…</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={6} className="p-12 text-center text-muted-foreground">No requests found.</td></tr>
                ) : groupByAddress ? (
                  // ── Grouped view ──────────────────────────────────────────
                  <>
                    {groups.map(([key, rows]) => {
                      const isMulti = rows.length > 1;
                      const expanded = expandedGroups.has(key);
                      const pendingRows = rows.filter(r => r.status === "pending");
                      const totalAmount = pendingRows.reduce((s, r) => s + r.amount, 0);
                      const [method, address] = key.split("::");
                      const latestDate = rows.reduce((latest, r) =>
                        r.createdAt > latest ? r.createdAt : latest, rows[0].createdAt);

                      // Skip multi-account groups with no pending at all
                      if (isMulti && pendingRows.length === 0) return null;

                      if (!isMulti) {
                        // Single account — render as a normal row
                        return (
                          <WithdrawalRow
                            key={rows[0].id}
                            req={rows[0]}
                            isDuplicate={false}
                            onReview={setReviewId}
                            onAction={handleAction}
                          />
                        );
                      }

                      return (
                        <React.Fragment key={key}>
                          <GroupHeaderRow
                            address={address}
                            method={method}
                            count={rows.length}
                            totalAmount={totalAmount}
                            pendingCount={pendingRows.length}
                            expanded={expanded}
                            onToggle={() => toggleGroup(key)}
                            onBulkAction={(status) => handleBulkAction(pendingRows.map(r => r.id), status)}
                            latestDate={latestDate}
                          />
                          <AnimatePresence>
                            {expanded && rows.map(req => (
                              <WithdrawalRow
                                key={req.id}
                                req={req}
                                isDuplicate
                                onReview={setReviewId}
                                onAction={handleAction}
                                indented
                              />
                            ))}
                          </AnimatePresence>
                        </React.Fragment>
                      );
                    })}
                  </>
                ) : (
                  // ── Flat view (original) with duplicate badge ─────────────
                  filtered.map(req => (
                    <WithdrawalRow
                      key={req.id}
                      req={req}
                      isDuplicate={duplicateAddresses.has(`${req.method}::${req.address}`)}
                      onReview={setReviewId}
                      onAction={handleAction}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* AI Review Modal */}
      <AnimatePresence>
        {reviewId !== null && (
          <WithdrawalReviewModal
            key={reviewId}
            withdrawalId={reviewId}
            onClose={() => setReviewId(null)}
            onActionComplete={() => {
              queryClient.invalidateQueries({ queryKey: ["/api/admin/withdrawals"] });
            }}
          />
        )}
      </AnimatePresence>
    </AppLayout>
  );
}
