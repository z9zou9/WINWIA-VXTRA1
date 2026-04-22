import { Router, type IRouter, type Request, type Response } from "express";
import { createHmac, randomBytes } from "crypto";
import * as https from "https";
import * as zlib from "zlib";
import { db, userProfilesTable, notificationsTable, conversionsTable, platformSettingsTable, offerwallNetworksTable, builtinNetworkSettingsTable, offerwallSessionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { cfg } from "../lib/config.js";
import { sendPushToUser } from "./push";

async function trackOfferwallOpen(userId: string, network: string): Promise<void> {
  try {
    const sessionId = randomBytes(16).toString("hex");
    await db.insert(offerwallSessionsTable).values({ sessionId, userId, network, status: "opened" });
  } catch (err) {
    logger.warn({ err, userId, network }, "Failed to track offerwall open (non-critical)");
  }
}

function getClientIp(req: Request): string | undefined {
  const xff = req.headers["x-forwarded-for"];
  if (xff) {
    const first = (Array.isArray(xff) ? xff[0] : xff).split(",")[0].trim();
    if (first) return first;
  }
  const realIp = req.headers["x-real-ip"];
  if (realIp) return Array.isArray(realIp) ? realIp[0] : realIp;
  return req.socket?.remoteAddress || undefined;
}

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
  "Sec-CH-UA": '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
  "Sec-CH-UA-Mobile": "?0",
  "Sec-CH-UA-Platform": '"Windows"',
  "Upgrade-Insecure-Requests": "1",
  "Cache-Control": "max-age=0",
};

interface FetchResult {
  body: string;
  status: number;
  headers: Record<string, string | string[]>;
  rawCookies: string[];
}

function http11Get(url: string, extraHeaders: Record<string, string> = {}): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const options: https.RequestOptions = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: "GET",
      headers: {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        "Sec-Fetch-User": "?1",
        ...BROWSER_HEADERS,
        ...extraHeaders,
      },
    };
    const req = https.request(options, (res) => {
      const enc = res.headers["content-encoding"];
      let stream: NodeJS.ReadableStream = res;
      if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
      else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
      else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => resolve({
        body: Buffer.concat(chunks).toString("utf-8"),
        status: res.statusCode ?? 0,
        headers: res.headers as Record<string, string | string[]>,
        rawCookies: (res.headers["set-cookie"] as string[] | undefined) ?? [],
      }));
      stream.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("timeout")); });
    req.end();
  });
}

function http11Post(url: string, body: string, extraHeaders: Record<string, string> = {}): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const buf = Buffer.from(body, "utf-8");
    const options: https.RequestOptions = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": buf.length,
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "X-Livewire": "true",
        "X-Requested-With": "XMLHttpRequest",
        "X-CSRF-TOKEN": "",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin",
        ...BROWSER_HEADERS,
        ...extraHeaders,
      },
    };
    const req = https.request(options, (res) => {
      const enc = res.headers["content-encoding"];
      let stream: NodeJS.ReadableStream = res;
      if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
      else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
      else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => resolve({
        body: Buffer.concat(chunks).toString("utf-8"),
        status: res.statusCode ?? 0,
        headers: res.headers as Record<string, string | string[]>,
        rawCookies: (res.headers["set-cookie"] as string[] | undefined) ?? [],
      }));
      stream.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("timeout")); });
    req.write(buf);
    req.end();
  });
}

function parseCookieHeader(rawCookies: string[]): string {
  return rawCookies
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

const router: IRouter = Router();

function p(raw: Record<string, string>, key: string): string | undefined {
  return raw[key] || raw[key.toUpperCase()] || raw[key.toLowerCase()] || undefined;
}

router.get("/offerwall/status", async (_req: Request, res: Response) => {
  const configured: Record<string, boolean> = {
    adswedmedia: !!cfg("ADSWEDMEDIA_API_KEY"),
    flexwall: true,
    playtime: !!cfg("PLAYTIME_APP_ID"),
    adtowall: !!cfg("ADTOWALL_WALL_ID"),
    zadfly: !!cfg("ZADFLY_API_KEY"),
    offery: !!cfg("OFFERY_APP_ID"),
    pixylabs: !!cfg("PIXYLABS_APP_ID"),
    taskwall: !!cfg("TASKWALL_APP_ID"),
    upwall: !!cfg("UPWALL_APP_ID"),
    ovnix: !!cfg("OVNIX_APP_ID"),
    mmwall: !!cfg("MMWALL_APP_ID"),
    clickwall: !!cfg("CLICKWALL_APP_ID"),
  };

  // Load admin visibility + sort order settings from DB
  const settings = await db.select().from(builtinNetworkSettingsTable);
  const settingsMap: Record<string, { isVisible: boolean; sortOrder: number }> = {};
  for (const s of settings) {
    settingsMap[s.key] = { isVisible: s.isVisible, sortOrder: s.sortOrder };
  }

  res.json({ ...configured, _settings: settingsMap });
});

router.get("/offerwall/zadfly-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const apiKey = cfg("ZADFLY_API_KEY");
  if (!apiKey) {
    res.status(503).json({ error: "Zadfly not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://zadfly.com/offer/${apiKey}/${userId}`;
  void trackOfferwallOpen(req.user.id, "zadfly");
  res.json({ url });
});

// ── Clickwall URL ─────────────────────────────────────────────────────────────
router.get("/offerwall/clickwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const appId = cfg("CLICKWALL_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Clickwall not configured" });
    return;
  }
  const userId = encodeURIComponent(req.user.id);
  const url = `https://clickwall.net/app/iframe/${appId}/${userId}`;
  void trackOfferwallOpen(req.user.id, "clickwall");
  res.setHeader("Cache-Control", "no-store");
  res.json({ url });
});

// ── AdToWall per-user HTML cache ──────────────────────────────────────────────
// Caches the proxied wall HTML for each user so subsequent opens are instant.
// Pre-warmed when the user hovers (adtowall-url is fetched on hover).
const adtowallHtmlCache = new Map<string | number, { html: string; ts: number }>();
const adtowallInFlight  = new Map<string | number, Promise<string>>();
const ADTOWALL_TTL_MS   = 8 * 60 * 1000; // 8 minutes — reuse within a session

/** Fetch, Livewire-render and transform AdToWall's wall HTML. */
async function buildAdtowallHtml(wallId: string, userId: string, relayUrl: string): Promise<string> {
  const wallUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${encodeURIComponent(userId)}`)
    : `https://adtowall.com/${wallId}/${encodeURIComponent(userId)}`;

  // Step 1: Fetch the wall page via HTTP/1.1 to bypass Cloudflare IP detection
  const pageRes = await http11Get(wallUrl, { Referer: "https://google.com/" });
  if (pageRes.status !== 200) {
    throw new Error(`AdToWall upstream returned ${pageRes.status}`);
  }

  let html = pageRes.body;
  const cookies = parseCookieHeader(pageRes.rawCookies);

  // Step 2: Server-side render Livewire offers so the page is not blank
  let preRenderedHtml: string | null = null;
  try {
    const match = html.match(/wire:initial-data="([^"]*)"/);
    if (match) {
      const lwData = JSON.parse(match[1].replace(/&quot;/g, '"'));
      const lwPayload = JSON.stringify({
        fingerprint: lwData.fingerprint,
        serverMemo: lwData.serverMemo,
        updates: [],
      });
      const lwRes = await http11Post(
        "https://adtowall.com/livewire/message/offerwall",
        lwPayload,
        { Cookie: cookies, Referer: wallUrl, Origin: "https://adtowall.com" }
      );
      if (lwRes.status === 200) {
        const lwJson = JSON.parse(lwRes.body);
        if (lwJson?.effects?.html) preRenderedHtml = lwJson.effects.html;
      }
    }
  } catch (lwErr) {
    logger.warn({ lwErr }, "AdToWall Livewire pre-render failed, serving static page");
  }

  // Step 3: Inject pre-rendered offers HTML
  if (preRenderedHtml) {
    html = html.replace(
      /(<div[^>]+wire:id="[^"]*"[^>]*>)([\s\S]*?)(<\/div>(?=\s*<\/div>))/,
      (_m: string, open: string, _inner: string, close: string) =>
        open + preRenderedHtml + close
    );
  }

  // Step 4: <base> tag so relative URLs resolve to adtowall.com + open in new tab
  html = html.replace(/(<head[^>]*>)/i, '$1\n<base href="https://adtowall.com/" target="_blank">');

  // Step 5: Relay patch — redirects Livewire XHR through our relay endpoint
  const relayPatch = `
<script>
(function () {
  "use strict";
  var RELAY = ${JSON.stringify(relayUrl)};
  var _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (typeof url === "string" && url.indexOf("/livewire/") !== -1) {
      this.__livewireUrl = url;
      return _open.call(this, method, RELAY, true);
    }
    return _open.apply(this, arguments);
  };
  var _setHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (this.__livewireUrl && name.toLowerCase() === "x-csrf-token") return;
    return _setHeader.call(this, name, value);
  };
  var _dw = document.write.bind(document);
  document.write = function (markup) {
    if (markup && markup.indexOf("500") !== -1 && markup.indexOf("SERVER") !== -1) {
      console.warn("[WinWi] Suppressed Livewire error page");
      return;
    }
    return _dw(markup);
  };
  var _t0 = Date.now();
  try {
    var _reload = window.location.reload.bind(window.location);
    Object.defineProperty(window.location, "reload", {
      get: function () {
        return function () {
          if (Date.now() - _t0 < 15000) { console.warn("[WinWi] reload suppressed"); return; }
          _reload();
        };
      },
      configurable: true,
    });
  } catch (e) { /* protected */ }
})();
<\/script>`;

  // Step 6: Force all links to open in new tab (belt + suspenders with base target)
  const linkPatch = `
<script>
(function(){
  document.addEventListener("click", function(e) {
    var a = e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href");
    if (!href || href === "#" || href.startsWith("javascript:")) return;
    if (href.indexOf("/livewire/") !== -1) return;
    e.preventDefault();
    e.stopPropagation();
    window.open(a.href, "_blank", "noopener,noreferrer");
  }, true);
})();
<\/script>`;

  html = html.replace(/(<script[\s>])/i, relayPatch + "\n" + linkPatch + "\n$1");
  return html;
}

