import { AppLayout } from "@/components/layout/AppLayout";
import { useListOffers } from "@workspace/api-client-react";
import { OfferCard } from "@/components/OfferCard";
import { useState, useRef, useCallback, useEffect } from "react";
import {
  Gamepad2, Smartphone, ClipboardList, MonitorPlay, ShoppingCart,
  Target, LayoutGrid, Layers, X, AlertCircle, ExternalLink,
  Zap, Star, ChevronRight, Gift, TrendingUp,
} from "lucide-react";
import { useAuth } from "@workspace/replit-auth-web";
import { motion, AnimatePresence } from "framer-motion";
import { Maximize2, Minimize2 } from "lucide-react";
import { useOfferwallOpen } from "@/contexts/OfferwallContext";
import playtimeLogo from "@assets/logo_white_1774247093763.png";
import zadflyLogo from "@assets/OfferwallFrameLogo1_1774306306631.png";

type NetworkAdminSettings = { isVisible: boolean; sortOrder: number };
type OfferwallStatus = { flexwall: boolean; playtime: boolean; adtowall: boolean; zadfly: boolean; offery: boolean; pixylabs: boolean; adswedmedia: boolean; taskwall: boolean; upwall: boolean; ovnix: boolean; clickwall: boolean; _settings?: Record<string, NetworkAdminSettings> };

function useOfferwallStatus() {
  const [status, setStatus] = useState<OfferwallStatus | null>(null);
  useEffect(() => {
    fetch(`${API_BASE}/offerwall/status`, { credentials: "include" })
      .then(r => r.json())
      .then((d: OfferwallStatus) => setStatus(d))
      .catch(() => setStatus({ flexwall: false, playtime: false, adtowall: false, zadfly: false, offery: false, pixylabs: false, adswedmedia: false, taskwall: false, upwall: false, ovnix: false, clickwall: false }));
  }, []);
  return status;
}

// Eagerly fetches ALL offerwall URLs in one request so tiles have their URL
// pre-resolved at page-mount — no per-click fetch latency, especially on mobile.
function useOfferwallUrls() {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch(`${API_BASE}/offerwall/urls`, { credentials: "include" })
      .then(r => r.ok ? r.json() : {})
      .then((d: Record<string, string | null>) => {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(d)) if (v) out[k] = v;
        setUrls(out);
      })
      .catch(() => {});
  }, []);
  return urls;
}

interface CustomNetworkConfig {
  iframeUrl?: string;
  baseUrl?: string;
  apiEndpoint?: string;
  apiMethod?: string;
  customHtml?: string;
  height?: string;
  [key: string]: unknown;
}

interface CustomNetwork {
  id: number;
  key: string;
  name: string;
  logoData: string | null;
  accentColor: string;
  isActive: boolean;
  type: "iframe" | "url" | "api" | "custom";
  config: CustomNetworkConfig;
}

function useCustomNetworks() {
  const [networks, setNetworks] = useState<CustomNetwork[]>([]);
  useEffect(() => {
    fetch(`${API_BASE}/offerwall/networks`, { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(setNetworks)
      .catch(() => setNetworks([]));
  }, []);
  return networks;
}

function buildCustomPartner(net: CustomNetwork): OfferwallPartner {
  const glowColor = net.accentColor + "55";
  const logoNode = net.logoData ? (
    <div className="w-full h-full flex items-center justify-center" style={{ background: net.accentColor + "22" }}>
      <img src={net.logoData} alt={net.name} className="w-full h-full object-contain p-1.5" />
    </div>
  ) : (
    <div className="w-full h-full flex items-center justify-center" style={{ background: net.accentColor + "22" }}>
      <span className="text-2xl font-black" style={{ color: net.accentColor }}>{net.name[0]}</span>
    </div>
  );

  const base: OfferwallPartner = {
    id: net.key,
    name: net.name,
    tagline: "Earn with " + net.name,
    accentColor: net.accentColor,
    glowColor,
    badgeLabel: "New",
    badgeBg: `linear-gradient(135deg, ${net.accentColor}aa, ${net.accentColor})`,
    badgeText: "#fff",
    offerCount: "100+",
    avgPayout: "$3.00+",
    bgPattern: `linear-gradient(145deg, #0d0d0d 0%, #181818 50%, #0d0d0d 100%)`,
    logoNode,
    embedUrl: undefined,
    apiEndpoint: undefined,
    feedEndpoint: undefined,
    openInNewTab: false,
    setupUrl: "#",
    envKey: net.key,
    statusKey: "adtowall" as keyof OfferwallStatus,
  };

  const networkType = net.type ?? "iframe";

  if (networkType === "api") {
    // API-type: show offer cards fetched from backend proxy
    return { ...base, feedEndpoint: `${API_BASE}/offerwall/custom-offers/${net.key}` };
  }

  if (networkType === "url") {
    // URL-type: open in new tab via postback-url endpoint
    return { ...base, apiEndpoint: `${API_BASE}/offerwall/custom/${net.key}/url`, openInNewTab: true };
  }

  if (networkType === "custom") {
    // Custom HTML/JS: render sandboxed srcdoc iframe using stored HTML
    const html = net.config?.customHtml ?? "";
    return { ...base, customHtml: html };
  }

  // Default: iframe type
  return { ...base, apiEndpoint: `${API_BASE}/offerwall/custom/${net.key}/url` };
}

const BASE = import.meta.env.BASE_URL;
const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");


const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.25, 0.46, 0.45, 0.94] as const, delay },
});

