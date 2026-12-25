# Panocraft Street View Architecture

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    PANOCRAFT STREET VIEW PUBLISHER               │
├─────────────────────────────────────────────────────────────────┤
│  Frontend (React + TypeScript)                                 │
│  │                                                              │
│  │  ┌─────────────────┐  ┌─────────────────────┐              │
│  │  │ Google OAuth   │  │ State Manager        │              │
│  │  │ (useAuth flow) │  │ (redux/context)     │              │
│  │  └─────────────────┘  └─────────────────────┘              │
│  │              │                                                 │
│  │              ▼                                                 │
│  │       ┌─────────────────┐  ┌─────────────────────┐         │
│  │       │  Publishing UI │  │  Upload Pipeline    │         │
│  │       │ (stepper)     │  │ (startUpload →     │         │
│  │       │                │   │  create → update) │         │
│  │       └─────────────────┘  └─────────────────────┘         │
│  │              │                                                 │
│  │              ▼                                                 │
│  │  ┌─────────────────────┐  ┌─────────────────────┐         │
│  │  │  Map Component   │  │  Status Monitor     │         │
│  │  │ (Leaflet/OSM)    │  │ (poll photo.get)  │         │
│  │  └─────────────────────┘  └─────────────────────┘         │
│  └─────────────────────────────────────────────────────────────┘
├─────────────────────────────────────────────────────────────────┤
│  Backend (Express + Node:sqlite)                               │
│  │                                                              │
│  │  ┌─────────────────┐  ┌─────────────────────┐              │
│  │  │ Google API Routes│  │ Token Management    │              │
│  │  │ (/api/google/*) │  │ (sessions, refresh)│              │
│  │  └─────────────────┘  └─────────────────────┘              │
│  │              │                                                 │
│  │              ▼                                                 │
│  │  ┌─────────────────┐  ┌─────────────────────┐              │
│  │  │ Auth Middleware │  │ Rate Limiting       │              │
│  │  │ (requireAuth)   │  │ (per-user, per-IP) │              │
│  │  └─────────────────┘  └─────────────────────┘              │
│  └─────────────────────────────────────────────────────────────┘
└─────────────────────────────────────────────────────────────────┘
```

## 2. Component Details

### 2.1 Frontend: Google OAuth Flow
- **Entry point**: `<CloudPublishDialog>` or dedicated "Publish to Google Street View" button in Studio topbar
- **OAuth provider**: Google Identity Services or OAuth 2.0 Authorization Code Flow
- **Scope**: `https://www.googleapis.com/auth/streetviewpublish`
- **Backend endpoint**: `POST /api/google/connect` (to be created)
- **Token storage**: backend session (encrypted cookie) — NEVER in localStorage
- **On success**: `access_token` + `refresh_token` stored server-side; frontend gets `userId`
- **On failure**: show error; user can retry or cancel
- **Token expiration handling**: automatic refresh via `refresh_token` before each API call; if refresh fails, show "reconnect Google account" UI

### 2.2 Frontend: Publishing UI (Stepper)
- **Step 1: Select Scenes**
  - Checklist of all scenes in current project
  - Show thumbnail, name, resolution, GPS availability indicator
  - User can toggle scenes to include/exclude from publish
  - "Select all / deselect all" toggle
  
- **Step 2: Position & Connect**
  - Map component (Leaflet + OpenStreetMap) centered on global view
  - For each selected scene:
    - Draggable marker with photo preview
    - Latitude/Longitude fields (auto-filled from XMP GPS if available)
    - Heading control (round handle, compass direction, typed value)
    - Floor level selector (optional)
    - "Match a view" button (rotate photo to centre line, click map landmark)
    - "Reset to GPS" button (snap to XMP GPS, preserve heading)
  - Connection grid:
    - Checkbox matrix: for each scene, which other scenes it connects to
    - "Connect all bidirectional" button
    - "AI Connect" button (placeholder: "Uses GPS + scene order, manual review required")
    - Undo/Redo buttons
  
- **Step 3: Review & Publish**
  - Summary card: N photos, M connections, K with GPS, L without GPS
  - Watermark checkbox (tick = include PanoCool-style watermark; on Hobby plan always visible)
  - "Use my logo" upload (optional, for Super Cool/Business plans)
  - Google Maps place search (optional batch association)
  - **Publish button**: disabled until all scenes have location+heading
  - Progress indicator during upload process

### 2.3 Frontend: Upload Pipeline
```
1. User clicks Publish for selected scenes
2. For each scene (in parallel or series):
   a. call backend: POST /api/google/start-upload
      → returns { uploadUrl, googlePhotoId }
   b. PUT scene.jpegBlob → uploadUrl
   c. call backend: POST /api/google/create
      → body: { uploadReference: { uploadUrl, id: googlePhotoId },
                pose: { gpsHeadingDegrees, posePitchDegrees, poseRollDegrees },
                location: { latitude, longitude, altitude?: number },
                time: ISO8601timestamp,
                connections: [] }
   d. store googlePhotoId on scene record
   e. call backend: POST /api/google/status
      → returns { transferStatus, mapsPublishStatus }
3. After all scenes processed:
   - poll status at 30s intervals
   - update UI: show per-photo status (UPLOAD_COMPLETE/PROCESSING/REJECTED,
     PENDING/PUBLISHED/NOT_PUBLISHED/REJECTED)
   - on PUBLISHED: show "View on Google Maps" link
   - on REJECTED: show error, offer retry with different photo
4. After all photos PUBLISHED:
   - For each scene with hotspots, map connections:
     * For each hotspot A→B: add B's googlePhotoId to A's connection list
   - For each scene, call backend: POST /api/google/update
     * body: { updateMask: { paths: ['connections'] },
               photo: { name: projects/*/photos/<id>, connections: <full list> } }
   - poll status again; on PUBLISHED+arrows: show success