/**
 * Returns cached HTML or awaits the in-flight fetch, never starting a
 * duplicate request for the same user.
 */
function getAdtowallHtml(wallId: string, userId: string | number, relayUrl: string): Promise<string> {
  const key = String(userId);

  // Cache hit — return immediately
  const cached = adtowallHtmlCache.get(key);
  if (cached && Date.now() - cached.ts <= ADTOWALL_TTL_MS) {
    return Promise.resolve(cached.html);
  }

  // In-flight — await the existing request instead of starting a duplicate
  const inFlight = adtowallInFlight.get(key);
  if (inFlight) return inFlight;

  // Start a new fetch
  const promise = buildAdtowallHtml(wallId, key, relayUrl)
    .then(html => {
      adtowallHtmlCache.set(key, { html, ts: Date.now() });
      adtowallInFlight.delete(key);
      return html;
    })
    .catch(err => {
      adtowallInFlight.delete(key); // allow retry on next request
      throw err;
    });

  adtowallInFlight.set(key, promise);
  return promise;
}

router.get("/offerwall/adtowall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const wallId = cfg("ADTOWALL_WALL_ID");
  if (!wallId) {
    res.status(503).json({ error: "AdTowall not configured" });
    return;
  }

  const directUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${encodeURIComponent(String(req.user.id))}`)
    : `https://adtowall.com/${wallId}/${encodeURIComponent(String(req.user.id))}`;

  void trackOfferwallOpen(req.user.id, "adtowall");
  res.json({ url: directUrl });
});

// Proxy route — serves pre-rendered AdToWall HTML from cache (instant after
// hover pre-warm) or falls back to a fresh fetch on cache miss.
router.get("/offerwall/adtowall-proxy", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).send("<!DOCTYPE html><html><body><h2>Please log in to access the offerwall.</h2></body></html>");
    return;
  }

  const wallId = cfg("ADTOWALL_WALL_ID");
  if (!wallId) {
    res.status(503).send("<!DOCTYPE html><html><body><h2>AdToWall not configured.</h2></body></html>");
    return;
  }

  const proto    = req.headers["x-forwarded-proto"] ?? req.protocol ?? "https";
  const host     = req.headers["x-forwarded-host"] ?? req.headers.host ?? "winwi.site";
  const relayUrl = `${proto}://${host}/api/offerwall/adtowall-livewire`;

  try {
    const html = await getAdtowallHtml(wallId, req.user.id, relayUrl);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.send(html);
  } catch (err) {
    logger.error({ err }, "AdToWall proxy fetch failed");
    res.status(502).send("<!DOCTYPE html><html><body><h2>Could not load offerwall. Please try again in a moment.</h2></body></html>");
  }
});

// Relay route — browser's Livewire AJAX calls are routed here. We forward
// them to adtowall.com via HTTP/1.1 (no cookies needed — adtowall.com doesn't
// use session cookies for Livewire validation, only the HMAC checksum).
router.post("/offerwall/adtowall-livewire", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const wallId = cfg("ADTOWALL_WALL_ID");
  if (!wallId) {
    res.status(503).json({ error: "Not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const wallUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${userId}`)
    : `https://adtowall.com/${wallId}/${userId}`;

  try {
    const body = JSON.stringify(req.body);
    const lwRes = await http11Post(
      "https://adtowall.com/livewire/message/offerwall",
      body,
      {
        Referer: wallUrl,
        Origin: "https://adtowall.com",
      }
    );

    res.status(lwRes.status).setHeader("Content-Type", "application/json").send(lwRes.body);
  } catch (err) {
    logger.error({ err }, "AdToWall relay failed");
    res.status(502).json({ error: "Relay failed" });
  }
});

router.get("/offerwall/playtime-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = cfg("PLAYTIME_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Playtime Ads not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://web.playtimeads.com/index.php?app_id=${appId}&user_id=${userId}`;
  void trackOfferwallOpen(req.user.id, "playtime");
  res.json({ url });
});

router.get("/offerwall/pixylabs-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = cfg("PIXYLABS_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Pixylabs not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://offerwall.pixylabs.co/266?uid=${userId}`;
  void trackOfferwallOpen(req.user.id, "pixylabs");
  res.json({ url });
});

router.get("/offerwall/flexwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://flexwall.net/iframe/index.php?app_id=414&user_id=${userId}`;
  void trackOfferwallOpen(req.user.id, "flexwall");
  res.json({ url });
});

// ── Bulk URL prefetch ────────────────────────────────────────────────────────
// Returns all configured offerwall URLs in ONE request.
// The frontend calls this at page-mount so every tile has its URL ready before
// the user taps — zero per-click latency. AdTowall HTML is also pre-warmed here.
router.get("/offerwall/urls", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const uid   = req.user.id;
  const userId = encodeURIComponent(uid);
  const offeryId = uid.replace(/-/g, ""); // Offery needs UUID without dashes

  const urls: Record<string, string | null> = {
    adtowall:    null,
    pixylabs:    null,
    offery:      null,
    playtime:    null,
    adswedmedia: null,
    zadfly:      null,
    flexwall:    null,
    taskwall:    null,
    upwall:      null,
    ovnix:       null,
    mmwall:      null,
    clickwall:   null,
  };

  const adtowallWallId = cfg("ADTOWALL_WALL_ID");
  if (adtowallWallId) {
    const directUrl = adtowallWallId.startsWith("http://") || adtowallWallId.startsWith("https://")
      ? adtowallWallId.replace(/\/[^/]*$/, `/${userId}`)
      : `https://adtowall.com/${adtowallWallId}/${userId}`;
    urls.adtowall = directUrl;
  }

  const pixylabsId = cfg("PIXYLABS_APP_ID");
  if (pixylabsId) urls.pixylabs = `https://offerwall.pixylabs.co/266?uid=${userId}`;

  const offeryId2 = cfg("OFFERY_APP_ID");
  if (offeryId2) urls.offery = `https://offery.io/offerwall/${offeryId2}/${offeryId}`;

  const playtimeId = cfg("PLAYTIME_APP_ID");
  if (playtimeId) urls.playtime = `https://web.playtimeads.com/index.php?app_id=${playtimeId}&user_id=${userId}`;

  const adswedKey = cfg("ADSWEDMEDIA_API_KEY");
  if (adswedKey) urls.adswedmedia = `https://adswedmedia.com/offer/${adswedKey}/${userId}`;

  const zadflyKey = cfg("ZADFLY_API_KEY");
  if (zadflyKey) urls.zadfly = `https://zadfly.com/offer/${zadflyKey}/${userId}`;

  urls.flexwall = `https://flexwall.net/iframe/index.php?app_id=414&user_id=${userId}`;

  // Taskwall uses server-side proxy with IP forwarding — works for all countries
  const taskwallId = cfg("TASKWALL_APP_ID");
  if (taskwallId) {
    const tProto = (req.headers["x-forwarded-proto"] ?? req.protocol ?? "https") as string;
    const tHost  = (req.headers["x-forwarded-host"] ?? req.headers.host ?? "winwi.site") as string;
    urls.taskwall = `${tProto}://${tHost}/api/offerwall/taskwall-proxy`;
  }

  const upwallId = cfg("UPWALL_APP_ID");
  if (upwallId) urls.upwall = `https://offerwall.upwall.io/?app_id=${upwallId}&userid=${userId}`;

  const ovnixId = cfg("OVNIX_APP_ID");
  if (ovnixId) urls.ovnix = `https://offerwall.ovnix.io/?pk=${ovnixId}&sub1=${userId}`;

  const mmwallId = cfg("MMWALL_APP_ID");
  if (mmwallId) urls.mmwall = `${mmwallId.includes("?") ? mmwallId + "&" : mmwallId + "?"}user_id=${userId}`;

  const clickwallId = cfg("CLICKWALL_APP_ID");
  if (clickwallId) urls.clickwall = `https://clickwall.net/app/iframe/${clickwallId}/${userId}`;

  res.setHeader("Cache-Control", "no-store");
  res.json(urls);
});

