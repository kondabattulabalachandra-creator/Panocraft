# AGENTS.md — Panocraft engineering guide

This file is the entry point for anyone (human or AI) working on Panocraft. Read it first, then `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` and `docs/DECISIONS.md`.

## Mission

**Panocraft — Create. Connect. Explore. Publish.**

Panocraft is a browser-based platform for 360° content, evolving from the original Luxee360 Studio local-first virtual-tour editor into a full platform. The product target is parity with (and then better than) the publicly observable architecture, features and workflows of [Pano.cool](https://pano.cool/), with our own original code, UX and branding.

User's direction (2026-12-25):

- Use **CraftAnything** (research project at `/home/bablu/projects/Panocraft-research/`) to study Pano.cool's public architecture/technologies and workflows, and replicate the capability with our own implementation — **"my own tool better than pano.cool"**.
- Emphasise **modern features**, **mobile-friendly editing**, and **simple publishing to Google Maps just like Pano.cool** (their flagship **Street View Publisher** workflow, <https://pano.cool/tools/street-view-publisher>).
- **"use supabase for db if needed"** — keep the self-hosted backend as the default; Supabase is an optional managed cloud/DB path for the static GitHub Pages deployment, not yet implemented (ADR-016). Activation needs the user's Supabase project URL + anon key.
- Work **one task at a time**: finish, verify, commit and push to `main`, then remind the user before starting the next task. Focus on progress.

## Hard rules

1. **Original implementation only (clean room).** Never copy Pano.cool code, assets, logos, illustrations, screenshots or marketing copy. Study public pages for workflows and capability, then build our own UX, visuals and code.
2. **Two-agent separation.** The primary coding agent owns all repo implementation. CraftAnything is a research analyst only: it may inspect public pages and report findings, but must not modify the Panocraft repo or bypass authentication. Research artifacts stay outside the repo in `../Panocraft-research/`.
3. **Local-first by default.** Panorama files stay in the browser (IndexedDB) until the user explicitly signs in and uploads to the Panocraft cloud or publishes to Google. No client secrets or access tokens are persisted; OAuth access tokens live in memory only.
4. **Data continuity.** Existing users' data must keep working:
   - IndexedDB database name stays `luxe360-studio` (legacy identifier). Do not rename it.
   - Project backups: new exports use format id `panocraft-project` (filename `*.panocraft.json`), v1 shape; import accepts both `panocraft-project` and legacy `luxe360-project`.
   - Legacy `luxe360-theme` / Google client keys are migrated on read; CSS classes `luxe-hotspot*` and dataTransfer types `text/luxe360-*` are legacy identifiers kept intentionally.
5. **Static-host friendly frontend.** Production frontend deploys to GitHub Pages under `/Panocraft/`. Routing uses **hash routes** (`#/`, `#/studio`, `#/publisher`, `#/explore`, `#/tours`, `#/admin`) — no server rewrites. `vite.config.ts` keeps `base: '/Panocraft/'`. The cloud API is reached same-origin (`/api`, proxied by Vite in dev) or via a configured API base (`VITE_API_BASE`, or `localStorage` key `panocraft-api-base` set in the sign-in dialog). Platform pages must degrade gracefully when the API is unreachable.
6. **No live Google publishing in automated tests.** The Google publish flow requires the user's own OAuth client; tests must stop before any real network call to Google.
7. **Keep docs true.** When you ship a feature, update `docs/ROADMAP.md`, the relevant guide and `docs/DECISIONS.md`.
8. **Verify before claiming done:** run the relevant typecheck, build and tests (see Commands). Do not mark roadmap items ✅ until they exist and were exercised.
9. **Styling:** all new platform CSS lives in `src/platform/platform.css` and is prefixed `.pc-*`; the Studio editor keeps its own CSS (`index.css`, `theme-dark.css`, `editor-polish.css`). Shared global reset rules come from the editor stylesheet, so scope carefully.

## Current state (as of 2026-12-25, after M1b push)

- **Backend — SHIPPED** (`server/`, Panocraft API v0.2.0): Express 5 + TypeScript/tsx + `node:sqlite` + Multer + Zod + image-size + Pannellum. Accounts/sessions (`pc_session` HttpOnly cookie, `SameSite` from `COOKIE_SAMESITE`: `lax` default, `none` needs `COOKIE_SECURE=true`), CSRF Origin guard, CORS allowlist (default includes `https://kondabattulabalachandra-creator.github.io`), rate limits, assets, cloud tours, hosted viewer `/t/:slug`, embed `/embed/:slug`, Explore, Admin, Publisher project sync, demo seed, 13/13 tests. Details: `server/README.md`.
- **Frontend platform — SHIPPED (M1b):**
  - `index.html` rebranded (Panocraft title/meta, Sora/Manrope/Playfair fonts, `public/favicon.svg` mark).
  - `src/main.tsx` imports editor CSS then `src/platform/platform.css`.
  - `src/App.tsx` — root shell: `AuthProvider` + hash router; lazy-loads Studio; routes `/`, `/explore`, `/tours`, `/publisher`, `/admin`, `/studio`, 404 page.
  - `src/lib/api.ts` — typed API client (`api`, `ApiError`, `getApiBase`/`setApiBase`, `resolveUrl`, `viewerUrl`, `iframeSnippet`, formatters, `CATEGORY_OPTIONS`).
  - `src/lib/router.ts` — `useHashRoute`, `navigate`, `routeHref`.
  - `src/platform/` — `brand.tsx` (`PanocraftMark`, `PanocraftLogo`), `auth.tsx` (`AuthProvider`, sign-in/register dialog with optional cloud server address), `ui.tsx` (Modal, CopyButton, Notice, badges, Spinner), `SiteLayout.tsx`, `TourCard.tsx`, `platform.css`, and `pages/` Landing, Explore, Tours (cloud dashboard + share/edit/password/slug/stats/duplicate/delete dialogs), Admin, Publisher (placeholder).
  - `src/studio/StudioApp.tsx` (moved from `src/App.tsx`) — Panocraft brand link, **Cloud** topbar/menu/mobile-nav actions, `CloudPublishDialog`; footer/backup text updated.
  - `src/studio/CloudPublishDialog.tsx` — sign-in gate, panorama preflight, scene upload (cached per dialog session), create/update linked cloud tour (`localStorage` key `panocraft-cloud-tour:<projectId>`), publish, success view with copy link/embed.
  - `src/lib/studio.ts` — export format id `panocraft-project`; import accepts `panocraft-project` + `luxe360-project`; XMP software string Panocraft Studio.
  - `vite.config.ts` — dev/preview proxy for `/api`, `/t`, `/embed`, `/pannellum` to `PANOCRAFT_API_URL` (default `http://127.0.0.1:8787`), `changeOrigin: false`.
  - `scripts/smoke-platform.mjs` + `npm run smoke:platform` — headless Chrome smoke covering landing → explore → sign in → dashboard stats → admin → studio sample → cloud publish → hosted viewer → unauthenticated cloud gate → 390 px mobile; verified green with 0 console errors against both built-server and Vite dev.
- **Not built yet:** dedicated **Street View Publisher** (`#/publisher` is a placeholder page), Publisher cloud sync UI, any Supabase integration, multi-project local tours manager, richer Studio layout pass beyond current responsive CSS.

## Commands

Frontend (repository root):

```bash
npm ci
npm run dev              # Vite dev server, base /Panocraft/, proxies /api /t /embed /pannellum
npm run typecheck        # tsc -b
npm run build            # tsc -b && vite build -> dist/
npm run preview          # preview production build (also proxies to PANOCRAFT_API_URL)
npm run smoke:platform   # Playwright-core browser smoke against SMOKE_BASE (default http://127.0.0.1:8787/Panocraft/)
```

Backend (`server/`):

```bash
npm --prefix server install
npm run server:seed           # seed server/data (idempotent; -- --force resets demo)
npm run server:dev            # tsx watch src/index.ts -> http://127.0.0.1:8787
npm run server:start          # run without watch (serves ../dist at /Panocraft/ when built)
npm run server:typecheck
npm run server:test           # node:test suite (13 tests, no network)
```

Demo account from seed: `admin@panocraft.local` / `PanocraftDemo1`. Seeded public slugs: `lakeside-glass-pavilion`, `design-district-showroom`, `module-7-fabrication-floor`, `old-town-reading-room`.

Smoke testing tips: login is rate-limited (429 after several logins per window) — restart the dev server to reset the in-memory limiter if repeated smoke runs hit it. The smoke script creates a "Smoke Test Walkthrough" tour each run; use a disposable data dir (`PANOCRAFT_DATA_DIR=/tmp/...`).

## Repository map (current, actual)

```
index.html                     SPA entry (Panocraft title/meta/fonts/favicon)
public/favicon.svg             Panocraft mark
src/
  App.tsx                      root: AuthProvider + hash router + lazy Studio + 404
  main.tsx                     mounts <App/>, imports editor CSS + platform.css
  lib/
    api.ts                     typed API client + helpers
    router.ts                  useHashRoute / navigate / routeHref
    studio.ts                  editor types, IndexedDB (luxe360-studio), backups, sample tour, XMP
    tour-export.ts             standalone tour ZIP export with bundled Pannellum
  platform/
    brand.tsx auth.tsx ui.tsx SiteLayout.tsx TourCard.tsx platform.css
    pages/                     LandingPage ExplorePage ToursPage AdminPage PublisherPage
  studio/
    StudioApp.tsx              editor (moved from App.tsx) + Cloud actions
    CloudPublishDialog.tsx     publish/update to Panocraft Cloud
  components/                  PanoramaCanvas, HotspotAddonPanel
  index.css theme-dark.css editor-polish.css   editor styles
scripts/smoke-platform.mjs     browser smoke test
server/                        Panocraft backend package (see server/README.md)
docs/                          ROADMAP, ARCHITECTURE, DECISIONS, USER_GUIDE, legacy records
AGENTS.md, README.md
```

Planned for M1c: `src/publisher/` — Street View Publisher workspace (photo library with EXIF GPS/heading via `exifr`, Leaflet/OSM map placement, heading dial/floors/symmetric connections, Pannellum preview, review + Google OAuth token client, Street View Publish API upload/create/connections, published management, optional sync to `/api/publisher/projects`, mobile layouts). `leaflet`, `exifr`, `@types/leaflet` are already installed but unused in `src/`.

Reference research (not shipped): `../Panocraft-research/` — `ca_driver.py` CraftAnything MCP driver, `craft-anything/captures/` screenshots + HTML for Pano.cool pages, plus extracted public docs (`street_view_publisher.txt`, `panocool_knowledge_base.txt`, `virtual_tour_studio.txt`, `free_tools.txt`, etc.).

## Routing

Backend (implemented): `/api/*`, hosted viewer `/t/:slug`, embed `/embed/:slug`, Pannellum assets `/pannellum/*`, built SPA `/Panocraft/*` when `dist/` exists.

Frontend hash routes (implemented): `#/` landing · `#/studio` tour editor · `#/publisher` publisher (placeholder until M1c) · `#/explore` public gallery · `#/tours` signed-in cloud tour dashboard · `#/admin` admin overview/moderation.

## Milestones

See `docs/ROADMAP.md`. M1a (backend) and M1b (frontend platform integration) are done. Next up: **M1c — Street View Publisher MVP with simple Google Maps publishing**, then parity/beyond work (M2+) guided by CraftAnything research. Supabase remains an optional future deployment adapter (ADR-016).

## Working with the user

- The user is building Panocraft as a long-term project. Keep continuity: update docs so the next session can pick up without re-discovery.
- The user wants **one task finished, verified and pushed to `main` per turn/checkpoint**, with a reminder before moving to the next task. Do not leave half-applied experiments in the working tree.
- Prefer incremental, verified changes over big-bang rewrites, and prefer open-source packages.
- When referencing files in answers, use relative paths.
- The user offered to enter credentials in a browser when a real Google sign-in is needed; only open a browser for credentials when actually required, and never invent or test with real Google publishing without the user's involvement.
- For Supabase activation, ask the user for their project URL and anon key only when actually implementing ADR-016; never commit keys.
