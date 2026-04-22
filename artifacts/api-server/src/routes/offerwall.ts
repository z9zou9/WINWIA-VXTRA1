import { Router, type IRouter, type Request, type Response } from "express";
import { randomBytes } from "crypto";
import * as https from "https";
import * as zlib from "zlib";
import { db, offerwallSessionsTable, conversionsTable, userProfilesTable, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { cfg } from "../lib/config.js";

async function trackOfferwallOpen(userId: string, network: string): Promise<void> {
  try {
    const sessionId = randomBytes(16).toString("hex");
    await db.insert(offerwallSessionsTable).values({ sessionId, userId, network, status: "opened" });
  } catch (err) {
    logger.warn({ err, userId, network }, "Failed to track offerwall open (non-critical)");
  }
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

router.get("/offerwall/status", async (_req: Request, res: Response) => {
  res.json({
    adtowall: !!cfg("ADTOWALL_WALL_ID"),
    _settings: {},
  });
});

// ── AdToWall per-user HTML cache ──────────────────────────────────────────────
const adtowallHtmlCache = new Map<string | number, { html: string; ts: number }>();
const adtowallInFlight  = new Map<string | number, Promise<string>>();
const ADTOWALL_TTL_MS   = 8 * 60 * 1000;

async function buildAdtowallHtml(wallId: string, userId: string, relayUrl: string): Promise<string> {
  const wallUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${encodeURIComponent(userId)}`)
    : `https://adtowall.com/${wallId}/${encodeURIComponent(userId)}`;

  const pageRes = await http11Get(wallUrl, { Referer: "https://google.com/" });
  if (pageRes.status !== 200) {
    throw new Error(`AdToWall upstream returned ${pageRes.status}`);
  }

  let html = pageRes.body;
  const cookies = parseCookieHeader(pageRes.rawCookies);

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

  if (preRenderedHtml) {
    html = html.replace(
      /(<div[^>]+wire:id="[^"]*"[^>]*>)([\s\S]*?)(<\/div>(?=\s*<\/div>))/,
      (_m: string, open: string, _inner: string, close: string) =>
        open + preRenderedHtml + close
    );
  }

  html = html.replace(/(<head[^>]*>)/i, '$1\n<base href="https://adtowall.com/" target="_blank">');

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

function getAdtowallHtml(wallId: string, userId: string | number, relayUrl: string): Promise<string> {
  const key = String(userId);
  const cached = adtowallHtmlCache.get(key);
  if (cached && Date.now() - cached.ts <= ADTOWALL_TTL_MS) {
    return Promise.resolve(cached.html);
  }
  const inFlight = adtowallInFlight.get(key);
  if (inFlight) return inFlight;

  const promise = buildAdtowallHtml(wallId, key, relayUrl)
    .then(html => {
      adtowallHtmlCache.set(key, { html, ts: Date.now() });
      adtowallInFlight.delete(key);
      return html;
    })
    .catch(err => {
      adtowallInFlight.delete(key);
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

// ── Bulk URL prefetch ────────────────────────────────────────────────────────
router.get("/offerwall/urls", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const urls: Record<string, string | null> = { adtowall: null };

  const adtowallWallId = cfg("ADTOWALL_WALL_ID");
  if (adtowallWallId) {
    urls.adtowall = adtowallWallId.startsWith("http://") || adtowallWallId.startsWith("https://")
      ? adtowallWallId.replace(/\/[^/]*$/, `/${userId}`)
      : `https://adtowall.com/${adtowallWallId}/${userId}`;
  }

  res.setHeader("Cache-Control", "no-store");
  res.json(urls);
});

// ── AdToWall Postback ────────────────────────────────────────────────────────
// AdToWall sends a server-to-server GET to:
//   /api/postback/adtowall?user_id=...&payout_usd=...&transaction_id=...
//     &conversion_id=...&offer_id=...&offer_name=...&geo=...&timestamp=...
// We dedupe by transaction_id (stored as clickId "adtowall:<tx>") and credit
// the user's balance.
router.get("/postback/adtowall", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const userId        = q.user_id;
  const payoutUsdRaw  = q.payout_usd;
  const transactionId = q.transaction_id;
  const offerName     = q.offer_name ?? "AdToWall offer";
  const providedSecret = q.secret ?? req.get("X-AdToWall-Secret") ?? "";

  // Auth: require ADTOWALL_API_KEY as `?secret=` (or X-AdToWall-Secret header).
  // Configure this in your AdToWall publisher dashboard postback URL.
  const expectedSecret = cfg("ADTOWALL_API_KEY");
  if (!expectedSecret) {
    logger.error("AdToWall postback received but ADTOWALL_API_KEY is not configured");
    res.status(500).type("text/plain").send("NOT_CONFIGURED");
    return;
  }
  if (providedSecret !== expectedSecret) {
    logger.warn({ ip: req.ip, userId, transactionId }, "AdToWall postback rejected: invalid secret");
    res.status(403).type("text/plain").send("FORBIDDEN");
    return;
  }

  if (!userId || !transactionId || !payoutUsdRaw) {
    logger.warn({ q }, "AdToWall postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || transactionId.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const payoutUsd = Number(payoutUsdRaw);
  if (!isFinite(payoutUsd) || payoutUsd < 0) {
    logger.warn({ payoutUsdRaw }, "AdToWall postback invalid payout");
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }

  const clickId = `adtowall:${transactionId}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, transactionId }, "AdToWall postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const credited = await db.transaction(async (tx) => {
      // Atomic dedup: ON CONFLICT DO NOTHING returns no rows when duplicate.
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(payoutUsd),
        status: "completed",
        postbackData: { ...q, source: "adtowall", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return false; // duplicate — already credited

      if (payoutUsd > 0) {
        // Ensure profile row exists with zero values so the UPDATE always
        // applies exactly one increment (avoids double-credit on first conv).
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${payoutUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${payoutUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return true;
    });

    logger.info({ userId, transactionId, payoutUsd, offerName, credited },
      credited ? "AdToWall conversion credited" : "AdToWall postback duplicate (already credited)");
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, transactionId }, "AdToWall postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

export default router;
