# Panocraft

**Create. Connect. Explore. Publish.**

Panocraft (formerly Luxee360 Studio) is an open-source-friendly, self-hostable 360° platform: a local-first virtual-tour editor, a cloud backend with hosted 360° tour pages and an Explore gallery, and — in active development — a Pano.cool-style **Street View Publisher** with simple Google Maps publishing and a mobile-friendly editor.

The live static site is <https://kondabattulabalachandra-creator.github.io/Panocraft/> (currently still showing the original Luxee360 Studio UI while the platform frontend is being integrated — see [Roadmap](docs/ROADMAP.md)).

> **Project status (2026-12-25):** the backend foundation is shipped and tested (`server/`, v0.2.0). The frontend is still the original Luxee360 Studio baseline; the next task connects it to the backend, rebrands it to Panocraft, adds a Cloud dashboard + Explore + mobile-friendly editing, and then builds the dedicated Street View Publisher. See [AGENTS.md](AGENTS.md) for full state.

## What it does today

### Local-first Studio (frontend, existing baseline)

- Import multiple JPG/JPEG, PNG, and WebP equirectangular panoramas; inspect dimensions and aspect ratios.
- Arrange, rename, remove, and select the start scene.
- Place, label, connect, reposition, duplicate, and delete navigation hotspots with pitch/yaw coordinates.
- Preview scene-to-scene navigation in an interactive Pannellum viewer.
- Undo/redo edits with keyboard shortcuts; autosave projects and original image blobs in IndexedDB (`luxe360-studio`).
- Export/import `.luxe360.json` project backups and export standalone tour ZIPs.
- Dark/light themes; optional embedded Google Street View Publish tab (user's own OAuth client).
- No account, upload or paid API needed for editing.

### Backend (new, shipped in `server/`)

- Accounts with scrypt password hashing, server-side sessions (`pc_session` HttpOnly cookie), CSRF origin guard, CORS allowlist and rate limits.
- Image uploads with JPG/PNG/WebP magic-byte validation, panorama 2:1 preflight, SHA-256 dedupe and safe blob storage.
- Cloud tours: create/edit/publish/unpublish/duplicate/delete, custom slugs, password protection, view + embed analytics.
- Server-rendered Pannellum **hosted viewer** at `/t/:slug` and **embed** at `/embed/:slug` with hotspot pills, scene navigation, fullscreen and password gate.
- Explore API: published public tours by category, search, trending/newest/featured sorting and pagination.
- Publisher project cloud sync with optimistic concurrency (built for the upcoming Street View Publisher workspace).
- Admin API (overview, moderation, featured tours).
- Demo seed with 4 generated public tours and an admin account.
- 13 passing automated end-to-end tests.

Full backend API and config reference: [`server/README.md`](server/README.md).

### In development (next tasks)

- Rebrand + hash-routed platform shell: Landing, Explore, Cloud tours dashboard, Admin.
- Studio "Publish to Panocraft Cloud" and hosted share/embed links.
- Mobile-friendly editor layout.
- Dedicated **Street View Publisher** (map placement, EXIF/heading, connections, preview, Google Street View Publish API upload, published photo management) — own clean-room implementation inspired by public Pano.cool workflows, with simple Google Maps publishing.

See [docs/ROADMAP.md](docs/ROADMAP.md) for milestones and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how everything fits together.

## Requirements

- Node.js **22.5+** (Node 24 recommended; the backend uses built-in `node:sqlite`).
- npm 10+.
- Browser with IndexedDB, Canvas, Blob and WebGL support.

## Local development

Frontend:

```bash
npm ci
npm run dev            # Vite dev server under /Panocraft/
```

Backend (in a second terminal):

```bash
npm --prefix server install
npm run server:seed    # creates demo admin + 4 public demo tours (idempotent)
npm run server:dev     # http://127.0.0.1:8787
```

Try the backend right away:

- Hosted demo tour: <http://127.0.0.1:8787/t/lakeside-glass-pavilion>
- Embed demo: <http://127.0.0.1:8787/embed/lakeside-glass-pavilion>
- Explore API: <http://127.0.0.1:8787/api/explore/tours>
- Health: <http://127.0.0.1:8787/api/health>
- Demo account (from seed): `admin@panocraft.local` / `PanocraftDemo1` — override with `PANOCRAFT_SEED_*` env vars before seeding anything public.

The backend can also serve the built frontend from one process: `npm run build` then `npm run server:start` and open <http://127.0.0.1:8787/Panocraft/>.

## Verification

```bash
npm run typecheck                       # frontend TypeScript
npm run build                           # production frontend build -> dist/
npm run server:typecheck                # backend TypeScript
npm run server:test                     # backend unit + end-to-end API suite (13 tests)
```

The backend tests start a real HTTP server on an ephemeral port with a temporary SQLite database and uploads directory; they never touch Google or the network. Google publishing flows will always be tested up to (not including) real Google network calls.

## Production / deployment

- **Frontend:** `.github/workflows/static.yml` builds `dist/` and deploys to GitHub Pages at `/Panocraft/` (hash routing avoids server rewrite rules).
- **Backend:** any Node 22.5+ host that can run a single process with persistent disk. Build the frontend, run the server behind an HTTPS reverse proxy, set `PANOCRAFT_PUBLIC_URL`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`, a strong `PANOCRAFT_SECRET`, and back up `PANOCRAFT_DATA_DIR`. See [`server/README.md`](server/README.md#deploying).

## Saving and privacy

- Local Studio projects and original images live in the browser's IndexedDB. Clearing site data or switching browsers loses them — export a `.luxe360.json` backup regularly.
- Nothing is uploaded to Panocraft Cloud until the user explicitly signs in and publishes/uploads.
- The backend stores only what is uploaded: account email/name, hashed password, tour metadata, uploaded images and (optionally) publisher project metadata. Session cookies are HttpOnly; tour-unlock cookies are signed HMAC tokens.
- Google OAuth access tokens are kept in memory only (never persisted). Never paste a client secret into the app.

## Google Street View publishing (current embedded panel + upcoming Publisher)

Google publishing is distinct from Panocraft Cloud and static export, and is optional. It requires the user's own Google Cloud project, Street View Publish API enablement, OAuth consent setup, a public OAuth web client ID, and the exact deployed origin registered as an authorized JavaScript origin. Each scene needs valid latitude/longitude and a true 2:1 full-sphere equirectangular source.

The current baseline Studio has an embedded Google tab; the upcoming dedicated Street View Publisher will provide the full Pano.cool-style workflow (import → map/heading/connections → review → publish → published management). Photo Sphere XMP metadata is added to a JPEG derivative; metadata cannot make a partial or ordinary photo into a real 360° panorama. Google may reject, process later, or not surface submitted images — confirm final status in Google Maps/Street View.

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
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — actual backend architecture + planned frontend integration.
- [docs/DECISIONS.md](docs/DECISIONS.md) — architecture decision records.
- [server/README.md](server/README.md) — backend quick start, configuration, API overview, security, deployment.
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md), [docs/FEATURE_GAP_MATRIX.md](docs/FEATURE_GAP_MATRIX.md) — legacy baseline user docs (to be refreshed with the frontend rebrand).

## License and notices

No license has been selected yet for Panocraft's original source or brand assets; do not assume they are released under an open-source license. Bundled third-party components (Pannellum, Express, Zod, Multer, image-size, Leaflet, JSZip, exifr, etc.) keep their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (backend dependency notices to be appended there as frontend integration lands).
