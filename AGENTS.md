# AGENTS.md — Panocraft engineering guide

This file is the entry point for anyone (human or AI) working on Panocraft. Read it first, then `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` and `docs/DECISIONS.md`.

## Mission

**Panocraft — Create. Connect. Explore. Publish.**

Panocraft is a browser-based platform for 360° content, evolving from the original Luxee360 Studio local-first virtual-tour editor into a full platform. The product target is parity with (and then better than) the publicly observable architecture, features and workflows of [Pano.cool](https://pano.cool/), with our own original code, UX and branding.

User's latest direction (2026-12-25):

- Use **CraftAnything** (research project at `/home/bablu/projects/Panocraft-research/`) to study Pano.cool's public architecture/technologies and workflows, and replicate the capability with our own implementation — **"my own tool better than pano.cool"**.
- Emphasise **modern features**, **mobile-friendly editing**, and **simple publishing to Google Maps just like Pano.cool** (their flagship **Street View Publisher** workflow, <https://pano.cool/tools/street-view-publisher>).
- Work **one task at a time**: finish, verify, commit and push to `main`, then remind the user before starting the next task. Focus on progress.

## Hard rules

1. **Original implementation only (clean room).** Never copy Pano.cool code, assets, logos, illustrations, screenshots or marketing copy. Study public pages for workflows and capability, then build our own UX, visuals and code.
2. **Two-agent separation.** The primary coding agent owns all repo implementation. CraftAnything is a research analyst only: it may inspect public pages and report findings, but must not modify the Panocraft repo or bypass authentication. Research artifacts stay outside the repo in `../Panocraft-research/`.
3. **Local-first by default.** Panorama files stay in the browser (IndexedDB) until the user explicitly signs in and uploads to the Panocraft cloud or publishes to Google. No client secrets or access tokens are persisted; OAuth access tokens live in memory only.
4. **Data continuity.** Existing users' data must keep working:
   - IndexedDB database name stays `luxe360-studio` (legacy identifier). Do not rename it.
   - Project backups keep the `luxe360-project` format id and v1 shape when importing; new exports use `panocraft-project` with the same shape.
   - Legacy `luxe360-theme` / Google client keys are migrated on read.
5. **Static-host friendly frontend.** Production frontend is deployed to GitHub Pages under `/Panocraft/`. Routing uses **hash routes** (`#/`, `#/studio`, `#/publisher`, `#/explore`, `#/tours`) so no server rewrite rules are required. `vite.config.ts` keeps `base: '/Panocraft/'`. The cloud API is reached through `PANOCRAFT_API_URL` (Vite dev proxy) or a deployment-time API base URL.
6. **No live Google publishing in automated tests.** The Google publish flow requires the user's own OAuth client; tests must stop before any real network call to Google.
7. **Keep docs true.** When you ship a feature, update `docs/ROADMAP.md`, the relevant guide and `docs/DECISIONS.md`.
8. **Verify before claiming done:** run the relevant typecheck, build and tests (see Commands). Do not mark roadmap items ✅ until they exist and were exercised.

## Current state (as of 2026-12-25, after backend push)

- **Backend — SHIPPED** in `server/` (Panocraft API v0.2.0). Express 5 + TypeScript (tsx) + built-in `node:sqlite` + Multer + Zod + image-size + Pannellum. Includes:
  - Accounts + sessions (scrypt passwords, hashed session tokens, `pc_session` HttpOnly cookie, CSRF origin guard, CORS allowlist, rate limits).
  - Asset uploads with magic-byte + dimension + 2:1 ratio validation, SHA-256 dedupe, owner/admin/public access rules.
  - Cloud tours: CRUD, sanitisation, publish/unpublish, slugs, duplicate, password protection, view stats, Explore queries.
  - Hosted Pannellum viewer pages `/t/:slug` and `/embed/:slug` (hotspot pills, scene navigation, password gate, fullscreen), verified in headless Chrome.
  - Publisher project sync API with optimistic concurrency (`clientId`, `revision`, `baseRevision`).
  - Admin API (overview, tour search, featured toggle, moderation delete).
  - Pure-TypeScript demo panorama PNG generator + idempotent `seed` (1 admin + 4 published demo tours, 11 generated 3072×1536 panoramas).
  - Automated end-to-end test suite: 13/13 passing (`server/test/api.test.ts`).
  - Details: `server/README.md`.
- **Frontend — STILL THE ORIGINAL BASELINE.** `src/` is still the Luxee360 Studio single-file editor + IndexedDB + standalone export + embedded Google publish tab. It is **not yet** rebranded, routed, connected to the API, or given the new Publisher workspace. `index.html` still says "Luxee360 Studio". Root `package.json` is renamed to `panocraft` and has `server:*` helper scripts.
- **Not built yet:** landing/explore/publisher cloud pages, hash router, API client, Vite dev proxy, Studio "Publish to Panocraft Cloud" flow, mobile-friendly editor, dedicated Street View Publisher with Google Maps publishing, docs research notes in `docs/research/`.

## Commands

Frontend (repository root):

```bash
npm ci
npm run dev              # Vite dev server, base /Panocraft/ (proxy for /api & /t is planned)
npm run typecheck        # tsc -b
npm run build            # tsc -b && vite build -> dist/
npm run preview          # preview production build
```

Backend (`server/`):

```bash
npm --prefix server install   # or: cd server && npm install
npm run server:seed           # seed demo data into server/data (idempotent; -- --force resets demo)
npm run server:dev            # tsx watch src/index.ts -> http://127.0.0.1:8787
npm run server:start          # run without watch
npm run server:typecheck
npm run server:test           # node:test end-to-end API suite (13 tests)
```

Local URLs: frontend `http://localhost:5173/Panocraft/` (or whichever port Vite picks), API `http://127.0.0.1:8787`, hosted demo tour `http://127.0.0.1:8787/t/lakeside-glass-pavilion`, Explore API `http://127.0.0.1:8787/api/explore/tours`.

Demo account from seed: `admin@panocraft.local` / `PanocraftDemo1`.

## Repository map (current, actual)

```
index.html                     baseline SPA entry (still Luxee360 title/fonts)
src/                           baseline Luxee360 Studio frontend (unmodified so far)
  App.tsx                      monolithic editor + embedded Google publish panel
  main.tsx                     mounts <App/>
  lib/studio.ts                editor types, IndexedDB (luxe360-studio), backups, sample tour, XMP helpers
  lib/tour-export.ts           standalone tour ZIP export with bundled Pannellum
  components/                  PanoramaCanvas, HotspotAddonPanel
  *.css                        editor/theme styles
vite.config.ts                 base: '/Panocraft/'
package.json                   name: panocraft; frontend deps + server:* scripts
server/                        Panocraft backend package (see server/README.md)
  src/config.ts                env + limits + category ids + config loader
  src/db.ts                    node:sqlite schema (users, sessions, assets, tours, tour_views, publisher_projects)
  src/security.ts              scrypt hashing, signed values, slugs, rate limiter
  src/http.ts                  ApiError helpers, zod parsing, error payload, cookies, asyncRoute
  src/users.ts                 user + session persistence
  src/middleware.ts            session cookie, attachUser, requireAuth, requireAdmin
  src/assets.ts                image validation, dedupe storage, visibility recompute
  src/tours.ts                 tour schemas, sanitizers, publish rules, explore, stats
  src/viewer.ts                server-rendered Pannellum viewer/embed/message HTML
  src/context.ts               app context + baseUrl + rate enforcer
  src/routes/auth.ts           /api/auth/*
  src/routes/assets.ts         /api/assets/*
  src/routes/tours.ts          /api/tours/*
  src/routes/public.ts         /api/explore/*, /api/public/*, /t/:slug, /embed/:slug
  src/routes/publisher.ts      /api/publisher/projects*
  src/routes/admin.ts          /api/admin/*
  src/app.ts                   createApp(config) assembly (CORS, CSRF, static, errors)
  src/index.ts                 server entry (loads .env, listens, graceful shutdown)
  src/demo-images.ts           pure-TS PNG encoder + equirectangular demo painter
  src/seed.ts                  demo accounts + 4 public tours
  test/api.test.ts             end-to-end API + unit test suite
  README.md                    backend quick start, config, API reference
docs/                          ROADMAP, ARCHITECTURE, DECISIONS, legacy USER_GUIDE/FEATURE_GAP_MATRIX
AGENTS.md, README.md
```

Planned frontend structure for the next task (not created yet): `src/lib/router.ts`, `src/lib/api.ts`, `src/pages/` (Landing, Explore, Cloud tours dashboard, Admin), `src/studio/StudioApp.tsx` (moved editor), `src/publisher/` (Street View Publisher: map placement, heading, connections, review/publish, published management, mobile layouts).

Reference research (not shipped): `../Panocraft-research/` — `ca_driver.py` CraftAnything MCP driver, `craft-anything/captures/` screenshots + HTML for Pano.cool pages (home, sv-tool, sv-product, studio-product, pricing, tools, gallery, design), plus extracted public docs (`street_view_publisher.txt`, `panocool_knowledge_base.txt`, etc.).

## Routing

Backend routes (implemented): `/api/*`, hosted viewer `/t/:slug`, embed `/embed/:slug`, Pannellum assets `/pannellum/*`, built SPA `/Panocraft/*` when `dist/` exists.

Frontend hash routes (planned): `#/` landing · `#/studio` tour editor · `#/publisher` Street View Publisher · `#/explore` public gallery · `#/tours` signed-in cloud tour dashboard (names may be refined while building).

## Milestones

See `docs/ROADMAP.md`. Next up: **M1b — frontend platform integration** (rebrand, hash router, landing, Explore via API, cloud dashboard, Studio publish-to-cloud, Vite proxy), followed by **M1c — Street View Publisher MVP with simple Google Maps publishing**, then parity/beyond work guided by CraftAnything research.

## Working with the user

- The user is building Panocraft as a long-term project. Keep continuity: update docs so the next session can pick up without re-discovery.
- The user wants **one task finished, verified and pushed to `main` per turn/checkpoint**, with a reminder before moving to the next task. Do not leave half-applied experiments in the working tree.
- Prefer incremental, verified changes over big-bang rewrites, and prefer open-source packages.
- When referencing files in answers, use relative paths.
- The user offered to enter credentials in a browser when a real Google sign-in is needed; only open a browser for credentials when actually required, and never invent or test with real Google publishing without the user's involvement.
