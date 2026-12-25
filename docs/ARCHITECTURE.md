# Panocraft architecture

_Last reconciled with the code: 2026-12-25, after the backend foundation was shipped and tested. Frontend sections marked **planned** do not exist yet._

## Overview

Panocraft has two packages in one repository:

1. **Frontend SPA** (`/` root, React 19 + Vite 6 + TypeScript) — still the original Luxee360 Studio baseline: a local-first virtual-tour editor stored in IndexedDB. The planned evolution (hash router, landing, Explore, cloud dashboard, Publisher workspace, API client) is described below as **planned**.
2. **Backend** (`server/`, Express 5 + TypeScript + SQLite) — a self-hostable cloud layer providing accounts, image uploads, cloud tours, hosted 360° viewer pages, embeds, password protection, Explore gallery queries, Street View Publisher project sync and admin moderation.

Local-first editing works without a server. The backend is only used when the user signs in and explicitly uploads/publishes content.

```
┌──────────────────────────── Browser ────────────────────────────┐
│  React SPA (Vite, base /Panocraft/)                             │
│   • Studio editor + IndexedDB (luxe360-studio) — local-first    │
│   • [planned] hash router, Landing, Explore, Cloud, Publisher   │
└───────────────┬────────────────────────────────┬────────────────┘
                │ fetch /api (cookie session)     │ optional OAuth (memory-only token)
                ▼                                 ▼
┌──────────────────────── Panocraft server ───────┐   ┌──────────────┐
│ Express 5 (app.ts)                              │   │ Google APIs  │
│  auth / assets / tours / public / publisher /   │   │ Street View  │
│  admin routes, security middleware              │   │ Publish      │
│  node:sqlite  (dataDir/panocraft.sqlite)        │   └──────────────┘
│  local blob storage (dataDir/uploads/blobs)     │
│  server-rendered viewer /t/:slug, /embed/:slug  │
│  static Pannellum runtime /pannellum/*          │
│  optional: serves built frontend at /Panocraft/ │
└─────────────────────────────────────────────────┘
```

## Backend (implemented)

### Stack

- Express 5, TypeScript run with `tsx`, Node built-in `node:sqlite` (`DatabaseSync`), Multer (in-memory uploads, 64 MB default limit), Zod 4 validation, `image-size` 2 for dimensions, Pannellum 2.5.6 assets for hosted pages.
- No external services required. SQLite + filesystem blobs make it single-instance self-hostable.

### Source map (`server/src/`)

- `config.ts` — env loading (`.env`), limits, category ids, derived dirs, auto-generated `secret.key` when `PANOCRAFT_SECRET` is unset, auto-detect built frontend in `../dist`.
- `db.ts` — opens SQLite with WAL, runs schema migrations via `PRAGMA user_version` (v1 tables below), `transaction()` helper.
- `security.ts` — `scrypt` password hashing/verification, random tokens, SHA-256, HMAC `signValue`/`verifySignedValue`, `slugify`, password policy, sliding-window `RateLimiter`.
- `http.ts` — `ApiError` and helpers; domain-specific error codes can be passed as `{ code: 'slug_taken', ...details }` inside `details` and are lifted to `error.code`; Zod parsing; multer error normalisation; cookie parsing; `asyncRoute`.
- `users.ts` — user creation/lookup, credential verification (constant-work for unknown emails), session creation/lookup/destruction, stats, password/name updates.
- `middleware.ts` — `attachUser` (reads `pc_session` cookie, resolves user), `requireAuth`, `requireAdmin`, cookie set/clear helpers.
- `assets.ts` — magic-byte sniffing (JPEG/PNG/WebP only), dimension and aspect validation, owner+kind+SHA-256 dedupe, atomic blob writes, access control (`canReadAsset`), public-visibility recomputation from tours, deletion with blob cleanup, ownership assertion.
- `tours.ts` — tour schemas and domain logic:
  - `normalizeHotspots`/`normalizeScenes` sanitise user input (IDs, labels, safe colours, http/https URLs only, base64 image data URLs only, hotspots referencing missing scenes dropped, coordinates validated), resolve `assetId`s to stored dimensions/mime.
  - `createTour`, `updateTour`, `publishTour` (requires at least one scene; owner may publish; validates start scene etc.), `unpublishTour`, `setTourPassword` (scrypt hash + version timestamp), `setTourSlug` (unique with suggested alternative), `deleteTour`, `duplicateTour`.
  - `listOwnTours`, `exploreTours` (published + public + no password; filters category, escaped-LIKE search over title/description/tags/owner; sorts `trending` = featured desc, view_count desc, published_at desc; `newest`; paginated), `exploreCategories`.
  - `recordTourView`, `tourStats` (30-day series in UTC, embed views, referrer table with empty referrer grouped as "Direct").
