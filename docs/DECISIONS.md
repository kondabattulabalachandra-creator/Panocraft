# Architecture decisions (ADRs)

Short records of choices that matter for future sessions.

## ADR-001 — Keep the app static and local-first (no backend in M1)

- **Status:** superseded by ADR-010 (2026-12-25) — kept for history. Local-first editing remains a core rule; the app gained a self-hostable backend package for cloud features.
- **Context:** Existing app is IndexedDB + static GitHub Pages. Pano.cool is a cloud platform with accounts, storage, collaboration, AI. Building a backend is the largest cost and risk; it is not required to deliver the most important workflow (Street View Publisher), which uses the user's own Google account and runs client-side.
- **Decision:** M1/M2 remain a static SPA. Hosted accounts, cloud sync, gallery publishing and collaboration are deferred to M4 and will be designed behind clear interfaces (storage adapters) so local-first mode continues to work.
- **Consequences:** No cross-device sync or hosted links yet; user data is per-browser profile; backups/export are essential. Third-party network calls are limited to OSM tiles/Nominatim and Google APIs the user enables.

## ADR-002 — Hash routing instead of history routing

- **Status:** accepted (2026-12-25) — implementation planned in M1b
- **Context:** GitHub Pages has no rewrite fallback for SPA paths under `/Panocraft/`. Deep links like `/Panocraft/publisher` would 404 on refresh.
- **Decision:** Routes live in the URL hash (`#/`, `#/studio`, `#/publisher`, `#/explore`). A tiny custom hook (`src/lib/router.ts`) handles navigation; no router dependency.
- **Consequences:** URLs contain `#/`; analytics less pretty; zero server config; deep links and back/forward work everywhere.

## ADR-003 — Leaflet + OpenStreetMap for the publisher map (not Google Maps JS)

- **Status:** accepted (2026-12-25) — implementation planned in M1c
- **Context:** Pano.cool's publisher uses Google Maps (search, place picker). Using Google Maps JS requires an additional API key from every user beyond the OAuth client, and Google's terms complicate open-source usage.
- **Decision:** M1 uses Leaflet + OSM tiles and Nominatim search. Placement/heading/connection logic is map-provider agnostic and stored as lat/lng pairs. Google Maps Place IDs (for linking photos to business listings) remain a Google API concern and are handled in M2 via the Place ID field/picker where a Google Maps API key is configured.
- **Consequences:** Free/open map works out of the box; business place linking limited until M2; OSM tile usage policy applies (attribution kept). Map can be swapped later behind the same data model.

## ADR-004 — Keep IndexedDB database name and backup format ids for continuity

- **Status:** accepted (2026-12-25) — backend side already uses legacy-safe naming; frontend rebrand/format export planned in M1b. Existing data untouched so far.
- **Context:** Renaming the DB or format id would orphan existing users' locally saved tours and backups. Internal names are invisible to users.
- **Decision:** DB stays `luxe360-studio` (bump to v2 additively). Backup export format id becomes `panocraft-project` (v1) but import accepts both `panocraft-project` and `luxe360-project`. File extension becomes `.panocraft.json`. XMP software string and visible branding become Panocraft.
- **Consequences:** Zero data loss for existing users; docs mention both; old files still import.

## ADR-005 — One dedicated Publisher workspace instead of the old "Google publishing" tab in Studio

- **Status:** accepted (2026-12-25) — NOT YET IMPLEMENTED (planned M1c; the old embedded Google tab is still in `src/App.tsx`)
- **Context:** The old tab only listed scenes with lat/lng fields and a publish button, with no map, EXIF, heading, floor, connections, preview or published management. Pano.cool treats publishing as a first-class tool with its own 3-step workflow and entry from the editor.
- **Decision:** Extract publishing into `src/publisher/` at `#/publisher`; Studio hands off scenes via IndexedDB (`handoff`) and the user is navigated there. Google helpers move to `src/lib/google.ts`.
- **Consequences:** Clean separation of concerns; Publisher works standalone with dropped files; Studio no longer carries OAuth code.

## ADR-006 — Connections are stored symmetrically as an adjacency list on photos