5. Show published photos dashboard:
   - Thumbnail, scene name, Google Photo ID, status, Google Maps link
   - "Refresh status" button
   - "Edit published photo" (move/turn/connections)
   - "Delete published photo" (with confirmation)
```

### 2.4 Backend: Google API Routes (minimal)

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `POST /api/google/connect` | POST | session (pc_session) | Exchange OAuth code for tokens; store refresh token per user |
| `POST /api/google/start-upload` | POST | session | Call `photo.startUpload`, return `uploadUrl` + `googlePhotoId` |
| `POST /api/google/create` | POST | session | Call `photo.create` with uploadReference and pose/location |
| `POST /api/google/update` | POST | session | Call `photo.update` with updateMask and photo resource |
| `POST /api/google/status` | POST | session | Call `photo.get`, return transferStatus + mapsPublishStatus |
| `POST /api/google/disconnect` | POST | session | Revoke Google token, clear session |

**Backend implementation notes**:
- Use Google's `googleapis` Node.js library OR direct `fetch` to Google endpoints
- Validate session token (`requireAuth` middleware)
- Rate limit per user (e.g., max 5 uploads/hour per user)
- Idempotency: `idempotencyToken` from client ensures safe retries
- Error mapping: translate Google API errors to user-friendly messages
- Token refresh: automatic before each API call; if refresh fails, invalidate session

### 2.5 Data Persistence

| Entity | Fields | Source |
|---|---|---|
| `users` (extended) | `googleRefreshToken`, `googleExpiresAt`, `googleClientId` | Backend; set during OAuth connect |
| `scenes` (extended) | `googlePhotoId`, `googleShareLink`, `googlePublishedAt` | Frontend; set after `photo.create` |
| `publisher_projects` | unchanged (existing sync infrastructure) | Existing backend |
| `sessions` | unchanged (existing `pc_session`) | Existing backend |

**Schema additions** (to `server/src/db.ts` or equivalent):
```sql
ALTER TABLE users ADD COLUMN google_refresh_token TEXT;
ALTER TABLE users ADD COLUMN google_expires_at INTEGER;  -- Unix epoch ms
ALTER TABLE scenes ADD COLUMN google_photo_id TEXT;
ALTER TABLE scenes ADD COLUMN google_share_link TEXT;
ALTER TABLE scenes ADD COLUMN google_published_at INTEGER;  -- Unix epoch ms
```

## 3. Connection Graph Architecture

### 3.1 Panocraft → Google Connections

```
For each Panocraft hotspot with targetSceneId:
  1. Find sourceScene.googlePhotoId
  2. Find targetScene.googlePhotoId
  3. Add targetSceneId's googlePhotoId to sourceScene's connection list
  4. Add sourceScene's googlePhotoId to targetScene's connection list  (bidirectional)