// ── Offery URL ───────────────────────────────────────────────────────────────
router.get("/offerwall/offery-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = cfg("OFFERY_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Offery not configured" });
    return;
  }

  // Offery USER_ID is varchar(32) — strip UUID dashes (UUID without dashes = exactly 32 chars)
  const userId = req.user.id.replace(/-/g, "");

  // Never cache — URL contains the API key which may change
  res.setHeader("Cache-Control", "no-store");

  // Offery URL format: https://offery.io/offerwall/{apiKey}/{userId}
  const url = `https://offery.io/offerwall/${appId}/${userId}`;
  void trackOfferwallOpen(req.user.id, "offery");
  res.json({ url });
});

// ── Pixylabs / Skylup – native feed offers ───────────────────────────────────
router.get("/offerwall/pixylabs-offers", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const apiKey = cfg("PIXYLABS_APP_ID");
  if (!apiKey) {
    res.status(503).json({ error: "Pixylabs not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);

  try {
    const feedUrl = `https://feed.skylup.swaarm-clients.com/feed/v1.2/ads?api_key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(feedUrl, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      logger.warn({ status: response.status }, "Skylup feed returned non-200");
      res.status(502).json({ error: "Failed to fetch offers from Pixylabs" });
      return;
    }

    const raw = await response.json() as unknown;

    // Skylup feed returns { ads: [...], publisher: {...} }
    const items: Array<Record<string, unknown>> = Array.isArray(raw)
      ? raw
      : ((raw as Record<string, unknown>)?.ads as Array<Record<string, unknown>>)
        ?? ((raw as Record<string, unknown>)?.data as Array<Record<string, unknown>>)
        ?? [];

    const offers = items.slice(0, 50).map((o) => {
      const clickUrl = String(o.click_url ?? o.url ?? o.offer_url ?? "");
      // Append sub1=userId for postback attribution
      const trackingUrl = clickUrl.includes("?")
        ? `${clickUrl}&sub1=${userId}`
        : `${clickUrl}?sub1=${userId}`;
      return {
        id: String(o.id ?? o.offer_id ?? Math.random()),
        name: String(o.name ?? o.title ?? o.offer_name ?? "Unknown Offer"),
        description: String(o.description ?? o.requirements ?? ""),
        payout: Number(o.payout ?? o.revenue ?? o.price ?? 0),
        category: String(o.category ?? o.vertical ?? ""),
        imageUrl: String(o.image_url ?? o.logo ?? o.icon ?? ""),
        clickUrl: trackingUrl,
        country: String(o.country ?? o.geo ?? ""),
        conversionType: String(o.conversion_type ?? o.type ?? "CPA"),
      };
    });

    res.json({ offers });
  } catch (err) {
    logger.error({ err }, "Pixylabs feed fetch error");
    res.status(500).json({ error: "Failed to load Pixylabs offers" });
  }
});

router.get("/postback/flexwall", async (req: Request, res: Response) => {
  const raw = req.query as Record<string, string>;
  const user_id = p(raw, "user_id");
  const payout = p(raw, "payout");
  const offer_name = p(raw, "offer_name");
  const TXID = p(raw, "TXID");
  const amount = p(raw, "amount");
  const user_ip = p(raw, "user_ip");

  if (!user_id || !TXID || !payout) {
    res.status(400).json({ success: false, message: "Missing required parameters" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["flexwall"] === "number" ? rates["flexwall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, `fw_${TXID}_p${rawPayout.toFixed(6)}`));

      if (existing) {
        return { duplicate: true };
      }

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) {
        return { notFound: true };
      }
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId: `fw_${TXID}_p${rawPayout.toFixed(6)}`,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "flexwall", offer_name, amount, user_ip, TXID },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a FlexWall offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }

    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, TXID, offer_name }, "FlexWall conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, TXID }, "FlexWall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

router.get("/postback/playtime", async (req: Request, res: Response) => {
  const appId = cfg("PLAYTIME_APP_ID");
  const secretKey = process.env.PLAYTIME_SECRET_KEY;

  const raw = req.query as Record<string, string>;

  logger.info({ query: req.query }, "Playtime postback raw input");

  // Playtime prefixes "TEST_" to IDs during callback testing — strip it
  const user_id = (p(raw, "user_id") ?? "").replace(/^TEST_/i, "");
  const offer_id = (p(raw, "offer_id") ?? "").replace(/^TEST_/i, "");
  const offer_name = p(raw, "offer_name");
  const payout = p(raw, "payout");
  const amount = p(raw, "amount");           // Pre-calculated virtual currency amount
  const signature = p(raw, "signature");
  const eventType = p(raw, "event");         // install, signup, complete_level_2, etc.
  const currency_name = p(raw, "currency_name");
  const callback_type = p(raw, "callback_type"); // 1=API, 2=Direct, 3=iFrame
  const clickIp = p(raw, "clickIp");
  const clickDatetime = p(raw, "clickDatetime");
  const conversionDatetime = p(raw, "conversionDatetime");
  const timeZone = p(raw, "timeZone");
  const gaid = p(raw, "gaid");
  const sub1 = p(raw, "sub1"); const sub2 = p(raw, "sub2"); const sub3 = p(raw, "sub3");

  if (!user_id || !offer_id) {
    res.status(400).json({ success: false, message: "Missing required parameters: user_id, offer_id" });
    return;
  }

  // Signature verification: SHA1(userId + offerId + event + appKey + secretKey)
  // Per Playtime docs sample code
  if (appId && secretKey) {
    if (!signature) {
      logger.warn({ user_id, offer_id }, "Playtime postback missing signature — rejecting");
      res.status(403).json({ success: false, message: "Missing signature" });
      return;
    }
    const { createHash } = await import("crypto");
    const payload = `${user_id}${offer_id}${eventType ?? ""}${appId}${secretKey}`;
    const expected = createHash("sha1").update(payload).digest("hex");
    if (signature !== expected) {
      logger.warn({ user_id, offer_id, signature, expected }, "Playtime postback signature invalid — rejecting");
      res.status(403).json({ success: false, message: "Invalid signature" });
      return;
    }
    logger.info({ user_id, offer_id }, "Playtime postback signature verified");
  }

  // payout is USD amount; amount is pre-calculated virtual currency — use payout
  const rawPayout = parseFloat(payout ?? "0");
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["playtime"] === "number" ? rates["playtime"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  // Use event+offer+user as click ID so multiple events from same offer are tracked separately
  const clickId = `pt_${user_id}_${offer_id}_${eventType ?? "complete"}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: {
          source: "playtime",
          offer_id, offer_name, payout, amount, event: eventType,
          currency_name, callback_type, clickIp, clickDatetime,
          conversionDatetime, timeZone, gaid, sub1, sub2, sub3,
        },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a Playtime offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, offer_id, event: eventType }, "Playtime conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)} from a Playtime offer`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, offer_id }, "Playtime postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});


const adtowallHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;

  // Log every incoming postback for debugging
  const clientIp = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim()
    ?? req.socket.remoteAddress ?? "";
  logger.info({ method: req.method, query: req.query, body: req.body, clientIp }, "AdTowall postback raw input");

  const user_id = p(raw, "user_id") ?? p(raw, "sub1") ?? p(raw, "sub3") ?? p(raw, "subid");
  const payout_usd = p(raw, "payout_usd") ?? p(raw, "payout") ?? p(raw, "revenue") ?? p(raw, "payout_amount") ?? p(raw, "amount");
  const transaction_id = p(raw, "transaction_id") ?? p(raw, "txid") ?? p(raw, "click_id") ?? p(raw, "conversion_id");
  const conversion_id = p(raw, "conversion_id");
  const offer_id = p(raw, "offer_id");
  const offer_name = p(raw, "offer_name") ?? p(raw, "event_name") ?? p(raw, "event");
  const geo = p(raw, "geo") ?? p(raw, "country");
  const timestamp = p(raw, "timestamp");

  if (!user_id || !payout_usd) {
    logger.warn({ raw }, "AdTowall postback: missing required parameters");
    res.status(400).json({ success: false, message: "Missing required parameters: user_id, payout" });
    return;
  }

  if (!transaction_id) {
    logger.warn({ raw }, "AdTowall postback missing transaction_id — rejecting");
    res.status(400).json({ success: false, message: "Missing transaction ID" });
    return;
  }

  const rawPayout = parseFloat(payout_usd);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["adtowall"] === "number" ? rates["adtowall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));
  const rawPayoutKey = rawPayout.toFixed(6);
  const clickId = `atw_${transaction_id}_p${rawPayoutKey}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "adtowall", transaction_id, conversion_id, offer_id, offer_name, geo, timestamp },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "an AdTowall offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      logger.warn({ user_id, transaction_id }, "AdTowall postback rejected — user is banned");
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, transaction_id, offer_name, geo }, "AdTowall conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, transaction_id }, "AdTowall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};

// Both /adtowall and /adtogame (legacy alias) share the same handler
router.get("/postback/adtowall", adtowallHandler);
router.get("/postback/adtogame", adtowallHandler);

const zadflyHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;
  logger.info({ method: req.method, raw }, "Zadfly postback raw input");

  // Zadfly uses UPPERCASE params: USER_ID, PAYOUT, REWARD, TXID, STATUS, OFFER_NAME, OFFER_ID, USER_IP, COUNTRY, DEVICE
  const user_id = p(raw, "USER_ID") ?? p(raw, "sub_id") ?? p(raw, "subid") ?? p(raw, "user_id") ?? p(raw, "uid");
  const payout   = p(raw, "PAYOUT") ?? p(raw, "REWARD") ?? p(raw, "payout") ?? p(raw, "reward_usd") ?? p(raw, "amount") ?? p(raw, "reward");
  const txid     = p(raw, "TXID") ?? p(raw, "txid") ?? p(raw, "trans_id") ?? p(raw, "transaction_id") ?? p(raw, "id");
  const offer_name = p(raw, "OFFER_NAME") ?? p(raw, "offer_name") ?? p(raw, "name") ?? p(raw, "app_name");
  const offer_id   = p(raw, "OFFER_ID") ?? p(raw, "offer_id") ?? p(raw, "app_id");
  const status     = p(raw, "STATUS") ?? p(raw, "status") ?? p(raw, "type");
  const user_ip    = p(raw, "USER_IP") ?? p(raw, "user_ip") ?? p(raw, "ip") ?? p(raw, "userip");
  const country    = p(raw, "COUNTRY") ?? p(raw, "country") ?? p(raw, "geo") ?? p(raw, "country_code");
  const device     = p(raw, "DEVICE") ?? p(raw, "device");
  const signature  = p(raw, "SIGNATURE") ?? p(raw, "signature");

  if (!user_id || !payout) {
    logger.warn({ raw }, "Zadfly postback missing user_id or payout");
    res.status(400).json({ success: false, message: "Missing required parameters: sub_id, payout" });
    return;
  }

  // Build a dedup key — prefer txid, fall back to user+offer+payout combination
  const dedupKey = txid
    ? `zf_${txid}`
    : `zf_${user_id}_${offer_id ?? "x"}_${parseFloat(payout).toFixed(6)}`;

  // STATUS: "1" or "credit" = credit, "2" or "chargeback" = debit — only process credits
  if (status && status !== "1" && status !== "credit" && status !== "complete" && status !== "completed") {
    logger.info({ user_id, dedupKey, status }, "Zadfly postback skipped — non-credit status");
    res.json({ success: true, message: "Ignored non-credit event" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["zadfly"] === "number" ? rates["zadfly"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, dedupKey));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId: dedupKey,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "zadfly", offer_name, offer_id, txid, user_ip, country, device },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a Zadfly offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      logger.info({ dedupKey }, "Zadfly postback duplicate — ignoring");
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      logger.warn({ user_id }, "Zadfly postback: user not found");
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, txid, offer_name, country }, "Zadfly conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, txid }, "Zadfly postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};

router.get("/postback/zadfly", zadflyHandler);
router.post("/postback/zadfly", zadflyHandler);

// ── Clickwall postback ────────────────────────────────────────────────────────
// Typical params: user_id / sub / uid, payout / amount, txid / transaction_id
const clickwallHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;
  logger.info({ method: req.method, raw }, "Clickwall postback raw input");

  const user_id    = p(raw, "user_id") ?? p(raw, "sub") ?? p(raw, "uid") ?? p(raw, "USER_ID");
  const payout     = p(raw, "payout") ?? p(raw, "amount") ?? p(raw, "PAYOUT") ?? p(raw, "reward");
  const txid       = p(raw, "txid") ?? p(raw, "transaction_id") ?? p(raw, "TXID") ?? p(raw, "trans_id");
  const offer_name = p(raw, "offer_name") ?? p(raw, "OFFER_NAME") ?? p(raw, "name");
  const offer_id   = p(raw, "offer_id") ?? p(raw, "OFFER_ID");
  const status     = p(raw, "status") ?? p(raw, "STATUS");
  const user_ip    = p(raw, "user_ip") ?? p(raw, "USER_IP") ?? p(raw, "ip");

  if (!user_id || !payout) {
    logger.warn({ raw }, "Clickwall postback missing user_id or payout");
    res.status(400).json({ success: false, message: "Missing required params" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout" });
    return;
  }

  // Load payout rate
  const [rateRow] = await db.select().from(platformSettingsTable).where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["clickwall"] === "number" ? rates["clickwall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const dedupKey = txid ? `cw_${txid}` : `cw_${user_id}_${offer_id ?? "x"}_${rawPayout.toFixed(6)}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, dedupKey));
      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));
      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId: dedupKey,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "clickwall", offer_name, offer_id, txid, status, user_ip },
      }).onConflictDoNothing();

      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
        totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
      }).where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a Clickwall offer"}"`,
        type: "success",
      });

      return { success: true };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, txid, offer_name }, "Clickwall conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, txid }, "Clickwall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};

router.get("/postback/clickwall", clickwallHandler);
router.post("/postback/clickwall", clickwallHandler);

// ── Pixylabs (Skylup/Swaarm) postback ───────────────────────────────────────
// Swaarm passes: sub1=user_id, payout=amount, click_id=transaction, offer_id, offer_name
router.get("/postback/pixylabs", async (req: Request, res: Response) => {
  const raw = req.query as Record<string, string>;

  const user_id = p(raw, "user_id") ?? p(raw, "sub1");
  const payout = p(raw, "payout_usd") ?? p(raw, "payout") ?? p(raw, "amount");
  const transaction_id = p(raw, "click_id") ?? p(raw, "transaction_id") ?? p(raw, "txid");
  const offer_id = p(raw, "offer_id");
  const offer_name = p(raw, "offer_name");

  if (!user_id || !transaction_id || !payout) {
    res.status(400).json({ success: false, message: "Missing required parameters: user_id, payout_usd, click_id" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["pixylabs"] === "number" ? rates["pixylabs"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `pxy_${transaction_id}_p${rawPayout.toFixed(6)}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "pixylabs", transaction_id, offer_id, offer_name },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a Pixylabs offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, transaction_id, offer_name }, "Pixylabs conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, transaction_id }, "Pixylabs postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

