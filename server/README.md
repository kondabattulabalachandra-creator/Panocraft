# Panocraft server

Self-hostable backend for Panocraft — accounts, cloud tour storage, hosted 360° viewer pages, embed pages, password-protected tours, Explore gallery and Publisher project sync. Built with open-source packages only: Express 5, Zod 4, Multer, image-size, Pannellum and Node's built-in SQLite (`node:sqlite`).

The frontend keeps working fully offline/local-first (IndexedDB). The server is an optional cloud layer: nothing is uploaded until the user signs in and publishes.

## Requirements

- Node.js **22.5+** (24 recommended — `node:sqlite` is used; on Node 22 it may print an experimental warning)
- npm 10+

## Quick start

```bash
cd server
npm install
cp .env.example .env      # optional; sensible defaults apply without it
npm run seed              # creates admin@panocraft.local + 4 public demo tours
npm run dev               # http://127.0.0.1:8787  (tsx watch)
```

Demo account created by `npm run seed` (override with `PANOCRAFT_SEED_EMAIL`, `PANOCRAFT_SEED_PASSWORD`, `PANOCRAFT_SEED_NAME`):

- Email: `admin@panocraft.local`
- Password: `PanocraftDemo1`

`npm run seed -- --force` recreates the demo tours (deleting and re-inserting them) and resets the demo admin password. Seeding is idempotent and generates all demo panorama PNGs in pure TypeScript (no external image tools or downloads).

Run the test suite:

```bash
npm test            # node:test via tsx — end-to-end API suite, no network/Google calls
npm run typecheck
```

When the repository root has a production build in `dist/`, the server automatically serves it at `/Panocraft/` (so one process can host both the app and the API). The server also serves Pannellum at `/pannellum/*` for the hosted tour viewer.

## Configuration

Environment variables (see `.env.example`):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8787` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address |
| `PANOCRAFT_DATA_DIR` | `server/data` | Directory for SQLite DB, uploads, generated secret |
| `PANOCRAFT_DB_FILE` | `<dataDir>/panocraft.sqlite` | SQLite file override |
| `PANOCRAFT_SECRET` | auto-generated in `<dataDir>/secret.key` | HMAC secret for tour unlock cookies |
| `PANOCRAFT_PUBLIC_URL` | derived from request | Public origin used in share/embed URLs (set this in production, e.g. `https://panocraft.example`) |
| `CORS_ORIGINS` | localhost:5173/4173/4310 + `https://kondabattulabalachandra-creator.github.io` | Browser origins allowed to call the API with credentials |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS |
| `COOKIE_SAMESITE` | `lax` | Cookie policy for session and tour-unlock cookies: `lax` or `none`; `none` requires `COOKIE_SECURE=true` (otherwise the server warns and falls back to `lax`) |
| `TRUST_PROXY` | `false` | Set `true` behind one reverse proxy |
| `MAX_UPLOAD_MB` | `64` | Maximum image upload size |
| `PANOCRAFT_WEB_DIR` | auto-detected `../dist` | Built frontend directory to serve |
| `PANOCRAFT_ADMIN_EMAILS` | empty | Extra emails promoted to admin (informational) |

## Storage model

- SQLite tables: `users`, `sessions`, `assets`, `tours`, `tour_views`, `publisher_projects` (schema version via `PRAGMA user_version`).
- Uploaded images live under `<dataDir>/uploads/blobs/<sha256>.<ext>`. Identical content from the same owner and kind is deduplicated to one asset row and one blob. Writes are atomic (temp file + rename).
- `assets.is_public` is recomputed from published, non-password tours with `public`/`unlisted` visibility. Password-protected tours never expose direct `/api/assets/:id` URLs; their scenes stream only through the unlock-checked public endpoint. Unreferenced assets remain private to their owner (and admins).
- Uploaded images are validated by magic bytes (JPEG/PNG/WebP only — SVG is rejected), decoded dimensions and aspect ratio. `panorama` assets need width ≥ 1024 and ratio 1.9–2.1; `publisher` photos need width ≥ 512 and ratio 1.8–2.2; `image` is any valid raster image. Max width/height 16384 px.

## Security model

