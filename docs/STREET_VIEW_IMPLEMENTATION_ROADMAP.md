# Panocraft Street View Publisher Implementation Roadmap

## Overview
This roadmap breaks down the Street View Publisher feature into small, verifiable tasks. Each phase delivers working user value before moving to the next.

**Important**: Do not start Phase 2 until Phase 1 is verified working with at least one successful panorama publish to Google Maps. The phases are sequential; overlapping work causes integration failures.

## Phase 1: Single Panorama Publish (P0) — 2 weeks

### Goal
User can publish one 360° panorama to Google Street View and see it on Google Maps.

### Technical Tasks

#### 1.1 Google OAuth Flow (frontend + backend)
- [ ] Add `POST /api/google/connect` backend route
  - Exchange OAuth auth code for access/refresh tokens
  - Store tokens encrypted in user session (backend)
  - Set `pc_session` cookie with updated user info
- [ ] Add "Connect Google Account" button in Studio topbar or CloudPublishDialog
  - On click, redirect to Google OAuth consent screen with scope `streetviewpublish`
  - On callback, handle token exchange and UI state
- [ ] Show "Connected: Google Account" when tokens valid; "Connect" when not
- [ ] Handle token expiration: automatic refresh before each API call; if refresh fails, show "reconnect" UI

#### 1.2 Backend Google API Routes (minimal)
- [ ] `POST /api/google/start-upload`
  - Call Google `photo.startUpload`
  - Return `uploadUrl` + `googlePhotoId` to frontend
  - Error mapping: 400 → "invalid JPEG", 401 → "reconnect Google", 599 → "retry upload"
- [ ] `POST /api/google/create`
  - Call Google `photo.create` with:
    - `uploadReference` from startUpload
    - `pose.gpsHeadingDegrees` from XMP `PoseHeadingDegrees`
    - `location.latitude/longitude` from XMP GPS (if available), otherwise prompt user
    - `time` from scene metadata or current time
    - `connections: []` (empty, added later)
  - Store returned `googlePhotoId` + `googleShareLink` on scene record
- [ ] `POST /api/google/status`
  - Call Google `photo.get`
  - Return `transferStatus` + `mapsPublishStatus` to frontend
  - Map statuses to user-friendly labels (PENDING, PUBLISHED, REJECTED, etc.)

#### 1.3 Frontend Publishing UI (single-photo stepper)
- [ ] Update `CloudPublishDialog` or create simple stepper with 3 steps:
  - Step 1: "Select scene" — checklist of scenes in current project; toggle to publish
  - Step 2: "Review" — show scene thumbnail, heading (from XMP), GPS indicator (present/absent), "Set location" button (opens map)
  - Step 3: "Publish" — button disabled until scene has location+heading; on click, start upload pipeline
- [ ] Upload pipeline logic:
  - On Publish click, for selected scene:
    a. `POST /api/google/start-upload` → get `uploadUrl` + `googlePhotoId`
    b. `PUT` scene's tagged JPEG (from `prepareGoogleJpeg()`) → `uploadUrl`
    c. `POST /api/google/create` with `uploadReference` + pose + location
    c. Store `googlePhotoId` + `googleShareLink` on scene
    d. `POST /api/google/status` → poll every 30s until `mapsPublishStatus` ≠ `PENDING`
    e. On `PUBLISHED`: show "✅ View on Google Maps" link (`url` from `photo.get` response)
    f. On `REJECTED`: show error + "Try different panorama" button
    f. On timeout (7 days): show "Still processing on Google's side" message
- [ ] Show success state: toast "Photo published to Google Street View! View on Google Maps."

#### 1.4 Testing & Verification
- [ ] Run `npm run smoke:platform` against seeded server; verify single panorama publish flow
- [ ] Manually: connect Google account, publish one scene, verify photo appears on Google Maps (may take hours to days)
- [ ] Verify error cases: invalid JPEG, missing GPS, rejected photo, expired token
- [ ] Ensure existing Studio workflow (IndexedDB, autosave, backup) is NOT broken

