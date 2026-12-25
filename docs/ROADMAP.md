# Panocraft Roadmap

**Product vision:** Panocraft — Create. Connect. Explore. Publish.
**Reference:** Pano.cool publicly observable workflows and architecture, researched via CraftAnything (`../Panocraft-research/`). Own implementation only.
**User direction (2026-12-25):** match Pano.cool's architecture/technologies with our own tool, then make it better — modern features, mobile-friendly editing, and simple publishing to Google Maps like Pano.cool.

Status legend: ✅ shipped & verified · 🟡 partial / in progress · ⬜ not started · 🧭 proposed

## M0 — Discovery & baseline ✅ (2026-12-25)

- Cloned and audited the original Luxee360 Studio codebase (React 19 + Vite + Pannellum + IndexedDB + JSZip).
- CraftAnything research captured Pano.cool public pages: home, Street View Publisher tool page, Studio product page, pricing, free tools, gallery, design editor (screenshots at 1440/768/390 + page HTML); extracted public docs (street_view_publisher, knowledge base, virtual_tour_studio, free_tools).
- Baseline `npm run typecheck` and `npm run build` pass.

## M1a — Backend platform foundation ✅ (2026-12-25)

Self-hostable backend package `server/` (Express 5 + TypeScript + `node:sqlite` + Multer + Zod + image-size + Pannellum). Shipped and verified:

- **Accounts & security:** register/login/logout/me/rename/change password; scrypt hashing; hashed session tokens; `pc_session` HttpOnly cookie; Origin-based CSRF guard; CORS allowlist; rate limits; admin role.
- **Assets:** multipart upload for `panorama`/`publisher`/`image`; magic-byte JPG/PNG/WebP validation; dimension + aspect-ratio rules; SHA-256 dedupe per owner/kind; atomic blob writes; ETag/304 streaming; access rules (public only when used by a published, public/unlisted, non-password tour).
- **Cloud tours:** CRUD with sanitisation; publish/unpublish; unique slugs + custom slug with suggested alternative; duplicate; deletion; 30-day view/embed stats + referrers; password protection; explore filters/search/sort/pagination; categories.
- **Hosted viewer & embed:** server-rendered Pannellum pages `/t/:slug` and `/embed/:slug` with dark glass UI, custom hotspot pills, scene navigation, fullscreen, password gate, error/private pages. Verified in headless Chrome (scene render, hotspot click → scene change, embed, wrong/right password, no console errors). View counting on page render.
- **Publisher cloud sync:** owner-scoped projects keyed by `clientId` with `revision`/`baseRevision` optimistic concurrency (`409 revision_conflict` + `details.current`), asset ownership validation, 409 asset-in-use guard, project limits.
- **Explore API:** published + public + non-password tours; category filter; escaped-LIKE search over title/description/tags/owner; `trending` (featured → views → recency), `newest`, `featured`; categories with counts.
- **Admin API:** overview totals/storage/views, tour search, featured toggle, moderation delete.
- **Demo content:** pure-TypeScript PNG encoder + equirectangular painter; idempotent seed with demo admin + 4 published public tours (11 panoramas, 3072×1536 PNG generated in ~9 s) and bidirectional hotspots.
- **Tests:** `server/test/api.test.ts` — 13/13 passing (unit + end-to-end API/HTTP), no external network/Google calls.
- **Docs:** `server/README.md` (quick start, env, API reference, security, deployment, limitations); architecture/decisions/AGENTS reconciled.

## M1b — Frontend platform integration 🟡 NEXT TASK

Connect the existing editor to the new backend, rebrand and give Panocraft a real platform shell. Not started; the frontend is still the untouched Luxee360 Studio baseline.

