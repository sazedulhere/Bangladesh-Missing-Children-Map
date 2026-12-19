import { query } from "@/server/db/pool";
import { parseCoordinateQuery } from "@/server/geo/validation";

export type AdminLevel = "division" | "district" | "upazila" | "union" | "place";

export interface ResolvedLocation {
  lat: number;
  lng: number;
  division: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  district: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  upazila: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  union: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  nearestPlace: {
    id: number;
    nameEn: string;
    nameBn: string | null;
    featureType: string;
    distanceMeters: number;
  } | null;
  formattedEn: string;
  formattedBn: string;
}

export interface SearchLocationItem {
  id: number;
  level: AdminLevel;
  featureType?: string;
  nameEn: string;
  nameBn: string | null;
  hierarchyEn: string;
  hierarchyBn: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number];
}

export async function resolveCoordinates(
  lat: number,
  lng: number
): Promise<ResolvedLocation> {
  const pointSql = "ST_SetSRID(ST_MakePoint($1, $2), 4326)";

  const [divRes, distRes, upaRes, unionRes, placeRes] = await Promise.all([
    query<{ id: number; name_en: string; name_bn: string; bbs_code: string }>(
      `SELECT id, name_en, name_bn, bbs_code
       FROM admin_divisions
       ORDER BY ST_Contains(geom, ${pointSql}) DESC,
                ST_Distance(centroid::geography, ${pointSql}::geography) ASC
       LIMIT 1`,
      [lng, lat]
    ),
    query<{ id: number; name_en: string; name_bn: string; bbs_code: string }>(
      `SELECT id, name_en, name_bn, bbs_code
       FROM admin_districts
       ORDER BY ST_Contains(geom, ${pointSql}) DESC,
                ST_Distance(centroid::geography, ${pointSql}::geography) ASC
       LIMIT 1`,
      [lng, lat]
    ),
    query<{ id: number; name_en: string; name_bn: string; bbs_code: string }>(
      `SELECT id, name_en, name_bn, bbs_code
       FROM admin_upazilas
       ORDER BY ST_Contains(geom, ${pointSql}) DESC,
                ST_Distance(centroid::geography, ${pointSql}::geography) ASC
       LIMIT 1`,
      [lng, lat]
    ),
    query<{ id: number; name_en: string; name_bn: string; bbs_code: string }>(
      `SELECT id, name_en, name_bn, bbs_code
       FROM admin_unions
       WHERE (geom IS NOT NULL AND ST_Contains(geom, ${pointSql}))
       ORDER BY ST_Distance(centroid::geography, ${pointSql}::geography) ASC
       LIMIT 1`,
      [lng, lat]
    ),
    query<{
      id: number;
      name_en: string;
      name_bn: string | null;
      feature_type: string;
      dist_m: number;
    }>(
      `SELECT id, name_en, name_bn, feature_type,
              ST_Distance(geom::geography, ${pointSql}::geography) AS dist_m
       FROM geo_places
       WHERE ST_DWithin(geom::geography, ${pointSql}::geography, 5000)
       ORDER BY dist_m ASC
       LIMIT 1`,
      [lng, lat]
    ),
  ]);

  let unionRow = unionRes.rows[0] ?? null;
  // Fallback to nearest union centroid inside the upazila when polygon is unavailable
  if (!unionRow && upaRes.rows[0]) {
    const nearestUnion = await query<{
      id: number;
      name_en: string;
      name_bn: string;
      bbs_code: string;
    }>(
      `SELECT id, name_en, name_bn, bbs_code
       FROM admin_unions
       WHERE upazila_id = $3
       ORDER BY ST_Distance(centroid::geography, ${pointSql}::geography) ASC
       LIMIT 1`,
      [lng, lat, upaRes.rows[0].id]
    );
    unionRow = nearestUnion.rows[0] ?? null;
  }

  const div = divRes.rows[0]
    ? {
        id: divRes.rows[0].id,
        nameEn: divRes.rows[0].name_en,
        nameBn: divRes.rows[0].name_bn,
        bbsCode: divRes.rows[0].bbs_code,
      }
    : null;
  const dist = distRes.rows[0]
    ? {
        id: distRes.rows[0].id,
        nameEn: distRes.rows[0].name_en,
        nameBn: distRes.rows[0].name_bn,
        bbsCode: distRes.rows[0].bbs_code,
      }
    : null;
  const upa = upaRes.rows[0]
    ? {
        id: upaRes.rows[0].id,
        nameEn: upaRes.rows[0].name_en,
        nameBn: upaRes.rows[0].name_bn,
        bbsCode: upaRes.rows[0].bbs_code,
      }
    : null;
  const union = unionRow
    ? {
        id: unionRow.id,
        nameEn: unionRow.name_en,
        nameBn: unionRow.name_bn,
        bbsCode: unionRow.bbs_code,
      }
    : null;
  const nearestPlace = placeRes.rows[0]
    ? {
        id: Number(placeRes.rows[0].id),
        nameEn: placeRes.rows[0].name_en,
        nameBn: placeRes.rows[0].name_bn,
        featureType: placeRes.rows[0].feature_type,
        distanceMeters: Math.round(placeRes.rows[0].dist_m),
      }
    : null;

  const enParts = [
    nearestPlace?.nameEn,
    union?.nameEn,
    upa?.nameEn,
    dist?.nameEn,
    div ? `${div.nameEn} Division` : null,
  ].filter(Boolean);

  const bnParts = [
    nearestPlace?.nameBn ?? nearestPlace?.nameEn,
    union?.nameBn,
    upa?.nameBn,
    dist?.nameBn,
    div ? `${div.nameBn} বিভাগ` : null,
  ].filter(Boolean);

  return {
    lat,
    lng,
    division: div,
    district: dist,
    upazila: upa,
    union,
    nearestPlace,
    formattedEn: enParts.join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    formattedBn: bnParts.join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
  };
}

