# Production Deployment Guide

## 1. Prerequisites
- **Node.js 20 LTS or newer**
- **PostgreSQL 16 + PostGIS 3.4+** (with `postgis` and `pg_trgm` extensions enabled)
- **Object Storage**: S3-compatible bucket (AWS S3 / Cloudflare R2) or persistent volume for `LOCAL_STORAGE_DIR`
- **Cloudflare Turnstile** site & secret keys for production anti-spam protection
- **Reverse Proxy / CDN**: Nginx, Caddy, or Cloudflare in front of Next.js for TLS, caching `/api/tiles/admin/*`, and edge rate limiting

---

## 2. Environment Variables
Copy `.env.example` to `.env` and set production secrets:

```env
DATABASE_URL="postgresql://<user>:<password>@<host>:5432/bd_missing_map?sslmode=require"
AUTH_SECRET="<64-byte-cryptographically-random-hex>"
NEXT_PUBLIC_APP_URL="https://your-domain.org"
STORAGE_DRIVER="local"
LOCAL_STORAGE_DIR="/var/lib/bd-child-map/uploads"
MAX_UPLOAD_BYTES=5242880
NEXT_PUBLIC_TURNSTILE_SITE_KEY="<turnstile-site-key>"
TURNSTILE_SECRET_KEY="<turnstile-secret-key>"
OTP_DELIVERY_MODE="smtp"
SMTP_HOST="smtp.your-provider.com"
SMTP_PORT="587"
SMTP_USER="..."
SMTP_PASS="..."
BOOTSTRAP_ADMIN_EMAIL="admin@your-domain.org"
BOOTSTRAP_ADMIN_PASSWORD="<strong-admin-password>"
```

---

## 3. Database Setup & Geographical Import

1. Run SQL schema migrations:
   ```bash
   npm run db:migrate
   ```
2. Ensure geographical datasets are present in `data/raw/` (`bangladesh-geocode`, `bangladesh-geojson`, `geoboundaries`, `hdx`) and run the idempotent ETL:
   ```bash
   npm run db:seed-geo
   ```
3. Bootstrap the initial Administrator account (or run `npm run db:seed-demo` in staging):
   ```bash
   npm run db:seed-demo
   ```

---

## 4. Build & Run

```bash
npm ci
npm run build
npm run start
```

### Recommended Nginx / CDN Rules
- Cache `GET /api/tiles/admin/*` and `GET /api/locations/boundary*` with `Cache-Control: public, max-age=3600`.
- Apply strict IP rate limiting on `/api/auth/*` and `POST /api/reports`.
- Never expose `LOCAL_STORAGE_DIR` as a static directory; all images must pass through `/api/media/[id]`.
- Configure automated daily `pg_dump --format=custom bd_missing_map` backups to encrypted off-site storage.