- Rebrand visible identity to Panocraft (`index.html` title/meta, header/brand, backup export filename/format id `panocraft-project` while importing legacy `luxe360-project`, XMP software string); keep DB name `luxe360-studio` and legacy keys.
- Hash router + app shell: Landing (`#/`), Studio (`#/studio`), Explore (`#/explore`), Cloud tours dashboard (`#/tours`), Admin (`#/admin`).
- API client (`src/lib/api.ts`) with credentials, error parsing; Vite dev proxy `/api`, `/t`, `/embed`, `/pannellum` → `PANOCRAFT_API_URL` (default `http://127.0.0.1:8787`).
- Landing page (Create. Connect. Explore. Publish.) with live Explore highlights and CTAs.
- Explore page using `GET /api/explore/tours` (filters, search, sort, pagination, category chips) with opening hosted viewer `/t/:slug`; sample-tour fallback when the API is unreachable so the static GitHub Pages build still works.
- Cloud dashboard: sign in/register panel, tour list with status/visibility/views, publish/unpublish, password set/remove, slug edit, duplicate, delete, stats (views by day, embed views, referrers), share + embed copy buttons; admin section for admins.
- Studio → "Publish to Panocraft Cloud": upload each scene as a `panorama` asset (dedupe), create cloud tour (or update mapped tour), publish, open hosted viewer; local IndexedDB editing remains primary.
- Responsive/mobile-friendly Studio layout pass: collapsible side panels/bottom sheets, touch-friendly hotspot placement, camera/library import, usable at 390 px and tablet widths.
- Extend verification: frontend typecheck/build + headless browser smoke run against local backend (sign-in, create draft, publish, open `/t/:slug`, explore listing). Update README/USER_GUIDE.

## M1c — Street View Publisher MVP (Pano.cool-style, Google Maps publishing) ⬜

Flagship workspace at `#/publisher`, own implementation of the publicly observed workflow, mobile-friendly, with **simple Google Maps publishing**:

- Step 1 — Add 360° photos: drag/drop or picker; JPG/PNG/WebP; 2:1 preflight; minimum-size warning; EXIF GPS/heading extraction (`exifr`); local IndexedDB persistence; reorder/remove.
- Step 2 — Location & heading: Leaflet map (OpenStreetMap), numbered pins, drag-to-place, click-to-place, paste `lat, lng`, heading dial/slider, "match a view" map click, reset to camera GPS, floor level, Nominatim place search, fit-all, undo/redo, symmetric connection picker, Pannellum walkthrough preview with connection arrows.
- Step 3 — Review & publish: per-photo readiness, optional Panocraft watermark, guided Google OAuth setup (user's own web client ID, token in memory only), JPEG derivative with spherical XMP + heading + floor via canvas, Street View Publish API upload/create + connections update, batch progress, per-photo results, skip already-published photos.
- Published tab: list of local publications grouped by day, share links, status refresh via Google API, open in Google Maps.
- Studio handoff ("Publish to Google Street View") importing 2:1 scenes, headings, coordinates and symmetric connections.
- Mobile flow: map + bottom-sheet inspector, large touch targets, camera roll import.
- Automated tests stop before any real Google network call.
- CraftAnything research pass before building: document Pano.cool's publisher architecture hints (Google Publish API flow, required fields, place linking, quotas) and mobile UX patterns in `docs/research/`.

## M2 — Better than Pano.cool / parity+ ⬜

- Google Maps place picker (Place IDs) for batch/per photo; place-restriction warnings.
- Edit published photo (move, turn, reconnect, change floor via `updateMask`), replace (delete + republish), delete with confirmation.
- Batch publish summary dialog; richer watermark options (custom logo upload, size, persisted).
- Multiple publisher projects + project switcher; optional cloud sync via `/api/publisher/projects`.
- Stronger EXIF (XMP PoseHeadingDegrees, GPSImgDirectionRef true/magnetic, altitude, capture time); helpful "no GPS" guidance.
- Keyboard/accessible map editing and heading controls; ARIA for markers; focus management.
- Local deterministic "Auto Connect" assistant (proposes connections from relative positions/headings; user review before applying) — optional, no external AI dependency.
- Photo editor before publish: blur areas, text, icons (client-side canvas).
- Modern differentiators over Pano.cool: offline-capable PWA editing, mobile-first publisher, password-protected hosted tours (already in backend), fast embed viewer, clean share controls.

## M3 — Virtual Tour Studio upgrades ⬜

Existing baseline features already in Studio: multi-scene import, reorder, start scene, hotspot placement, label/action options, preview, undo/redo, autosave, backup import/export, standalone ZIP export, dark/light themes, embedded Google tab.

Next:

- Share & publish integration with Panocraft Cloud (M1b) plus QR codes for share links.
- Rich hotspots/popups (callouts with images/galleries/video), hotspot presets and cross-scene copy/paste.
- Tour chrome options: scene menu style, title bar, logo/branding, background audio, autoplay/auto-rotate, little-planet intro (viewer settings partly supported by backend already: `autoRotate`, `showControls`, `startSceneId`).
- Elements manager, batch scene rename/duplicate/replace-photo, scene descriptions and thumbnails.
- Snapshot: turn a view into a social-ready image with templates and QR code.
- Floor plans & minimap; before/after comparisons; slideshow mode; deep links.
- Multi-language tours (scene names/labels/UI strings) in hosted viewer.
- Local tours manager: multiple local tours (list/duplicate/delete/rename with covers) instead of single IndexedDB current-project record.
- Export upgrades: offline/PWA package options; keep standalone ZIP fast.

## M4 — Platform growth ⬜

- Teams/workspaces, roles, comments/collaboration on cloud tours.
- Custom domains/white-label, richer analytics integrations.
- Tours/Explore curation: likes, categories management UI, featured collections.
- Pricing/plans if commercialised (publisher free tier with optional watermark etc.).
- Deployment hardening: HTTPS reverse-proxy recipe, backups, password reset/email verification, optional object storage/MySQL-Postgres adapter for horizontal scaling.
- Multi-resolution hosted panoramas/tiles and thumbnails for faster large-tour loading.

## M5 — Free tools suite 🧭

Client-side, no-upload utilities in our own implementations:

- Panorama re-center (initial yaw) and horizon/roll helper.
- Metadata fixer (inject/repair GPano XMP for Google/Facebook).
- Reframe / Snap (flat image from 360 view, social layouts).
- Lossless image compressor (JPEG/PNG/WebP).
- Sphere ⇄ cube faces converter.
- 360 video + GPX mapper (feasibility research).

## Cross-cutting engineering work

- **Testing:** keep `server/test/api.test.ts` green; add frontend tests (router, sanitizers, backup compat, API client) and a Playwright-core smoke suite (landing → studio → cloud publish → hosted viewer → explore) using system Chrome; keep Google calls mocked/stopped before network.
- **Design system:** tokens for colours/space/radius/type, consistent focus states, reduced-motion support, accessible dialogs (focus trap, Esc), mobile QA at 390 / 768 / 1440.
- **Performance:** lazy-load Leaflet/Pannellum in Publisher, route-level code splitting, image thumbnails; hosted viewer tile/multires later.
- **Privacy & security:** strict URL validation, blob URL revocation, backup size/sanity guards, CSP headers, no tokens in storage/logs, no secrets in repo.
- **Observability:** error boundaries, diagnostics bundle without photo data.

## Immediate next tasks

1. Read `AGENTS.md`, this roadmap, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`. Run `npm run server:test`, `npm run typecheck`, `npm run build`.
2. **Start M1b** (frontend integration + rebrand + Cloud dashboard + Explore API + mobile-friendly Studio pass + Vite proxy), verify in browser, commit and push to `main`, then remind the user.
3. **Then M1c** — Street View Publisher with simple Google Maps publishing; use CraftAnything to research any remaining public workflow/architecture details before implementing; ask the user for Google OAuth credentials only when actually testing live Google authorization.
4. Keep backend tests green and docs truthful as each slice ships.