// ── Offery postback ──────────────────────────────────────────────────────────
// Offery sends POST with: subId, transId, payout, status (1=valid, 2=chargeback),
// offer_id, offer_name, offer_type, reward, country, userIp, debug, signature
const offeryHandler = async (req: Request, res: Response) => {
  // Merge query params and body (handle both GET and POST calls)
  const raw = { ...req.query, ...req.body } as Record<string, string>;

  logger.info({ method: req.method, query: req.query, body: req.body }, "Offery postback raw input");

  // Offery sends back the subId we passed (UUID without dashes = 32 chars) — restore dashes for DB lookup
  // Accept multiple casing variants in case Offery's postback macro differs
  const rawSubId = p(raw, "subId") ?? p(raw, "sub_id") ?? p(raw, "subid") ?? p(raw, "user_id") ?? p(raw, "userid") ?? "";
  const user_id = rawSubId.length === 32 && !rawSubId.includes("-")
    ? `${rawSubId.slice(0,8)}-${rawSubId.slice(8,12)}-${rawSubId.slice(12,16)}-${rawSubId.slice(16,20)}-${rawSubId.slice(20)}`
    : rawSubId;
  const transaction_id = p(raw, "transId") ?? p(raw, "trans_id") ?? p(raw, "transaction_id") ?? p(raw, "txid");
  // payout = USD amount from Offery; fall back to reward if payout is absent
  const payout = p(raw, "payout") ?? p(raw, "amount") ?? p(raw, "revenue");
  const reward = p(raw, "reward");
  const reward_name = p(raw, "reward_name");
  const reward_value = p(raw, "reward_value");
  const offer_id = p(raw, "offer_id");
  const offer_name = p(raw, "offer_name");
  const offer_type = p(raw, "offer_type");
  const status = p(raw, "status");
  const debug = p(raw, "debug");
  const country = p(raw, "country");
  const userIp = p(raw, "userIp") ?? p(raw, "user_ip") ?? p(raw, "ip");
  const signature = p(raw, "signature");

  // debug=1 means test call — acknowledge immediately without crediting
  if (debug === "1") {
    logger.info({ user_id, transaction_id, payout }, "Offery postback: test/debug call acknowledged");
    res.json({ success: true, message: "Test acknowledged" });
    return;
  }

  // Per Offery docs: status=1 = credit, status=2 = chargeback. Only process status=1.
  if (status === "2") {
    logger.info({ user_id, transaction_id }, "Offery postback: chargeback, skipping credit");
    res.json({ success: true, message: "Chargeback noted" });
    return;
  }
  // If status is sent and is not "1", skip (unknown status)
  if (status && status !== "1") {
    logger.warn({ user_id, transaction_id, status }, "Offery postback: unknown status, skipping");
    res.json({ success: true, message: "Skipped" });
    return;
  }

  if (!user_id || !payout) {
    logger.warn({ raw, user_id, payout }, "Offery postback: missing required parameters");
    res.status(400).json({ success: false, message: "Missing required parameters: subId, payout" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["offery"] === "number" ? rates["offery"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  if (!transaction_id) {
    logger.warn({ raw }, "Offery postback missing transaction_id — rejecting");
    res.status(400).json({ success: false, message: "Missing transaction ID" });
    return;
  }

  const clickId = `ofy_${transaction_id}_p${rawPayout.toFixed(6)}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "offery", transaction_id, offer_id, offer_name, offer_type, reward, reward_name, reward_value, country, userIp, signature },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "an Offery offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, transaction_id, offer_name, country }, "Offery conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, transaction_id }, "Offery postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};

router.get("/postback/offery", offeryHandler);
router.post("/postback/offery", offeryHandler);

// ── Adswedmedia URL ───────────────────────────────────────────────────────────
// URL format: https://adswedmedia.com/offer/{publicKey}/{userId}
router.get("/offerwall/adswedmedia-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const publicKey = cfg("ADSWEDMEDIA_API_KEY");
  if (!publicKey) {
    res.status(503).json({ error: "Adswedmedia not configured" });
    return;
  }
  const userId = encodeURIComponent((req.user as { id: string }).id);
  const url = `https://adswedmedia.com/offer/${publicKey}/${userId}`;
  void trackOfferwallOpen(req.user.id, "adswedmedia");
  res.json({ url });
});

// ── Adswedmedia postback ──────────────────────────────────────────────────────
// Adswedmedia sends HTTP GET with: subId, transId, payout, status (1=credit, 2=chargeback),
// reward, round_reward, offer_id, offer_name, country, userIp, uuid, signature
// Must respond with plain text "OK" (success) or "DUP" (duplicate)
const adswedmediaHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;
  logger.info({ method: req.method, query: req.query, body: req.body }, "Adswedmedia postback raw input");

  const user_id = p(raw, "subId") ?? p(raw, "sub_id") ?? p(raw, "user_id");
  const payout = p(raw, "payout") ?? p(raw, "amount");
  const transaction_id = p(raw, "transId") ?? p(raw, "trans_id") ?? p(raw, "transaction_id") ?? p(raw, "uuid");
  const offer_name = p(raw, "offer_name");
  const offer_id = p(raw, "offer_id");
  const status = p(raw, "status");
  const country = p(raw, "country");
  const userIp = p(raw, "userIp") ?? p(raw, "user_ip");

  // status=2 means chargeback — acknowledge without crediting
  if (status === "2") {
    logger.info({ user_id, transaction_id }, "Adswedmedia postback: chargeback");
    res.type("text").send("OK");
    return;
  }

  if (!user_id || !payout) {
    logger.warn({ raw }, "Adswedmedia postback: missing required parameters");
    res.status(400).type("text").send("ERROR: missing subId or payout");
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).type("text").send("ERROR: invalid payout");
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["adswedmedia"] === "number" ? rates["adswedmedia"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));
  if (!transaction_id) {
    logger.warn({ raw }, "Adswedmedia postback missing transaction_id — rejecting");
    res.status(400).type("text").send("ERROR: missing transaction ID");
    return;
  }

  const clickId = `asw_${transaction_id}_p${rawPayout.toFixed(6)}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));
      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));
      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "adswedmedia", transaction_id, offer_id, offer_name, country, userIp },
      }).onConflictDoNothing();

      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
        totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
      }).where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "an Adswedmedia offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      logger.info({ clickId }, "Adswedmedia duplicate conversion");
      res.type("text").send("DUP");
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).type("text").send("ERROR: user not found");
      return;
    }
    if ("banned" in result && result.banned) {
      res.type("text").send("OK");
      return;
    }

    logger.info({ user_id, payoutAmount, transaction_id, offer_name }, "Adswedmedia conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.type("text").send("OK");
  } catch (err) {
    logger.error({ err, user_id, transaction_id }, "Adswedmedia postback error");
    res.status(500).type("text").send("ERROR: internal error");
  }
};

router.get("/postback/adswedmedia", adswedmediaHandler);
router.post("/postback/adswedmedia", adswedmediaHandler);

// ── UpWall URL ───────────────────────────────────────────────────────────────
router.get("/offerwall/upwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = cfg("UPWALL_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "UpWall not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://offerwall.upwall.io/?app_id=${appId}&userid=${userId}`;
  void trackOfferwallOpen(req.user.id, "upwall");
  res.json({ url });
});

