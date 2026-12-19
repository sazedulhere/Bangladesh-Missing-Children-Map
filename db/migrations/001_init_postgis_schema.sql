-- Migration 001: Core PostGIS Geospatial Hierarchy, Missing Reports, Isolated PII, Auth & Audit Logs

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Administrative Hierarchy (Bangladesh: Division -> District -> Upazila -> Union)
CREATE TABLE IF NOT EXISTS admin_divisions (
    id          SERIAL PRIMARY KEY,
    bbs_code    VARCHAR(8) UNIQUE NOT NULL,
    name_en     TEXT NOT NULL,
    name_bn     TEXT NOT NULL,
    url_slug    TEXT UNIQUE NOT NULL,
    centroid    GEOMETRY(Point, 4326) NOT NULL,
    geom        GEOMETRY(MultiPolygon, 4326) NOT NULL,
    bbox        DOUBLE PRECISION[4] NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_divisions_geom ON admin_divisions USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_divisions_name_trgm ON admin_divisions USING GIN ((name_en || ' ' || name_bn) gin_trgm_ops);

CREATE TABLE IF NOT EXISTS admin_districts (
    id          SERIAL PRIMARY KEY,
    division_id INT NOT NULL REFERENCES admin_divisions(id) ON DELETE RESTRICT,
    bbs_code    VARCHAR(10) UNIQUE NOT NULL,
    name_en     TEXT NOT NULL,
    name_bn     TEXT NOT NULL,
    url_slug    TEXT NOT NULL,
    centroid    GEOMETRY(Point, 4326) NOT NULL,
    geom        GEOMETRY(MultiPolygon, 4326) NOT NULL,
    bbox        DOUBLE PRECISION[4] NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_districts_div ON admin_districts (division_id);
CREATE INDEX IF NOT EXISTS idx_districts_geom ON admin_districts USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_districts_name_trgm ON admin_districts USING GIN ((name_en || ' ' || name_bn) gin_trgm_ops);

CREATE TABLE IF NOT EXISTS admin_upazilas (
    id           SERIAL PRIMARY KEY,
    district_id  INT NOT NULL REFERENCES admin_districts(id) ON DELETE RESTRICT,
    bbs_code     VARCHAR(12) UNIQUE NOT NULL,
    name_en      TEXT NOT NULL,
    name_bn      TEXT NOT NULL,
    is_city_corp BOOLEAN NOT NULL DEFAULT FALSE,
    centroid     GEOMETRY(Point, 4326) NOT NULL,
    geom         GEOMETRY(MultiPolygon, 4326) NOT NULL,
    bbox         DOUBLE PRECISION[4] NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_upazilas_dist ON admin_upazilas (district_id);
CREATE INDEX IF NOT EXISTS idx_upazilas_geom ON admin_upazilas USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_upazilas_name_trgm ON admin_upazilas USING GIN ((name_en || ' ' || name_bn) gin_trgm_ops);

CREATE TABLE IF NOT EXISTS admin_unions (
    id          SERIAL PRIMARY KEY,
    upazila_id  INT NOT NULL REFERENCES admin_upazilas(id) ON DELETE RESTRICT,
    bbs_code    VARCHAR(16) UNIQUE NOT NULL,
    name_en     TEXT NOT NULL,
    name_bn     TEXT NOT NULL,
    centroid    GEOMETRY(Point, 4326) NOT NULL,
    geom        GEOMETRY(MultiPolygon, 4326),
    bbox        DOUBLE PRECISION[4]
);
CREATE INDEX IF NOT EXISTS idx_unions_upazila ON admin_unions (upazila_id);
CREATE INDEX IF NOT EXISTS idx_unions_geom ON admin_unions USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_unions_centroid ON admin_unions USING GIST (centroid);
CREATE INDEX IF NOT EXISTS idx_unions_name_trgm ON admin_unions USING GIN ((name_en || ' ' || name_bn) gin_trgm_ops);

DO $$ BEGIN
    CREATE TYPE geo_feature_type AS ENUM ('VILLAGE', 'LANDMARK', 'RIVER', 'ROAD', 'POST_OFFICE');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS geo_places (
    id           BIGSERIAL PRIMARY KEY,
    union_id     INT REFERENCES admin_unions(id) ON DELETE SET NULL,
    upazila_id   INT REFERENCES admin_upazilas(id) ON DELETE SET NULL,
    district_id  INT REFERENCES admin_districts(id) ON DELETE SET NULL,
    division_id  INT REFERENCES admin_divisions(id) ON DELETE SET NULL,
    feature_type geo_feature_type NOT NULL,
    name_en      TEXT NOT NULL,
    name_bn      TEXT,
    osm_id       BIGINT,
    postcode     VARCHAR(12),
    geom         GEOMETRY(Geometry, 4326) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_places_osm_unique ON geo_places (feature_type, osm_id) WHERE osm_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_places_geom ON geo_places USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_places_union ON geo_places (union_id) WHERE union_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_places_upazila ON geo_places (upazila_id) WHERE upazila_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_places_name_trgm ON geo_places USING GIN ((name_en || ' ' || COALESCE(name_bn, '')) gin_trgm_ops);

-- 2. Users & Verification
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('USER', 'MODERATOR', 'ADMIN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE report_status AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'FOUND', 'ARCHIVED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE child_gender AS ENUM ('MALE', 'FEMALE', 'OTHER', 'UNKNOWN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name         TEXT NOT NULL,
    email             TEXT UNIQUE,
    phone             TEXT UNIQUE,
    password_hash     TEXT NOT NULL,
    role              user_role NOT NULL DEFAULT 'USER',
    email_verified_at TIMESTAMPTZ,
    phone_verified_at TIMESTAMPTZ,
    is_suspended      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_user_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS verification_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel     TEXT NOT NULL CHECK (channel IN ('EMAIL', 'PHONE', 'PASSWORD_RESET')),
    code_hash   TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_verif_user_channel ON verification_tokens (user_id, channel, created_at DESC);

-- 3. Missing Child Reports (Public-safe core + Isolated Sensitive PII)
CREATE TABLE IF NOT EXISTS missing_reports (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_code            VARCHAR(20) UNIQUE NOT NULL,
    reporter_id          UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status               report_status NOT NULL DEFAULT 'PENDING_REVIEW',
    is_publicly_visible  BOOLEAN NOT NULL DEFAULT FALSE,

    child_name           TEXT,
    approx_age           SMALLINT CHECK (approx_age BETWEEN 0 AND 17),
    gender               child_gender NOT NULL DEFAULT 'UNKNOWN',
    physical_description TEXT NOT NULL,
    clothing_description TEXT NOT NULL,
    last_seen_at         TIMESTAMPTZ NOT NULL,
    last_seen_landmark   TEXT NOT NULL,
    additional_notes     TEXT,

    exact_point          GEOMETRY(Point, 4326) NOT NULL,
    public_point         GEOMETRY(Point, 4326) NOT NULL,
    division_id          INT NOT NULL REFERENCES admin_divisions(id),
    district_id          INT NOT NULL REFERENCES admin_districts(id),
    upazila_id           INT NOT NULL REFERENCES admin_upazilas(id),
    union_id             INT REFERENCES admin_unions(id),
    village_name         TEXT,

    reviewed_by          UUID REFERENCES users(id),
    reviewed_at          TIMESTAMPTZ,
    rejection_reason     TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_vis ON missing_reports (status, is_publicly_visible);
CREATE INDEX IF NOT EXISTS idx_reports_public_point ON missing_reports USING GIST (public_point) WHERE is_publicly_visible = TRUE;
CREATE INDEX IF NOT EXISTS idx_reports_exact_point ON missing_reports USING GIST (exact_point);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON missing_reports (reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_admin_geo ON missing_reports (division_id, district_id, upazila_id, union_id);
CREATE INDEX IF NOT EXISTS idx_reports_last_seen ON missing_reports (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS missing_report_private (
    report_id                 UUID PRIMARY KEY REFERENCES missing_reports(id) ON DELETE CASCADE,
    reporter_contact_name     TEXT NOT NULL,
    reporter_phone_primary    TEXT NOT NULL,
    reporter_phone_secondary  TEXT,
    reporter_email            TEXT,
    exact_residential_address TEXT,
    relationship_to_child     TEXT NOT NULL,
    moderation_internal_note  TEXT
);

CREATE TABLE IF NOT EXISTS report_media (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id   UUID NOT NULL REFERENCES missing_reports(id) ON DELETE CASCADE,
    storage_key TEXT NOT NULL,
    thumb_key   TEXT NOT NULL,
    mime_type   TEXT NOT NULL,
    width       INT NOT NULL,
    height      INT NOT NULL,
    size_bytes  INT NOT NULL,
    is_primary  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_report_media_report ON report_media (report_id);

CREATE TABLE IF NOT EXISTS report_status_history (
    id          BIGSERIAL PRIMARY KEY,
    report_id   UUID NOT NULL REFERENCES missing_reports(id) ON DELETE CASCADE,
    actor_id    UUID NOT NULL REFERENCES users(id),
    from_status report_status,
    to_status   report_status NOT NULL,
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_status_history_report ON report_status_history (report_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    UUID REFERENCES users(id),
    actor_role  user_role,
    action      TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id   TEXT NOT NULL,
    ip_hash     TEXT,
    metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs (target_type, target_id);
