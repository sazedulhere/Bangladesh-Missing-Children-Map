# Bangladesh Interactive Map & Missing Children Information Platform

A production-ready, map-first geographical information system and verified missing-children alert platform covering all **8 divisions, 64 districts, 495+ upazilas & metropolitan thanas, 4,540+ unions, and thousands of villages, landmarks, post offices, and major roads** across Bangladesh.

![Bangladesh Interactive Map — Public View](docs/screenshots/public-map-osm.png)

---

## Screenshots

| Satellite & Administrative Boundaries | Street-Level Case Details |
| :---: | :---: |
| ![Satellite & Boundaries](docs/screenshots/bangladesh-satellite-boundaries.jpg) | ![Case Details](docs/screenshots/dhaka-case-details.jpg) |

| Map-Based Missing Child Reporting | Mobile Responsive Interface |
| :---: | :---: |
| ![Report Missing Child Modal](docs/screenshots/report-missing-child-modal.jpg) | <img src="docs/screenshots/mobile-map-view.jpg" alt="Mobile Responsive Map View" width="280" /> |

---

## One-Command Installation & Run

Clone the repository and run a single command to install dependencies, configure `.env`, start PostgreSQL 16 + PostGIS (via Docker Compose or an existing local instance), apply database migrations, download and import all Bangladesh geographical datasets, seed demo accounts, build, and start the server:

```bash
git clone https://github.com/xsazedul/Bangladesh-Missing-Children-Map.git && cd Bangladesh-Missing-Children-Map && npm run setup
```

Once setup completes, open:
- **Public Interactive Map:** `http://localhost:3000`
- **Map-First Admin Workspace:** `http://localhost:3000/admin`

