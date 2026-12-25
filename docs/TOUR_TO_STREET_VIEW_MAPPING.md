# Panocraft Tour to Street View Mapping

## 1. Data Model Mapping

### 1.1 Scene → Google Photo

| Panocraft Scene Field | Google Photo Equivalent | Notes |
|---|---|---|
| `id` | `googlePhotoId` (assigned by Google) | Set after `photo.create` response |
| `name` | Photo title (optional, not stored by Google) | Can be derived from scene name |
| `heading` | `pose.headingDegrees` (from XMP `PoseHeadingDegrees`) | CRITICAL: Must be in GPano XMP metadata |
| `latitude` | `location.latitude` | From XMP `GPSImgLat` or manual entry |
| `longitude` | `location.longitude` | From XMP `GPSImgLng` or manual entry |
| `mimeType` | `image/jpeg` (enforced by validation) | Only JPEG accepted by Google API |
| `width` / `height` | Image dimensions (validated 2:1 ratio) | Must be 2:1 equirectangular; Google stretches close ratios |
| `hotspots` | Google Photo `connections` | Each hotspot with `targetSceneId` → bidirectional Google connection |
| `googlePhotoId` | Retained Google Photo ID | Set after first `photo.create`; reused for updates |
| `googleShareLink` | Google photo `url` field | Set after `photo.create`; share link for visitors |

### 1.2 Hotspot → Google Connection

| Panocraft Hotspot Field | Google Connection Field | Transformation |
|---|---|---|
| `id` | Connection ID (Google-assigned) | Auto-generated; retained for tracking |
| `label` | Not directly stored; used for UI only | Shown as arrow tooltip on Street View |
| `targetSceneId` | `destination` field in connection | Google Photo ID of the target scene |
| `pitch` | Not in connection (heading only) | Connections are direction-only; pitch stored separately if needed |
| `yaw` | `heading` adjustment relative to source | Google connection has its own heading; yaw maps to arrow direction |
| `icon` | Not in connection | Arrow style is Google-determined; custom icons not supported |
| `action` | `type: "ARROW"` | All Panocraft hotspot actions map to Street View ARROW connections |
| `actionUrl` | Not applicable | Street View connections don't have URLs |
| `arrivalYaw` / `arrivalPitch` | Viewer starting direction | Set on the destination photo's pose when navigating into it |

**Connection Bidirectionality**: 
- Panocraft hotspots are inherently bidirectional (if scene A connects to B, visitor can walk both ways)
- Google Street View connections are also bidirectional by default
- When mapping: for each Panocraft hotspot A→B, create TWO Google connections:
  - A's connection list includes B's googlePhotoId
  - B's connection list includes A's googlePhotoId

### 1.3 Floor Level Mapping

| Panocraft Field | Google Equivalent | Notes |
|---|---|---|
| `floor` (scene property, if applicable) | `connection.level` (integer) | Floor level on each connection individually |
| Tour-level floor plan | Not directly supported in photo API | Google Maps groups photos by floor visually; no formal floor entity |
| `startSceneId` | Not mapped directly | Google has no concept of "start photo"; all photos are equal |

### 1.4 Tour-Level Mapping

| Panocraft Tour Field | Google Equivalent | Notes |
|---|---|---|
| `title` | Not stored at Google photo level | Google photos are individual; tour identity not persisted |
| `visibility` | Not applicable | Each photo has its own visibility (public via share link) |
| `password` | Not applicable | Google photos have no built-in password; use share link restrictions |
| `category` | Not applicable | No category field in Google Street View Publish API |
| `tags` | Not applicable | No tags field |
| `settings.autoRotate` | Not applicable | Google photos have independent heading; no tour-level auto-rotate |
| `settings.showControls` | Not applicable | Google viewer controls are default; no hiding |
| `startSceneId` | Not applicable | No "start photo" concept in Google API |

## 2. Workflow Mappings

### 2.1 Single Panorama Publish

```
Panocraft Scene → Google Photo
-------------------------------
1. Validate 2:1 ratio ✅ (already in prepareGoogleJpeg)
2. Create Google-tagged JPEG ✅ (already in prepareGoogleJpeg)
3. User clicks "Publish to Google Street View"
4. If no Google OAuth: show Connect Account flow ✅ MISSING
5. call photo.startUpload(jpegBlob) → uploadUrl + googlePhotoId ✅ MISSING
6. PUT jpegBlob → uploadUrl ✅ MISSING
7. call photo.create(uploadReference, pose, location) ✅ MISSING
8. Store googlePhotoId on scene ✅ (infrastructure: Scene.googlePhotoId field exists)
9. Store googleShareLink on scene ✅ (infrastructure: Scene.googleShareLink field exists)
10. Show user: "Photo published. View on Google Maps." ✅ MISSING
```

### 2.2 Connected Tour Publish

```
Panocraft Tour → Google Photos + Connections
---------------------------------------------
1. All steps from Single Panorama for each scene
2. After all photos created, map Panocraft hotspots → Google connections
3. For each bidirectional hotspot A↔B:
   - Add B's googlePhotoId to A's connection list
   - Add A's googlePhotoId to B's connection list
4. call photo.update() for each photo with full connection list ✅ MISSING
5. Poll status via photo.get() ✅ MISSING
6. Show published photos dashboard ✅ MISSING
```

### 2.3 Tour from Editor Publish