// ── UpWall postback ──────────────────────────────────────────────────────────
const upwallHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;
  logger.info({ method: req.method, query: req.query, body: req.body }, "UpWall postback raw input");

  const user_id = p(raw, "user_id") ?? p(raw, "userid");
  const payout  = p(raw, "payout") ?? p(raw, "amount");
  const offer_name = p(raw, "offer_name") ?? p(raw, "offername") ?? "UpWall Offer";
  const offer_id = p(raw, "offer_id") ?? p(raw, "offerid") ?? "";
  const user_amount = p(raw, "user_amount") ?? p(raw, "points") ?? payout ?? "0";
  const ip_address = p(raw, "ip") ?? p(raw, "ip_address") ?? "";
  const txid = p(raw, "txid") ?? p(raw, "transaction_id") ?? p(raw, "sig") ?? "";

  if (!user_id || !payout) {
    logger.warn({ raw }, "UpWall postback missing required fields");
    res.status(400).json({ success: false, message: "Missing user_id or payout" });
    return;
  }

  if (!txid) {
    logger.warn({ raw }, "UpWall postback missing txid — rejecting to prevent duplicate credits");
    res.status(400).json({ success: false, message: "Missing transaction ID" });
    return;
  }

  try {
    const payoutAmount = parseFloat(payout);
    if (isNaN(payoutAmount) || payoutAmount <= 0) {
      res.status(400).json({ success: false, message: "Invalid payout" });
      return;
    }

    const clickId = `uw_${txid}_p${payoutAmount.toFixed(6)}`;

    const result = await db.transaction(async (tx) => {
      const [dup] = await tx
        .select()
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId))
        .limit(1);
      if (dup) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id))
        .limit(1);
      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "upwall", offer_id, offer_name, user_amount, ip_address, txid },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      logger.info({ clickId }, "UpWall postback duplicate — ignoring");
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      logger.warn({ user_id }, "UpWall postback: user not found");
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payout: payoutAmount, offer_name, txid, clickId }, "UpWall postback credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "OK" });
  } catch (err) {
    logger.error({ err, user_id, txid }, "UpWall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};
router.get("/postback/upwall", upwallHandler);
router.post("/postback/upwall", upwallHandler);

// ── Ovnix URL ─────────────────────────────────────────────────────────────────
router.get("/offerwall/ovnix-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = cfg("OVNIX_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Ovnix not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const url = `https://offerwall.ovnix.io/?pk=${appId}&sub1=${userId}`;
  void trackOfferwallOpen(req.user.id, "ovnix");
  res.json({ url });
});

// ── Ovnix postback ────────────────────────────────────────────────────────────
// Params: user_id={sub1}&payout={payout}&offer_name={offername}&txid={txid}
//         &status={status}&user_ip={userip}&country={countrycode}
// status: 1=valid, 2=invalid (chargeback)
const ovnixHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;
  // Log ALL raw params so we can debug multi-task offer postbacks
  logger.info({ method: req.method, raw }, "Ovnix postback raw input");

  const user_id    = p(raw, "user_id") ?? p(raw, "sub1");
  const payout     = p(raw, "payout") ?? p(raw, "rewardValue") ?? p(raw, "amount");
  const offer_name = p(raw, "offer_name") ?? p(raw, "offername") ?? "Ovnix Offer";
  const txid       = p(raw, "txid");
  const status     = p(raw, "status") ?? "1";
  const user_ip    = p(raw, "user_ip") ?? p(raw, "userip");
  const country    = p(raw, "country") ?? p(raw, "countrycode");
  // Multi-task offer step identifier — Ovnix may send any of these for individual task steps
  const stepId     = p(raw, "step") ?? p(raw, "stage") ?? p(raw, "task") ?? p(raw, "taskid")
                  ?? p(raw, "task_id") ?? p(raw, "rewardid") ?? p(raw, "reward_id")
                  ?? p(raw, "goalid") ?? p(raw, "goal_id") ?? p(raw, "eventid") ?? p(raw, "event_id");

  if (!user_id || !txid || !payout) {
    logger.warn({ raw }, "Ovnix postback missing required fields");
    res.status(400).json({ success: false, message: "Missing user_id, txid or payout" });
    return;
  }

  // status=2 means chargeback — reverse conversion
  if (status === "2") {
    logger.info({ user_id, txid }, "Ovnix postback chargeback — ignoring");
    res.json({ success: true, message: "Chargeback noted" });
    return;
  }

  const rawPoints = parseFloat(payout);
  if (isNaN(rawPoints) || rawPoints <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  // Ovnix sends `payout` in their internal points system, NOT in USD.
  // Standard Ovnix conversion: 1000 points = $1 USD.
  const OVNIX_POINTS_PER_USD = 1000;
  const rawPayout = rawPoints / OVNIX_POINTS_PER_USD;

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["ovnix"] === "number" ? rates["ovnix"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  // Include step identifier when present so each task of a multi-task offer gets its own unique clickId
  const clickId = `ovnix_${txid}_p${rawPoints.toFixed(6)}${stepId ? `_s${stepId}` : ""}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [dup] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId))
        .limit(1);
      if (dup) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id))
        .limit(1);
      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "ovnix", offer_name, txid, user_ip, country },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      logger.info({ clickId }, "Ovnix postback duplicate — ignoring");
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      logger.warn({ user_id }, "Ovnix postback: user not found");
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, offer_name, txid }, "Ovnix postback credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "OK" });
  } catch (err) {
    logger.error({ err, user_id, txid }, "Ovnix postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};
router.get("/postback/ovnix", ovnixHandler);
router.post("/postback/ovnix", ovnixHandler);

// ── Taskwall URL ──────────────────────────────────────────────────────────────
router.get("/offerwall/taskwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const appId = cfg("TASKWALL_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Taskwall not configured" });
    return;
  }

  // Return the proxy URL — the proxy forwards the user's real IP to Taskwall
  // so every country is correctly detected worldwide
  const proto = req.headers["x-forwarded-proto"] ?? req.protocol ?? "https";
  const host  = req.headers["x-forwarded-host"] ?? req.headers.host ?? "winwi.site";
  const proxyUrl = `${proto}://${host}/api/offerwall/taskwall-proxy`;
  void trackOfferwallOpen(req.user.id, "taskwall");
  res.json({ url: proxyUrl });
});

// Fetch Taskwall page fresh per user, forwarding their real IP so Taskwall
// detects the correct country for every user worldwide.
async function getTaskwallPage(appId: string, userId: string, userIp: string): Promise<string> {
  const wallUrl = `https://wall.taskwall.io/?app_id=${appId}&userid=${userId}`;
  const pageRes = await http11Get(wallUrl, {
    Referer: "https://wall.taskwall.io/",
    "X-Forwarded-For": userIp,
    "X-Real-IP": userIp,
    "CF-Connecting-IP": userIp,
    "True-Client-IP": userIp,
  });
  if (pageRes.status !== 200) throw new Error(`Taskwall upstream returned ${pageRes.status}`);
  let html = pageRes.body;
  const TW_ORIGIN = "https://wall.taskwall.io";
  html = html.replace(/(href|src|action)="(?!https?:\/\/|\/\/|#|javascript:|data:)([^"]+)"/gi,
    (_m: string, attr: string, path: string) => `${attr}="${TW_ORIGIN}/${path}"`);
  return html;
}