```

### 3.2 Connection List Format (for `photo.update`)

```json
{
  "connections": [
    {
      "type": "ARROW",
      "destination": "projects/*/photos/targetPhotoId",
      "level": 0  // optional floor number, integer
    },
    {
      "type": "ARROW",
      "destination": "projects/*/photos/sourcePhotoId",
      "level": 0
    }
  ]
}
```

**Critical**: Send the FULL connection list. Sending `[]` removes ALL existing connections.

### 3.3 Connection Deduplication
- Track connection IDs locally (source→destination + level)
- Before adding, check if connection already exists in list
- Prevent duplicate entries from multiple publish attempts

### 3.4 Floor Level per Connection
- Each connection can have an optional `level` (integer)
- Different from scene-level floor; each connection can have its own floor
- Useful for multi-story buildings where different connections go to different floors

## 4. Map Component (Leaflet + OpenStreetMap)

### 4.1 Map Initialization
```javascript
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const map = L.map('publisher-map').setView([0, 0], 2);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);
```

### 4.2 Photo Marker
```javascript
const photoMarker = L.marker([lat, lng], {
  icon: L.divIcon({
    html: `<div class="photo-thumbnail"><img src={preview} /></div>`,
    className: 'photo-marker',
    htmlAnchor: 'bottom',
    tooltipAnchor: [0, -10]
  })
}).addTo(map);
photoMarker.bindPopup(`<b>{sceneName}</b><br/>Lat: {lat.toFixed(4)}, Lng: {lng.toFixed(4)}`);

// Make draggable
photoMarker.dragging.enable();
photoMarker.on('dragend', (e) => {
  const { lat, lng } = photoMarker.getLatLng();
  // Update scene's latitude/longitude fields
});
```

### 4.3 Heading Indicator
```javascript
// Compass rose overlay or simple line from photo position
// The round handle in Pano.cool UI; can be a draggable SVG icon
// Heading value: 0-359°, clockwise from North

// Update heading UI
headingControl.setHeading(scene.heading);
```

### 4.4 Fit All / Bigger Map
```javascript
function fitAllPhotos(photoMarkers) {
  const bounds = photoMarkers.reduce(
    (acc, marker) => acc.extend(marker.getLatLng()), 
    new L.LatLngBounds()
  );
  map.fitBounds(bounds, { padding: [30, 30] });
}
```

### 4.4 Match View Tool
```
1. User rotates 360° preview until centre line points to real-world landmark
2. User clicks "Match a view" on the map
3. Panocraft calculates bearing from photo's GPS position to clicked map point
4. bearing = Math.atan2(lngDiff, latDiff) in degrees (from North)
5. scene.heading = bearing
6. Update heading UI control
7. Preview refreshes with new orientation
```

**Geographic bearing formula**:
```
θ = atan2(sin(Δlng)·cos(lat2), cos(lat1)·sin(lat2) − sin(lat1)·cos(lat2)·cos(Δlng))
θ = θ mod 360
```
where lat1, lng1 = photo's GPS position, lat2, lng2 = clicked map point

## 5. Status Monitoring Architecture

### 5.1 Polling Loop
```javascript
const STATUS_POLL_INTERVAL = 30000; // 30 seconds
const MAX_POLL_ATTEMPTS = 7 * 24 * 60 * 60 / 30; // 7 days worth