- Passwords hashed with `scrypt` (random per-user salt); comparison is constant-time.
- Sessions: random 256-bit tokens, stored server-side as SHA-256 hashes, 30-day expiry, cookie `pc_session` (`HttpOnly`, `SameSite` from `COOKIE_SAMESITE` — `Lax` by default, `Path=/`, `Secure` when `COOKIE_SECURE=true`). Changing the password revokes all sessions. The tour-unlock cookie uses the same policy.
- CSRF: browsers send `Origin` on cross-origin mutations; requests with a foreign `Origin` are rejected with `403 bad_origin`. CORS is allowlisted and credentials-enabled only for configured origins/same host.
- Sliding-window rate limits for register, login, asset upload and tour unlock.
- Output encoding in the server-rendered viewer; JSON state embedded in `<script type="application/json">` with `<` escaped. Scene images and URLs are sanitized server-side (`http`/`https` only; data URLs only for safe base64 images; safe colors only).
- Error contract: `{ "error": { "code", "message", "details?" }, "requestId" }`.

## API overview

All routes are under `/api`. Authentication uses the `pc_session` cookie (send `credentials: 'include'` from the browser). Errors use the contract above.

### Meta

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Liveness + database status |
| `GET` | `/api/meta` | Version, tagline, categories, limits, feature flags |

### Auth (`/api/auth`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `POST` | `/register` | `{ email, name, password }` | Password: ≥ 8 chars with letter + number; sets session cookie; 409 if email exists |
| `POST` | `/login` | `{ email, password }` | Sets session cookie; 401 `invalid_credentials` |
| `POST` | `/logout` | — | Destroys session, clears cookie |
| `GET` | `/me` | — | `{ user, stats }` (`user` is `null` when signed out) |
| `PATCH` | `/me` | `{ name }` | Rename |
| `POST` | `/password` | `{ currentPassword, newPassword }` | Revokes other sessions and issues a fresh cookie |

### Assets (`/api/assets`)

| Method | Path | Description |
|---|---|---|
| `POST` | `/` | `multipart/form-data`, single `file` field, `?kind=panorama\|publisher\|image` (default `image`). Returns `201 { asset }` |
| `GET` | `/:id` | Streams the image (ETag / `If-None-Match` supported). Public when used by a published non-password public/unlisted tour; otherwise owner/admin only |
| `DELETE` | `/:id` | Owner only; `409 asset_in_use` (details include the referencing tour or publisher project) while in use |

Asset object: `{ id, kind, filename, mime, bytes, width, height, sha256, url, createdAt }`.

### Tours (`/api/tours`, auth required)

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | List the signed-in user's tours with counts and share URLs |
| `POST` | `/` | Create a draft. Body: `title`, optional `description`, `category`, `tags[]`, `visibility` (`private` default), `scenes[]`, `settings { autoRotate, showControls, startSceneId }`, `coverAssetId`, `slug` |
| `GET` | `/:id` | Full tour detail (owner or admin) |
| `PUT` | `/:id` | Partial update of any create field |
| `DELETE` | `/:id` | Delete tour and recompute asset visibility |
| `POST` | `/:id/publish` | Requires ≥ 1 scene and a valid start scene; sets `status: 'published'` |
| `POST` | `/:id/unpublish` | Back to draft |
| `POST` | `/:id/password` | `{ password: string \| null }` (4–128 chars when set) |
| `PATCH` | `/:id/slug` | `{ slug }`; returns `409 slug_taken` with `details.suggested` when taken |
| `POST` | `/:id/duplicate` | Copy as a draft titled `"<title> copy"` |
| `GET` | `/:id/stats` | `{ totalViews, embedViews, last30Days, series[30], referrers[] }` |

Each scene: `{ id?, name?, assetId, heading?, latitude?, longitude?, hotspots?[] }`. `assetId` must reference a `panorama` asset owned by the caller. `latitude` and `longitude` must be supplied together. Hotspots use the Studio shape (`id, label, yaw, pitch, action: 'navigate'|'url'|'info'|'none', targetSceneId, actionUrl, actionInfo, icon, tint, width, ...`); server sanitizes labels, colors, URLs and drops navigate targets pointing at missing scenes.

#### Visibility rules

- Public reachability requires `status = 'published'` **and** visibility `public` or `unlisted`.
- `public` + published + no password → listed in Explore, direct asset URLs public.
- `unlisted` + published → reachable via `/t/:slug` and `/embed/:slug`, not listed in Explore.
- `private` + published → 404 for the public viewer/API.
- Any password-protected tour → public config returns `{ locked: true }`, scene images/cover require an unlock cookie, excluded from Explore and from public asset access.