export async function searchBangladeshLocations(
  rawQuery: string,
  limit = 15
): Promise<{ coordinateMatch: ResolvedLocation | null; results: SearchLocationItem[] }> {
  const q = rawQuery.trim();
  if (!q) {
    return { coordinateMatch: null, results: [] };
  }

  const coords = parseCoordinateQuery(q);
  if (coords) {
    const resolved = await resolveCoordinates(coords.lat, coords.lng);
    return { coordinateMatch: resolved, results: [] };
  }

  const likePattern = `%${q}%`;
  const prefixPattern = `${q}%`;
  const safeLimit = Math.min(Math.max(limit, 1), 30);

  const sql = `
    WITH candidates AS (
      SELECT
        d.id,
        'division'::text AS level,
        NULL::text AS feature_type,
        d.name_en,
        d.name_bn,
        d.name_en || ' Division' AS hierarchy_en,
        d.name_bn || ' বিভাগ' AS hierarchy_bn,
        ST_Y(d.centroid) AS lat,
        ST_X(d.centroid) AS lng,
        d.bbox,
        (CASE WHEN d.name_en ILIKE $2 OR d.name_bn ILIKE $2 THEN 100 ELSE 60 END)
          + GREATEST(similarity(d.name_en, $3), similarity(d.name_bn, $3)) * 20 AS score
      FROM admin_divisions d
      WHERE d.name_en ILIKE $1 OR d.name_bn ILIKE $1 OR (d.name_en || ' ' || d.name_bn) % $3

      UNION ALL

      SELECT
        dist.id,
        'district'::text AS level,
        NULL::text AS feature_type,
        dist.name_en,
        dist.name_bn,
        dist.name_en || ' District, ' || dv.name_en AS hierarchy_en,
        dist.name_bn || ' জেলা, ' || dv.name_bn AS hierarchy_bn,
        ST_Y(dist.centroid) AS lat,
        ST_X(dist.centroid) AS lng,
        dist.bbox,
        (CASE WHEN dist.name_en ILIKE $2 OR dist.name_bn ILIKE $2 THEN 95 ELSE 55 END)
          + GREATEST(similarity(dist.name_en, $3), similarity(dist.name_bn, $3)) * 20 AS score
      FROM admin_districts dist
      JOIN admin_divisions dv ON dv.id = dist.division_id
      WHERE dist.name_en ILIKE $1 OR dist.name_bn ILIKE $1 OR (dist.name_en || ' ' || dist.name_bn) % $3

      UNION ALL

      SELECT
        u.id,
        'upazila'::text AS level,
        NULL::text AS feature_type,
        u.name_en,
        u.name_bn,
        u.name_en || ', ' || dist.name_en || ', ' || dv.name_en AS hierarchy_en,
        u.name_bn || ', ' || dist.name_bn || ', ' || dv.name_bn AS hierarchy_bn,
        ST_Y(u.centroid) AS lat,
        ST_X(u.centroid) AS lng,
        u.bbox,
        (CASE WHEN u.name_en ILIKE $2 OR u.name_bn ILIKE $2 THEN 90 ELSE 50 END)
          + GREATEST(similarity(u.name_en, $3), similarity(u.name_bn, $3)) * 20 AS score
      FROM admin_upazilas u
      JOIN admin_districts dist ON dist.id = u.district_id
      JOIN admin_divisions dv ON dv.id = dist.division_id
      WHERE u.name_en ILIKE $1 OR u.name_bn ILIKE $1 OR (u.name_en || ' ' || u.name_bn) % $3

      UNION ALL

      SELECT
        un.id,
        'union'::text AS level,
        NULL::text AS feature_type,
        un.name_en,
        un.name_bn,
        un.name_en || ', ' || u.name_en || ', ' || dist.name_en AS hierarchy_en,
        un.name_bn || ', ' || u.name_bn || ', ' || dist.name_bn AS hierarchy_bn,
        ST_Y(un.centroid) AS lat,
        ST_X(un.centroid) AS lng,
        COALESCE(
          un.bbox,
          ARRAY[ST_X(un.centroid) - 0.03, ST_Y(un.centroid) - 0.03, ST_X(un.centroid) + 0.03, ST_Y(un.centroid) + 0.03]
        ) AS bbox,
        (CASE WHEN un.name_en ILIKE $2 OR un.name_bn ILIKE $2 THEN 85 ELSE 45 END)
          + GREATEST(similarity(un.name_en, $3), similarity(un.name_bn, $3)) * 20 AS score
      FROM admin_unions un
      JOIN admin_upazilas u ON u.id = un.upazila_id
      JOIN admin_districts dist ON dist.id = u.district_id
      WHERE un.name_en ILIKE $1 OR un.name_bn ILIKE $1 OR (un.name_en || ' ' || un.name_bn) % $3

      UNION ALL

      SELECT
        p.id::int,
        'place'::text AS level,
        p.feature_type::text AS feature_type,
        p.name_en,
        p.name_bn,
        COALESCE(p.name_en, '') || COALESCE(', ' || u.name_en, '') || COALESCE(', ' || dist.name_en, '') AS hierarchy_en,
        COALESCE(p.name_bn, p.name_en) || COALESCE(', ' || u.name_bn, '') || COALESCE(', ' || dist.name_bn, '') AS hierarchy_bn,
        ST_Y(ST_Centroid(p.geom)) AS lat,
        ST_X(ST_Centroid(p.geom)) AS lng,
        ARRAY[
          ST_XMin(p.geom) - 0.015,
          ST_YMin(p.geom) - 0.015,
          ST_XMax(p.geom) + 0.015,
          ST_YMax(p.geom) + 0.015
        ] AS bbox,
        (CASE WHEN p.name_en ILIKE $2 OR COALESCE(p.name_bn, '') ILIKE $2 THEN 80 ELSE 40 END)
          + GREATEST(similarity(p.name_en, $3), similarity(COALESCE(p.name_bn, ''), $3)) * 20 AS score
      FROM geo_places p
      LEFT JOIN admin_upazilas u ON u.id = p.upazila_id
      LEFT JOIN admin_districts dist ON dist.id = p.district_id
      WHERE p.name_en ILIKE $1 OR COALESCE(p.name_bn, '') ILIKE $1
         OR (p.name_en || ' ' || COALESCE(p.name_bn, '')) % $3
    )
    SELECT id, level, feature_type, name_en, name_bn, hierarchy_en, hierarchy_bn, lat, lng, bbox
    FROM candidates
    ORDER BY score DESC, name_en ASC
    LIMIT $4
  `;

  const res = await query<{
    id: number;
    level: AdminLevel;
    feature_type: string | null;
    name_en: string;
    name_bn: string | null;
    hierarchy_en: string;
    hierarchy_bn: string;
    lat: number;
    lng: number;
    bbox: number[];
  }>(sql, [likePattern, prefixPattern, q, safeLimit]);

  return {
    coordinateMatch: null,
    results: res.rows.map((r) => ({
      id: r.id,
      level: r.level,
      featureType: r.feature_type ?? undefined,
      nameEn: r.name_en,
      nameBn: r.name_bn,
      hierarchyEn: r.hierarchy_en,
      hierarchyBn: r.hierarchy_bn,
      lat: Number(r.lat),
      lng: Number(r.lng),
      bbox: [
        Number(r.bbox[0]),
        Number(r.bbox[1]),
        Number(r.bbox[2]),
        Number(r.bbox[3]),
      ],
    })),
  };
}