router.get("/offerwall/taskwall-proxy", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).send("<!DOCTYPE html><html><body><h2>Please log in to access the offerwall.</h2></body></html>");
    return;
  }

  const appId = cfg("TASKWALL_APP_ID");
  if (!appId) {
    res.status(503).send("<!DOCTYPE html><html><body><h2>Taskwall not configured.</h2></body></html>");
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const proto = req.headers["x-forwarded-proto"] ?? req.protocol ?? "https";
  const host  = req.headers["x-forwarded-host"] ?? req.headers.host ?? "winwi.site";
  const relayBase = `${proto}://${host}/api/offerwall/taskwall-relay`;

  // Extract the real user IP to forward to Taskwall for correct geo-detection
  const userIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket?.remoteAddress || "").replace(/^::ffff:/, "");

  try {
    let html = await getTaskwallPage(appId, userId, userIp);

    const relayPatch = `
<script>
(function(){
  var RELAY = ${JSON.stringify(relayBase)};
  function rewrite(url) {
    if (typeof url !== "string") return url;
    if (url.startsWith("/") && !url.startsWith("//")) return RELAY + "?_path=" + encodeURIComponent(url);
    if (url.indexOf("wall.taskwall.io") !== -1) {
      try { var u = new URL(url); return RELAY + "?_path=" + encodeURIComponent(u.pathname + u.search); } catch(e) {}
    }
    return url;
  }
  window.__twRewrite = rewrite;
  var _fetch = window.fetch;
  window.fetch = function(url, opts) { return _fetch.call(this, rewrite(url), opts); };
  var _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    return _open.apply(this, [method, rewrite(url)].concat(Array.prototype.slice.call(arguments, 2)));
  };
  function patchJQuery() {
    if (!window.jQuery) return;
    jQuery.ajaxPrefilter(function(options) {
      if (options.url) options.url = rewrite(options.url);
    });
  }
  if (window.jQuery) patchJQuery();
  else {
    var _def = Object.defineProperty;
    var _jqVal;
    try {
      _def(window, "jQuery", {
        configurable: true,
        get: function(){ return _jqVal; },
        set: function(v){ _jqVal = v; if(v) setTimeout(patchJQuery, 0); }
      });
    } catch(e) { document.addEventListener("DOMContentLoaded", patchJQuery); }
  }
  document.addEventListener("click", function(e) {
    var a = e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href");
    if (!href || href === "#" || href.startsWith("javascript:")) return;
    e.preventDefault();
    e.stopPropagation();
    window.open(a.href, "_blank", "noopener,noreferrer");
  }, true);
})();
<\/script>`;

    html = html.replace(/(<head[^>]*>)/i, '$1\n' + relayPatch);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.send(html);
  } catch (err) {
    logger.error({ err }, "Taskwall proxy fetch failed");
    res.status(502).send("<!DOCTYPE html><html><body><h2>Could not load offerwall. Please try again.</h2></body></html>");
  }
});

