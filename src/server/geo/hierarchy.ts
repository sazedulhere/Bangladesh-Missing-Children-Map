import { query } from "@/server/db/pool";

export interface HierarchyNode {
  id: number;
  bbsCode: string;
  nameEn: string;
  nameBn: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number] | null;
}

export async function listDivisions(): Promise<HierarchyNode[]> {
  const res = await query<{
    id: number;
    bbs_code: string;
    name_en: string;
    name_bn: string;
    lat: number;
    lng: number;
    bbox: number[];
  }>(
    `SELECT id, bbs_code, name_en, name_bn, ST_Y(centroid) AS lat, ST_X(centroid) AS lng, bbox
     FROM admin_divisions
     ORDER BY name_en ASC`
  );
  return res.rows.map(mapHierarchyRow);
}

export async function listDistrictsByDivision(
  divisionId: number
): Promise<HierarchyNode[]> {
  const res = await query<{
    id: number;
    bbs_code: string;
    name_en: string;
    name_bn: string;
    lat: number;
    lng: number;
    bbox: number[];
  }>(
    `SELECT id, bbs_code, name_en, name_bn, ST_Y(centroid) AS lat, ST_X(centroid) AS lng, bbox
     FROM admin_districts
     WHERE division_id = $1
     ORDER BY name_en ASC`,
    [divisionId]
  );
  return res.rows.map(mapHierarchyRow);
}

export async function listUpazilasByDistrict(
  districtId: number
): Promise<HierarchyNode[]> {
  const res = await query<{
    id: number;
    bbs_code: string;
    name_en: string;
    name_bn: string;
    lat: number;
    lng: number;
    bbox: number[];
  }>(
    `SELECT id, bbs_code, name_en, name_bn, ST_Y(centroid) AS lat, ST_X(centroid) AS lng, bbox
     FROM admin_upazilas
     WHERE district_id = $1
     ORDER BY name_en ASC`,
    [districtId]
  );
  return res.rows.map(mapHierarchyRow);
}

export async function listUnionsByUpazila(
  upazilaId: number
): Promise<HierarchyNode[]> {
  const res = await query<{
    id: number;
    bbs_code: string;
    name_en: string;
    name_bn: string;
    lat: number;
    lng: number;
    bbox: number[] | null;
  }>(
    `SELECT id, bbs_code, name_en, name_bn, ST_Y(centroid) AS lat, ST_X(centroid) AS lng, bbox
     FROM admin_unions
     WHERE upazila_id = $1
     ORDER BY name_en ASC`,
    [upazilaId]
  );
  return res.rows.map(mapHierarchyRow);
}

export async function listPlacesByArea(params: {
  unionId?: number;
  upazilaId?: number;
  limit?: number;
}): Promise<
  Array<{
    id: number;
    featureType: string;
    nameEn: string;
    nameBn: string | null;
    lat: number;
    lng: number;
  }>
> {
  const limit = Math.min(Math.max(params.limit ?? 100, 1), 250);
  if (params.unionId) {
    const res = await query<{
      id: number;
      feature_type: string;
      name_en: string;
      name_bn: string | null;
      lat: number;
      lng: number;
    }>(
      `SELECT id::int, feature_type::text, name_en, name_bn,
              ST_Y(ST_Centroid(geom)) AS lat, ST_X(ST_Centroid(geom)) AS lng
       FROM geo_places
       WHERE union_id = $1
       ORDER BY name_en ASC
       LIMIT $2`,
      [params.unionId, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      featureType: r.feature_type,
      nameEn: r.name_en,
      nameBn: r.name_bn,
      lat: Number(r.lat),
      lng: Number(r.lng),
    }));
  }

  if (params.upazilaId) {
    const res = await query<{
      id: number;
      feature_type: string;
      name_en: string;
      name_bn: string | null;
      lat: number;
      lng: number;
    }>(
      `SELECT id::int, feature_type::text, name_en, name_bn,
              ST_Y(ST_Centroid(geom)) AS lat, ST_X(ST_Centroid(geom)) AS lng
       FROM geo_places
       WHERE upazila_id = $1
       ORDER BY name_en ASC
       LIMIT $2`,
      [params.upazilaId, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      featureType: r.feature_type,
      nameEn: r.name_en,
      nameBn: r.name_bn,
      lat: Number(r.lat),
      lng: Number(r.lng),
    }));
  }

  return [];
}

export async function getBoundaryFeatureGeoJson(
  level: "division" | "district" | "upazila" | "union",
  id: number
): Promise<GeoJSON.Feature | null> {
  const tableMap = {
    division: { table: "admin_divisions", col: "geom" },
    district: { table: "admin_districts", col: "geom" },
    upazila: { table: "admin_upazilas", col: "geom" },
    union: { table: "admin_unions", col: "geom" },
  } as const;

  const target = tableMap[level];
  const res = await query<{
    id: number;
    name_en: string;
    name_bn: string;
    bbs_code: string;
    geojson: GeoJSON.Geometry | null;
    lat: number;
    lng: number;
  }>(
    `SELECT id, name_en, name_bn, bbs_code,
            ST_AsGeoJSON(${target.col})::json AS geojson,
            ST_Y(centroid) AS lat,
            ST_X(centroid) AS lng
     FROM ${target.table}
     WHERE id = $1`,
    [id]
  );

  const row = res.rows[0];
  if (!row) return null;

  const geometry: GeoJSON.Geometry = row.geojson ?? {
    type: "Point",
    coordinates: [Number(row.lng), Number(row.lat)],
  };

  return {
    type: "Feature",
    properties: {
      id: row.id,
      level,
      nameEn: row.name_en,
      nameBn: row.name_bn,
      bbsCode: row.bbs_code,
    },
    geometry,
  };
}

function mapHierarchyRow(row: {
  id: number;
  bbs_code: string;
  name_en: string;
  name_bn: string;
  lat: number;
  lng: number;
  bbox: number[] | null;
}): HierarchyNode {
  return {
    id: row.id,
    bbsCode: row.bbs_code,
    nameEn: row.name_en,
    nameBn: row.name_bn,
    lat: Number(row.lat),
    lng: Number(row.lng),
    bbox: row.bbox
      ? [
          Number(row.bbox[0]),
          Number(row.bbox[1]),
          Number(row.bbox[2]),
          Number(row.bbox[3]),
        ]
      : null,
  };
}