> **Prerequisites:** [Node.js 20+](https://nodejs.org/), [Git](https://git-scm.com/), and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running) — or an already-running PostgreSQL 16 + PostGIS database configured in `.env`.

For normal local development after initial setup:
```bash
npm run dev
```

---

## Key Features

- **Complete Bangladesh Geographical Map (MapLibre GL JS + PostGIS MVT):**
  - Zoom-tiered Mapbox Vector Tiles (`/api/tiles/admin/{level}/{z}/{x}/{y}.mvt`) generated directly in PostGIS via `ST_AsMVT`.
  - Interactive drill-down through `Division → District → Upazila → Union → Village / Landmark`.
  - Basemap layer switcher (**Standard OSM**, **Clean Light**, **Satellite**) and boundary overlay controls.
  - Real-time administrative boundary highlighting and smooth `fitBounds` navigation.
- **Bilingual Bangla & English Search + Coordinate Lookup:**
  - Instant search dropdown across divisions, districts, upazilas, unions, villages, bazars/landmarks, post offices, and major roads using PostgreSQL `pg_trgm` fuzzy + prefix matching in both **English** and **বাংলা**.
  - Direct coordinate jump (e.g., `23.8103, 90.4125`) with Bangladesh bounding-box validation and point-in-polygon reverse geocoding.
- **Public Access Without Registration:**
  - Visitors can explore the full Bangladesh map, search areas, use GPS location (`My Location`), filter reports, and inspect verified missing-child alerts without creating an account.
- **Verified Missing-Child Reporting Workflow:**
  - Clicking anywhere on the map resolves the exact administrative hierarchy (`Division → District → Upazila → Union → Nearest Place`) and attaches it to the report.
  - Submitting a report requires an authenticated, email- or phone-verified account plus anti-spam verification.
  - Uploaded child photographs undergo magic-byte validation, EXIF/GPS metadata stripping, and WebP re-encoding via `sharp`.
  - Every new report enters `PENDING_REVIEW` and is only published to the public map after moderator/admin approval.
- **Map-First Admin Workspace (`/admin`):**
  - Opens directly onto the interactive Bangladesh map with live status filter pills (`Pending`, `Approved`, `Found`, `Rejected`, `All`), synchronized moderation queue, exact vs. generalized coordinate inspection, inline editing, approval/rejection/removal controls, user management, geographical feature management, and immutable system activity audit logs.
- **Responsive Desktop & Mobile UX:**
  - Desktop features a full-viewport map canvas with collapsible search/navigator sidebar, floating controls, and right slide-over case drawer.
  - Mobile adapts to a full-screen touch map with compact floating search overlay and expandable bottom sheet.

---

## System Architecture

```text
Browser (MapLibre GL JS + Responsive React UI)
   │
   ├── GET /api/tiles/admin/:level/:z/:x/:y.mvt  ──► PostGIS ST_AsMVT Vector Tiles
   ├── GET /api/locations/search|resolve|hierarchy ──► PostGIS ST_Contains + pg_trgm
   ├── GET /api/reports/public                    ──► Approved/Found Public Allowlist DTO
   ├── POST /api/reports                          ──► Verified Auth + Sharp EXIF Strip + Pending Queue
   └── /api/admin/*                               ──► RBAC Moderation + Immutable Audit Logs
                                                          │
                                                          ▼
                                               PostgreSQL 16 + PostGIS
                                        (Public tables isolated from private PII)
```

---

## Technologies & Dependencies

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 16 (App Router), React 19, TypeScript (`strict: true`) |
| **Styling & Icons** | Tailwind CSS v4, Lucide React |
| **Mapping** | MapLibre GL JS (WebGL + local self-hosted worker) |
| **Database & Spatial** | PostgreSQL 16, PostGIS 3.4+, `pg_trgm`, `pg` (`node-postgres`) |
| **Auth & Security** | HTTP-only HS256 JWT (`jose`), `bcryptjs`, Email/Phone OTP, Turnstile / Human Check, Rate Limiting |
| **Image Pipeline** | `sharp` (magic-byte check, EXIF removal, WebP display & thumbnail variants) |
| **Validation & Testing** | Zod, Vitest (unit/security), Playwright (end-to-end) |

---

## Manual Setup Instructions (Alternative to `npm run setup`)

### 1. PostgreSQL 16 + PostGIS Installation
- **Docker (Recommended — Windows / macOS / Linux):**
  ```bash
  docker compose up -d
  ```
- **Native Installation:**
  - **Windows:** Install PostgreSQL 16 (`winget install PostgreSQL.PostgreSQL.16`) and the OSGeo PostGIS bundle for PG 16.
  - **Ubuntu / Debian:** `sudo apt install postgresql-16 postgresql-16-postgis-3`
  - **macOS (Homebrew):** `brew install postgresql@16 postgis`

### 2. Environment Configuration
Copy `.env.example` to `.env` and set a strong random `AUTH_SECRET` (at least 32 characters) and your `DATABASE_URL`:
```bash
cp .env.example .env
```

### 3. Database Creation & Migration
Ensure the database `bd_missing_map` exists (Docker Compose creates it automatically), then run:
```bash
npm install
npm run db:migrate
```

### 4. Bangladesh Geographical Dataset Import
Download and import all divisions, districts, upazilas, city-corporation thanas, unions, ADM4 boundaries, villages, landmarks, post offices, and major routes:
```bash
npm run setup -- --no-start
```
Or, if `data/raw/` is already populated, run the idempotent ETL directly:
```bash
npm run db:seed-geo
```

### 5. Demo Accounts & Sample Reports
Seed demo accounts and initial reports across Dhaka, Sylhet, Chattogram, Rajshahi, and Khulna:
```bash
npm run db:seed-demo
```

| Role | Email / Identifier | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@bdchildmap.org` | `ChangeMeAdmin!2026` |
| **Verified Reporter** | `reporter@bdchildmap.org` | `ReporterDemo!2026` |

> Change demo credentials immediately in any staging or production environment.

---

## Workflows

### Missing-Child Reporting Workflow
1. Visitor opens `http://localhost:3000` (no registration required to browse).
2. Clicks anywhere on the map or searches a division/district/upazila/union/village/coordinate.
3. Clicks **Report Missing Child Here** (or the sidebar CTA).
4. Signs in or registers + verifies OTP inline without losing the selected map coordinates.
5. Enters child details, uploads an optional photograph, adds confidential guardian contact info, and submits.
6. Report is saved as `PENDING_REVIEW` and stays hidden from public view until verified and approved by a moderator/admin.

### Admin Moderation Workflow (`/admin`)
1. Administrator signs in at `http://localhost:3000/admin`.
2. Workspace opens directly onto the interactive Bangladesh map showing `Pending`, `Approved`, `Found`, and `Rejected` reports.
3. Selecting any report flies the map to its exact reported coordinates (`exact_point`), displays confidential reporter contact info and status history, and allows the admin to **Approve & Publish**, **Reject**, **Edit**, **Toggle Public Visibility**, **Mark Found**, or **Remove** the report.
4. Overlay drawers provide **Users Management**, **Geographical Features Manager**, and **System Activity Audit Logs**.

---

## API Documentation

Full endpoint specifications are available in [docs/API.md](docs/API.md) and production hosting guidance in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Summary of routes:
- **System:** `GET /api/health`
- **Geospatial & Tiles:** `GET /api/tiles/admin/[level]/[z]/[x]/[y]`, `GET /api/locations/search`, `GET /api/locations/resolve`, `GET /api/locations/hierarchy`, `GET /api/locations/boundary`
- **Auth:** `POST /api/auth/register`, `POST /api/auth/verify-otp`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET|PATCH /api/auth/me`
- **Reports & Media:** `GET /api/reports/public`, `GET|POST /api/reports`, `GET|PATCH /api/reports/[id]`, `GET /api/media/[id]`
- **Admin (`ADMIN` / `MODERATOR`):** `GET /api/admin/reports`, `GET|PATCH|DELETE /api/admin/reports/[id]`, `GET /api/admin/users`, `PATCH /api/admin/users/[id]`, `GET|POST /api/admin/geo`, `GET /api/admin/audit-logs`

---

## Security & Child Privacy

- **Strict PII Isolation:** Guardian names, phone numbers, emails, and exact residential addresses live in `missing_report_private` and are never joined in public API queries.
- **Coordinate Generalization:** Public markers use a deterministic neighborhood offset (`public_point`), while moderators see `exact_point`.
- **Upload Hardening:** Uploaded photos are verified by magic bytes (JPEG/PNG/WebP), stripped of all EXIF/GPS metadata, and re-encoded to WebP outside the web root.
- **Access Control & Ownership:** Users can edit only their own reports (`403` enforced server-side on non-owners); admin endpoints enforce `ADMIN`/`MODERATOR` roles (`401`/`403`).
- **Abuse Defense:** Sliding-window rate limiting, Turnstile/anti-spam verification, and immutable `audit_logs`.

---

## Verification & Testing

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

---

## Troubleshooting

- **Docker is not running or missing:** Start Docker Desktop (Windows/macOS) or `sudo systemctl start docker` (Linux), then re-run `npm run setup`.
- **Port `5432` already in use:** `npm run setup` automatically scans ports `5432–5445` and updates `DATABASE_URL` in `.env` when starting the Docker database container.
- **Map tiles or boundaries not rendering:** Verify `/api/health` returns `divisionsLoaded: 8` and ensure `public/maplibre-gl-worker.mjs` exists (regenerated automatically on `npm install` via `postinstall`).
- **Re-importing geographical data:** Run `npm run setup -- --force-geo` or `npm run db:seed-geo` (all import steps are idempotent).

---

## Contributing & License

- See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.
- Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see [LICENSE](LICENSE).
