# Offerwall Reference (for re-integration)

These are the 12 offerwall networks that were removed from the WinWi platform on 2026-04-22.
**AdToWall** is the only network kept active. Use this doc when re-adding networks.

The visual `PartnerTile` component (with 3D tilt, ripples, glow, and logo node) lives in
`artifacts/cpa-platform/src/pages/Offers.tsx` — that animation system was preserved.
To re-add a network: append a new partner object to the `buildPartners()` array using
the metadata below.

## Logos

All logos are stored in `attached_assets/offerwall_reference/logos/`. When re-adding a
network, copy the logo back to `artifacts/cpa-platform/public/`.

## Network Metadata

### Pixylabs
- **id**: `pixylabs`
- **tagline**: Creative offers, real rewards
- **accentColor**: `#f97316`
- **glowColor**: `rgba(249,115,22,0.30)`
- **bgPattern**: `linear-gradient(145deg, #1a0a00 0%, #2d1300 50%, #1a0a00 100%)`
- **badge**: Hot
- **logo background**: white
- **api endpoint**: `/api/offerwall/pixylabs-url`
- **env**: `PIXYLABS_APP_ID`
- **upstream URL**: `https://offerwall.pixylabs.co/266?uid={user_id}`
- **special**: also has native feed endpoint `/api/offerwall/pixylabs-offers` (uses `Skylup` style feed)

### Offery
- **id**: `offery`
- **tagline**: Surveys, installs & high-reward tasks
- **accentColor**: `#00f0c8`
- **glowColor**: `rgba(0,240,200,0.30)`
- **bgPattern**: `linear-gradient(145deg, #001a16 0%, #002b22 50%, #001a16 100%)`
- **badge**: New
- **logo background**: black
- **api endpoint**: `/api/offerwall/offery-url`
- **env**: `OFFERY_APP_ID`
- **upstream URL**: `https://offery.io/offerwall/{appId}/{user_id_no_dashes}`  (UUID without dashes — varchar(32))

### Playtime Ads
- **id**: `playtime`
- **tagline**: Play games & earn real rewards
- **accentColor**: `#9333ea`
- **glowColor**: `rgba(147,51,234,0.35)`
- **bgPattern**: `linear-gradient(145deg, #3b1f6e 0%, #5b2d9e 50%, #3b1f6e 100%)`
- **badge**: New
- **logo background**: `#4a2080` (uses `playtimeLogo` import from `@assets/logo_white_1774247093763.png`)
- **api endpoint**: `/api/offerwall/playtime-url`
- **env**: `PLAYTIME_APP_ID`
- **upstream URL**: `https://web.playtimeads.com/index.php?app_id={appId}&user_id={user_id}`

### Ovnix
- **id**: `ovnix`
- **tagline**: Powerful CPA offers worldwide
- **accentColor**: `#00c4b8`
- **glowColor**: `rgba(0,196,184,0.32)`
- **bgPattern**: `linear-gradient(145deg, #000d0c 0%, #001a18 50%, #000d0c 100%)`
- **badge**: New
- **logo background**: `#001715`
- **api endpoint**: `/api/offerwall/ovnix-url`
- **env**: `OVNIX_APP_ID`
- **upstream URL**: `https://offerwall.ovnix.io/?pk={pk}&sub1={user_id}`

### Zadfly
- **id**: `zadfly`
- **tagline**: Play. Earn. Fly.
- **accentColor**: `#f59e0b`
- **glowColor**: `rgba(245,158,11,0.35)`
- **bgPattern**: `linear-gradient(145deg, #0d0a00 0%, #1c1400 50%, #0d0a00 100%)`
- **badge**: New
- **logo background**: radial gradient `#1a1200 → #0a0800` (uses `zadflyLogo` from `@assets/OfferwallFrameLogo1_1774306306631.png`)
- **api endpoint**: `/api/offerwall/zadfly-url`
- **env**: `ZADFLY_API_KEY`
- **upstream URL**: `https://zadfly.com/offer/{apiKey}/{user_id}`

