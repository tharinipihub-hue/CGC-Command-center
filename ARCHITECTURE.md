# SNS Square — Digital Client Nurturing Platform (v2 Architecture)

## 1. System Overview

SNS Square is a full-stack client nurturing platform with a decoupled **Next.js 14** frontend and **Express + TypeScript** backend backed by **MongoDB Atlas**.

```
┌──────────────────────────┐        HTTPS / REST        ┌──────────────────────────────────┐
│  Frontend (Next.js 14)   │ ─────────────────────────► │  Backend (Express + TypeScript)  │
│  Port 3000               │   NEXT_PUBLIC_API_URL      │  Port 4000 (/api/v1)             │
│  React 18 + Tailwind CSS │                            │  Helmet, CORS, Rate Limit, Zod   │
└──────────────────────────┘                            └───────┬──────────┬──────────┬────┘
                                                                │          │          │
                                      ┌─────────────────────────┘          │          └──────────────────────┐
                                      ▼                                    ▼                                 ▼
                           ┌──────────────────┐                 ┌──────────────────┐              ┌──────────────────┐
                           │  MongoDB Atlas   │                 │  SNS Workbench   │              │    Brevo API     │
                           │  (Mongoose 8)    │                 │  AI Generation   │              │  Email + Webhook │
                           └──────────────────┘                 └──────────────────┘              └──────────────────┘
```

---

## 2. Frontend Architecture (`frontend/`)

- **Framework**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS.
- **API Client**: [src/lib/api.ts](frontend/src/lib/api.ts) reads `NEXT_PUBLIC_API_URL` (build-time variable, defaults to `http://localhost:4000/api/v1` in local dev) and attaches JWT Bearer tokens.
- **Core Views (`src/components/`)**:
  - `SignInPage.tsx` — Administrator-managed login.
  - `SidebarNav.tsx` — Role-aware navigation (`super_admin`, `admin`, `user`).
  - `CommandCentreDashboard.tsx` — Campaign metrics and Brevo engagement overview.
  - `NurturingDashboard.tsx` — **Newsletter Studio** & **Festival Wishes Studio** (Single & Multiple/Batch recipient selector up to 500, AI generation, live preview, drafts, scheduling, dispatch).
  - `FestivalCalendar.tsx` — Festival Studio calendar, category colors, status borders, and custom occasion creation.
  - `SettingsAdministration.tsx` — User management, profile, password change, and security settings.

---

## 3. Backend Architecture (`backend/`)

- **Entry Point**: [src/index.ts](backend/src/index.ts)
  - Configures `app.set('trust proxy', 1)`, `helmet()`, `cors({ origin: env.frontendUrl, credentials: true })`, `express-rate-limit` (200 req / 15 min), and `express.json({ limit: '2mb' })`.
  - Mounts `/api/v1` ([src/routes/v1.ts](backend/src/routes/v1.ts)) and centralized `errorHandler`.
  - Connects to MongoDB, starts `queueWorker` and `festivalWorker`, and handles `SIGTERM`/`SIGINT` graceful shutdown.
- **Environment & Security**:
  - [src/config/env.ts](backend/src/config/env.ts) — Fail-fast validation when `NODE_ENV=production` (requires `MONGODB_URI`, separate `JWT_SECRET` and `UNSUBSCRIBE_HMAC_SECRET`, `BREVO_API_KEY`, and `https://` URLs for `PUBLIC_BACKEND_URL` and `FRONTEND_URL`).
  - [src/layers/security/rbac.ts](backend/src/layers/security/rbac.ts) — JWT (`12h` expiry) + `tokenVersion` revocation + `isActive` check + role/permission guards (`super_admin`, `admin`, `user`).
  - [src/layers/security/schemas.ts](backend/src/layers/security/schemas.ts) & `middleware.ts` — Zod request validation.

---

## 4. Data Models (`backend/src/models/`)

- `User` — Accounts, `scrypt` password hashes, roles (`super_admin`, `admin`, `user`), `isActive`, `tokenVersion`.
- `Contact` — Client contacts, `optIn`, `suppressed`, company, role, country/location.
- `Festival` — Curated, custom, and `date-holidays`-synced festivals (`DRAFT` / `VERIFIED` / `ARCHIVED`).
- `CampaignJob` — Per-recipient dispatch jobs (`QUEUED`, `SCHEDULED`, `PROCESSING`, `ACCEPTED`, `DELIVERED`, `OPENED`, `CLICKED`, `BOUNCED`, `BLOCKED_SUPPRESSED`, `UNKNOWN`, `FAILED`, `CANCELLED`).
- `Suppression` — Global email suppression / unsubscribe list.

---

## 5. Background Workers & Integrations

- **Queue Worker** ([src/workers/queueWorker.ts](backend/src/workers/queueWorker.ts)):
  - Runs every minute via `node-cron` in the persistent backend process.
  - Atomically claims due jobs (`findOneAndUpdate` from `QUEUED`/`SCHEDULED` → `PROCESSING`), re-checks `Suppression` and `Contact.optIn`, dispatches via Brevo, and marks uncertain/timeout responses as `UNKNOWN` to prevent duplicate sends.
- **Festival Worker** ([src/workers/festivalWorker.ts](backend/src/workers/festivalWorker.ts)):
  - Runs scheduled festival automation checks.
- **Integrations (`backend/src/services/`)**:
  - `workbenchService.ts` — Calls SNS Agent Workbench webhook (45s timeout) for Newsletter and Festival Wishes copy.
  - `brevoService.ts` — Sends transactional emails via Brevo API with HMAC-SHA256 `List-Unsubscribe` links.
  - `festivalService.ts` — Queries festivals, resolves eligible contacts, and syncs country-wise holidays via `date-holidays`.
