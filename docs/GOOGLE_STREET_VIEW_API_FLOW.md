# Google Street View Publish API Flow

## 1. OAuth Authorization Code Flow

### 1.1 Authorization Request
```
GET https://accounts.google.com/o/oauth2/v2/auth
Parameters:
  client_id: <Google Cloud OAuth client ID>
  redirect_uri: <backend redirect URI, e.g. https://my-panocraft.com/api/google/callback>
  scope: https://www.googleapis.com/auth/streetviewpublish
  response_type: code
  state: <random string for CSRF protection>
  prompt: select_account (or none)
```

### 1.2 Authorization Code Exchange
```
POST https://oauth2.googleapis.com/token
Content-Type: application/json
Body:
{
  "code": "<authorization code from redirect>",
  "client_id": "<same as above>",
  "client_secret": "<from Google Cloud Console>",
  "redirect_uri": "<same as above>",
  "grant_type": "authorization_code"
}
Response:
{
  "access_token": "...",
  "expires_in": 3600,  // seconds
  "refresh_token": "...",
  "scope": "https://www.googleapis.com/auth/streetviewpublish",
  "token_type": "Bearer"
}
```

### 1.3 Token Refresh (when access token expires)
```
POST https://oauth2.googleapis.com/token
Content-Type: application/json
Body:
{
  "grant_type": "refresh_token",
  "refresh_token": "<stored refresh token>",
  "client_id": "<same>",
  "client_secret": "<same>"
}
Response:
{
  "access_token": "...",
  "expires_in": 3600,
  "refresh_token": "<same or new>",
  "scope": "...",
  "token_type": "Bearer"
}
```

### 1.4 Token Revocation (user disconnects account)
```
POST https://oauth2.googleapis.com/revoke
Content-Type: application/json
Body: { "token": "<access_token or refresh_token>" }
```

## 2. API Operation Sequence

### 2.1 Start Upload
```
POST https://streetviewpublish.googleapis.com/v1/photo:startUpload
Authorization: Bearer <access_token>
Content-Type: application/json
{
  "idempotencyToken": "<client-generated UUID, Base64 encoded>",
  "uploadType": "RESUMABLE",
  "initializeParams": {
    "filename": "panorama.jpg",
    "contentType": "image/jpeg"
  }
}
Response:
{
  "uploadUrl": "https://www.googleapis.com/upload/streetviewpublish/v1/photo?uploadType=RESUMABLE&uploadId=<upload_id>",
  "googlePhotoId": "projects/*/photos/photo_id"
}
```

### 2.2 Upload Image Bytes (RESUMABLE)
```
PUT <uploadUrl from startUpload>
Content-Type: image/jpeg
Content-Length: <jpeg bytes>

Response on success (HTTP 200 or 201):
Empty body (or 308 Resume Incomplete with Content-Range)

Response on transient failure (HTTP 599, 503):
- Retry with exponential backoff
- IdempotencyToken ensures safe retries

Response on permanent failure (HTTP 400, 403, 409):
- Return error to user
- Do NOT retry without fixing the issue
```

### 2.3 Create Photo
```
POST https://streetviewpublish.googleapis.com/v1/photo.create
Authorization: Bearer <access_token>
Content-Type: application/json
{
  "uploadReference": {
    "uploadUrl": "<from startUpload>",
    "id": "<googlePhotoId from startUpload>"
  },
  "pose": {
    "gpsHeadingDegrees": <from GPano XMP PoseHeadingDegrees, rounded to 1dp>,
    "posePitchDegrees": <from GPano XMP PosePitchDegrees, default 0.0>,
    "poseRollDegrees": <from GPano XMP PoseRollDegrees, default 0.0>
  },
  "location": {
    "latitude": <from GPano XMP GPSImgLat or manual entry, 6 decimal places>,
    "longitude": <from GPano XMP GPSImgLng or manual entry, 6 decimal places>,
    "altitude": <optional, meters, default omitted>
  },
  "time": "2023-01-01T12:00:00Z",  // capture timestamp, ISO 8601
  "connections": [],  // empty initially; added later via photo.update
  "placeId": "<optional Google Maps Place ID>",
  "facesForward": false  // optional
}
Response:
{
  "name": "projects/*/photos/photo_id",
  "pose": {
    "gpsHeadingDegrees": ...,
    "posePitchDegrees": ...,
    "poseRollDegrees": ...
  },
  "location": {
    "latitude": ...,
    "longitude": ...
  },
  "connections": [],
  "placeId": "...",
  "time": "2023-01-01T12:00:00Z"
}
```

### 2.4 Update Photo (with connections)
```
POST https://streetviewpublish.googleapis.com/v1/photo.update
Authorization: Bearer <access_token>
Content-Type: application/json
{
  "updateMask": {
    "paths": [
      "pose.headingDegrees",
      "pose.pitchDegrees",
      "pose.rollDegrees",
      "location.latitude",
      "location.longitude",
      "connections",
      "placeId",
      "time"
    ]
  },
  "photo": {
    "name": "projects/*/photos/<googlePhotoId>",
    "pose": {
      "headingDegrees": <updated heading, 1dp>,
      "pitchDegrees": <updated pitch, 1dp>,
      "rollDegrees": <updated roll, 1dp>
    },
    "location": {
      "latitude": <updated lat, 6dp>,
      "longitude": <updated lng, 6dp>
    },
    "connections": [  // CRITICAL: full list, sending [] removes ALL existing
      {
        "type": "ARROW",
        "destination": "projects/*/photos/destPhotoId",
        "level": <floor number, integer, optional>
      },
      ...
    ],
    "placeId": "<optional Google Maps Place ID>",
    "time": "2023-01-01T12:00:00Z"  // optional update
  }
}
Response:
Updated photo resource (same shape as photo.get response)
```