### Adswedmedia
- **id**: `adswedmedia`
- **tagline**: Premium offers & high-converting campaigns
- **accentColor**: `#00aaff`
- **glowColor**: `rgba(0,170,255,0.30)`
- **bgPattern**: `linear-gradient(145deg, #00060f 0%, #001829 50%, #00060f 100%)`
- **badge**: New
- **logo background**: `#001829`
- **api endpoint**: `/api/offerwall/adswedmedia-url`
- **env**: `ADSWEDMEDIA_API_KEY`
- **upstream URL**: `https://adswedmedia.com/offer/{apiKey}/{user_id}`

### Taskwall
- **id**: `taskwall`
- **tagline**: Complete tasks & earn big
- **accentColor**: `#3b82f6`
- **glowColor**: `rgba(59,130,246,0.32)`
- **bgPattern**: `linear-gradient(145deg, #02050f 0%, #071229 50%, #02050f 100%)`
- **badge**: New
- **logo background**: `#0a1628`
- **api endpoint**: `/api/offerwall/taskwall-url`
- **env**: `TASKWALL_APP_ID`
- **special**: requires server-side proxy with IP forwarding (geo-targeting). Used proxy URL `/api/offerwall/taskwall-proxy`

### UpWall
- **id**: `upwall`
- **tagline**: Global offers, instant earnings
- **accentColor**: `#00b4ff`
- **glowColor**: `rgba(0,180,255,0.30)`
- **bgPattern**: `linear-gradient(145deg, #00080f 0%, #001a2e 50%, #00080f 100%)`
- **badge**: New
- **logo background**: `#0a1a2a`
- **api endpoint**: `/api/offerwall/upwall-url`
- **env**: `UPWALL_APP_ID`
- **upstream URL**: `https://offerwall.upwall.io/?app_id={appId}&userid={user_id}`

### Clickwall
- **id**: `clickwall`
- **tagline**: Click, complete & earn big
- **accentColor**: `#ef4444`
- **glowColor**: `rgba(239,68,68,0.32)`
- **bgPattern**: `linear-gradient(145deg, #0f0404 0%, #1e0808 50%, #0f0404 100%)`
- **badge**: New
- **logo background**: `#111`
- **api endpoint**: `/api/offerwall/clickwall-url`
- **env**: `CLICKWALL_APP_ID`
- **upstream URL**: `https://clickwall.net/app/iframe/{appId}/{user_id}`

### FlexWall
- **id**: `flexwall`
- **tagline**: Flexible rewards, your way
- **accentColor**: `#ffcc00`
- **glowColor**: `rgba(255,204,0,0.30)`
- **bgPattern**: `linear-gradient(145deg, #111008 0%, #1e1800 50%, #111008 100%)`
- **badge**: Hot
- **logo background**: `#111`
- **api endpoint**: `/api/offerwall/flexwall-url`
- **env**: (none — public, app_id=414)
- **upstream URL**: `https://flexwall.net/iframe/index.php?app_id=414&user_id={user_id}`

### MMWall
- **id**: `mmwall`
- **env**: `MMWALL_APP_ID`
- **upstream URL**: `{MMWALL_APP_ID}?user_id={user_id}` (full URL stored in env)

### AdToGame
- **env**: `ADTOGAME_PUB_ID`
- **logo**: `adtogame-logo.png`
- (Was integrated as a separate iframe wall via `AdTogameWall.tsx` component.)

## Animation/UX patterns preserved

The reusable `PartnerTile` component in `Offers.tsx` provides:
- 3D mouse-tilt with perspective transform
- Click ripple effect
- Hover glow + box-shadow
- URL pre-fetch on hover (avoids click-time fetch latency)
- Loading state + error toast
- Bulk URL pre-fetch at mount (single request gets all wall URLs)
- Configurable: `embedUrl` (static), `apiEndpoint` (dynamic URL), `feedEndpoint` (native offer list), `customHtml` (sandboxed srcdoc), `openInNewTab`

The `OfferwallModal` provides:
- Pre-loaded iframe (loads in background even before user clicks tile)
- Fullscreen toggle
- Backdrop blur + spring animation
- Mobile + desktop responsive sizing

The `PixylabsFeedModal` provides a native offer list with images, payouts, and click-out.

## Backend HTTP/1.1 Bypass

For networks that block server-to-server requests (Cloudflare-protected), the original
implementation included an HTTP/1.1 fetcher (`http11Get`, `http11Post`) with browser-like
headers. This is preserved in the AdToWall implementation in `offerwall.ts` and can be
reused for new networks.