### Public & Explore

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/explore/tours?category=&q=&sort=trending\|newest\|featured&page=&limit=` | Paginated public gallery `{ items, page, limit, total, totalPages, hasMore }` |
| `GET` | `/api/explore/categories` | Category list with published-tour counts |
| `GET` | `/api/public/tours/:slug/config` | `{ locked: true, ... }` or full title/scenes/hotspots/start/settings |
| `GET` | `/api/public/tours/:slug/scenes/:sceneId/image` | Streams the panorama (unlock-checked; 403 `password_required` while locked) |
| `GET` | `/api/public/tours/:slug/cover` | Cover image (unlock-checked) |
| `POST` | `/api/public/tours/:slug/unlock` | `{ password }` → sets `pc_tour_<tourId>` HMAC cookie (12 h, tied to password version) |

### Hosted viewer pages

| Path | Description |
|---|---|
| `GET /t/:slug` | Server-rendered full-screen Pannellum tour viewer with hotspot pills, scene navigation, password gate, fullscreen button. Counts a view. |
| `GET /embed/:slug` | Embeddable variant (no Panocraft brand/footer, `Content-Security-Policy: frame-ancestors *`). Counts an embed view. |
| `GET /pannellum/*` | Pannellum JS/CSS runtime. |

### Publisher sync (`/api/publisher`, auth required)

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects` | List the user's cloud publisher projects + limits |
| `GET` | `/projects/:id` | Full project with resolved asset metadata |
| `POST` | `/projects` | Create or update by `clientId`. Body: `{ clientId, name, baseRevision?, force?, data }`; `data.photos[]` (max 500) may reference uploaded `assetId`s owned by the caller |
| `DELETE` | `/projects/:id` | Delete a cloud publisher project |

Concurrency: update requires `baseRevision` equal to the current revision; mismatch returns `409 revision_conflict` with `details.current` containing the latest server copy. Omit `force` to get this protection; `force: true` overwrites. If a project was deleted remotely, saving with an old non-zero `baseRevision` returns `409` with `details.current: null`; save with `baseRevision: 0` to recreate.

### Admin (`/api/admin`, auth + `role = 'admin'`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/overview` | Totals (users, tours, published, assets, storage bytes, views) + recent users/tours |
| `GET` | `/tours?q=&status=` | Search/filter all tours |
| `PATCH` | `/tours/:id` | `{ featured: boolean }` (featured tours rank first in trending) |
| `DELETE` | `/tours/:id` | Remove a tour and recompute asset visibility |

## Deploying

- Run `npm run build` in the repository root, then `npm --prefix server run start` (or compile with `tsc` and run the JS) behind an HTTPS reverse proxy.
- Set `PANOCRAFT_PUBLIC_URL`, `COOKIE_SECURE=true`, `TRUST_PROXY=true` and a strong `PANOCRAFT_SECRET`, and change the seed password (or create accounts without seeding).
- Uploads and SQLite live in `PANOCRAFT_DATA_DIR`; back up that directory. Single-instance only (SQLite + local disk), which is enough for a self-hosted/community deployment. Horizontal scaling would need object storage and a shared database (not implemented).

### Separately hosted frontend (GitHub Pages + cloud API)

The static GitHub Pages build can talk to a remotely hosted Panocraft server instead of serving the frontend itself:

1. Deploy the API over HTTPS (for example a small VPS, Fly.io or Render with a persistent volume; SQLite needs a real disk).
2. Set `PANOCRAFT_PUBLIC_URL=https://api.example.com`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`, `TRUST_PROXY=true` on the API.
3. Add the frontend origin to `CORS_ORIGINS` (the default list already includes `https://kondabattulabalachandra-creator.github.io`; add a custom domain if you use one).
4. Build the frontend with `VITE_API_BASE=https://api.example.com` (GitHub Actions repository variable) or enter the server address in the app's sign-in dialog under **Cloud server address**. That value is stored in `localStorage` (`panocraft-api-base`).

Note: `SameSite=None` cookies are third-party cookies when the API lives on a different site than the frontend. Browsers that block third-party cookies (Chrome's default in many profiles) will not send `pc_session` in that setup, so sign-in appears to succeed and then forgets the session. Same-site hosting (frontend served by the backend, or a custom domain with the API on a subdomain and `SameSite=Lax`) is the most reliable deployment. A future managed Supabase backend (`docs/DECISIONS.md` ADR-016) is one option for a static frontend without running a Node server.

## Known limitations

- No email verification or password-reset email flow yet (password change requires the current password).
- No image re-encoding/thumbnails: original uploads are served as-is; the covers are the original panorama files.
- Hosted viewer loads the full panorama per scene (no multi-resolution tiles yet).
- Publisher sync stores project metadata + references to uploaded portrait photos; it does not talk to Google. Google Street View publishing is handled by the frontend using the user's own OAuth client.