const CATEGORIES = [
  { id: "", label: "All", icon: Target },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "apps", label: "Apps", icon: Smartphone },
  { id: "surveys", label: "Surveys", icon: ClipboardList },
  { id: "videos", label: "Videos", icon: MonitorPlay },
  { id: "shopping", label: "Shopping", icon: ShoppingCart },
];

type Tab = "offerwall" | "featured";

// ── Shared floating modal ────────────────────────────────────────────────────
// The modal is ALWAYS mounted once embedUrl is known (iframe pre-loads in
// the background). `visible` controls whether the user can see it — this way
// tapping a tile reveals an already-loaded offerwall instead of waiting.
function OfferwallModal({
  embedUrl, title, logoNode, onClose, visible,
}: { embedUrl: string; title: string; logoNode: React.ReactNode; onClose: () => void; visible: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const { setOfferwallOpen } = useOfferwallOpen();

  useEffect(() => {
    if (visible) {
      setOfferwallOpen(true);
      return () => setOfferwallOpen(false);
    }
  }, [visible, setOfferwallOpen]);

  useEffect(() => {
    if (iframeLoaded) return;
    const t = setTimeout(() => setIframeLoaded(true), 5000);
    return () => clearTimeout(t);
  }, [iframeLoaded, embedUrl]);

  const cardClass = expanded
    ? "fixed inset-0 z-[100] flex flex-col"
    : "fixed inset-x-3 bottom-3 top-16 z-[100] flex flex-col sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[480px] sm:bottom-6 sm:top-auto sm:h-[88vh]";

  // Animate backdrop & card in/out without unmounting (iframe stays alive pre-loading)
  const spring = { type: "spring" as const, stiffness: 380, damping: 30 };

  return (
    <>
      {/* Backdrop — always in DOM, animates opacity */}
      <motion.div
        className="fixed inset-0 z-[99]"
        style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
        animate={{ opacity: visible ? 1 : 0, pointerEvents: visible ? "auto" : "none" } as object}
        initial={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={visible ? onClose : undefined}
      />

      {/* Floating card — always in DOM, animates in/out */}
      <motion.div
        className={`${cardClass} overflow-hidden`}
        style={{
          background: "rgba(10,12,18,0.98)",
          border: "1px solid rgba(255,255,255,0.10)",
          borderRadius: expanded ? 0 : 24,
          boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
          pointerEvents: visible ? "auto" : "none",
        }}
        animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : 40, scale: visible ? 1 : 0.96 }}
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        transition={spring}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(15,16,22,0.95)" }}
        >
          {/* Left: logo + title */}
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">{logoNode}</div>
            <p className="font-display font-bold text-sm">{title}</p>
          </div>

          {/* Right: action buttons */}
          <div className="flex items-center gap-1.5">
            {/* Open in new tab */}
            <motion.a
              href={embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
              whileHover={{ scale: 1.08, background: "rgba(255,255,255,0.11)" }}
              whileTap={{ scale: 0.92 }}
              title="Open in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </motion.a>

            {/* Expand / collapse */}
            <motion.button
              onClick={() => setExpanded(e => !e)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
              whileHover={{ scale: 1.08, background: "rgba(255,255,255,0.11)" }}
              whileTap={{ scale: 0.92 }}
              title={expanded ? "Collapse" : "Expand"}
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </motion.button>

            {/* Close */}
            <motion.button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
              whileHover={{ scale: 1.08, background: "rgba(255,255,255,0.11)" }}
              whileTap={{ scale: 0.92 }}
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </motion.button>
          </div>
        </div>

        {/* iframe content */}
        <div className="flex-1 min-h-0 relative bg-white">
          {/* Loading overlay — disappears once iframe fires onLoad */}
          <AnimatePresence>
            {!iframeLoaded && (
              <motion.div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4"
                style={{ background: "rgba(10,12,18,0.98)" }}
                initial={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <motion.div
                  className="w-10 h-10 rounded-full border-2 border-muted border-t-primary"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
                />
                <p className="text-sm text-muted-foreground">Loading {title}…</p>
                <motion.a
                  href={embedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-border text-muted-foreground hover:text-foreground transition-colors"
                  style={{ background: "rgba(255,255,255,0.05)" }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.5 }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Taking too long? Open in browser
                </motion.a>
              </motion.div>
            )}
          </AnimatePresence>

          {/* iframe — always rendered, loads in background before modal is shown */}
          <iframe
            src={embedUrl}
            title={title}
            className="w-full h-full block"
            style={{ border: 0, padding: 0, margin: 0 }}
            scrolling="yes"
            frameBorder={0}
            loading="eager"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"
            allow="payment; clipboard-write; accelerometer; autoplay; camera; microphone"
            onLoad={() => setIframeLoaded(true)}
          />

          {/* Floating bottom-right button — open in new tab */}
          <motion.a
            href={embedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-4 right-4 w-11 h-11 rounded-full flex items-center justify-center shadow-2xl"
            style={{
              background: "rgba(15,16,22,0.92)",
              border: "1.5px solid rgba(255,255,255,0.15)",
              backdropFilter: "blur(8px)",
            }}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.5, type: "spring", stiffness: 400 }}
            whileHover={{ scale: 1.12, boxShadow: "0 8px 32px rgba(0,0,0,0.6)" }}
            whileTap={{ scale: 0.92 }}
            title="Open in new tab"
          >
            <ExternalLink className="w-4 h-4 text-muted-foreground" />
          </motion.a>
        </div>
      </motion.div>
    </>
  );
}

// ── Offerwall partner card ──────────────────────────────────────────────────
type OfferwallPartner = {
  id: string;
  name: string;
  tagline: string;
  offerCount: string;
  avgPayout: string;
  accentColor: string;
  glowColor: string;
  badgeLabel: string;
  badgeBg: string;
  badgeText: string;
  logoNode: React.ReactNode;
  bgPattern: string;
  embedUrl: string | undefined;
  apiEndpoint?: string;
  feedEndpoint?: string;
  openInNewTab?: boolean;
  customHtml?: string;
  setupUrl: string;
  envKey: string;
  statusKey: keyof OfferwallStatus;
};

// ── Pixylabs native feed modal ───────────────────────────────────────────────
type FeedOffer = {
  id: string;
  name: string;
  description: string;
  payout: number;
  category: string;
  imageUrl: string;
  clickUrl: string;
  country: string;
  conversionType: string;
};

function PixylabsFeedModal({
  feedEndpoint, title, logoNode, accentColor, glowColor, onClose,
}: { feedEndpoint: string; title: string; logoNode: React.ReactNode; accentColor: string; glowColor: string; onClose: () => void }) {
  const [offers, setOffers] = useState<FeedOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { setOfferwallOpen } = useOfferwallOpen();

  useEffect(() => {
    setOfferwallOpen(true);
    return () => setOfferwallOpen(false);
  }, [setOfferwallOpen]);

  useEffect(() => {
    fetch(feedEndpoint, { credentials: "include" })
      .then(r => r.json())
      .then((d: { offers?: FeedOffer[]; error?: string }) => {
        if (d.error) throw new Error(d.error);
        setOffers(d.offers ?? []);
      })
      .catch(e => setError(e.message ?? "Failed to load offers"))
      .finally(() => setLoading(false));
  }, [feedEndpoint]);

  const ptsPerDollar = 1000;

  return (
    <>
      <motion.div
        className="fixed inset-0 z-[99]"
        style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="fixed inset-x-3 bottom-3 top-16 z-[100] flex flex-col sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[520px] sm:bottom-6 sm:top-auto sm:h-[88vh] overflow-hidden"
        style={{
          background: "rgba(10,12,18,0.98)",
          border: "1px solid rgba(255,255,255,0.10)",
          borderRadius: 24,
          boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
        }}
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 40, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(15,16,22,0.95)" }}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">{logoNode}</div>
            <div>
              <p className="font-display font-bold text-sm">{title}</p>
              <p className="text-[10px] text-muted-foreground">Complete offers to earn points</p>
            </div>
          </div>
          <motion.button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
            whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}
          >
            <X className="w-3.5 h-3.5" />
          </motion.button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading && (
            <div className="flex flex-col items-center justify-center h-48 gap-3">
              <motion.div
                className="w-9 h-9 rounded-full border-2 border-muted border-t-primary"
                animate={{ rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
              />
              <p className="text-sm text-muted-foreground">Loading offers…</p>
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-center">
              <AlertCircle className="w-10 h-10 text-red-400 opacity-60" />
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          )}

          {!loading && !error && offers.length === 0 && (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-center">
              <Gift className="w-10 h-10 text-muted-foreground opacity-40" />
              <p className="text-sm text-muted-foreground">No offers available right now. Check back soon.</p>
            </div>
          )}

          {!loading && !error && offers.map((offer, i) => (
            <motion.a
              key={offer.id}
              href={offer.clickUrl}
              target="_blank"
              rel="noopener noreferrer"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex items-center gap-3 p-3 rounded-2xl cursor-pointer group"
              style={{
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
                textDecoration: "none",
              }}
              whileHover={{ background: `${accentColor}12`, borderColor: `${accentColor}40` }}
            >
              {/* Icon / image */}
              <div className="w-14 h-14 rounded-xl shrink-0 overflow-hidden flex items-center justify-center" style={{ background: `${accentColor}20` }}>
                {offer.imageUrl && offer.imageUrl !== "undefined" && offer.imageUrl !== "" ? (
                  <img src={offer.imageUrl} alt={offer.name} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                ) : (
                  <span className="text-xl font-black" style={{ color: accentColor }}>{offer.name[0]}</span>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm text-white truncate group-hover:text-white">{offer.name}</p>
                {offer.description && <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{offer.description}</p>}
                <div className="flex items-center gap-2 mt-1.5">
                  {offer.conversionType && (
                    <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full" style={{ background: `${accentColor}25`, color: accentColor }}>
                      {offer.conversionType}
                    </span>
                  )}
                  {offer.category && (
                    <span className="text-[9px] text-muted-foreground">{offer.category}</span>
                  )}
                </div>
              </div>

              {/* Payout */}
              <div className="shrink-0 text-right">
                <p className="font-black text-sm" style={{ color: accentColor }}>
                  +{offer.payout > 0 ? Math.round(offer.payout * ptsPerDollar).toLocaleString() : "?"}
                </p>
                <p className="text-[9px] text-muted-foreground">pts</p>
                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground mt-1 ml-auto group-hover:text-white" />
              </div>
            </motion.a>
          ))}
        </div>
      </motion.div>
    </>
  );
}

type Ripple = { id: number; x: number; y: number };

function PartnerTile({ partner, userId, delay, configured, preloadedUrl }: { partner: OfferwallPartner; userId?: string; delay?: number; configured?: boolean; preloadedUrl?: string }) {
  const [open, setOpen] = useState(false);
  const [feedOpen, setFeedOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [shine, setShine] = useState({ x: 50, y: 50 });
  const [fetchedUrl, setFetchedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const rippleId = useRef(0);
  // Stores the in-flight prefetch promise so the click handler can await it
  // instead of starting a second parallel request.
  const prefetchPromise = useRef<Promise<string> | null>(null);

  // Apply bulk-pre-fetched URL as soon as it arrives (eliminates per-click fetch)
  useEffect(() => {
    if (preloadedUrl && !fetchedUrl) setFetchedUrl(preloadedUrl);
  }, [preloadedUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const staticUrl = partner.embedUrl
    ? partner.embedUrl.replace("{uid}", encodeURIComponent(userId ?? "guest"))
    : undefined;

  const resolvedUrl = fetchedUrl ?? staticUrl;
  const isReady = !!(staticUrl) || (!!partner.feedEndpoint && configured !== false) || (!!partner.apiEndpoint && configured !== false) || (!!partner.customHtml);

  // ── Prefetch URL on hover (fallback if bulk fetch hasn't resolved yet) ─────
  // Skipped for openInNewTab networks — traffic should only start on explicit user click.
  const startPrefetch = useCallback(() => {
    if (!isReady || !partner.apiEndpoint || partner.openInNewTab || fetchedUrl || prefetchPromise.current) return;
    prefetchPromise.current = (async () => {
      const res = await fetch(partner.apiEndpoint!, { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        if (res.status === 503) throw new Error(body.error ?? "This offerwall is not configured yet");
        if (res.status === 401) throw new Error("Please log in to access this offerwall");
        throw new Error(body.error ?? "Failed to load offerwall");
      }
      const data = await res.json() as { url?: string };
      if (!data.url) throw new Error("No URL returned");
      return data.url;
    })();
    prefetchPromise.current
      .then(url => setFetchedUrl(url))
      .catch(() => { prefetchPromise.current = null; });
  }, [isReady, partner.apiEndpoint, fetchedUrl]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({ x: (py - 0.5) * -18, y: (px - 0.5) * 18 });
    setShine({ x: px * 100, y: py * 100 });
  }, []);

  const handleMouseLeave = useCallback(() => {
    setHovered(false);
    setTilt({ x: 0, y: 0 });
    setShine({ x: 50, y: 50 });
  }, []);

  const handleClick = useCallback(async (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const id = ++rippleId.current;
    setRipples(prev => [...prev, { id, x, y }]);
    setTimeout(() => setRipples(prev => prev.filter(r => r.id !== id)), 700);

    if (!isReady) return;

    // Feed-based offerwall (e.g. Pixylabs/Skylup) — no iframe, show native offer list
    if (partner.feedEndpoint) {
      setFeedOpen(true);
      return;
    }

    // Custom HTML/JS — render sandboxed srcdoc iframe
    if (partner.customHtml) {
      setOpen(true);
      return;
    }

    if (staticUrl) {
      setOpen(true);
      return;
    }

    if (partner.apiEndpoint) {
      // URL already resolved from prefetch — open immediately
      if (fetchedUrl) {
        if (partner.openInNewTab) { window.open(fetchedUrl, "_blank", "noopener,noreferrer"); return; }
        setOpen(true);
        return;
      }

      setLoading(true);
      setFetchError(null);

      try {
        // If a prefetch is already in flight (started on hover), await it instead
        // of making a duplicate request — avoids the double-fetch and opens faster.
        const url = prefetchPromise.current
          ? await prefetchPromise.current
          : await (async () => {
              const res = await fetch(partner.apiEndpoint!, { credentials: "include" });
              if (!res.ok) {
                const body = await res.json().catch(() => ({})) as { error?: string };
                if (res.status === 503) throw new Error(body.error ?? "This offerwall is not configured yet");
                if (res.status === 401) throw new Error("Please log in to access this offerwall");
                throw new Error(body.error ?? "Failed to load offerwall");
              }
              const data = await res.json() as { url?: string };
              if (!data.url) throw new Error("No URL returned");
              return data.url;
            })();

        setFetchedUrl(url);
        if (partner.openInNewTab) { window.open(url, "_blank", "noopener,noreferrer"); return; }
        setOpen(true);
      } catch (err) {
        prefetchPromise.current = null; // allow future retry
        setFetchError(err instanceof Error ? err.message : "Could not load offerwall");
      } finally {
        setLoading(false);
      }
    }
  }, [isReady, staticUrl, fetchedUrl, partner.feedEndpoint, partner.apiEndpoint]);

  return (
    <>
      <motion.button
        ref={cardRef}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => { setHovered(true); startPrefetch(); }}
        onMouseLeave={handleMouseLeave}
        initial={{ opacity: 0, scale: 0.88, y: 28 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 24, delay: delay ?? 0 }}
        whileTap={{ scale: 0.96 }}
        className="relative w-full aspect-square rounded-3xl overflow-hidden flex flex-col items-center justify-between p-5 text-left select-none"
        style={{
          background: partner.bgPattern,
          border: `1.5px solid ${hovered ? partner.accentColor + "80" : partner.accentColor + "38"}`,
          boxShadow: hovered
            ? `0 0 0 1px ${partner.accentColor}30, 0 20px 80px ${partner.glowColor}, 0 4px 24px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.10)`
            : `0 8px 40px ${partner.glowColor}, 0 2px 12px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)`,
          cursor: isReady ? "pointer" : "default",
          transform: `perspective(700px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          transition: hovered
            ? "border-color 0.15s, box-shadow 0.15s, transform 0.08s"
            : "border-color 0.4s, box-shadow 0.4s, transform 0.55s cubic-bezier(0.25,0.46,0.45,0.94)",
          willChange: "transform",
        }}
      >
        {/* Static ambient top glow */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse 75% 50% at 50% -10%, ${partner.accentColor}32 0%, transparent 70%)`,
          }}
        />

        {/* Mouse-tracking specular shine */}
        <div
          className="absolute inset-0 pointer-events-none rounded-3xl transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle 120px at ${shine.x}% ${shine.y}%, rgba(255,255,255,${hovered ? "0.10" : "0"}) 0%, transparent 70%)`,
            opacity: hovered ? 1 : 0,
          }}
        />

        {/* Hover sweep shimmer */}
        <div
          className="absolute inset-0 pointer-events-none rounded-3xl overflow-hidden"
          style={{ opacity: hovered ? 1 : 0, transition: "opacity 0.3s" }}
        >
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.06) 50%, transparent 70%)`,
              transform: hovered ? "translateX(100%)" : "translateX(-100%)",
              transition: hovered ? "transform 0.65s ease" : "none",
            }}
          />
        </div>

        {/* Click ripples */}
        {ripples.map(r => (
          <span
            key={r.id}
            className="absolute rounded-full pointer-events-none"
            style={{
              left: `${r.x}%`,
              top: `${r.y}%`,
              width: 8,
              height: 8,
              marginLeft: -4,
              marginTop: -4,
              background: partner.accentColor + "70",
              animation: "rippleOut 0.65s ease-out forwards",
            }}
          />
        ))}

        {/* Top row: badge + status */}
        <div className="relative z-10 w-full flex items-start justify-between">
          <div
            className="tile-badge flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest"
            style={{
              background: partner.badgeBg,
              color: partner.badgeText,
              boxShadow: `0 0 12px ${partner.glowColor}`,
            }}
          >
            {partner.badgeLabel === "Premium" ? <Star className="w-2.5 h-2.5 fill-current" /> : <Zap className="w-2.5 h-2.5 fill-current" />}
            {partner.badgeLabel}
          </div>

          {isReady ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30">
              <span className="tile-live-dot w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-wide">Live</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-yellow-500/12 border border-yellow-500/25">
              <AlertCircle className="w-3 h-3 text-yellow-400" />
              <span className="text-[9px] font-bold text-yellow-400 uppercase tracking-wide">Setup</span>
            </div>
          )}
        </div>

        {/* Center: floating logo */}
        <div className="tile-float relative z-10 flex items-center justify-center">
          <div
            className="w-24 h-24 rounded-3xl overflow-hidden"
            style={{
              boxShadow: hovered
                ? `0 0 60px ${partner.accentColor}90, 0 12px 40px rgba(0,0,0,0.5)`
                : `0 0 32px ${partner.glowColor}, 0 8px 28px rgba(0,0,0,0.4)`,
              transition: "box-shadow 0.25s",
            }}
          >
            {partner.logoNode}
          </div>
          {/* Pulsing glow halo — blur lives on parent, not the animated element */}
          <div className="absolute rounded-full pointer-events-none" style={{ width: 130, height: 130, zIndex: -1, filter: "blur(24px)" }}>
            <div
              className="tile-halo w-full h-full rounded-full"
              style={{ background: partner.accentColor + "55" }}
            />
          </div>
        </div>

        {/* Bottom: name */}
        <div className="relative z-10 w-full">
          <p className="font-display font-black text-lg text-white leading-tight">{partner.name}</p>
          {loading && (
            <div className="flex items-center gap-1.5 mt-1">
              <motion.span animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }} className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" style={{ color: partner.accentColor }} />
              <span className="text-[10px] text-white/50">Loading…</span>
            </div>
          )}
          {fetchError && (
            <p className="text-[10px] text-red-400 mt-1">{fetchError}</p>
          )}
        </div>
      </motion.button>

      {/* Always mount once URL is known — iframe pre-loads in background.
          `visible` flips on tap so the already-loaded content appears instantly.
          Explicitly excluded for openInNewTab networks to prevent hidden iframe loading. */}
      {resolvedUrl && !partner.feedEndpoint && !partner.customHtml && !partner.openInNewTab && (
        <OfferwallModal
          embedUrl={resolvedUrl}
          title={partner.name}
          logoNode={partner.logoNode}
          onClose={() => setOpen(false)}
          visible={open}
        />
      )}

      {/* Custom HTML/JS — sandboxed srcdoc iframe rendered in the same modal shell */}
      <AnimatePresence>
        {open && partner.customHtml && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex flex-col"
            style={{ background: "rgba(0,0,0,0.92)", backdropFilter: "blur(6px)" }}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 shrink-0">
              <div className="w-8 h-8 rounded-xl overflow-hidden">{partner.logoNode}</div>
              <span className="font-bold text-sm">{partner.name}</span>
              <button
                onClick={() => setOpen(false)}
                className="ml-auto text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
              >
                Close
              </button>
            </div>
            {/* SECURITY: allow-same-origin is intentionally omitted — combining it with
                allow-scripts would collapse the sandbox boundary and expose the parent
                page's origin to untrusted script. Scripts run in a null origin (isolated). */}
            <iframe
              title={partner.name}
              srcDoc={partner.customHtml}
              sandbox="allow-scripts allow-popups allow-forms allow-popups-to-escape-sandbox"
              className="flex-1 w-full border-0 bg-white"
              referrerPolicy="no-referrer"
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {feedOpen && partner.feedEndpoint && (
          <PixylabsFeedModal
            feedEndpoint={partner.feedEndpoint}
            title={partner.name}
            logoNode={partner.logoNode}
            accentColor={partner.accentColor}
            glowColor={partner.glowColor}
            onClose={() => setFeedOpen(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

// ── Partner data ────────────────────────────────────────────────────────────
function buildPartners(): OfferwallPartner[] {
  return [
    {
      id: "adtowall",
      name: "AdTowall",
      tagline: "Top-converting offer network",
      accentColor: "#06b6d4",
      glowColor: "rgba(6,182,212,0.30)",
      badgeLabel: "Live",
      badgeBg: "linear-gradient(135deg, #0891b2, #06b6d4)",
      badgeText: "#fff",
      offerCount: "400+",
      avgPayout: "$6.50",
      bgPattern: "linear-gradient(145deg, #020f14 0%, #051e26 50%, #020f14 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center bg-white rounded-lg p-1">
          <img src={`${BASE}adtowall-logo.png`} alt="AdTowall" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/adtowall-url`,
      setupUrl: "https://adtowall.com",
      envKey: "ADTOWALL_API_KEY",
      statusKey: "adtowall" as const,
    },
    {
      id: "pixylabs",
      name: "Pixylabs",
      tagline: "Creative offers, real rewards",
      accentColor: "#f97316",
      glowColor: "rgba(249,115,22,0.30)",
      badgeLabel: "Hot",
      badgeBg: "linear-gradient(135deg, #c2410c, #f97316)",
      badgeText: "#fff",
      offerCount: "245+",
      avgPayout: "$4.20",
      bgPattern: "linear-gradient(145deg, #1a0a00 0%, #2d1300 50%, #1a0a00 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center bg-white rounded-lg p-1">
          <img src={`${BASE}pixylabs-logo.png`} alt="Pixylabs" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/pixylabs-url`,
      setupUrl: "https://offerwall.pixylabs.co",
      envKey: "PIXYLABS_APP_ID",
      statusKey: "pixylabs" as const,
    },
    {
      id: "offery",
      name: "Offery",
      tagline: "Surveys, installs & high-reward tasks",
      accentColor: "#00f0c8",
      glowColor: "rgba(0,240,200,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #00a88a, #00f0c8)",
      badgeText: "#000",
      offerCount: "350+",
      avgPayout: "$5.50",
      bgPattern: "linear-gradient(145deg, #001a16 0%, #002b22 50%, #001a16 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center bg-black rounded-lg p-2">
          <img src={`${BASE}offery-logo.png`} alt="Offery" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/offery-url`,
      setupUrl: "https://offery.io",
      envKey: "OFFERY_APP_ID",
      statusKey: "offery" as const,
    },
    {
      id: "playtime",
      name: "Playtime Ads",
      tagline: "Play games & earn real rewards",
      accentColor: "#9333ea",
      glowColor: "rgba(147,51,234,0.35)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #7c3aed, #c026d3)",
      badgeText: "#fff",
      offerCount: "200+",
      avgPayout: "$3.80",
      bgPattern: "linear-gradient(145deg, #3b1f6e 0%, #5b2d9e 50%, #3b1f6e 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center" style={{ background: "#4a2080" }}>
          <img src={playtimeLogo} alt="Playtime Ads" className="w-full h-full object-contain p-2" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/playtime-url`,
      setupUrl: "https://playtimeads.com",
      envKey: "PLAYTIME_APP_ID",
      statusKey: "playtime" as const,
    },
    {
      id: "ovnix",
      name: "Ovnix",
      tagline: "Powerful CPA offers worldwide",
      accentColor: "#00c4b8",
      glowColor: "rgba(0,196,184,0.32)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #007d75, #00c4b8)",
      badgeText: "#fff",
      offerCount: "200+",
      avgPayout: "$4.50",
      bgPattern: "linear-gradient(145deg, #000d0c 0%, #001a18 50%, #000d0c 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center rounded-lg overflow-hidden" style={{ background: "#001715" }}>
          <img src={`${BASE}ovnix-logo.png`} alt="Ovnix" className="w-4/5 h-4/5 object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/ovnix-url`,
      setupUrl: "https://ovnix.io",
      envKey: "OVNIX_APP_ID",
      statusKey: "ovnix" as const,
    },
    {
      id: "zadfly",
      name: "Zadfly",
      tagline: "Play. Earn. Fly.",
      accentColor: "#f59e0b",
      glowColor: "rgba(245,158,11,0.35)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #92400e, #f59e0b)",
      badgeText: "#111",
      offerCount: "250+",
      avgPayout: "$4.80",
      bgPattern: "linear-gradient(145deg, #0d0a00 0%, #1c1400 50%, #0d0a00 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center" style={{ background: "radial-gradient(circle, #1a1200 0%, #0a0800 100%)" }}>
          <img src={zadflyLogo} alt="Zadfly" className="w-4/5 h-4/5 object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/zadfly-url`,
      setupUrl: "https://zadfly.com",
      envKey: "ZADFLY_API_KEY",
      statusKey: "zadfly" as const,
    },
    {
      id: "adswedmedia",
      name: "Adswedmedia",
      tagline: "Premium offers & high-converting campaigns",
      accentColor: "#00aaff",
      glowColor: "rgba(0,170,255,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #005c99, #00aaff)",
      badgeText: "#fff",
      offerCount: "200+",
      avgPayout: "$4.50",
      bgPattern: "linear-gradient(145deg, #00060f 0%, #001829 50%, #00060f 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center rounded-lg overflow-hidden" style={{ background: "#001829" }}>
          <img src={`${BASE}adswedmedia-logo.png`} alt="Adswedmedia" className="w-full h-full object-contain p-1" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/adswedmedia-url`,
      setupUrl: "https://adswedmedia.com",
      envKey: "ADSWEDMEDIA_API_KEY",
      statusKey: "adswedmedia" as const,
    },
    {
      id: "taskwall",
      name: "Taskwall",
      tagline: "Complete tasks & earn big",
      accentColor: "#3b82f6",
      glowColor: "rgba(59,130,246,0.32)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #1d4ed8, #3b82f6)",
      badgeText: "#fff",
      offerCount: "200+",
      avgPayout: "$4.00",
      bgPattern: "linear-gradient(145deg, #02050f 0%, #071229 50%, #02050f 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center rounded-lg overflow-hidden" style={{ background: "#0a1628" }}>
          <img src={`${BASE}taskwall-logo.png`} alt="Taskwall" className="w-full h-full object-contain p-1.5" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/taskwall-url`,
      setupUrl: "https://taskwall.io",
      envKey: "TASKWALL_APP_ID",
      statusKey: "taskwall" as const,
    },
    {
      id: "upwall",
      name: "UpWall",
      tagline: "Global offers, instant earnings",
      accentColor: "#00b4ff",
      glowColor: "rgba(0,180,255,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #0077cc, #00b4ff)",
      badgeText: "#fff",
      offerCount: "300+",
      avgPayout: "$5.00",
      bgPattern: "linear-gradient(145deg, #00080f 0%, #001a2e 50%, #00080f 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center rounded-lg overflow-hidden" style={{ background: "#0a1a2a" }}>
          <img src={`${BASE}upwall-logo.webp`} alt="UpWall" className="w-full h-full object-contain p-1.5" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/upwall-url`,
      setupUrl: "https://upwall.io",
      envKey: "UPWALL_APP_ID",
      statusKey: "upwall" as const,
    },
    {
      id: "clickwall",
      name: "Clickwall",
      tagline: "Click, complete & earn big",
      accentColor: "#ef4444",
      glowColor: "rgba(239,68,68,0.32)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #b91c1c, #ef4444)",
      badgeText: "#fff",
      offerCount: "300+",
      avgPayout: "$5.00",
      bgPattern: "linear-gradient(145deg, #0f0404 0%, #1e0808 50%, #0f0404 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center rounded-lg overflow-hidden" style={{ background: "#111" }}>
          <img src={`${BASE}clickwall-logo.png`} alt="Clickwall" className="w-full h-full object-contain p-1.5" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/clickwall-url`,
      setupUrl: "https://clickwall.net",
      envKey: "CLICKWALL_APP_ID",
      statusKey: "clickwall" as const,
    },
    {
      id: "flexwall",
      name: "FlexWall",
      tagline: "Flexible rewards, your way",
      accentColor: "#ffcc00",
      glowColor: "rgba(255,204,0,0.30)",
      badgeLabel: "Hot",
      badgeBg: "linear-gradient(135deg, #b8860b, #ffcc00)",
      badgeText: "#111",
      offerCount: "300+",
      avgPayout: "$5.20",
      bgPattern: "linear-gradient(145deg, #111008 0%, #1e1800 50%, #111008 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center" style={{ background: "#111" }}>
          <img src={`${BASE}flexwall-logo.png`} alt="FlexWall" className="w-full h-full object-contain p-1.5" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/flexwall-url`,
      setupUrl: "https://flexwall.io",
      envKey: "FLEXWALL_API_KEY",
      statusKey: "flexwall" as const,
    },
  ];
}

// ── Main Offers page ────────────────────────────────────────────────────────
export default function Offers() {
  const [tab, setTab] = useState<Tab>("offerwall");
  const [category, setCategory] = useState<string>("");
  const { data, isLoading } = useListOffers({ category, limit: 50 });
  const { user } = useAuth();
  const allBuiltInPartners = buildPartners();
  const offerwallStatus = useOfferwallStatus();
  const customNetworks = useCustomNetworks();
  const customPartners = customNetworks.map(buildCustomPartner);
  // Batch-prefetch all offerwall URLs at mount — tiles receive pre-resolved URLs
  // so there's zero fetch delay when the user taps any tile.
  const preloadedUrls = useOfferwallUrls();

  // Apply admin visibility + sort order settings to built-in partners
  const builtInPartners = (() => {
    const settings = offerwallStatus?._settings ?? {};
    return allBuiltInPartners
      .filter(p => settings[p.id]?.isVisible !== false)
      .sort((a, b) => {
        const aOrder = settings[a.id]?.sortOrder ?? 999;
        const bOrder = settings[b.id]?.sortOrder ?? 999;
        return aOrder - bOrder;
      });
  })();

  return (
    <AppLayout>
      <div className="space-y-6 pb-10">

        {/* Page Header */}
        <motion.div {...fadeUp(0)}>
          <h1 className="text-4xl font-display font-bold mb-2">Earn Money</h1>
          <p className="text-muted-foreground text-lg">Choose how you want to earn today.</p>
        </motion.div>

        {/* Tab switcher */}
        <motion.div {...fadeUp(0.06)} className="flex gap-3 flex-wrap">
          {[
            { id: "offerwall" as Tab, label: "Offerwall", icon: Layers },
            { id: "featured" as Tab, label: "Featured Offers", icon: LayoutGrid },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2.5 px-6 py-3.5 rounded-2xl font-semibold text-sm transition-all border ${
                tab === t.id
                  ? "bg-primary text-primary-foreground border-primary shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  : "bg-card text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
              }`}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </motion.div>

        {/* Both tab panels stay mounted — CSS hides the inactive one instantly.
            No exit-animation delay (AnimatePresence mode="wait" caused ~250ms lag). */}

        {/* ── OFFERWALL TAB ── */}
        <div className={tab === "offerwall" ? "" : "hidden"}>
          {/* Partner tiles — responsive grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {builtInPartners.map((p, i) => (
              <PartnerTile
                key={p.id}
                partner={p}
                userId={user?.id}
                delay={i * 0.08}
                configured={offerwallStatus ? offerwallStatus[p.statusKey] : undefined}
                preloadedUrl={preloadedUrls[p.id]}
              />
            ))}
            {customPartners.map((p, i) => (
              <PartnerTile
                key={p.id}
                partner={p}
                userId={user?.id}
                delay={(builtInPartners.length + i) * 0.08}
                configured={true}
                preloadedUrl={preloadedUrls[p.id]}
              />
            ))}
          </div>
        </div>

        {/* ── FEATURED OFFERS TAB ── */}
        <div className={tab === "featured" ? "space-y-5" : "hidden"}>
          {/* Category filters */}
          <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0">
            {CATEGORIES.map(c => {
              const isActive = category === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl font-medium whitespace-nowrap transition-all border
                    ${isActive
                      ? "bg-primary text-primary-foreground border-primary shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                      : "bg-card text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
                    }`}
                >
                  <c.icon className={`w-4 h-4 ${isActive ? "text-primary-foreground" : "text-muted-foreground"}`} />
                  {c.label}
                </button>
              );
            })}
          </div>

          {/* Offers Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {[1,2,3,4,5,6].map(i => (
                <div key={i} className="h-48 bg-card rounded-3xl animate-pulse border border-border" />
              ))}
            </div>
          ) : data?.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-card rounded-3xl border border-border text-center px-4">
              <Target className="w-14 h-14 text-muted-foreground mb-4 opacity-40" />
              <h3 className="text-xl font-bold font-display mb-2">No offers found</h3>
              <p className="text-muted-foreground max-w-md">No offers in this category right now. Try another or check back later.</p>
            </div>
          ) : (
            <motion.div
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"
              initial="hidden"
              animate="visible"
              variants={{
                hidden: {},
                visible: { transition: { staggerChildren: 0.06 } },
              }}
            >
              {data?.items.map(offer => (
                <motion.div
                  key={offer.id}
                  variants={{
                    hidden: { opacity: 0, y: 18 },
                    visible: { opacity: 1, y: 0, transition: { duration: 0.28, ease: "easeOut" } },
                  }}
                >
                  <OfferCard offer={offer} />
                </motion.div>
              ))}
            </motion.div>
          )}
        </div>

      </div>
    </AppLayout>
  );
}
