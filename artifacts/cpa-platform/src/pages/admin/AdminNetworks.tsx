import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect, useRef } from "react";
import { Plus, Trash2, ToggleLeft, ToggleRight, Copy, Check, Globe, X, Upload, ChevronUp, ChevronDown, Eye, EyeOff, RefreshCw, Pencil, Code, Link2, Cpu, ExternalLink } from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");
const BASE = import.meta.env.BASE_URL;
const DOMAIN = window.location.hostname === "localhost" ? "https://winwi.site" : `${window.location.protocol}//${window.location.hostname}`;

type NetworkType = "iframe" | "url" | "api" | "custom";

interface NetworkConfig {
  postbackToken?: string;
  userIdParam?: string;
  payoutParam?: string;
  txIdParam?: string;
  height?: string;
  iframeUrl?: string;
  baseUrl?: string;
  apiEndpoint?: string;
  apiMethod?: string;
  apiSecret?: string;
  customHtml?: string;
  [key: string]: unknown;
}

interface Network {
  id: number;
  key: string;
  name: string;
  logoData: string | null;
  accentColor: string;
  iframeUrlTemplate: string;
  apiKey: string | null;
  type: NetworkType;
  config: NetworkConfig;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

interface BuiltinNetwork {
  key: string;
  name: string;
  color: string;
  isVisible: boolean;
  sortOrder: number;
}

const BUILTIN_LOGOS: Record<string, string> = {
  adtowall:    "adtowall-logo.png",
  pixylabs:    "pixylabs-logo.png",
  offery:      "offery-logo.png",
  ovnix:       "ovnix-logo.png",
  adswedmedia: "adswedmedia-logo.png",
  taskwall:    "taskwall-logo.png",
  upwall:      "upwall-logo.webp",
  flexwall:    "flexwall-logo.png",
  clickwall:   "clickwall-logo.png",
};

const TYPE_META: Record<NetworkType, { label: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; color: string; desc: string }> = {
  iframe: { label: "iFrame Embed",    icon: Code,        color: "#6366f1", desc: "Embed the offerwall directly in an iframe" },
  url:    { label: "Redirect URL",    icon: ExternalLink, color: "#f59e0b", desc: "Open in new tab / redirect to a URL" },
  api:    { label: "API Integration", icon: Cpu,         color: "#10b981", desc: "Fetch offers via API and display as cards" },
  custom: { label: "Custom Script",   icon: Link2,       color: "#ec4899", desc: "Paste raw HTML/JS (sandboxed)" },
};

const EMPTY_FORM = {
  name: "", key: "", logoData: "", accentColor: "#6366f1",
  type: "iframe" as NetworkType,
  iframeUrlTemplate: "", apiKey: "",
  config: {
    postbackToken: "", userIdParam: "user_id", payoutParam: "payout", txIdParam: "txid",
    height: "", iframeUrl: "", baseUrl: "", apiEndpoint: "", apiMethod: "GET",
    apiSecret: "", customHtml: "",
  } as NetworkConfig,
};

type FormState = typeof EMPTY_FORM;

function generateToken() {
  const arr = new Uint8Array(20);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, "0")).join("");
}

function postbackUrl(key: string, token?: string, params?: { userIdParam?: string; payoutParam?: string; txIdParam?: string }) {
  const uid = params?.userIdParam || "user_id";
  const pay = params?.payoutParam || "payout";
  const txid = params?.txIdParam || "txid";
  const base = `${DOMAIN}/api/postback/custom/${key}?${uid}={USER_ID}&${pay}={PAYOUT}&${txid}={TXN_ID}`;
  return token ? `${base}&token=${token}` : base;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
      className="p-1.5 rounded-lg transition-colors hover:bg-white/10 shrink-0"
      title="Copy"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-muted-foreground" />}
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-semibold mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
}

function Input({ value, onChange, placeholder, mono, type = "text" }: { value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean; type?: string }) {
  return (
    <input
      type={type}
      className={`w-full bg-secondary border border-border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary ${mono ? "font-mono" : ""}`}
      placeholder={placeholder}
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  );
}

