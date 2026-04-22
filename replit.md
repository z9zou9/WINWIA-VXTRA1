# WinWi Platform

## Overview

WinWi is a full-stack CPA (offerwall) earn-money platform where users complete offers, earn coins, and cash out via PayPal, Crypto, or Gift Cards.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + Tailwind CSS + shadcn/ui
- **Auth**: Replit Auth (OpenID Connect)
- **AI**: Gemini + Groq (via `@workspace/integrations-gemini-ai` + OpenAI-compatible Groq API)

## Artifacts

- **`artifacts/cpa-platform`** — Main WinWi frontend (React/Vite), preview path `/`
- **`artifacts/api-server`** — Express API server, preview path `/api`

## Key Features

- **Offerwall integration**: FlexWall, Playtime, AdToWall, Zadfly, Offery, PixyLabs, AdSwedMedia, TaskWall, UpWall, Ovnix, ClickWall, AdToGame
- **User dashboard**: Balance, earnings, activity, withdrawals
- **Clans system**: Team competition and leaderboard
- **Admin panel**: User management, offer management, fraud detection, analytics, conversions, traffic, logs, push notifications, coupons, network rates, live offers, point discounts
- **WinWi AI**: AI-powered assistant using Gemini + Groq
- **Fraud detection**: Real-time AI scoring + hourly batch analysis
- **Withdrawals**: PayPal, Bitcoin, CWallet, Visa
- **Push notifications**: Web push via service worker

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/cpa-platform run dev` — run frontend locally

## Lib Packages

- `@workspace/api-client-react` — React Query hooks generated from OpenAPI
- `@workspace/api-zod` — Zod schemas generated from OpenAPI
- `@workspace/api-spec` — OpenAPI spec (source of truth)
- `@workspace/db` — Drizzle ORM database schema and client
- `@workspace/integrations-gemini-ai` — Gemini AI integration (lazy-initialized)
- `@workspace/integrations-openai-ai-server` — OpenAI server-side integration
- `@workspace/integrations-openai-ai-react` — OpenAI React hooks
- `@workspace/integrations-openrouter-ai` — OpenRouter AI integration
- `@workspace/replit-auth-web` — Replit Auth React hook

## Environment Variables Required

- `DATABASE_URL` / `PGHOST` / `PGUSER` / `PGPASSWORD` / `PGDATABASE` / `PGPORT` — PostgreSQL (already provisioned)
- `SESSION_SECRET` — Session signing secret (already set)
- `AI_INTEGRATIONS_GEMINI_BASE_URL` + `AI_INTEGRATIONS_GEMINI_API_KEY` — Gemini AI (optional, AI features gracefully degrade without it)
- `GROQ_API_KEY` — Groq API for WinWi AI chat (optional)
- `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` — Web push notifications (optional)