router.all("/offerwall/taskwall-relay", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const pathParam = req.query._path;
  if (!pathParam || typeof pathParam !== "string") {
    res.status(400).json({ error: "Missing _path parameter" });
    return;
  }

  const targetUrl = `https://wall.taskwall.io${pathParam}`;
  const relayIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
  const ipHeaders = { "X-Forwarded-For": relayIp, "X-Real-IP": relayIp, "CF-Connecting-IP": relayIp, "True-Client-IP": relayIp };

  try {
    let result: FetchResult;
    if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
      const body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      result = await http11Post(targetUrl, body, {
        Referer: "https://wall.taskwall.io/",
        Origin: "https://wall.taskwall.io",
        ...ipHeaders,
      });
    } else {
      result = await http11Get(targetUrl, {
        Referer: "https://wall.taskwall.io/",
        ...ipHeaders,
      });
    }

    const ct = result.headers["content-type"];
    if (ct) res.setHeader("Content-Type", Array.isArray(ct) ? ct[0] : ct);
    res.status(result.status).send(result.body);
  } catch (err) {
    logger.error({ err, path: pathParam }, "Taskwall relay failed");
    res.status(502).json({ error: "Relay failed" });
  }
});

// ── Taskwall AJAX catch-all (relative URLs from iframe) ──────────────────────
// TaskWall's JS makes AJAX calls to relative paths like "ajax2.php" which resolve
// to /api/offerwall/ajax2.php. Catch these and relay to wall.taskwall.io.
router.all("/offerwall/ajax.php", async (req: Request, res: Response) => { relayTaskwallAjax(req, res, "/ajax.php"); });
router.all("/offerwall/ajax2.php", async (req: Request, res: Response) => { relayTaskwallAjax(req, res, "/ajax2.php"); });
router.all("/offerwall/ajax3.php", async (req: Request, res: Response) => { relayTaskwallAjax(req, res, "/ajax3.php"); });

async function relayTaskwallAjax(req: Request, res: Response, path: string) {
  const qs = req.url.includes("?") ? req.url.substring(req.url.indexOf("?")) : "";
  const targetUrl = `https://wall.taskwall.io${path}${qs}`;
  const ajaxIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
  const ipHeaders = { "X-Forwarded-For": ajaxIp, "X-Real-IP": ajaxIp, "CF-Connecting-IP": ajaxIp, "True-Client-IP": ajaxIp };

  try {
    let result: FetchResult;
    if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
      const contentType = req.headers["content-type"] || "application/x-www-form-urlencoded";
      let body: string;
      if (typeof req.body === "string") {
        body = req.body;
      } else if (contentType.includes("json")) {
        body = JSON.stringify(req.body);
      } else {
        body = new URLSearchParams(req.body as Record<string, string>).toString();
      }
      result = await http11Post(targetUrl, body, {
        "Content-Type": contentType,
        Referer: "https://wall.taskwall.io/",
        Origin: "https://wall.taskwall.io",
        ...ipHeaders,
      });
    } else {
      result = await http11Get(targetUrl, {
        Referer: "https://wall.taskwall.io/",
        ...ipHeaders,
      });
    }

    const ct = result.headers["content-type"];
    if (ct) res.setHeader("Content-Type", Array.isArray(ct) ? ct[0] : ct);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.status(result.status).send(result.body);
  } catch (err) {
    logger.error({ err, path }, "Taskwall AJAX relay failed");
    res.status(502).json({ error: "Relay failed" });
  }
}

// ── Taskwall postback ─────────────────────────────────────────────────────────
// Taskwall sends GET with: userid, payout, offer_name, offer_id, user_amount,
// ip_address, currency_name, date, password, app_name
const taskwallHandler = async (req: Request, res: Response) => {
  const raw = { ...req.query, ...req.body } as Record<string, string>;
  logger.info({ method: req.method, query: req.query, body: req.body }, "Taskwall postback raw input");

  const user_id = p(raw, "userid") ?? p(raw, "user_id");
  const payout = p(raw, "payout");
  const offer_name = p(raw, "offer_name");
  const offer_id = p(raw, "offer_id");
  const user_amount = p(raw, "user_amount");
  const ip_address = p(raw, "ip_address");
  const currency_name = p(raw, "currency_name");
  const date = p(raw, "date");

  if (!user_id || !payout) {
    logger.warn({ raw }, "Taskwall postback: missing required parameters");
    res.status(400).json({ success: false, message: "Missing required parameters: userid, payout" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates["taskwall"] === "number" ? rates["taskwall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  if (!date && !offer_id) {
    logger.warn({ raw }, "Taskwall postback missing both date and offer_id — rejecting");
    res.status(400).json({ success: false, message: "Missing transaction identifier" });
    return;
  }

  const clickId = `tw_${offer_id ?? user_id}_${date ?? offer_id}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));
      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));
      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "taskwall", offer_id, offer_name, user_amount, ip_address, currency_name, date },
      }).onConflictDoNothing();

      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
        totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
      }).where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "a Taskwall offer"}"`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      logger.info({ clickId }, "Taskwall duplicate conversion");
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, offer_id, offer_name }, "Taskwall conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)}${offer_name ? ` from "${offer_name}"` : ""}`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, offer_id }, "Taskwall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
};

router.get("/postback/taskwall", taskwallHandler);
router.post("/postback/taskwall", taskwallHandler);

// ── Dynamic / custom networks ────────────────────────────────────────────────

router.get("/offerwall/networks", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const networks = await db
    .select({
      id: offerwallNetworksTable.id,
      key: offerwallNetworksTable.key,
      name: offerwallNetworksTable.name,
      logoData: offerwallNetworksTable.logoData,
      accentColor: offerwallNetworksTable.accentColor,
      isActive: offerwallNetworksTable.isActive,
      type: offerwallNetworksTable.type,
      config: offerwallNetworksTable.config,
    })
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.isActive, true))
    .orderBy(offerwallNetworksTable.sortOrder, offerwallNetworksTable.createdAt);

  // Strip secrets from config before sending to frontend
  const safeNetworks = networks.map(n => {
    const cfg = (n.config ?? {}) as Record<string, unknown>;
    const { apiSecret: _s, postbackToken: _t, ...safeConfig } = cfg;
    return { ...n, config: safeConfig };
  });
  res.json(safeNetworks);
});

router.get("/offerwall/custom/:key/url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const { key } = req.params;
  const [network] = await db
    .select()
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.key, key));

  if (!network || !network.isActive) {
    res.status(404).json({ error: "Network not found" });
    return;
  }

  const cfg = (network.config ?? {}) as Record<string, unknown>;
  const userId = encodeURIComponent(req.user.id);
  const apiKeyVal = network.apiKey ?? String(cfg.apiKey ?? "");

  // For url/iframe types: build URL from template
  const template = String(network.iframeUrlTemplate || cfg.iframeUrl || cfg.baseUrl || "");
  const url = template
    .replace(/\{userId\}/gi, userId)
    .replace(/\{user_id\}/gi, userId)
    .replace(/\{apiKey\}/gi, apiKeyVal)
    .replace(/\{app_id\}/gi, apiKeyVal);

  void trackOfferwallOpen(req.user.id, network.key);
  res.json({ url, type: network.type ?? "iframe" });
});

