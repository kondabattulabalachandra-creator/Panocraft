# Panocraft Street View Reverse Engineering

## Overview
This document reverse-engineers the Pano.cool Street View Publisher workflow and maps it to the Google Street View Publish API, identifying what Panocraft already implements and what gaps exist.

## 1. Pano.cool Street View Publisher - Publicly Observable Workflow

### 1.1 Google Account Connection
- User clicks **Connect Google account** on the publisher tool page
- OAuth authorization code flow with scope `https://www.googleapis.com/auth/streetviewpublish`
- Authorization is maintained per-user; expired authorization requires re-connection
- User can disconnect the Google account at any time
- Authorization tokens are kept in memory/server-side, never persisted to client storage

### 1.2 Panorama Upload (New Photos tab)
- **Step 1: Add 360° photos**
  - Drag-and-drop or file picker
  - Equirectangular JPEGs with 2:1 ratio (e.g., 6000×3000)
  - Google requires minimum 3840×1920
  - Photos close to 2:1 are stretched to fit
  - Duplicate detection by content (SHA-256)
  - Invalid images rejected with helpful error
  - No embedded GPS: user must place manually on map

- **Step 2: Set location and heading**
  - Drag red dot on map to position photo
  - Type Latitude/Longitude fields (past "lat, lng" fills both)
  - **Match a view**: rotate photo until centre line points to map landmark, click landmark
  - **Reset to photo's GPS**: snaps moved photo back to GPS location, heading preserved
  - **Fit all**: shows all placed photos; Bigger map expands view
  - **Undo/Redo**: ⌘Z/⇧⌘Z or Ctrl+Z/Ctrl+Y; arrow keys (half metre/one degree, Shift for 5m/10°)
  - **Floor level**: optional per-photo floor assignment

- **Step 3: Review and publish**
  - Watermark checkbox (tick = PanoCool watermark, untick = none; on Hobby plan always visible)
  - Use my logo: upload custom watermark image
  - Google Maps place: optional association with a business/landmark
  - **Publish N photos**: confirms summary, starts upload process
  - Google processes photos over several days; status checked in Published photos tab

### 1.3 Connecting Photos into a Walk-Through
- Add two+ photos with locations
- In step 2, select photo → **Connected photos** → tick destination photos
- Connections are bidirectional (1→2 also creates 2→1)
- Publish: arrows show on Street View after Google approval (usually few days)
- Existing published photos can be connected via **Edit published photo**

### 1.4 AI Auto Connect
- Click **AI Auto Connect** in step 2
- AI works out where each photo was taken and which connect
- Costs one AI edit per photo
- Results in few minutes; can close dialog and keep working
- Places photos on satellite map; drag/resize/turn to match building
- **Apply**: every photo gets location, heading and connections
- Keeps existing tour connections when bringing photos from editor
- Best indoors, photos few steps apart, each spot in sight of last
- Floor levels connected floor-by-floor

### 1.5 Publish a Tour from the Editor
- In editor: **Share** → **Publish to Google Street View**
- Dialog shows count of photos and connections going to publisher
- Opens publisher in new tab; tour unchanged
- Google account sign-in if not already connected
- Tour's 360° photos come in by themselves (ordered by Scenes list, named after scenes)
- Floor levels and connections transferred:
  - **Street View Arrows** (when tour has them)
  - **Links between scenes** (every Go-to-scene hotspot becomes bidirectional connection)
- Videos, flat photos, and hidden scenes stay behind
- Map opens with tour's photos laid out (from GPS/floor plan or manual placement)
- **AI Auto Connect** places all photos at once, keeps tour's connections
- User can set each photo's location manually
- Publish as usual

### 1.6 Update Published Photo
- **Published photos** tab lists photos from connected Google account
- Click photo → **Edit…**
- Drag red dot, type Lat/Lng, drag round handle for heading, add/remove connections
- **Save changes**: updates Google Maps when saved
- **Delete**: removes photo from Google Maps (cannot be undone)
- Image itself cannot be swapped; delete and re-publish new one

### 1.7 Watermark Behavior
- **Cool/Super Cool/Business**: untick = publish without watermark; Use my logo = custom watermark
- **Hobby (free)**: always carries small PanoCool watermark; Upgrade opens plans
- Watermark baked into photo during publishing; cannot be removed from already-published photo
- To replace watermarked publication: delete photo, re-publish with unticked watermark

## 2. Google Street View Publish API - Official Operations

### 2.1 OAuth Authorization
- **Required scope**: `https://www.googleapis.com/auth/streetviewpublish`
- **OAuth 2.0 Authorization Code Flow** with PKCE
- **Redirect URI**: configured per Google Cloud project
- **Access token**: short-lived (typically 1 hour); exchanged via refresh token
- **Refresh token**: long-lived; used to obtain new access tokens
- **Token storage**: server-side only; never in client code, GitHub, localStorage
- **Revocation**: user can revoke access via Google Account settings
- **Required for**: all API operations (startUpload, create, update, get)

