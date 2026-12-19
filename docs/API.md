# REST API Documentation
## Bangladesh Interactive Map & Missing Children Platform

All endpoints return JSON unless otherwise noted (such as `.mvt` vector tiles or binary image media).

---

### 1. System Health
- **`GET /api/health`**
  - Returns `{ ok, database, postgis, divisionsLoaded }`.

---

### 2. Geographical Map, Search & Vector Tiles (Public)
- **`GET /api/locations/search?q=<query>&limit=15`**
  - Searches Divisions, Districts, Upazilas, Unions, Villages, Landmarks, Post Offices, and Roads in **Bangla or English** (`pg_trgm` + `ILIKE`), or parses coordinate strings (`"23.8103, 90.4125"`).
  - Returns `{ coordinateMatch, results[] }`.
- **`GET /api/locations/resolve?lat=<lat>&lng=<lng>`**
  - PostGIS point-in-polygon reverse geocoder resolving `(lat, lng)` inside Bangladesh (`20.34–26.64`, `88.01–92.68`) to `{ division, district, upazila, union, nearestPlace, formattedEn, formattedBn }`.
- **`GET /api/locations/hierarchy?level=division|district|upazila|union|place&parentId=<id>`**
  - Returns ordered child administrative units with bounding boxes (`bbox`) and centroids.
- **`GET /api/locations/boundary?level=division|district|upazila|union&id=<id>`**
  - Returns a single GeoJSON `Feature` for highlighting the selected administrative boundary on MapLibre.
- **`GET /api/tiles/admin/{level}/{z}/{x}/{y}.mvt`**
  - Streams Mapbox Vector Tiles (`application/vnd.mapbox-vector-tile`) directly from PostGIS `ST_AsMVT`.
  - Supported `{level}`: `division`, `district`, `upazila`, `union`, `place`.

---

### 3. Authentication & Verification
- **`POST /api/auth/register`**
  - Body: `{ fullName, email?, phone?, password, captchaToken }`.
  - Creates a `USER` account, sets HTTP-only session cookie, and issues a 6-digit email or phone OTP.
- **`POST /api/auth/verify-otp`**
  - Body: `{ channel: "EMAIL" | "PHONE", code }` or `{ resend: true, channel }`.
- **`POST /api/auth/login`**
  - Body: `{ identifier, password, captchaToken }`.
- **`POST /api/auth/logout`**
  - Clears session cookie.
- **`GET /api/auth/me` & `PATCH /api/auth/me`**
  - Returns current user profile or updates `fullName`.

---

### 4. Missing Children Reports
- **`GET /api/reports/public`**
  - Query params: `divisionId`, `districtId`, `upazilaId`, `unionId`, `status` (`APPROVED` | `FOUND`), `gender`, `q`, `bbox`, `page`, `limit`.
  - **Child Privacy Guarantee:** Strictly returns only `is_publicly_visible = TRUE` reports, uses generalized `public_point` coordinates, and **never** joins `missing_report_private`.
- **`GET /api/reports/[id]`**
  - Public-safe single report detail (only `APPROVED` / `FOUND`).
- **`GET /api/reports`** *(Authenticated)*
  - Lists reports submitted by the signed-in user (including pending/rejected statuses and moderation feedback).
- **`POST /api/reports`** *(Verified User + Turnstile/CAPTCHA + Rate Limited)*
  - Accepts `multipart/form-data` (including optional `photo` JPEG/PNG/WebP up to 5MB; EXIF/GPS metadata stripped via `sharp`) or JSON.
  - Enters `PENDING_REVIEW` (`is_publicly_visible = false`).
- **`PATCH /api/reports/[id]`** *(Owner Only)*
  - Allows the original reporter to update details or mark the child as `FOUND`. Server enforces `report.reporter_id === session.user.id` (`403` otherwise).
- **`GET /api/media/[id]?variant=display|thumb`**
  - Streams sanitized WebP image. Publicly accessible for `APPROVED`/`FOUND` reports; restricted to owner/admin for unapproved reports.

---

### 5. Admin & Moderation Endpoints (`ADMIN` / `MODERATOR` Role Required)
- **`GET /api/admin/reports?status=&q=&divisionId=&page=&limit=`**
  - Returns full report records including `exactLat`, `exactLng`, and confidential `privateContact`.
- **`GET /api/admin/reports/[id]`** — Returns chronological status history.
- **`PATCH /api/admin/reports/[id]`** — Body `{ action: "APPROVE" | "REJECT" | "MARK_FOUND" | "ARCHIVE" | "UPDATE_FIELDS", ... }`. Writes immutable `audit_logs`.
- **`DELETE /api/admin/reports/[id]`** — Permanently removes fraudulent/inappropriate reports and records an audit entry.
- **`GET /api/admin/users` & `PATCH /api/admin/users/[id]`** — Search users, suspend/unsuspend, or update roles (`ADMIN` only).
- **`GET /api/admin/geo` & `POST /api/admin/geo`** — View or add verified villages, landmarks, roads, rivers, and post offices in PostGIS.
- **`GET /api/admin/audit-logs`** — View immutable system activity logs.