- **Status:** accepted (2026-12-25) — NOT YET IMPLEMENTED (planned M1c; backend publisher sync already accepts `photos[].connections`)
- **Context:** Street View connections are bidirectional; Studio hotspots are directional per scene. Pano.cool exposes "Connected photos" as a symmetric checkbox list.
- **Decision:** `PublisherPhoto.connections: string[]` holds ids and `toggleConnection` always updates both photos. Studio handoff unions all navigate hotspots between scene pairs (both directions). The publish step derives Google `connections` per created photo from this list; the API is updated per photo.
- **Consequences:** Simpler invariants; removing a photo must remove its id from others' connections (enforced by helper).

## ADR-007 — EXIF/XMP parsing with `exifr`

- **Status:** accepted (2026-12-25) — NOT YET IMPLEMENTED (planned M1c; dependency installed)
- **Context:** 360 cameras embed GPS, heading (GPSImgDirection or XMP GPano PoseHeadingDegrees) and orientation metadata. Writing a robust TIFF/EXIF parser is error-prone.
- **Decision:** Use `exifr` to read metadata on import in a try/catch; missing/broken metadata never blocks import. GPS origin is stored on the photo so "Reset to photo's GPS" works after edits.
- **Consequences:** Small dependency added; test fixtures for EXIF needed in M2.

## ADR-008 — Google publishing payload preparation lives in `lib/google.ts` as pure/testable steps

- **Status:** accepted (2026-12-25) — NOT YET IMPLEMENTED (planned M1c; helpers currently live inline in `src/App.tsx`)
- **Context:** The upload flow mixes canvas work, binary XMP injection, API requests and UI progress. Bugs are costly (partial publishes).
- **Decision:** Separate pure builders (`createXmp`, `injectXmp`, `buildPose`, `buildPhotoCreateBody`, `buildConnectionsUpdateBody`) from IO (`requestGoogleToken`, `googleApiRequest`, `prepareGoogleInput`). Publisher orchestrates per-photo and records IDs as soon as Google returns them so retries skip created photos.
- **Consequences:** Unit-testable without network; partial failure recovery; no duplicate photo creation on retry.

## ADR-009 — Explore in M1 is a local sample-tour preview, not a hosted gallery

- **Status:** superseded by ADR-012 (2026-12-25) — the backend now provides a real Explore API; the planned Explore page will use it with a local sample fallback for static-hosted builds where no API is configured.
- **Original decision:** `#/explore` offers sample walkthroughs built in-browser (using the sample generator) with a read-only tour viewer and a CTA to open them in Studio. It is clearly labelled as sample tours.
- **Consequences (historical):** No user-generated public gallery yet; roadmap M4 covers hosted Explore.

## ADR-010 — Add a self-hostable Node backend package (`server/`) for cloud features

- **Status:** accepted (2026-12-25) — implemented and pushed (supersedes ADR-001)
- **Context:** Accounts, hosted tour links, embeddings, password-protected tours, a real Explore gallery and Publisher cloud sync require server-side state. Pano.cool is a cloud platform; matching its architecture with open-source pieces is the user's explicit direction. At the same time, local-first editing must keep working and the frontend must remain deployable as a static GitHub Pages site.
- **Decision:** Add a separate `server/` package in the same repository, using only open-source dependencies: Express 5 + TypeScript (`tsx`), Node's built-in `node:sqlite`, Multer, Zod, `image-size`, Pannellum. SQLite file + local blob directory under a data dir. The server can also serve the built frontend (`dist/`) so a single process can host the whole platform; when absent it exposes only the API/viewer. Frontend stays static and calls the API via `PANOCRAFT_API_URL` / same-origin.
- **Consequences:** One repository, two deployables. Backend is horizontally scalable only within SQLite/local-disk limits (fine for self-hosting/community scale; a Postgres/object-storage adapter is future work). Frontend integration is a separate task (M1b) so backend could ship and be verified on its own.

## ADR-011 — Auth & security model for the backend

- **Status:** accepted (2026-12-25) — implemented
- **Context:** Need safe password auth and API protection without external identity services for self-hosted use.
- **Decision:** Passwords hashed with `scrypt` and per-user salts; session tokens are 256-bit random values stored as SHA-256 hashes; cookie `pc_session` is `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true`; 30-day expiry. CSRF protection via Origin check on all non-GET requests plus CORS allowlist with credentials (no tokens in localStorage). Sliding-window rate limits on register/login/upload/unlock. Password change revokes all sessions and sets a new cookie. Admin is a `role` on users (seed account is admin).
- **Consequences:** No JWT/third-party auth dependency; sessions survive server restarts in SQLite. No email verification/password-reset email in v1 — documented limitation.