**CRITICAL NOTE on connections**: The `connections` field is repeated. Sending `["connections": []]` replaces the entire connection list, removing all existing connections. The UI must track existing Google Photo connection IDs and send the full updated list.

### 2.5 Get Photo (status check)
```
GET https://streetviewpublish.googleapis.com/v1/photo/<photoId>
Authorization: Bearer <access_token>
Response:
{
  "name": "projects/*/photos/photoId",
  "pose": {...},
  "location": {"latitude": ..., "longitude": ...},
  "connections": [...],
  "placeId": "...",
  "time": "2023-01-01T12:00:00Z",
  "transferStatus": "UPLOAD_COMPLETE|PROCESSING|REJECTED",
  "mapsPublishStatus": "PENDING|PUBLISHED|NOT_PUBLISHED|REJECTED",
  "thumbnailImageUrl": "...",
  "fullscreenImageUrl": "...",
  "url": "https://www.google.com/maps/preview?..."  // share link
}
```

## 3. Status Checking Workflow

### 3.1 After photo.create
```pseudo
photoId = result.googlePhotoId
status = pollPhotoStatus(photoId)

function pollPhotoStatus(photoId):
    result = api.get(photoId)
    if result.transferStatus == "UPLOAD_COMPLETE":
        if result.mapsPublishStatus == "PUBLISHED":
            return "published"
        if result.mapsPublishStatus == "NOT_PUBLISHED":
            return "processing"  // still waiting for Google
        if result.mapsPublishStatus == "REJECTED":
            return "rejected"
    if result.transferStatus == "REJECTED":
        return "rejected"
    if result.transferStatus == "PROCESSING":
        return "processing"
    // timeout after 7 days, then return "timed_out"
    if Date.now() - startTime > 7 * 24 * 3600 * 1000:
        return "timed_out"
    setTimeout(pollPhotoStatus, 30000)  // check every 30 seconds
```

### 3.2 Publication Status Values
| Status | Meaning |
|---|---|
| `PENDING` | Google is processing the photo; not yet visible |
| `PUBLISHED` | Photo is live on Google Maps with arrows/connections |
| `NOT_PUBLISHED` | Photo processed but not yet visible on Maps |
| `REJECTED` | Google rejected the photo (violates policies) |
| `UPLOAD_COMPLETE` | Upload finished, now in Google's queue |
| `PROCESSING` | Google is actively processing the photo metadata |
| `REJECTED` (transfer) | Upload failed or image invalid |

### 3.2 Retry Strategy
- Transient failures (599, 503): retry with exponential backoff, max 5 attempts
- Permanent failures (400, 403, 409): show user error, do not retry
- Token expiration: refresh token, re-auth flow
- Upload timeout: abandon after 10 minutes of no progress, show error

## 3. Error Handling

| Error Code | Meaning | Action |
|---|---|---|
| `400 bad_request` | Invalid request body, bad upload URL, invalid XMP | Show user-friendly error; do not retry |
| `403 forbidden` | Invalid/missing OAuth token, token expired | Refresh token; if refresh fails, re-auth |
| `409 conflict` | Duplicate photo ID, base revision mismatch | Use idempotencyToken; if duplicate, use existing photoId |
| `599 network_error` | Connection timeout | Retry with backoff |
| `503 service_unavailable` | Google API throttling | Retry with exponential backoff, max 5 attempts |

## 4. Recommended Client Library Pattern

```javascript
class StreetViewPublisher {
  constructor(accessToken, onStatusChange) {
    this.accessToken = accessToken;
    this.onStatusChange = onStatusChange;
    this.photoId = null;
    this.connections = [];
  }
  
  async startUpload(jpegBlob) {
    const formData = new FormData();
    formData.append('file', new File([jpegBlob], 'panorama.jpg', { type: 'image/jpeg' }));
    // Actually use JSON API as documented:
    const resp = await fetch('/api/google/start-upload', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.accessToken}` },
      body: JSON.stringify({
        idempotencyToken: crypto.randomUUID(),
        uploadType: 'RESUMABLE'
      })
    });
    const { uploadUrl, googlePhotoId } = await resp.json();
    this.photoId = googlePhotoId;
    
    // Upload the bytes
    await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: jpegBlob
    });
  }
  
  async createPhoto() {
    const resp = await fetch('/api/google/create-photo', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.accessToken}` },
      body: JSON.stringify({
        uploadReference: {
          uploadUrl: /* from startUpload */,
          id: this.photoId
        },
        pose: {
          gpsHeadingDegrees: this.heading,
          posePitchDegrees: 0.0,
          poseRollDegrees: 0.0
        },
        location: {
          latitude: this.latitude,
          longitude: this.longitude
        },
        time: new Date().toISOString(),
        connections: []
      })
    });
    return await resp.json();
  }
  
  async updateConnections(newConnections) {
    const resp = await fetch('/api/google/update', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.accessToken}` },
      body: JSON.stringify({
        updateMask: { paths: ['connections'] },
        photo: {
          name: `projects/*/photos/${this.photoId}`,
          connections: newConnections  // FULL list, never partial
        }
      })
    });
    this.connections = newConnections;
    this.onStatusChange();
  }
  
  async getStatus() {
    if (!this.photoId) return null;
    const resp = await fetch('/api/google/status', {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${this.accessToken}` },
      body: JSON.stringify({ photoId: this.photoId })
    });
    return await resp.json();
  }
}
```