let pollAttempts = 0;
const pollInterval = setInterval(async () => {
  pollAttempts++;
  const status = await getPhotoStatus(photoId);
  updateUI(status);
  
  if (status.mapsPublishStatus === 'PUBLISHED' || 
      status.mapsPublishStatus === 'REJECTED' ||
      pollAttempts >= MAX_POLL_ATTEMPTS) {
    clearInterval(pollInterval);
  }
}, STATUS_POLL_INTERVAL);
```

### 5.2 Status-to-UI Mapping
| mapsPublishStatus | UI Class | UI Text | Action |
|---|---|---|---|
| `PENDING` | `pc-badge pc-badge-soft` | "Processing on Google Maps" | None (keep polling) |
| `NOT_PUBLISHED` | `pc-badge pc-badge-soft` | "Ready on Google Maps" | None (keep polling) |
| `PUBLISHED` | `pc-badge pc-badge-live` | "Live on Google Maps" ✅ | Show "View on Google Maps" link |
| `NOT_PUBLISHED` (alt) | `pc-badge pc-badge-soft` | "Not yet visible" | Keep polling |
| `REJECTED` | `pc-badge pc-danger` | "Google rejected this photo" | Show error + retry option |
| `UPLOAD_COMPLETE` | `pc-badge pc-badge-soft` | "Upload complete, processing" | Keep polling |
| `PROCESSING` | `pc-badge pc-badge-soft` | "Google is processing" | Keep polling |

### 5.2 Backend Status Service (optional)
For users who keep the browser tab closed during publication, a backend service could:
- Store publication jobs in database
- Poll Google API in background
- Send WebSocket notification when status changes
- Save results for later retrieval

This is Phase 4 (production hardening), not required for MVP.

## 6. Failure Handling & Resumability

### 6.1 Upload Failure
- **Symptom**: PUT to uploadUrl returns 400/403/599
- **User action**: "Upload failed. Retry" button
- **Recovery**: retry `startUpload` (new `uploadUrl`, new `googlePhotoId`) OR retry same `uploadUrl` with backoff
- **Idempotency**: use `idempotencyToken`; if Google returns same `googlePhotoId`, reuse it

### 6.2 Photo Creation Failure
- **Symptom**: `photo.create` returns 400/403/409
- **User action**: show error message with Google's specific error code
- **Recovery**: 
  - 400 (invalid XMP): re-export JPEG with correct XMP (check `prepareGoogleJpeg`)
  - 403 (auth expired): re-auth Google account
  - 409 (duplicate): use existing `googlePhotoId`; skip `create`, go to `update` for connections

### 6.3 Connection Update Failure
- **Symptom**: `photo.update` with connections returns error
- **User action**: "Failed to save connections. Retry" 
- **Recovery**: retry `photo.update` with full connection list; ensure connection IDs are valid Google Photo IDs

### 6.4 Token Expiration
- **Symptom**: all API calls return 403; `getAccessToken()` fails
- **User action**: "Your Google connection has expired. Reconnect to continue publishing."
- **Recovery**: initiate OAuth connect flow again; clear old tokens; start fresh

### 6.5 Partial Success
- Some photos published, some rejected, some still processing
- **User action**: published photos show "View on Google Maps" links; rejected photos show error; processing photos keep polling
- **Dashboard**: per-photo status; "Refresh all" button
- **Never mark all as success/failure** until individual statuses known

## 7. Data Model Diagram

```
┌─────────┐      ┌─────────────────────┐      ┌─────────────────┐
│  User   │      │   Google OAuth    │      │   Google API    │
│         │      │   (tokens, scope) │      │   (streetview) │
└─────┬───┘      └─────────────────────┘      └───────▲───────┘
      │                            │                 │
      │ 1. authorize               │ 2. token       │
      │    │                       │                 │
      │    ▼                       │                 │
      │┌────────────────────┐     │                 │
      ││  Frontend (React)│     │                 │
      ││  • OAuth UI        │     │                 │
      ││  • Publishing UI  │     │                 │
      ││  • Status UI      │     │                 │
      │└────────▲───────────┘     │                 │
      │       │                   │                 │
      │       │ 3. API calls   │                 │
      │       │ (startUpload,    │     ┌─────────────────────────┐
      │       │   create, update) │────▶│  Backend (Express)     │
      │       │                   │     │ • Google API routes  │
      │       │                   │     │ • Token mgmt         │
      │       │                   │     │ • Rate limiting     │
      │       │                   │     └─────────────────────────┘
      │       │                   │
      │       │ 4. responses     │
      │       │                  │
      │       ▼                  │
      │┌────────────────────┐   │
      ││  Scene records     │   │
      ││ • googlePhotoId   │   │
      │• googleShareLink  │   │
      │• googlePublishedAt│   │
      │• connections[]    │   │
      └────────▲───────────┘   │
              │               │
              │ 5. persistence   │
              ▼                 │
      ┌─────────────────────┐
      │  Database (SQLite)  │
      └─────────────────────┘