### Phase 1 Deliverables
- Working "Connect Google Account" flow
- Working single-photo publish to Google Street View
- Google Maps link shown after successful publish
- All existing Studio features preserved
- Documentation updated (STREET_VIEW_REVERSE_ENGINEERING.md, GOOGLE_STREET_VIEW_API_FLOW.md, TOUR_TO_STREET_VIEW_MAPPING.md, STREET_VIEW_ARCHITECTURE.md)

### Phase 1 Exit Criteria
- At least one successful publish from a seeded test scene to Google Maps (photo visible when viewing the Google Photo's share link)
- No console errors in browser dev tools
- Typecheck and build pass (`npm run typecheck`, `npm run build`)
- All 13 backend tests pass (`cd server && npm run server:test`)

---

## Phase 2: Connected Tour Publish (P1) — 3-4 weeks

### Goal
User can publish a complete tour of multiple connected panoramas, with connections preserved on Google Street View.

### Technical Tasks (prerequisite: Phase 1 verified)

#### 2.1 Connection Mapping Logic
- [ ] Implement Panocraft→Google connection mapping:
  - For each bidirectional hotspot A↔B in Panocraft tour:
    - Find both scenes' `googlePhotoId`s
    - Add B's ID to A's connection list
    - Add A's ID to B's connection list
  - Each connection gets optional `level` (floor number) if scene has floor info
- [ ] Ensure connection list is FULL (never partial) for `photo.update` calls
  - Before sending, gather ALL existing googlePhotoId connections for the scene
  - Add new connections to the list
  - Send the complete list in `photo.update` `connections` field
  - **Critical**: Sending `[]` removes ALL existing connections — must be guarded

#### 2.2 Per-Scene Update Pipeline
- [ ] After all scenes have `googlePhotoId` from Phase 1:
  - For each scene with hotspots:
    a. Gather current connection list (from scene record or re-read from Google via `photo.get`)
    b. Add new connections from tour's hotspot map
    c. Call `POST /api/google/update` with:
       - `updateMask: { paths: ['connections'] }`
       - `photo: { name: projects/*/photos/<id>, connections: <full list> }`
    d. Poll `photo.get` status after each update
    e. Log success/failure per scene

#### 2.3 Tour-Level Status Tracking
- [ ] Track per-scene publish status (not just overall "all done")
- [ ] Show per-scene status in UI: `PENDING` / `UPLOAD_COMPLETE` / `PROCESSING` / `PUBLISHED` / `REJECTED`
- [ ] Aggregate: "N of M photos published, K connections set"
- [ ] Show which specific scenes have connections visible on Google Maps

#### 2.4 UI: Connected Tour Stepper
- [ ] Update publishing stepper to 4 steps (or adapt existing):
  - Step 1: Select scenes (same as Phase 1)
  - Step 2: Position scenes on map (same as Phase 1, but for all selected scenes)
  - Step 3: Review connections — show connection matrix; user can toggle individual connections on/off
  - Step 4: Publish — starts the full pipeline: upload all → create all → update all → status poll all
- [ ] Progress indicator: overall + per-scene
- [ ] "Cancel publish" button — gracefully stops in-progress operations; state preserved for resume

#### 2.5 Testing & Verification
- [ ] Publish a 3-scene connected tour; verify arrows appear on Google Maps after processing
- [ ] Verify connections are bidirectional (walk from A→B and B→A on Street View)
- [ ] Test with scenes with and without GPS
- [ ] Test with scenes with and without heading metadata
- [ ] Ensure no existing connections are accidentally removed (the `[]` bug)

### Phase 2 Deliverables
- Working connected tour publish (multiple scenes, bidirectional arrows on Google Maps)
- Connection grid UI with toggle control
- Per-scene status tracking and aggregation
- All Phase 1 features preserved

### Phase 2 Exit Criteria
- 3-scene connected tour published; bidirectional arrows visible on Google Maps after Google processing (few days)
- No accidental removal of existing connections
- Per-scene status shows correct counts
- Typecheck/build pass; all backend tests pass

---

## Phase 3: Tour from Editor Publish (P2) — 2-3 weeks

### Goal
User can click "Publish to Google Street View" from the Studio share menu, and the tour's scenes, names, floor levels, and connections are transferred automatically.

### Technical Tasks (prerequisite: Phases 1-2 verified)

#### 3.1 Tour Scene Transfer
- [ ] Implement "Share → Publish to Google Street View" in Studio topbar
- [ ] On click, auto-populate publishing stepper with:
  - All tour scenes, in order of `Scenes` list
  - Scene names transferred as photo titles
  - Scene order preserved (Google photo creation order matters for tour navigation)
  - Floor levels from each scene transferred as `connection.level` where applicable

#### 3.2 Connections from Editor
- [ ] Map Panocraft hotspot connections → Google connections:
  - **Street View Arrows** (if tour has them from prior AI Auto Connect or manual setup):
    - These come along automatically per the Pano.cool "Publish a tour from the editor" workflow
  - **Scene link hotspots** (every Go-to-scene hotspot becomes bidirectional Google connection):
    - For each hotspot with `action: 'navigate'` and `targetSceneId`:
      - Create bidirectional Google connection between source and target scenes
  - **Other hotspot actions** (url, info, navigate): ignored for Google publish (not supported)

#### 3.3 GPS/Floor Transfer
- [ ] If scene has `latitude`/`longitude` from XMP GPS: auto-position on map
- [ ] If scene has no GPS: show "Set location" button (same as Phase 1/2)
- [ ] Floor levels: if scene has floor info, transfer as `connection.level` on Google connections

#### 3.3 UI: Auto-Populated Stepper
- [ ] "Publish to Google Street View" dialog auto-fills:
  - Step 1: all scenes checkboxes already checked (user can uncheck some)
  - Step 2: map positions auto-filled from GPS; user can drag/override
  - Step 3: connection grid pre-filled from tour's hotspots (Arrows + scene links)
  - Step 4: Publish button — user just confirms (or can review/change before publishing)

#### 3.4 Testing & Verification
- [ ] Open existing tour with 3 scenes + hotspot connections; click "Publish to Google Street View"
- [ ] Verify scenes come in by Scenes list order, named after scene names
- [ ] Verify connections from hotspot links appear as arrows on Google Maps
- [ ] Verify floor levels transfer correctly
- [ ] Verify GPS positions transfer; if no GPS, user prompted to set location
- [ ] Ensure tour remains editable in Studio after publish (local data unchanged)

### Phase 3 Deliverables
- "Publish to Google Street View" from Studio share menu
- Scenes, names, order transferred automatically
- Connections from hotspot links transferred as Google arrows
- GPS/floor levels transferred where available
- User can still override positions/headings/connections before publishing
- All prior phases preserved

### Phase 3 Exit Criteria
- Tour with 3 scenes + hotspot connections publishes successfully
- Arrows appear on Google Maps for connected scenes
- Tour remains functional in Studio after publish
- No data loss from existing Studio features

---

## Phase 4: Production Hardening (P3) — 2-3 weeks

### Goal
Polish, dashboard, error handling, and edge cases.

### Technical Tasks

#### 4.1 Published Photo Dashboard
- [ ] Create `/#/published` page (or add to CloudDashboard):
  - List all published photos from connected Google account
  - Per-photo: thumbnail, scene name, Google Photo ID, status badge, Google Maps link
  - "Refresh status" button (re-polls `photo.get` for all photos)
  - "Edit published photo" — move/turn/connections (calls `photo.update` with location/heading/connections)
  - "Delete published photo" — calls Google delete; shows "this cannot be undone" confirmation
  - Photos grouped by publish date
  - Bulk operations: "Select all", "Refresh all", "Download reports"

#### 4.2 Error Handling & Resumability
- [ ] Upload resume: if network drops during PUT, retry with same/ new `uploadUrl`
- [ ] Creation retry: if `photo.create` fails, retry once; if still fails, show error and skip scene (others continue)
- [ ] Connection retry: if `photo.update` fails, retry with full connection list
- [ ] Token refresh before every API call; if refresh fails, show "reconnect Google" and stop pipeline
- [ ] Partial success UI: some photos published, some rejected, some still processing — never claim "all successful" until individual checks done

#### 4.3 Security & Token Management
- [ ] Never store Google refresh tokens in localStorage
- [ ] Use backend session (encrypted cookie) for token persistence
- [ ] Add "Revoke Google access" button in UI (calls `POST /api/google/disconnect`)
- [ ] Token auto-refresh interceptor (before each API call)
- [ ] Rate limiting: max 5 uploads/hour per user; 429 → "Too many requests, try again later"

#### 4.3 Watermark Control
- [ ] UI checkbox in publish stepper: "Include watermark"
  - Hobby plan: always ticked, cannot untick (grayed out)
  - Paid plans: ticked/unticked; if unticked, Google photos published without PanoCool watermark
  - "Use my logo" upload option (Phase 4 add-on)

#### 4.4 Testing & Verification
- [ ] Full end-to-end: Phase 1 → Phase 2 → Phase 3 → Phase 4
- [ ] Simulate network failure during upload; verify retry works
- [ ] Simulate token expiration; verify re-auth flow
- [ ] Simulate photo rejection; verify UI handles gracefully
- [ ] Verify no data loss to IndexedDB/Studio during publish
- [ ] Verify typecheck/build and all 13 backend tests pass

### Phase 4 Deliverables
- Published photo dashboard with full management features
- Robust error handling and resumable uploads
- Secure token management
- Watermark control
- All prior phases preserved

### Phase 4 Exit Criteria
- Full publish → dashboard → edit → delete cycle works without data loss
- Token expiration handled gracefully (re-auth flow)
- Network failure during upload handled with retry
- All 13 backend tests pass; typecheck/build clean

---

## Overall Timeline & Milestones

| Milestone | Target | Deliverable |
|---|---|---|
| M1b Complete | ✅ Done (already pushed) | Frontend platform integration, rebrand |
| Phase 1 Start | Immediate | Single panorama publish flow |
| Phase 1 Complete | ~2 weeks | Single panorama on Google Maps |
| Phase 2 Complete | ~5 weeks total | Connected tour publish with arrows |
| Phase 3 Complete | ~7 weeks total | Publish from Studio share menu |
| Phase 4 Complete | ~10 weeks total | Dashboard, error handling, polish |
| Full M1c Ready | ~12 weeks | Street View Publisher `#/publisher` page functional |

## Working Approach

**One task at a time**:
1. Start Phase 1
2. Don't move to Phase 2 until Phase 1 has at least one successful Google Maps publish
3. Complete each task in order; don't skip
4. Verify with `npm run smoke:platform` after each phase
5. Keep existing Studio features working throughout
6. Update docs after each phase

**Branch strategy**:
- Work on `main` branch (as established by current workflow)
- Feature flags via environment: `ENABLE_STREET_VIEW=1` (future)
- No long-lived feature branches; commit frequently

**Risk mitigation**:
- Phase 1 is smallest risk (single photo, no connections)
- All Google API calls go through backend (tokens never in client code)
- Existing Studio data never touched; publish is additive only
- Rollback: disable "Publish to Google Street View" button if issues found
- Security: never commit Google credentials; all API calls authenticated via `pc_session`

## Documentation Checklist (update after each phase)

- [ ] STREET_VIEW_REVERSE_ENGINEERING.md — update with observed behavior
- [ ] GOOGLE_STREET_VIEW_API_FLOW.md — keep current (reference)
- [ ] TOUR_TO_STREET_VIEW_MAPPING.md — update with new mappings
- [ ] STREET_VIEW_ARCHITECTURE.md — keep current (reference)
- [ ] STREET_VIEW_IMPLEMENTATION_ROADMAP.md — update task statuses
- [ ] AGENTS.md — update if workflow changes significantly
- [ ] README.md — update if user-facing steps change
- [ ] USER_GUIDE.md — add "Publish to Google Street View" section after Phase 3