export async function generateAdminMvtTile(
  level: "division" | "district" | "upazila" | "union" | "place",
  z: number,
  x: number,
  y: number
): Promise<Buffer> {
  let sql: string;

  if (level === "division") {
    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS geom),
      mvtgeom AS (
        SELECT d.id, d.bbs_code, d.name_en, d.name_bn, 'division' AS level,
               ST_AsMVTGeom(ST_Transform(d.geom, 3857), bounds.geom, 4096, 64, true) AS geom
        FROM admin_divisions d, bounds
        WHERE d.geom && ST_Transform(bounds.geom, 4326)
      )
      SELECT ST_AsMVT(mvtgeom.*, 'admin_divisions', 4096, 'geom') AS mvt FROM mvtgeom
    `;
  } else if (level === "district") {
    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS geom),
      mvtgeom AS (
        SELECT dist.id, dist.division_id, dist.bbs_code, dist.name_en, dist.name_bn, 'district' AS level,
               ST_AsMVTGeom(ST_Transform(dist.geom, 3857), bounds.geom, 4096, 64, true) AS geom
        FROM admin_districts dist, bounds
        WHERE dist.geom && ST_Transform(bounds.geom, 4326)
      )
      SELECT ST_AsMVT(mvtgeom.*, 'admin_districts', 4096, 'geom') AS mvt FROM mvtgeom
    `;
  } else if (level === "upazila") {
    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS geom),
      mvtgeom AS (
        SELECT u.id, u.district_id, u.bbs_code, u.name_en, u.name_bn, 'upazila' AS level,
               ST_AsMVTGeom(ST_Transform(u.geom, 3857), bounds.geom, 4096, 64, true) AS geom
        FROM admin_upazilas u, bounds
        WHERE u.geom && ST_Transform(bounds.geom, 4326)
      )
      SELECT ST_AsMVT(mvtgeom.*, 'admin_upazilas', 4096, 'geom') AS mvt FROM mvtgeom
    `;
  } else if (level === "union") {
    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS geom),
      mvtgeom AS (
        SELECT un.id, un.upazila_id, un.bbs_code, un.name_en, un.name_bn, 'union' AS level,
               ST_AsMVTGeom(ST_Transform(COALESCE(un.geom, ST_Buffer(un.centroid::geography, 1200)::geometry), 3857), bounds.geom, 4096, 64, true) AS geom
        FROM admin_unions un, bounds
        WHERE COALESCE(un.geom, un.centroid) && ST_Transform(bounds.geom, 4326)
      )
      SELECT ST_AsMVT(mvtgeom.*, 'admin_unions', 4096, 'geom') AS mvt FROM mvtgeom
    `;
  } else {
    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS geom),
      mvtgeom AS (
        SELECT p.id, p.feature_type, p.name_en, COALESCE(p.name_bn, p.name_en) AS name_bn, 'place' AS level,
               ST_AsMVTGeom(ST_Transform(p.geom, 3857), bounds.geom, 4096, 64, true) AS geom
        FROM geo_places p, bounds
        WHERE p.geom && ST_Transform(bounds.geom, 4326)
      )
      SELECT ST_AsMVT(mvtgeom.*, 'geo_places', 4096, 'geom') AS mvt FROM mvtgeom
    `;
  }

  const res = await query<{ mvt: Buffer | null }>(sql, [z, x, y]);
  return res.rows[0]?.mvt ?? Buffer.alloc(0);
}