```
Panocraft Editor → Google Publisher
------------------------------------
1. User: Share → Publish to Google Street View
2. Dialog: "N photos and M connections will be published"
3. Google account sign-in (if not connected) ✅ MISSING
4. Tour's scenes come in by order of Scenes list, named after scenes ✅ MISSING (infrastructure not connected)
5. Floor levels from tour → per-photo floor settings ✅ MISSING
6. Connections:
   - Street View Arrows (if tour has them) ✅ MISSING
   - Scene links (Go-to-scene hotspots → bidirectional connections) ✅ MISSING
7. Map opens with photos placed (from GPS or manual) ✅ MISSING
8. AI Auto Connect equivalent ✅ MISSING (would be Level 2 in roadmap)
9. User reviews and applies positioning ✅ MISSING
10. Publish → sequence: startUpload → create per photo → update connections ✅ MISSING
11. Show published photos with status and Google Maps links ✅ MISSING
```

## 3. Implementation Recommendations

### 3.1 Priority Order for Mapping

| Priority | Feature | Effort | User Value |
|---|---|---|---|
| P0 | Single panorama publish (no connections) | High | Immediate; user sees photo on Google Maps |
| P1 | Connected tour publish (connections preserved) | High | High; maintains tour navigation on Street View |
| P2 | Tour from editor publish workflow | Medium | High; seamless from existing Panocraft tours |
| P3 | AI Auto Connect equivalent (Level 2) | Low-Medium | Medium; assists with map placement |
| P4 | Published photo dashboard | Medium | Medium; status checking and management |
| P5 | AI Auto Connect (Level 3, computer vision) | Very High | Low-Medium; experimental, not core workflow |

### 3.2 Data Flow Design

```
Panocraft Scene                     Google Street View
       │                                    │
       │ 1. validate 2:1 ratio              │
       �                                    ▼
       │ 2. prepareGoogleJpeg() → tagged JPEG │
       �                                    ▼
       │ 3. user clicks Publish               │
       �                                    ▼
       │ 4. OAuth if needed                   │
       �                                    ▼
       │ 5. startUpload() → uploadUrl         │
       │                                    │
       │ 6. PUT jpeg → uploadUrl              │
       │                                    ▼
       │ 7. createPhoto(uploadRef, pose, loc) │
       │                                    ▼
       │ 8. store googlePhotoId on scene      │
       │                                    ▼
       │ 9. [repeat for all scenes]           │
       │                                    ▼
       │ 10. map hotspots → connections       │
       │                                    ▼
       │ 11. updatePhoto(connections)         │
       │                                    ▼
       │ 12. poll photo.get() status          │
       │                                    ▼
       │ 13. show Google Maps links           │
```

### 3.3 Error Handling Recommendations

| Failure Point | User-Friendly Message | Recovery |
|---|---|---|
| Invalid JPEG (not 2:1) | "This panorama is not close to a 2:1 equirectangular shape. Please use a photo with a 2:1 aspect ratio." | Re-import correct photo |
| Missing GPS (no latitude) | "This photo has no GPS location. Set a location on the map before publishing." | User sets lat/lng on map |
| OAuth not connected | "Connect your Google account to publish to Street View." | Show Connect Google Account flow |
| Photo upload failure | "Upload failed. Please check your internet connection and try again." | Retry button |
| Photo rejected by Google | "Google rejected this photo. It may not meet Street View requirements. Try a different panorama." | Use different photo |
| Connection update failure | "Failed to save connections. Changes may not appear on Google Maps." | Retry; check connection IDs are valid |
| Token expired | "Your Google connection has expired. reconnect to continue publishing." | Re-auth flow |

### 3.4 Security & Privacy

- **Never store Google refresh tokens in localStorage or client code**
- Use backend session or encrypted cookie for token storage
- OAuth client ID can be stored in IndexedDB (already done via `saveGoogleClientId()`)
- Never expose Google client secret to frontend
- All API calls must include valid Bearer token from backend-authenticated session
- User can revoke Google access via app UI or Google Account settings
- Original panorama files never leave browser until user explicitly publishes
- Publish status and Google Maps links are public by design (share links)

## 5. Minimal Viable Implementation Path

### Phase 1: Single Panorama (P0)
- OAuth flow (Connect Google Account)
- startUpload + upload JPEG
- photo.create with XMP pose + GPS (if available)
- Store googlePhotoId + googleShareLink on scene
- Show "View on Google Maps" link
- **Estimated**: 2 weeks

### Phase 2: Connected Tour (P1)
- Map Panocraft hotspots → bidirectional Google connections
- photo.update() with full connection lists for all scenes
- Poll photo.get() status for all photos
- Published photo dashboard (status, links, retry)
- **Estimated**: 3-4 weeks (after Phase 1)

### Phase 3: Tour from Editor (P2)
- "Publish to Google Street View" from Studio share menu
- Tour scenes come in by Scenes list order
- Floor levels transferred
- AI Auto Connect equivalent (keep existing connections)
- Map positioning step (read from GPS, allow manual override)
- **Estimated**: 2-3 weeks (after Phase 2)

### Phase 4: Harden & Polish (P3-P5)
- Published photo dashboard with refresh status
- AI Auto Connect (Level 2: GPS+timestamps assisted)
- Watermark control (hide/show/custom)
- Edit published photo (move/turn/connections)
- Delete published photo
- **Estimated**: 2-3 weeks (after Phase 2)