// ── Custom network API-type offer feed ────────────────────────────────────────
router.get("/offerwall/custom-offers/:key", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const { key } = req.params;
  const [network] = await db
    .select()
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.key, key));

  if (!network || !network.isActive || network.type !== "api") {
    res.status(404).json({ error: "Network not found or not API type" });
    return;
  }

  const cfg = (network.config ?? {}) as Record<string, string>;
  const endpoint = cfg.apiEndpoint;
  if (!endpoint) {
    res.status(400).json({ error: "No API endpoint configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const apiKeyVal = network.apiKey ?? cfg.apiKey ?? "";

  try {
    const method = (cfg.apiMethod ?? "GET").toUpperCase();
    const fetchUrl = endpoint
      .replace(/\{userId\}/gi, userId)
      .replace(/\{user_id\}/gi, userId)
      .replace(/\{apiKey\}/gi, apiKeyVal);

    const headers: Record<string, string> = { "Accept": "application/json" };
    if (apiKeyVal) headers["Authorization"] = `Bearer ${apiKeyVal}`;
    if (cfg.apiSecret) headers["X-Secret"] = cfg.apiSecret;

    const response = await fetch(fetchUrl, {
      method,
      headers,
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) {
      res.status(502).json({ error: `Upstream returned ${response.status}` });
      return;
    }

    const raw = await response.json() as unknown;
    const items: Array<Record<string, unknown>> = Array.isArray(raw)
      ? raw
      : ((raw as Record<string, unknown>)?.offers as Array<Record<string, unknown>>)
        ?? ((raw as Record<string, unknown>)?.data as Array<Record<string, unknown>>)
        ?? ((raw as Record<string, unknown>)?.ads as Array<Record<string, unknown>>)
        ?? [];

    const userIdParamName = cfg.userIdParam ?? "sub1";
    const offers = items.slice(0, 60).map(o => {
      const clickUrl = String(o.click_url ?? o.url ?? o.offer_url ?? o.link ?? "");
      const trackingUrl = clickUrl
        ? (clickUrl.includes("?") ? `${clickUrl}&${userIdParamName}=${userId}` : `${clickUrl}?${userIdParamName}=${userId}`)
        : "";
      return {
        id: String(o.id ?? o.offer_id ?? Math.random()),
        name: String(o.name ?? o.title ?? o.offer_name ?? "Unknown Offer"),
        description: String(o.description ?? o.requirements ?? ""),
        payout: Number(o.payout ?? o.revenue ?? o.price ?? o.amount ?? 0),
        category: String(o.category ?? o.vertical ?? ""),
        imageUrl: String(o.image_url ?? o.logo ?? o.icon ?? o.thumbnail ?? ""),
        clickUrl: trackingUrl,
        country: String(o.country ?? o.geo ?? ""),
        conversionType: String(o.conversion_type ?? o.type ?? "CPA"),
      };
    });

    res.json({ offers });
  } catch (err) {
    logger.error({ err, key }, "Custom API network fetch error");
    res.status(500).json({ error: "Failed to fetch offers" });
  }
});

router.get("/postback/custom/:key", async (req: Request, res: Response) => {
  const { key } = req.params;
  const raw = req.query as Record<string, string>;

  const [network] = await db
    .select()
    .from(offerwallNetworksTable)
    .where(eq(offerwallNetworksTable.key, key));

  if (!network) {
    res.status(404).json({ success: false, message: "Network not found" });
    return;
  }

  const cfg = (network.config ?? {}) as Record<string, string>;

  // ── Token validation (if configured) ─────────────────────────────────────
  const postbackToken = cfg.postbackToken;
  if (postbackToken) {
    const providedToken = p(raw, "token") ?? p(raw, "secret");
    if (providedToken !== postbackToken) {
      logger.warn({ key, providedToken: providedToken?.slice(0, 8) }, "Custom postback invalid token");
      res.status(403).json({ success: false, message: "Invalid token" });
      return;
    }
  }

  // ── Smart param mapping: read param names from config or fall back to defaults
  const userIdParam  = cfg.userIdParam  || "user_id";
  const payoutParam  = cfg.payoutParam  || "payout";
  const txidParam    = cfg.txIdParam    || "txid";

  const user_id = p(raw, userIdParam) ?? p(raw, "user_id") ?? p(raw, "uid");
  const payout  = p(raw, payoutParam) ?? p(raw, "amount") ?? p(raw, "reward");
  const txid    = p(raw, txidParam)   ?? p(raw, "transaction_id") ?? p(raw, "TXID");

  if (!user_id || !txid || !payout) {
    res.status(400).json({ success: false, message: `Missing required parameters: ${userIdParam}, ${payoutParam}, ${txidParam}` });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate = typeof rates[key] === "number" ? rates[key] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `custom_${key}_${txid}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));

      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));

      if (!profile) return { notFound: true };
      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: key, txid, payout, user_id, network: network.name },
      }).onConflictDoNothing();

      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
        totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
      }).where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from a ${network.name} offer`,
        type: "success",
      });

      return { success: true, payoutAmount };
    });

    if ("duplicate" in result && result.duplicate) {
      res.json({ success: false, message: "Duplicate conversion" });
      return;
    }
    if ("notFound" in result && result.notFound) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ("banned" in result && result.banned) {
      logger.warn({ user_id, key }, "Postback rejected — user is banned");
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, txid, key }, "Custom network conversion credited");
    sendPushToUser(user_id, { title: "Offer Completed!", body: `You earned $${payoutAmount.toFixed(2)} from a completed offer`, tag: "conversion", url: "/notifications" }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, txid, key }, "Custom network postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});


// ── MM Wall postback ─────────────────────────────────────────────────────────
// Postback URL to give MM Wall:
// https://YOUR_DOMAIN/api/postback/mmwall?user_id={user_id}&payout={payout}&transaction_id={transaction_id}&user_ip={user_ip}&offerid={offerid}&offername={offername}
router.get("/postback/mmwall", async (req: Request, res: Response) => {
  const raw = req.query as Record<string, string>;

  const user_id  = p(raw, "user_id") ?? p(raw, "subid");
  const payout   = p(raw, "payout") ?? p(raw, "amount");
  const txid     = p(raw, "transaction_id") ?? p(raw, "txid");
  const offer_id = p(raw, "offerid") ?? p(raw, "offer_id");
  const offer_name = p(raw, "offername") ?? p(raw, "offer_name");
  const user_ip  = p(raw, "user_ip") ?? p(raw, "ip");

  logger.info({ query: req.query }, "MMWall postback received");

  if (!user_id || !payout) {
    res.status(400).json({ success: false, message: "Missing required parameters: user_id, payout" });
    return;
  }

  if (!txid) {
    logger.warn({ raw }, "MMWall postback missing transaction_id — rejecting");
    res.status(400).json({ success: false, message: "Missing transaction ID" });
    return;
  }

  const rawPayout = parseFloat(payout);
  if (isNaN(rawPayout) || rawPayout <= 0) {
    res.status(400).json({ success: false, message: "Invalid payout amount" });
    return;
  }

  const [rateRow] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates = (rateRow?.value ?? {}) as Record<string, number>;
  const rate  = typeof rates["mmwall"] === "number" ? rates["mmwall"] : 100;
  const payoutAmount = parseFloat((rawPayout * rate / 100).toFixed(4));

  const clickId = `mm_${txid}_p${rawPayout.toFixed(6)}`;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversionsTable.id })
        .from(conversionsTable)
        .where(eq(conversionsTable.clickId, clickId));
      if (existing) return { duplicate: true };

      const [profile] = await tx
        .select({ userId: userProfilesTable.userId, status: userProfilesTable.status })
        .from(userProfilesTable)
        .where(eq(userProfilesTable.userId, user_id));
      if (!profile) return { notFound: true };

      if (profile.status === "banned") return { banned: true };

      await tx.insert(conversionsTable).values({
        clickId,
        userId: user_id,
        offerId: null,
        amount: String(payoutAmount),
        status: "completed",
        postbackData: { source: "mmwall", offer_name, offer_id, txid, user_ip },
      }).onConflictDoNothing();

      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${payoutAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutAmount}`,
        })
        .where(eq(userProfilesTable.userId, user_id));

      await tx.insert(notificationsTable).values({
        userId: user_id,
        title: "Offer Completed!",
        message: `You earned $${payoutAmount.toFixed(2)} from "${offer_name ?? "an MM Wall offer"}"`,
        type: "success",
        isRead: false,
      });

      return { success: true };
    });

    if ((result as { duplicate?: boolean }).duplicate) {
      logger.warn({ user_id, txid }, "MMWall postback duplicate — skipped");
      res.json({ success: true, message: "Already processed" });
      return;
    }
    if ((result as { notFound?: boolean }).notFound) {
      logger.warn({ user_id }, "MMWall postback — user not found");
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    if ((result as { banned?: boolean }).banned) {
      logger.warn({ user_id }, "MMWall postback rejected — user is banned");
      res.json({ success: true, message: "Processed" });
      return;
    }

    logger.info({ user_id, payoutAmount, txid }, "MMWall conversion credited");
    sendPushToUser(user_id, {
      title: "Offer Completed!",
      body: `You earned $${payoutAmount.toFixed(2)} from a completed offer`,
      tag: "conversion",
      url: "/notifications",
    }).catch(() => {});
    res.json({ success: true, message: "Conversion credited" });
  } catch (err) {
    logger.error({ err, user_id, txid }, "MMWall postback error");
    res.status(500).json({ success: false, message: "Internal error" });
  }
});

export default router;