### 2.2 Start Upload (`photo.startUpload`)
- **Endpoint**: `POST https://streetviewpublish.googleapis.com/v1/photo:startUpload`
- **Auth**: Bearer access token
- **Request body**:
  ```json
  {
    "idempotencyToken": "client-generated UUID",
    "uploadType": "RESUMABLE",
    "initializeParams": {
      "filename": "photo.jpg",
      "contentType": "image/jpeg"
    }
  }
  ```
- **Response**: `UploadUrl` (presigned URL) and `googlePhotoId`
- **Upload method**: `PUT` to the `UploadUrl` with binary JPEG bytes
- **Headers**: `Content-Type: image/jpeg`, `Content-Length: <bytes>`
- **Failure handling**: idempotencyToken ensures retry safety; upload can be resumed

### 2.3 Create Photo (`photo.create`)
- **Endpoint**: `POST https://streetviewpublish.googleapis.com/v1/photo.create`
- **Auth**: Bearer access token
- **Request body**:
  ```json
  {
    "uploadReference": { "uploadUrl": "from startUpload", "id": "googlePhotoId" },
    "pose": {
      "gpsHeadingDegrees": <from XMP PoseHeadingDegrees>,
      "posePitchDegrees": <from XMP PosePitchDegrees>,
      "poseRollDegrees": <from XMP PoseRollDegrees>
    },
    "location": {
      "latitude": <from XMP GPS or manual entry>,
      "longitude": <from XMP GPS or manual entry>,
      "altitude": <optional>
    },
    "placeId": <optional Google Maps Place ID>,
    "time": "2023-01-01T12:00:00Z", // capture time (optional but recommended)
    "connections": [], // initially empty; added later via photo.update
    "facesForward": false // optional
  }
  ```
- **CRITICAL**: Google documentation states heading, pitch and roll MUST be embedded in Photo Sphere XMP metadata for initial `photo.create`; ordinary pose fields are ignored
- **Mandatory fields**: `uploadReference` (or `googlePhotoId` from startUpload)
- **Recommended**: `location` (latitude/longitude), `time` (capture timestamp)
- **Optional**: `placeId`, `connections` (added later via update), `facesForward`

### 2.4 Update Photo (`photo.update`)
- **Endpoint**: `POST https://streetviewpublish.googleapis.com/v1/photo.update`
- **Auth**: Bearer access token
- **Request body**:
  ```json
  {
    "updateMask": {
      "paths": [
        "pose.headingDegrees",
        "pose.pitchDegrees", 
        "pose.rollDegrees",
        "location.latitude",
        "location.longitude",
        "location.altitude",
        "connections",
        "placeId",
        "time"
      ]
    },
    "photo": {
      "name": "projects/*/photos/googlePhotoId",
      "pose": { ...updated pose ... },
      "location": { ...updated location ... },
      "connections": [ ... updated connection list ... ],
      "placeId": "updated place ID",
      "time": "updated capture time"
    }
  }
  ```
- **`connections` field is REPEATED**: sending an empty list `[]` replaces the entire connection list, removing all existing connections
- **Critical**: Must send full connection list; partial updates do not merge
- **Protected against accidental loss**: UI must track existing connections and send full list
- **Other fields**: `pose.headingDegrees`, `pose.pitchDegrees`, `pose.rollDegrees`, `location.latitude`, `location.longitude`, `location.altitude`, `placeId`, `time`

### 2.5 Get Photo (`photo.get`)
- **Endpoint**: `GET https://streetviewpublish.googleapis.com/v1/photo/{photoId}`
- **Auth**: Bearer access token
- **Response**: complete photo resource including:
  - `name` (resource name)
  - `pose` (gpsHeadingDegrees, posePitchDegrees, poseRollDegrees)
  - `location` (latitude, longitude, altitude)
  - `connections` (array of connection resources)
  - `placeId`
  - `time` (capture timestamp)
  - `transferStatus` (UPLOAD_COMPLETE, PROCESSING, REJECTED, etc.)
  - `mapsPublishStatus` (PENDING, PUBLISHED, NOT_PUBLISHED, REJECTED)
  - `thumbnailImageUrl`
  - `fullscreenImageUrl`
  - `url` (share link)

### 2.6 Status Checking Workflow
- After `photo.create`, do NOT mark as publicly published immediately
- Poll `photo.get` periodically (e.g., every 30 seconds)
- Check `mapsPublishStatus`:
  - `PENDING`: being processed
  - `PUBLISHED`: visible on Google Maps
  - `NOT_PUBLISHED`: not yet visible
  - `REJECTED`: Google rejected the photo
- Also check `transferStatus`: `UPLOAD_COMPLETE`, `PROCESSING`, `REJECTED`
- Design retry logic for transient failures
- Never assume success from `photo.create` alone

## 3. Panocraft Existing Implementation