```

## 7. Recommended Implementation Order

| Phase | Feature | API Routes | Frontend | Backend | Estimate |
|---|---|---|---|---|---|
| 1 | Single panorama publish | 3 routes (`connect`, `start-upload`, `create`, `status`) | OAuth UI, stepper, status poll | Token session, Google API wrappers | 2 weeks |
| 2 | Connected tour publish | + `update` route | Connection grid, full publish stepper | Connection mapping, per-scene update polling | 3-4 weeks |
| 3 | Tour from editor publish | + minimal UI changes | Share → Publish flow, scene list transfer | Tour scene ordering, floor transfer | 2-3 weeks |
| 4 | Production hardening | + dashboard routes, websocket | Published photo dashboard, refresh, edit/delete | Status service, WebSocket, error boundaries | 2-3 weeks |

**Total**: ~11-12 weeks for full featured implementation, with usable single-photo publish in 2 weeks.

## 8. Google API Constraints & Limitations (MUST READ)

1. **Heading/pitch/roll in XMP only**: Google ignores pose fields in the `photo.create` request body; they MUST be embedded in GPano XMP metadata. Our `prepareGoogleJpeg()` already handles this.

2. **Connections are all-or-nothing**: `photo.update` `connections` field replaces the entire list. Sending `[]` removes ALL existing connections. UI must track and send full list.

3. **Google processes over days**: A successful `photo.create` does NOT mean the photo is immediately visible on Google Maps. Poll `photo.get` for `mapsPublishStatus`.

4. **Place ID separate from GPS**: `placeId` field in `photo.create`/`update` is for Google Maps Place association; independent of `location` (lat/lng). A photo can have one without the other.

5. **No image replacement**: `photo.update` does NOT replace the original image pixels. To "replace" a photo, delete it and publish a new one.

6. **Watermark baked in**: On Hobby plan, watermark is permanent on the photo file. On paid plans, can be unticked during publish, but once published, it's baked in.

7. **No blue lines from still panoramas**: Still 360° photos published via this API do NOT create blue lines on Google Maps; blue lines are for 360° video capture only. Still photos appear as photo spheres navigable via arrows.

8. **Restricted places**: Google may reject photos linked to restricted places (schools, prisons, police stations, or places with recent off-topic post spikes). No UI control over this; just shows `REJECTED` status.

9. **Arrow visibility delay**: Even after `mapsPublishStatus === 'PUBLISHED'`, arrows between connected photos may take additional days to appear. Google controls this.

10. **One photo per Google Photo ID**: Each `photo.create` creates one Google Photo resource. Re-using the same upload or creating duplicates can cause errors. Use `idempotencyToken` for safety.

## 9. Migration from Existing Google Integration

The existing Panocraft Google integration (client ID storage, XMP metadata generation) can be **reused** for the new implementation:

- ✅ `saveGoogleClientId()` / `loadGoogleClientId()` — keep, use for storing OAuth client ID
- ✅ `prepareGoogleJpeg()` — keep, it creates the tagged JPEG Google needs
- ✅ `Scene.googlePhotoId` / `Scene.googleShareLink` — keep, use for storing Google results
- ✅ XMP metadata format (`PoseHeadingDegrees`, etc.) — keep, Google requires this
- ❌ Discard: any existing OAuth flow code (never worked, was just client ID storage)
- ❌ Discard: any existing API call code (never made Google API calls)
- ✅ Keep: `prepareGoogleJpeg`'s 2:1 validation and JPEG quality (0.94)

**Migration path**:
1. Keep existing `prepareGoogleJpeg()` unchanged
2. Keep existing client ID storage, but add OAuth connect flow
3. Add backend Google API routes (new code)
4. Update frontend publishing UI (new code, built on existing infrastructure)
5. Deprecate/remove any unused Google-related code after migration is verified