- `viewer.ts` — returns complete HTML for the hosted tour page and embed page: Pannellum full-screen, dark glass top bar with Panocraft brand (hidden in embed), title pill, Fullscreen button, custom hotspot pills rendered via Pannellum `createTooltipFunc` DOM APIs (no innerHTML), scene heading → initial yaw, optional auto-rotate / hidden controls from tour settings, password gate form posting `/api/public/tours/:slug/unlock`, loading/error states, message page for missing tours. State is embedded in `<script type="application/json">` with `<` escaped.
- `routes/auth.ts` — `/api/auth/*`.
- `routes/assets.ts` — `/api/assets/*` with ETag/304 and cache headers (`public, max-age=31536000, immutable` once public, `private` otherwise). Also exports `sendAsset` used by public tour image routes.
- `routes/tours.ts` — `/api/tours/*`, ownership checks.
- `routes/public.ts` — `/api/explore/*`, `/api/public/tours/:slug/*` (config, scene image, cover, unlock), and `viewerRoutes` for `/t/:slug`, `/embed/:slug`. View counting happens on HTML page GET, not on config fetches.
- `routes/publisher.ts` — `/api/publisher/projects*`.
- `routes/admin.ts` — `/api/admin/*`.
- `context.ts` — `AppContext` (`db`, `config`, `limiter`), `baseUrl(req, config)`, `enforceRate`.
- `app.ts` — `createApp(config)` returns `{ app, db, config, limiter, close }`: request IDs + security headers, permissive-if-allowed CORS with credentials, Origin CSRF guard on non-GET, `express.json({ limit: '2mb' })`, `attachUser`, `/api/health`, `/api/meta`, route mounting, `/pannellum` static, optional built SPA serving under `/Panocraft/` plus `/`, JSON 404 for unmatched `/api`, central error handler producing `{ error: { code, message, details? }, requestId }`.
- `index.ts` — entry: load `.env`, listen, friendly `EADDRINUSE` message, graceful shutdown on SIGINT/SIGTERM.
- `demo-images.ts` — pure TypeScript PNG encoder (`node:zlib` + CRC32) and equirectangular painter (sky/sun/haze/ground, mountain ridges, arch-shaped "portal" landmarks, horizon posts, vignette). No native image dependencies.
- `seed.ts` — creates/reset demo admin and 4 published public tours (hospitality, exhibitions, industrial, education) with 11 generated panoramas and bidirectional navigate hotspots.

Full API reference: `server/README.md`.

### Database schema (v1)

| Table | Key columns |
|---|---|
| `users` | `id` (uuid), `email` unique lower-case, `name`, `password_hash`, `role` (`user`/`admin`), timestamps |
| `sessions` | `token_hash` PK, `user_id`, `created_at`, `expires_at`, `user_agent` |
| `assets` | `id`, `owner_id`, `kind`, `filename`, `mime`, `ext`, `bytes`, `width`, `height`, `sha256`, `storage_path`, `is_public`, `created_at`; index on `(owner_id, sha256, kind)` — dedupe enforced in code |
| `tours` | `id`, `owner_id`, `slug` unique, `title`, `description`, `category`, `tags` JSON, `visibility`, `status`, `password_hash`, `password_updated_at`, `cover_asset_id`, `scenes` JSON, `settings` JSON, `featured`, `view_count`, timestamps |
| `tour_views` | `id`, `tour_id`, `referrer`, `embed`, `created_at` |
| `publisher_projects` | `id`, `owner_id`, `client_id`, `name`, `revision`, `data` JSON, `photo_count`, `published_count`, timestamps; unique `(owner_id, client_id)` |

Scene JSON stores resolved `width`, `height`, `mime`, `size` alongside `assetId`, `heading`, coordinates and sanitised hotspots so tour reads do not need joins.

### Auth, security & request lifecycle

1. Request gets `X-Request-Id` + baseline headers (`nosniff`, `Referrer-Policy`, `Permissions-Policy`).
2. CORS: if `Origin` is allowed (configured list or same host), echo it with credentials; `OPTIONS` answered 204.
3. Non-GET requests with an `Origin` header must be same-host or allowlisted → else `403 bad_origin`.
4. JSON body parsed; `attachUser` resolves the `pc_session` cookie via SHA-256 token lookup.
5. Route-level rate limits and Zod/domain validation apply; errors are normalised once.
6. Sessions: 30 days, httpOnly, SameSite=Lax, `Secure` when configured; password change deletes all sessions and issues a new one.
7. Tour passwords are separate from accounts: unlock sets `pc_tour_<tourId>` cookie containing HMAC(`tourId:password_updated_at`); rotating/clearing the password invalidates cookies automatically; TTL 12 h.

### Tour publishing model

- Create → draft (`private` by default), scenes reference owner's `panorama` assets.
- Publish requires ≥ 1 scene; sets `status='published'`, `published_at` and recomputes asset visibility.
- Asset becomes publicly readable only when used by a published, `public` or `unlisted`, non-password tour (public config exposes `/api/public/tours/:slug/...` URLs anyway; scene image/cover routes check lock state and unlocked cookie).
- `unlisted` tours are reachable by direct link but hidden from Explore; `private` published tours are not reachable publicly at all.
- Deleting/unpublishing/password-protecting recomputes asset visibility and removes public access.

### Publisher sync model