### 3.1 What Already Exists
| Feature | Status | Location |
|---|---|---|
| Google client ID storage | ✅ Implemented | `src/lib/studio.ts`: `saveGoogleClientId()` / `loadGoogleClientId()` |
| GPano XMP metadata in JPEGs | ✅ Implemented | `src/lib/studio.ts`: `prepareGoogleJpeg()` + `createXmp()` + `injectXmp()` |
| XMP includes PoseHeadingDegrees | ✅ Implemented | `createXmp()` generates `<GPano:PoseHeadingDegrees>${h.toFixed(1)}</GPano:PoseHeadingDegrees>` |
| Scene interface has googlePhotoId/googleShareLink | ✅ Implemented | `src/lib/studio.ts`: `Scene` interface fields |
| Publisher project sync (metadata only) | ✅ Implemented | `server/src/routes/publisher.ts`: stores client_id, photo metadata, connections |
| 2:1 panorama validation | ✅ Implemented | `src/lib/studio.ts`: `prepareGoogleJpeg()` validates width/height ratio |
| JPEG export with metadata | ✅ Implemented | `prepareGoogleJpeg()` creates upload-ready JPEG with XMP |

### 3.2 What is Missing (Major Gaps)
| Feature | Priority | Notes |
|---|---|---|
| Google OAuth flow (Connect Google Account) | Critical | No working OAuth; client ID stored but never used for auth |
| `photo.startUpload` API calls | Critical | No upload of JPEG bytes to Google |
| `photo.create` API calls | Critical | No creation of Google Photo resources |
| `photo.update` API calls | Critical | No metadata updates (location, heading, connections) |
| Map positioning (Leaflet/OSM) | Critical | No map for placing photos by lat/lng/heading |
| Connection graph creation | Critical | No bidirectional connection handling |
| Published photo dashboard | Critical | No status checking, no Google Maps links |
| Google token management | Critical | No refresh token handling, no expiration |
| Photo status checking (`photo.get`) | High | No polling/status verification |
| Watermark control | Medium | No UI for toggling watermark |
| AI Auto Connect equivalent | Low | No automated connection suggestion |
| Tour-to-publisher mapping | High | No mapping from existing Panocraft tours to Google photos |

### 3.3 Architecture Gaps
- Frontend has Google client ID storage but no OAuth integration
- Backend has publisher project sync but no Google API routes
- No shared API layer for Google Street View operations
- No secure token storage design (tokens would need backend management)
- No resumable upload pipeline
- No status checking interval/background task
- No connection graph persistence for Google Photos

## 3. Recommended Smallest High-Value Implementation Task

### Task: "Connect Google Account + Publish Single Panorama"

**Why this task has high value:**
- Enables the core publishing workflow (the primary user goal)
- Uses existing infrastructure (XMP metadata, client ID storage, JPEG export)
- Provides immediate user value (see photos on Google Maps)
- Foundation for all subsequent features (connections, tours, status checking)
- Relatively contained scope (single photo, no tour mapping yet)

**Implementation Scope:**
1. **Google OAuth flow** (frontend):
   - "Connect Google Account" button opens OAuth consent screen
   - Scope: `https://www.googleapis.com/auth/streetviewpublish`
   - Redirect to `/api/auth/google` backend endpoint (to be created)
   - Store access token refresh securely (backend session or encrypted cookie)
   - Handle token expiration and re-auth

2. **Backend Google API route** (minimal):
   - `POST /api/google/connect` - exchange auth code for tokens, store refreshed tokens per user
   - `POST /api/google/upload-start` - call `photo.startUpload`, return `uploadUrl` + `googlePhotoId`
   - `POST /api/google/create` - call `photo.create` with `uploadReference` and XMP metadata
   - `POST /api/google/status` - call `photo.get`, return `mapsPublishStatus`

3. **Frontend publishing dialog** (update `CloudPublishDialog` or create new):
   - After sign-in, show "Publish to Google Street View" stepper
   - Step 1: Select scenes from current project
   - Step 2: Review positions (read from XMP GPS if available, allow manual override)
   - Step 3: Publish button → call upload → create → status check → show results
   - Display Google Maps links for successfully published photos
   - Show errors/retry options

4. **Minimal changes to existing code**:
   - reuse `prepareGoogleJpeg()` from `src/lib/studio.ts` (already creates XMP-tagged JPEG)
   - reuse `saveGoogleClientId()` / `loadGoogleClientId()` (client ID storage already there)
   - add small backend routes in `server/src/routes/` (3-4 endpoints)
   - update `src/platform/pages/PublisherPage.tsx` with actual workflow steps

**Estimated effort**: ~40 hours across frontend/backend/docs
- OAuth + token management: 12 hours
- API routes (startUpload/create/status): 10 hours  
- Frontend publishing UI: 12 hours
- Docs + testing: 6 hours

This task delivers a working single-photo publish flow that users can immediately benefit from, while keeping the architecture extensible for tours, connections, and AI Auto Connect equivalents.