export default function AdminNetworks() {
  const [builtinNetworks, setBuiltinNetworks] = useState<BuiltinNetwork[]>([]);
  const [builtinLoading, setBuiltinLoading] = useState(true);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  const [networks, setNetworks] = useState<Network[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function loadBuiltin() {
    setBuiltinLoading(true);
    const r = await fetch(`${API_BASE}/admin/builtin-networks`, { credentials: "include" });
    if (r.ok) setBuiltinNetworks(await r.json());
    setBuiltinLoading(false);
  }

  async function load() {
    setLoading(true);
    const r = await fetch(`${API_BASE}/admin/networks`, { credentials: "include" });
    if (r.ok) setNetworks(await r.json());
    setLoading(false);
  }

  useEffect(() => { loadBuiltin(); load(); }, []);

  async function toggleBuiltin(key: string) {
    setTogglingKey(key);
    await fetch(`${API_BASE}/admin/builtin-networks/${key}/toggle`, { method: "PUT", credentials: "include" });
    await loadBuiltin();
    setTogglingKey(null);
  }

  async function moveBuiltin(index: number, direction: "up" | "down") {
    const sorted = [...builtinNetworks];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= sorted.length) return;
    const reordered = [...sorted];
    [reordered[index], reordered[swapIndex]] = [reordered[swapIndex], reordered[index]];
    setBuiltinNetworks(reordered);
    await fetch(`${API_BASE}/admin/builtin-networks/reorder`, {
      method: "PUT", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: reordered.map(n => n.key) }),
    });
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setForm(f => ({ ...f, logoData: reader.result as string }));
    reader.readAsDataURL(file);
  }

  function autoKey(name: string) {
    return name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  }

  function setConfig(patch: Partial<NetworkConfig>) {
    setForm(f => ({ ...f, config: { ...f.config, ...patch } }));
  }

  function openAdd() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
    setShowModal(true);
  }

  function openEdit(net: Network) {
    setEditingId(net.id);
    setForm({
      name: net.name,
      key: net.key,
      logoData: net.logoData ?? "",
      accentColor: net.accentColor,
      type: net.type ?? "iframe",
      iframeUrlTemplate: net.iframeUrlTemplate ?? "",
      apiKey: net.apiKey ?? "",
      config: {
        postbackToken: net.config?.postbackToken ?? "",
        userIdParam: net.config?.userIdParam ?? "user_id",
        payoutParam: net.config?.payoutParam ?? "payout",
        txIdParam: net.config?.txIdParam ?? "txid",
        height: net.config?.height ?? "",
        iframeUrl: net.config?.iframeUrl ?? net.iframeUrlTemplate ?? "",
        baseUrl: net.config?.baseUrl ?? net.iframeUrlTemplate ?? "",
        apiEndpoint: net.config?.apiEndpoint ?? "",
        apiMethod: net.config?.apiMethod ?? "GET",
        apiSecret: net.config?.apiSecret ?? "",
        customHtml: net.config?.customHtml ?? "",
      },
    });
    setError(null);
    setShowModal(true);
  }

  async function handleSave() {
    setError(null);
    if (!form.name.trim()) { setError("Network name is required."); return; }

    if (form.type === "iframe" && !form.iframeUrlTemplate.trim() && !form.config.iframeUrl?.trim()) {
      setError("iFrame URL is required for iFrame type."); return;
    }
    if (form.type === "url" && !form.config.baseUrl?.trim()) {
      setError("Base URL is required for URL type."); return;
    }
    if (form.type === "api" && !form.config.apiEndpoint?.trim()) {
      setError("API endpoint URL is required for API type."); return;
    }
    if (form.type === "custom" && !form.config.customHtml?.trim()) {
      setError("Custom HTML/JS code is required."); return;
    }

    setSaving(true);

    const resolvedIframeUrl = form.type === "iframe"
      ? (form.iframeUrlTemplate || form.config.iframeUrl || "")
      : form.type === "url"
        ? (form.config.baseUrl || "")
        : "";

    const payload = {
      name: form.name,
      key: form.key || autoKey(form.name),
      logoData: form.logoData || null,
      accentColor: form.accentColor,
      type: form.type,
      iframeUrlTemplate: resolvedIframeUrl,
      apiKey: form.apiKey || null,
      config: {
        ...form.config,
        iframeUrl: form.type === "iframe" ? (form.config.iframeUrl || form.iframeUrlTemplate) : undefined,
        baseUrl: form.type === "url" ? form.config.baseUrl : undefined,
      },
    };

    const url = editingId ? `${API_BASE}/admin/networks/${editingId}` : `${API_BASE}/admin/networks`;
    const method = editingId ? "PUT" : "POST";

    const r = await fetch(url, {
      method, credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await r.json();
    if (!r.ok) { setError(data.error ?? "Failed to save"); setSaving(false); return; }
    setSaving(false);
    setShowModal(false);
    load();
  }

  async function toggleActive(net: Network) {
    await fetch(`${API_BASE}/admin/networks/${net.id}`, {
      method: "PUT", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !net.isActive }),
    });
    load();
  }

  async function handleDelete(id: number) {
    if (!confirm("Delete this network? Users will no longer see it.")) return;
    setDeletingId(id);
    await fetch(`${API_BASE}/admin/networks/${id}`, { method: "DELETE", credentials: "include" });
    setDeletingId(null);
    load();
  }

  async function moveNetwork(index: number, direction: "up" | "down") {
    const sorted = [...networks];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= sorted.length) return;
    const a = sorted[index];
    const b = sorted[swapIndex];
    await Promise.all([
      fetch(`${API_BASE}/admin/networks/${a.id}`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: swapIndex }),
      }),
      fetch(`${API_BASE}/admin/networks/${b.id}`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: index }),
      }),
    ]);
    load();
  }

  const typeMeta = TYPE_META[form.type];

  return (
    <AppLayout requireAdmin>
      <div className="space-y-8 pb-10">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-4xl font-display font-bold mb-1">CPA Networks Manager</h1>
            <p className="text-muted-foreground">Add any CPA network — iFrame, URL redirect, API feed, or custom script.</p>
          </div>
          <button
            onClick={openAdd}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all hover:-translate-y-0.5"
            style={{ background: "linear-gradient(135deg, #6366f1, #8b5cf6)", color: "#fff", boxShadow: "0 4px 20px rgba(99,102,241,0.4)" }}
          >
            <Plus className="w-4 h-4" /> Add Network
          </button>
        </div>

        {/* ── Type legend ─────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(Object.entries(TYPE_META) as [NetworkType, typeof TYPE_META[NetworkType]][]).map(([t, m]) => {
            const Icon = m.icon;
            return (
              <div key={t} className="bg-card border border-border rounded-2xl p-3 flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style={{ background: m.color + "22" }}>
                  <Icon className="w-4 h-4" style={{ color: m.color }} />
                </div>
                <div>
                  <p className="text-xs font-bold">{m.label}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-relaxed">{m.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Built-in Networks ─────────────────────────────────────────── */}
        <div>
          <h2 className="text-lg font-bold mb-3 flex items-center gap-2">
            <Globe className="w-5 h-5 text-primary" />
            Built-in Offerwalls
            <span className="text-xs font-normal text-muted-foreground ml-1">— toggle to show/hide · reorder with arrows</span>
          </h2>

          {builtinLoading ? (
            <div className="flex flex-col gap-3">
              {[1,2,3,4,5].map(i => <div key={i} className="h-20 bg-card rounded-2xl animate-pulse border border-border" />)}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {builtinNetworks.map((net, index) => (
                <div
                  key={net.key}
                  className={`bg-card rounded-2xl border p-4 flex items-center gap-4 transition-all ${net.isVisible ? "border-border" : "border-border opacity-60"}`}
                  style={{ borderLeft: `4px solid ${net.isVisible ? net.color : "#555"}` }}
                >
                  <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 flex items-center justify-center border border-border bg-black/30">
                    {BUILTIN_LOGOS[net.key] ? (
                      <img src={`${BASE}${BUILTIN_LOGOS[net.key]}`} alt={net.name} className="w-full h-full object-contain p-1" />
                    ) : (
                      <span className="text-lg font-black" style={{ color: net.color }}>{net.name[0]}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-sm">{net.name}</p>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full" style={{ background: net.color + "22", color: net.color }}>{net.key}</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${net.isVisible ? "bg-emerald-500/15 text-emerald-400" : "bg-zinc-500/20 text-zinc-400"}`}>
                        {net.isVisible ? "VISIBLE" : "HIDDEN"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">Position #{index + 1} on Earn page</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex flex-col gap-0.5">
                      <button onClick={() => moveBuiltin(index, "up")} disabled={index === 0} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25 disabled:cursor-not-allowed transition-colors border border-border" title="Move up"><ChevronUp className="w-3.5 h-3.5" /></button>
                      <button onClick={() => moveBuiltin(index, "down")} disabled={index === builtinNetworks.length - 1} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25 disabled:cursor-not-allowed transition-colors border border-border" title="Move down"><ChevronDown className="w-3.5 h-3.5" /></button>
                    </div>
                    <button
                      onClick={() => toggleBuiltin(net.key)}
                      disabled={togglingKey === net.key}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border disabled:opacity-60"
                      style={{ borderColor: net.isVisible ? "rgba(16,185,129,0.35)" : "rgba(255,255,255,0.12)", color: net.isVisible ? "#10b981" : "#888", background: net.isVisible ? "rgba(16,185,129,0.08)" : "rgba(255,255,255,0.04)" }}
                    >
                      {net.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {net.isVisible ? "Visible" : "Hidden"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Custom Networks ───────────────────────────────────────────── */}
        <div>
          <h2 className="text-lg font-bold mb-3 flex items-center gap-2">
            <Plus className="w-5 h-5 text-violet-400" />
            Custom Networks
            <span className="text-xs font-normal text-muted-foreground ml-1">— networks you added manually</span>
          </h2>

          {loading ? (
            <div className="flex flex-col gap-3">
              {[1, 2].map(i => <div key={i} className="h-24 bg-card rounded-2xl animate-pulse border border-border" />)}
            </div>
          ) : networks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center bg-card rounded-2xl border border-border border-dashed">
              <Globe className="w-10 h-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-semibold text-muted-foreground">No custom networks yet</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Click "Add Network" to add your first CPA network.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {networks.map(net => {
                const tMeta = TYPE_META[net.type ?? "iframe"] ?? TYPE_META.iframe;
                const TypeIcon = tMeta.icon;
                const pbUrl = postbackUrl(net.key, net.config?.postbackToken as string | undefined, {
                  userIdParam: net.config?.userIdParam as string | undefined,
                  payoutParam: net.config?.payoutParam as string | undefined,
                  txIdParam: net.config?.txIdParam as string | undefined,
                });
                return (
                  <div key={net.id} className="bg-card rounded-2xl border border-border p-5 flex flex-col gap-3" style={{ borderLeft: `4px solid ${net.accentColor}` }}>
                    <div className="flex items-start gap-4">
                      <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 flex items-center justify-center border border-border" style={{ background: net.accentColor + "22" }}>
                        {net.logoData ? (
                          <img src={net.logoData} alt={net.name} className="w-full h-full object-contain p-1" />
                        ) : (
                          <span className="text-xl font-black" style={{ color: net.accentColor }}>{net.name[0]}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <p className="font-bold text-base">{net.name}</p>
                          <span className="text-xs px-2 py-0.5 rounded-full font-mono" style={{ background: net.accentColor + "22", color: net.accentColor }}>{net.key}</span>
                          <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: tMeta.color + "22", color: tMeta.color }}>
                            <TypeIcon className="w-2.5 h-2.5" />
                            {tMeta.label}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${net.isActive ? "bg-emerald-500/15 text-emerald-400" : "bg-yellow-500/15 text-yellow-400"}`}>
                            {net.isActive ? "LIVE" : "HIDDEN"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground font-mono bg-secondary/50 rounded-lg px-2.5 py-1.5 max-w-full overflow-hidden">
                          <span className="truncate flex-1">{pbUrl}</span>
                          <CopyButton text={pbUrl} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <div className="flex flex-col gap-0.5">
                          <button onClick={() => moveNetwork(networks.indexOf(net), "up")} disabled={networks.indexOf(net) === 0} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors border border-border" title="Move up"><ChevronUp className="w-3.5 h-3.5" /></button>
                          <button onClick={() => moveNetwork(networks.indexOf(net), "down")} disabled={networks.indexOf(net) === networks.length - 1} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors border border-border" title="Move down"><ChevronDown className="w-3.5 h-3.5" /></button>
                        </div>
                        <button onClick={() => openEdit(net)} className="w-9 h-9 rounded-xl flex items-center justify-center text-blue-400 hover:bg-blue-500/15 transition-colors border border-blue-500/20" title="Edit network">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => toggleActive(net)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border"
                          style={{ borderColor: net.isActive ? "rgba(16,185,129,0.3)" : "rgba(255,255,255,0.1)", color: net.isActive ? "#10b981" : "#888" }}
                        >
                          {net.isActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                          {net.isActive ? "Visible" : "Hidden"}
                        </button>
                        <button onClick={() => handleDelete(net.id)} disabled={deletingId === net.id} className="w-9 h-9 rounded-xl flex items-center justify-center text-red-400 hover:bg-red-500/15 transition-colors border border-red-500/20" title="Delete network">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Instructions */}
        <div className="bg-card rounded-2xl border border-border p-6">
          <h3 className="font-bold text-base mb-3 flex items-center gap-2"><Globe className="w-4 h-4 text-primary" />How Postback URLs work</h3>
          <p className="text-sm text-muted-foreground mb-3">Configure the postback URL in the CPA network's dashboard to credit users automatically:</p>
          <div className="font-mono text-xs bg-secondary/60 rounded-xl p-4 text-muted-foreground break-all">
            {`${DOMAIN}/api/postback/custom/{key}?{userIdParam}={UID}&{payoutParam}={AMT}&{txIdParam}={TX}&token={TOKEN}`}
          </div>
          <p className="text-xs text-muted-foreground mt-3">The exact postback URL (with configured param names + token) is shown on each network card. Use the "edit" button to change param names and the token anytime.</p>
        </div>
      </div>

      {/* Add / Edit Network Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(6px)" }}>
          <div className="bg-card rounded-2xl border border-border w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h2 className="font-display font-bold text-lg">{editingId ? "Edit Network" : "Add New Network"}</h2>
              <button onClick={() => setShowModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-secondary transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-sm text-red-400">{error}</div>
              )}

              {/* Basic Info */}
              <Field label="Network Name *">
                <Input
                  value={form.name}
                  onChange={v => setForm(f => ({ ...f, name: v, key: f.key || autoKey(v) }))}
                  placeholder="e.g. CPAGrip, AdGate, OfferToro"
                />
              </Field>

              <Field label="Network Key" hint="Used in the postback URL. Lowercase letters, numbers, dashes only.">
                <Input
                  value={form.key}
                  onChange={v => setForm(f => ({ ...f, key: v.toLowerCase().replace(/[^a-z0-9-]/g, "-") }))}
                  placeholder="e.g. cpagrip"
                  mono
                />
              </Field>

              {/* Integration Type */}
              <div>
                <label className="block text-sm font-semibold mb-2">Integration Type *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.entries(TYPE_META) as [NetworkType, typeof TYPE_META[NetworkType]][]).map(([t, m]) => {
                    const Icon = m.icon;
                    const active = form.type === t;
                    return (
                      <button
                        key={t}
                        onClick={() => setForm(f => ({ ...f, type: t }))}
                        className="flex items-center gap-2.5 p-3 rounded-xl border text-left text-sm font-semibold transition-all"
                        style={{
                          borderColor: active ? m.color : "rgba(255,255,255,0.12)",
                          background: active ? m.color + "18" : "rgba(255,255,255,0.03)",
                          color: active ? m.color : "#888",
                        }}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground mt-1.5" style={{ color: typeMeta.color + "cc" }}>{typeMeta.desc}</p>
              </div>

              {/* ── Type-specific fields ─────────────────────────────── */}

              {form.type === "iframe" && (
                <>
                  <Field label="iFrame URL Template *" hint={`Use {userId} and {apiKey} as placeholders.`}>
                    <Input
                      value={form.iframeUrlTemplate || form.config.iframeUrl || ""}
                      onChange={v => { setForm(f => ({ ...f, iframeUrlTemplate: v })); setConfig({ iframeUrl: v }); }}
                      placeholder="https://partner.com/wall?app={apiKey}&user={userId}"
                      mono
                    />
                  </Field>
                  <Field label="App ID / API Key">
                    <Input value={form.apiKey} onChange={v => setForm(f => ({ ...f, apiKey: v }))} placeholder="Your API key or App ID" />
                  </Field>
                  <Field label="iFrame Height (px)" hint="Leave blank for 100% auto height.">
                    <Input value={form.config.height ?? ""} onChange={v => setConfig({ height: v })} placeholder="600" />
                  </Field>
                </>
              )}

              {form.type === "url" && (
                <>
                  <Field label="Base Redirect URL *" hint={`Use {userId} and {apiKey} as placeholders.`}>
                    <Input
                      value={form.config.baseUrl ?? ""}
                      onChange={v => setConfig({ baseUrl: v })}
                      placeholder="https://partner.com/offers?pub={apiKey}&uid={userId}"
                      mono
                    />
                  </Field>
                  <Field label="App ID / API Key">
                    <Input value={form.apiKey} onChange={v => setForm(f => ({ ...f, apiKey: v }))} placeholder="Your publisher ID or API key" />
                  </Field>
                </>
              )}

              {form.type === "api" && (
                <>
                  <Field label="API Endpoint URL *" hint={`Use {userId} and {apiKey} as placeholders.`}>
                    <Input value={form.config.apiEndpoint ?? ""} onChange={v => setConfig({ apiEndpoint: v })} placeholder="https://api.partner.com/offers?key={apiKey}" mono />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="API Key / App ID">
                      <Input value={form.apiKey} onChange={v => setForm(f => ({ ...f, apiKey: v }))} placeholder="API key" />
                    </Field>
                    <Field label="Secret Key">
                      <Input value={form.config.apiSecret ?? ""} onChange={v => setConfig({ apiSecret: v })} placeholder="Secret (optional)" type="password" />
                    </Field>
                  </div>
                  <Field label="HTTP Method">
                    <select
                      className="w-full bg-secondary border border-border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary"
                      value={form.config.apiMethod ?? "GET"}
                      onChange={e => setConfig({ apiMethod: e.target.value })}
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                    </select>
                  </Field>
                </>
              )}

              {form.type === "custom" && (
                <Field label="Custom HTML / JS *" hint="Rendered in a sandboxed iframe (null origin — no allow-same-origin). Scripts cannot access the parent app, cookies, or localStorage. For extra safety, sanitize with DOMPurify before pasting. Only use code from trusted CPA network partners.">
                  <textarea
                    className="w-full bg-secondary border border-border rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary font-mono resize-y"
                    rows={8}
                    placeholder={"<script src='https://cdn.partner.com/wall.js'></script>\n<div id='partner-wall'></div>"}
                    value={form.config.customHtml ?? ""}
                    onChange={e => setConfig({ customHtml: e.target.value })}
                  />
                </Field>
              )}

              {/* ── Postback Security ──────────────────────────────────── */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-secondary/20">
                <p className="text-sm font-bold flex items-center gap-1.5">🔒 Postback Security</p>

                <Field label="Postback Secret Token" hint="If set, the network must send ?token=… in the postback URL.">
                  <div className="flex gap-2">
                    <input
                      className="flex-1 bg-secondary border border-border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none focus:border-primary"
                      placeholder="Leave blank to skip token validation"
                      value={form.config.postbackToken ?? ""}
                      onChange={e => setConfig({ postbackToken: e.target.value })}
                    />
                    <button
                      onClick={() => setConfig({ postbackToken: generateToken() })}
                      className="px-3 py-2 rounded-xl text-xs font-semibold border border-border bg-secondary hover:bg-secondary/80 transition-colors flex items-center gap-1.5 shrink-0"
                      title="Generate secure token"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Generate
                    </button>
                  </div>
                </Field>

                {form.config.postbackToken && (form.key || autoKey(form.name)) && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1.5">Your postback URL to paste in the network dashboard:</p>
                    <div className="flex items-center gap-1 font-mono text-[10px] bg-secondary/80 rounded-lg px-3 py-2 break-all">
                      <span className="flex-1 text-muted-foreground">{postbackUrl(form.key || autoKey(form.name), form.config.postbackToken, form.config)}</span>
                      <CopyButton text={postbackUrl(form.key || autoKey(form.name), form.config.postbackToken, form.config)} />
                    </div>
                  </div>
                )}
              </div>

              {/* ── Parameter Mapping ─────────────────────────────────── */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-secondary/20">
                <p className="text-sm font-bold">⚙ Param Mapping <span className="text-xs font-normal text-muted-foreground ml-1">— names the network uses in its postback</span></p>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="User ID Param" hint="e.g. uid, user">
                    <Input value={form.config.userIdParam ?? "user_id"} onChange={v => setConfig({ userIdParam: v })} placeholder="user_id" mono />
                  </Field>
                  <Field label="Payout Param" hint="e.g. amount, reward">
                    <Input value={form.config.payoutParam ?? "payout"} onChange={v => setConfig({ payoutParam: v })} placeholder="payout" mono />
                  </Field>
                  <Field label="Txn ID Param" hint="e.g. transaction_id">
                    <Input value={form.config.txIdParam ?? "txid"} onChange={v => setConfig({ txIdParam: v })} placeholder="txid" mono />
                  </Field>
                </div>
              </div>

              {/* ── Appearance ────────────────────────────────────────── */}
              <div className="rounded-xl border border-border p-4 space-y-4 bg-secondary/20">
                <p className="text-sm font-bold">🎨 Appearance</p>
                <Field label="Accent Color">
                  <div className="flex items-center gap-3">
                    <input type="color" className="w-12 h-12 rounded-xl border border-border cursor-pointer bg-secondary" value={form.accentColor} onChange={e => setForm(f => ({ ...f, accentColor: e.target.value }))} />
                    <input className="flex-1 bg-secondary border border-border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none focus:border-primary" value={form.accentColor} onChange={e => setForm(f => ({ ...f, accentColor: e.target.value }))} />
                  </div>
                </Field>
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Logo</label>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
                  <div className="flex items-center gap-3">
                    {form.logoData && <img src={form.logoData} alt="" className="w-14 h-14 rounded-xl object-contain border border-border bg-secondary/50 p-1" />}
                    <button onClick={() => fileRef.current?.click()} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm hover:bg-secondary transition-colors">
                      <Upload className="w-4 h-4" /> {form.logoData ? "Change Logo" : "Upload Logo"}
                    </button>
                    {form.logoData && <button onClick={() => setForm(f => ({ ...f, logoData: "" }))} className="text-xs text-muted-foreground hover:text-red-400 transition-colors">Remove</button>}
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button onClick={() => setShowModal(false)} className="flex-1 px-4 py-2.5 rounded-xl border border-border text-sm font-semibold hover:bg-secondary transition-colors">Cancel</button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg, #6366f1, #8b5cf6)", color: "#fff" }}
                >
                  {saving ? "Saving…" : editingId ? "Save Changes" : "Add Network"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