## ADR-012 — Cloud tours, hosted Pannellum viewer, password gate and Explore (supersedes ADR-009)

- **Status:** accepted (2026-12-25) — backend implemented; frontend consumers planned (M1b)
- **Context:** Pano.cool hosts tours at share links and in an Explore gallery. We need equivalent capability under our own URLs and design.
- **Decision:** Tours store sanitized scene JSON referencing uploaded panorama assets. Publishing requires at least one scene. Hosted pages are server-rendered HTML at `/t/:slug` and `/embed/:slug` that load Pannellum + a JSON config from `/api/public/tours/:slug/config`; scenes stream through public endpoints that enforce password lock state. Hotspots are rendered as custom pill controls via Pannellum's `createTooltipFunc` with DOM APIs. Password protection uses scrypt hash + `password_updated_at` version; unlocking sets an HMAC-signed `pc_tour_<id>` cookie (12 h) bound to the version, so changing/removing the password invalidates prior unlocks. Explore lists published + public + non-password tours only; `unlisted` is link-only; `private` is never public. Direct asset URLs become public only when used by a published, public/unlisted, non-password tour, and password-protected tours never expose them.
- **Consequences:** Simple, fast viewer with no per-tour build step. Embeds allow framing (`frame-ancestors *`) while hosted pages restrict frame ancestors to self. Cache busting via `?v=updated_at` on scene URLs. Multi-resolution tiling is future work.

## ADR-013 — Publisher cloud sync uses `clientId` + optimistic revision concurrency

- **Status:** accepted (2026-12-25) — backend implemented; frontend sync planned (M1c)
- **Context:** The Street View Publisher workspace is local-first with IndexedDB; optional cross-device sync must not silently overwrite another device's edits, and photos reference large originals that must sync too.
- **Decision:** `publisher_projects` is owner-scoped and keyed by a client-generated `clientId`; each save increments `revision`. Clients send `baseRevision`; mismatch returns `409 revision_conflict` with the latest `details.current` so the UI can show/rebase. `force: true` is an explicit override. Photo entries may reference uploaded assets via `assetId`; the server validates ownership of every referenced asset and returns resolved asset metadata with each project. Asset deletion is blocked while referenced. Upsert payloads are capped (500 photos, ~2 MB metadata).
- **Consequences:** Frontend must store `revision` alongside its local project and handle 409 gracefully. The server never calls Google; it only stores publisher project state.

## ADR-014 — Demo content is generated in pure TypeScript (PNG encoder + equirectangular painter)

- **Status:** accepted (2026-12-25) — implemented
- **Context:** Seed/demo tours should work offline with no external image tools, downloads or licensing issues, and generate real 2:1 panoramas that exercise the validation pipeline.
- **Decision:** `demo-images.ts` encodes RGBA PNGs with `node:zlib` + CRC32 and paints stylised 3072×1536 equirectangular scenes (sky/sun/ridge/ground, arch "portal" landmarks, posts, vignette) with deterministic parameters per theme. `seed.ts` reuses the normal asset + tour + publish pipeline, so demo content satisfies the same rules as user content. Seeding is idempotent; `--force` recreates demo tours and resets the demo admin password. Seed credentials come from `PANOCRAFT_SEED_*` env vars with documented local defaults.
- **Consequences:** No binary demo images are committed; seed takes ~9 s and writes ~5.5 MB of PNGs. `seed.ts` connects to the configured database directly and must not be run against production with default passwords.

## ADR-015 — Clean-room Pano.cool research via CraftAnything; own tool aimed to exceed it

- **Status:** accepted (2026-12-25)
- **Context:** The user wants Panocraft to adopt Pano.cool's publicly observable architecture/technologies and become better: modern features, mobile-friendly editing and simple Google Maps publishing. Copying Pano.cool code/assets/branding is off-limits.
- **Decision:** Use CraftAnything as a research analyst on public pages only (captures in `../Panocraft-research/`), documenting workflows, feature sets, API hints and responsive patterns. The primary coding agent implements everything originally with open-source libraries (Pannellum, Leaflet/OSM, exifr, JSZip, Express/SQLite, Google's public Street View Publish API via the user's own OAuth client).
- **Consequences:** Research is evidence-based and separated from implementation. Feature parity is tracked in `docs/ROADMAP.md`; differentiators explicitly include mobile-first editing, offline-capable local-first mode, password-protected hosted tours, fast embeds and a free/open self-hosted backend.