- Frontend keeps publisher projects locally (IndexedDB; planned) with a `clientId`; optional cloud copy is stored per user keyed by `(owner_id, client_id)`.
- `POST /api/publisher/projects` upserts: new project requires `baseRevision` 0/absent; updates require `baseRevision === revision` (unless `force: true`); mismatch → `409 revision_conflict` with `details.current`. `revision` increments each save.
- Photos may reference uploaded `publisher` assets by `assetId`; those assets must belong to the caller. The response includes an `assets` map (`id → asset`) so other devices can resolve the uploaded originals.
- Deleting an asset referenced by a publisher project is blocked (`409 asset_in_use`).

## Frontend (current baseline + planned work)

### What exists today (unchanged baseline)

- `src/App.tsx` — monolithic Studio: drag/drop scene import, hotspot add/reposition, preview, undo/redo, IndexedDB autosave (DB `luxe360-studio`), import/export backup, standalone ZIP export, theme toggle, embedded Google publish panel with inline OAuth helpers.
- `src/lib/studio.ts` — editor data types, IndexedDB persistence, sample tour generator, `.luxe360.json` backup helpers, XMP prep helpers.
- `src/lib/tour-export.ts` — standalone tour website ZIP (Pannellum bundled).
- `src/components/PanoramaCanvas.tsx`, `HotspotAddonPanel.tsx` — Pannellum wrapper and hotspot inspector.
- Playwright-core and extra deps (leaflet, exifr, @types/leaflet) are installed for planned work but not yet used in `src/`.
- Deliberately not touched during the backend task so that backend work could ship and be verified independently.

### Planned frontend integration (next task — not yet built)

- Rebrand to Panocraft (`index.html`, `package.json` already renamed, README, XMP strings), keeping IndexedDB name and backup compatibility (accept `panocraft-project` + `luxe360-project`).
- `src/lib/router.ts` hash router + route shell: Landing (`#/`), Studio (`#/studio`), Cloud tours dashboard (`#/tours`), Explore (`#/explore`, consuming `GET /api/explore/tours` with local sample fallback), Admin (`#/admin` for admins), Publisher (`#/publisher` once built).
- `src/lib/api.ts` typed fetch wrapper (`credentials: 'include'`, parses `{ error }`), auth panel, cloud tour management (create/upload scenes/publish/unpublish/password/slug/stats/delete), share + embed copy buttons opening `/t/:slug` and `/embed/:slug`.
- Studio "Publish to Panocraft Cloud" flow: upload scenes as `panorama` assets (server dedupes identical content), create/update tour mapped via `localStorage`, publish, open hosted viewer. Local IndexedDB editing remains primary.
- Vite dev proxy `/api`, `/t`, `/embed`, `/pannellum` → `PANOCRAFT_API_URL` (default `http://127.0.0.1:8787`).
- Mobile-friendly responsive editor layout (touch targets, collapsible panels, bottom-sheet inspector, camera/library import).

### Planned Street View Publisher (M1c — not yet built)

Dedicated workspace inspired by Pano.cool's flagship tool, rebuilt with our own code and open-source pieces, with **simple Google Maps publishing**:

- Import 2:1 360° photos (JPG/PNG/WebP preflight, EXIF GPS/heading via `exifr`, IndexedDB persistence).
- Leaflet + OpenStreetMap placement map (drag/click pins, heading dial, floor, symmetric connections, Pannellum walkthrough preview, Nominatim search), plus optional Google place picker.
- Review + publish: per-photo readiness, optional watermark, Google OAuth (GIS token client, memory-only), JPEG derivative with spherical XMP, Street View Publish API upload/create + connections update, per-photo results and Published photos management (status refresh, edit/update masks).
- Optional cloud sync to `/api/publisher/projects`.
- Mobile-optimised flow (map + bottom sheet inspector, large touch controls).

## Legacy identifiers kept intentionally

- IndexedDB `luxe360-studio`, backup format `luxe360-project` (read compatibility), CSS classes `luxe-hotspot*`, internal key names `luxe360-theme`. Visible product naming is moving to Panocraft in the frontend task.

## Testing strategy (current)

- Backend: `npm run server:test` runs `server/test/api.test.ts` with `node:test` via `tsx --test`. Covers:
  - Unit: scrypt hash/verify, signing, slugify, rate limiter, PNG encoder + image dimensions.
  - API end-to-end against a real HTTP server + temp SQLite/uploads dir: health/meta/404, register/login/logout/password change, CSRF/CORS, JSON error, asset validation + dedupe + access + ETag, tour CRUD + sanitisation + ownership isolation, publish + hosted viewer HTML + embed CSP + runtime serving, explore filters/search/wildcards/sort/pagination, visibility rules, password lock/unlock/rotation/removal, slugs/duplicate/delete guards, publisher sync concurrency/ownership/asset checks, admin overview/search/feature/delete.
- Manual browser verification done for the hosted viewer (headless Chrome via playwright-core): scene render, hotspot click scene transition, embed layout, password gate wrong/right flow, no console/page errors.
- Not yet automated: frontend unit/smoke tests (planned alongside frontend work).
