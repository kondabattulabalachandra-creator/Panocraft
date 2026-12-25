# Panocraft

**Create. Connect. Explore. Publish.**

Panocraft (formerly Luxee360 Studio) is a self-hostable 360° platform: a local-first virtual-tour editor, a cloud layer with hosted 360° tour pages and an Explore gallery, and — in active development — a dedicated **Street View Publisher** with simple Google Maps publishing and a mobile-friendly workflow.

- Live static frontend: <https://kondabattulabalachandra-creator.github.io/Panocraft/> (the frontend shell, Explore and Studio work offline; cloud features need a running Panocraft API server — see [Cloud server](#cloud-server)).
- Repository: <https://github.com/kondabattulabalachandra-creator/Panocraft>.

> **Project status (2026-12-25):** **M1a backend** and **M1b frontend platform integration** are shipped, verified and pushed (`main`, v0.2.0). Studio is rebranded to Panocraft, the platform shell (Landing, Explore, Cloud dashboard, Admin) is live, and Studio can publish to Panocraft Cloud. **Next task: M1c — dedicated Street View Publisher with simple Google Maps publishing.** See [AGENTS.md](AGENTS.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## What it does today

### Platform frontend (hash routes under `/Panocraft/`)

| Route | Page | What it does |
|---|---|---|
| `#/` | Landing | Product overview (Create. Connect. Explore. Publish.) with live highlights from Explore |
| `#/explore` | Explore | Search, category filters, sort (trending / newest / featured) and pagination over public tours; covers open the hosted 360° viewer |
| `#/studio` | Studio | Local-first 360° tour editor (see below) |
| `#/tours` | Cloud dashboard | Sign in / create account, tour list with status & visibility, publish/unpublish, share link + iframe embed, edit details, password protection, link address (slug), duplicate, delete, 30-day view insights |
| `#/admin` | Admin | Platform overview, tour search, featured toggle, moderation delete (admin accounts only) |
| `#/publisher` | Street View Publisher | Coming-soon overview of the M1c workflow |

- Sign-in dialog includes **Cloud server address** so the static GitHub Pages build can point at any Panocraft API; the value is stored in `localStorage` (`panocraft-api-base`). A build-time `VITE_API_BASE` is also supported.
- When the API is unreachable, Explore and the dashboard show a clear offline state instead of failing; Studio keeps working locally.
- Brand system: deep navy + teal/mint + amber, Sora/Manrope typography, inline SVG mark. All platform CSS is prefixed `.pc-*` so it never collides with the Studio styles.

### Local-first Studio

- Import multiple JPG/JPEG, PNG, and WebP equirectangular panoramas; inspect dimensions and aspect ratios.
- Arrange, rename, remove, and select the start scene; place, label, connect, reposition, duplicate, and delete navigation hotspots (pitch/yaw, arrival view, icons, labels, actions).
- Preview scene-to-scene navigation in an interactive Pannellum viewer.
- Undo/redo with keyboard shortcuts; autosave of projects and original image blobs in IndexedDB (`luxe360-studio`).
- Export/import project backups (`.panocraft.json`, format id `panocraft-project`; legacy `.luxe360.json` backups with `luxe360-project` still import) and export standalone tour ZIPs.
- **Publish to Panocraft Cloud** (topbar **Cloud** button, Project menu or mobile bottom nav): sign in, review panorama preflight, choose visibility/category/tags/auto-rotate, upload scenes (deduplicated by SHA-256 on the server), create or update a linked cloud tour, publish, and copy the hosted link or embed code. The mapping `local project → cloud tour` is stored in `localStorage` (`panocraft-cloud-tour:<projectId>`); local projects are never overwritten.
- Dark/light themes; optional embedded Google Street View Publish tab (user's own OAuth client; superseded by the upcoming dedicated Publisher).

### Backend (`server/`, v0.2.0)

- Accounts with scrypt password hashing, server-side sessions (`pc_session` HttpOnly cookie; `SameSite` configurable), Origin CSRF guard, CORS allowlist and rate limits.
- Image uploads with magic-byte validation, panorama 2:1 preflight, SHA-256 dedupe and safe blob storage; ETag streaming.
- Cloud tours: CRUD, slugs, password protection, publish/unpublish/duplicate, view + embed analytics; Explore API; Admin API.
- Server-rendered Pannellum **hosted viewer** at `/t/:slug` and **embed** at `/embed/:slug`.
- Publisher project cloud sync with optimistic concurrency (for the upcoming Street View Publisher).
- Demo seed: 4 generated public tours + admin account. 13 passing backend tests.

Full API and config reference: [`server/README.md`](server/README.md).

## Cloud server

The frontend expects a Panocraft API for accounts, hosted tours and Explore. Two ways to run it:

**1. Same-origin (backend serves the built frontend)** — simplest and recommended:

```bash
npm ci
npm --prefix server install
npm run build           # -> dist/
npm run server:seed     # demo admin + 4 public demo tours (idempotent; -- --force resets)
npm run server:start    # http://127.0.0.1:8787
# open http://127.0.0.1:8787/Panocraft/
```

**2. Static frontend + separate API** (e.g. GitHub Pages frontend, API on your own host):

- Run the API over HTTPS and set `PANOCRAFT_PUBLIC_URL`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`, `TRUST_PROXY=true` and `CORS_ORIGINS`.
- Build the frontend with `VITE_API_BASE=https://api.example.com` or enter the server address in the sign-in dialog under **Cloud server address**.
- Limitation: cross-site cookies (`SameSite=None`) are third-party cookies; browsers that block them will not keep the session. Same-origin or a shared custom domain is more reliable. See [`server/README.md`](server/README.md#deploying).

### Supabase (optional managed cloud/DB — not yet implemented)

The user asked to *"use Supabase for db if needed"*. Today the open-source backend (`server/`, SQLite + local blobs) is the only implemented cloud. Supabase is recorded as an **optional managed deployment path** for a purely static GitHub Pages frontend (Postgres, Auth, Storage) — see ADR-016 in [`docs/DECISIONS.md`](docs/DECISIONS.md). It is **not implemented or verified yet**; enabling it requires the user's Supabase project URL and anon (publishable) key, plus schema/RLS design and a client adapter.

## Local development

```bash
# Terminal 1 — backend (API + optional built frontend)
npm --prefix server install
npm run server:seed
npm run server:dev            # http://127.0.0.1:8787

# Terminal 2 — frontend dev server
npm ci
npm run dev                   # Vite, usually http://localhost:5173/Panocraft/
```

Vite proxies `/api`, `/t`, `/embed` and `/pannellum` to `PANOCRAFT_API_URL` (default `http://127.0.0.1:8787`), so the browser stays same-origin in development.

Useful URLs (after seeding):

- Hosted demo tour: <http://127.0.0.1:8787/t/lakeside-glass-pavilion> · Embed: `/embed/lakeside-glass-pavilion`
- Explore API: <http://127.0.0.1:8787/api/explore/tours> · Health: `/api/health`
- Demo account: `admin@panocraft.local` / `PanocraftDemo1` (override with `PANOCRAFT_SEED_*` before seeding anything public).

## Verification

```bash
npm run typecheck          # frontend TypeScript
npm run build              # production frontend -> dist/
npm run server:typecheck   # backend TypeScript
npm run server:test        # backend suite (13 tests, no network/Google calls)

# Browser smoke test (needs a seeded, running server and /usr/bin/google-chrome):
SMOKE_BASE=http://127.0.0.1:8787/Panocraft/ npm run smoke:platform
```

`scripts/smoke-platform.mjs` drives headless Chrome through landing → Explore filters → sign in → Cloud dashboard stats → Admin → Studio sample tour → Cloud publish → hosted `/t/:slug` viewer → unauthenticated Cloud gate → 390 px mobile layouts. It creates a "Smoke Test Walkthrough" tour in the target database, so only run it against a disposable/dev server. Screenshots are written to `SMOKE_OUT` (default `/tmp/panocraft-smoke/shots`).

The backend tests start a real HTTP server on an ephemeral port with a temporary SQLite database and uploads directory; they never touch Google or the network. Google publishing flows are always tested up to (not including) real Google network calls.

## Saving and privacy

- Local Studio projects and original images live in the browser's IndexedDB. Clearing site data or switching browsers loses them — export a `.panocraft.json` backup regularly.
- Nothing is uploaded to Panocraft Cloud until the user explicitly signs in and publishes/uploads.
- The backend stores only what is uploaded: account email/name, hashed password, tour metadata, uploaded images and (optionally) publisher project metadata. Session cookies are HttpOnly; tour-unlock cookies are signed HMAC tokens.
- Google OAuth access tokens are kept in memory only (never persisted). Never paste a client secret into the app.

## Google Street View publishing

Google publishing is distinct from Panocraft Cloud and static export, and is optional. It requires the user's own Google Cloud project, Street View Publish API enablement, OAuth consent setup, a public OAuth web client ID, and the exact deployed origin registered as an authorized JavaScript origin. Each scene needs valid latitude/longitude and a true 2:1 full-sphere equirectangular source.

The baseline Studio still contains an embedded Google tab; the upcoming dedicated **Street View Publisher** (`#/publisher`, M1c) will provide the full workflow (import → map/heading/connections → review → publish → published management) with a mobile-friendly layout and simple Google Maps publishing. Photo Sphere XMP metadata is added to a JPEG derivative; metadata cannot make a partial or ordinary photo into a real 360° panorama. Google may reject, process later, or not surface submitted images — confirm final status in Google Maps/Street View.

Official documentation:

- [Street View Publish API](https://developers.google.com/streetview/publish)
- [Authorization](https://developers.google.com/streetview/publish/authorizing)
- [Starting photo upload](https://developers.google.com/streetview/publish/reference/rest/v1/photo/startUpload)
- [Spherical metadata](https://developers.google.com/streetview/spherical-metadata)

## Standalone tour export

The editor exports a standalone ZIP with `index.html`, `tour.json`, panorama files, a bundled local Pannellum viewer, tour styling and the Pannellum MIT notice. Keep relative paths intact. Extract and host on any static web server; some browsers restrict viewer assets opened through `file://`. A tour ZIP is not a Google Maps upload.

## Domain notes

- A 2:1 image ratio is a preflight requirement, not proof of complete 360° coverage. Panocraft assembles tours; it is not a photo stitcher or retoucher.
- Hosted viewer panoramas are served as original uploads (no tiling yet); very large images depend on the visitor's browser/GPU limits.

## Documentation

- [AGENTS.md](AGENTS.md) — engineering continuity guide (read first if you are an AI/human contributor).
- [docs/ROADMAP.md](docs/ROADMAP.md) — milestones, what is shipped and what is next.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — actual architecture of backend + frontend.
- [docs/DECISIONS.md](docs/DECISIONS.md) — architecture decision records.
- [server/README.md](server/README.md) — backend quick start, configuration, API overview, security, deployment.
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — how to use Studio, Explore and Panocraft Cloud.
- [docs/FEATURE_GAP_MATRIX.md](docs/FEATURE_GAP_MATRIX.md) and [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) — legacy baseline records from the original Luxee360 Studio release.

## License and notices

No license has been selected yet for Panocraft's original source or brand assets; do not assume they are released under an open-source license. Bundled third-party components keep their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
