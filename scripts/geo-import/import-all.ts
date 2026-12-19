import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";

function loadDotEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function normName(raw: string | null | undefined): string {
  if (!raw) return "";
  const lower = raw
    .toLowerCase()
    .replace(/['’`.()-]/g, "")
    .replace(/\bsadar\b/g, "sadar")
    .replace(/\bupazila\b/g, "")
    .replace(/\bthana\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const aliases: Record<string, string> = {
    chittagong: "chattogram",
    barisal: "barishal",
    rajshani: "rajshahi",
    comilla: "cumilla",
    bogra: "bogura",
    jessore: "jashore",
    nawabganj: "chapainawabganj",
    "chapai nawabganj": "chapainawabganj",
    "coxs bazar": "coxs bazar",
    coxsbazar: "coxs bazar",
    jhalokathi: "jhalokati",
    netrakona: "netrokona",
    maulvibazar: "moulvibazar",
    brahmanbaria: "brahmanbaria",
    lakshmipur: "lakshmipur",
    khagrachari: "khagrachhari",
    rangamati: "rangamati",
    shariatpur: "shariatpur",
  };

  return aliases[lower] ?? lower;
}

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function readPhpMyAdminTable<T>(filePath: string): T[] {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Array<{
    type: string;
    data?: T[];
  }>;
  const tableEntry = parsed.find((x) => x.type === "table" && Array.isArray(x.data));
  if (!tableEntry?.data) {
    throw new Error(`Could not find table data in ${filePath}`);
  }
  return tableEntry.data;
}

interface RawDivision {
  id: string;
  name: string;
  bn_name: string;
  bbs_code: string;
  lat: string;
  lon: string;
}

interface RawDistrict {
  id: string;
  division_id: string;
  name: string;
  bn_name: string;
  bbs_code: string;
  lat: string;
  lon: string;
}

interface RawUpazila {
  id: string;
  district_id: string;
  name: string;
  bn_name: string;
  bbs_code: string | null;
  lat: string | null;
  lon: string | null;
}

interface RawUnion {
  id: string;
  upazilla_id: string;
  name: string;
  bn_name: string;
  bbs_code: string | null;
  lat: string | null;
  lon: string | null;
}

interface RawPostcode {
  division_id: string;
  district_id: string;
  upazila_id: string | null;
  thana: string;
  post_office: string;
  postcode: string;
  lat: string | null;
  lon: string | null;
}

interface GeoJsonFC {
  features: Array<{
    properties: Record<string, unknown>;
    geometry: GeoJSON.Geometry;
  }>;
}

async function importAll(): Promise<void> {
  loadDotEnv();
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not set.");

  const rawDir = path.resolve(process.cwd(), "data", "raw");
  const geocodeDir = path.join(rawDir, "bangladesh-geocode");
  const gbDir = path.join(rawDir, "geoboundaries");
  const bgGeoDir = path.join(rawDir, "bangladesh-geojson", "src", "data");
  const hdxDir = path.join(rawDir, "hdx");

  const pool = new Pool({ connectionString: dbUrl });
  const client = await pool.connect();

  try {
    console.log("1/6 Loading Divisions...");
    const divisions = readPhpMyAdminTable<RawDivision>(
      path.join(geocodeDir, "divisions", "divisions.json")
    );
    const adm1Fc = JSON.parse(
      fs.readFileSync(path.join(gbDir, "BGD-ADM1.geojson"), "utf8")
    ) as GeoJsonFC;
    const adm1ByName = new Map<string, GeoJSON.Geometry>();
    for (const f of adm1Fc.features) {
      adm1ByName.set(normName(String(f.properties.shapeName ?? "")), f.geometry);
    }

    const divIdMap = new Map<string, number>();
    const divBbsMap = new Map<string, number>();
    await client.query("BEGIN");
    for (const d of divisions) {
      const geom = adm1ByName.get(normName(d.name));
      if (!geom) throw new Error(`Missing ADM1 polygon for division ${d.name}`);
      const lat = Number(d.lat);
      const lng = Number(d.lon);
      const res = await client.query<{ id: number }>(
        `INSERT INTO admin_divisions (bbs_code, name_en, name_bn, url_slug, centroid, geom, bbox)
         VALUES (
           $1, $2, $3, $4,
           ST_SetSRID(ST_MakePoint($5, $6), 4326),
           ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326))),
           ARRAY[
             ST_XMin(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)),
             ST_YMin(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)),
             ST_XMax(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)),
             ST_YMax(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326))
           ]
         )
         ON CONFLICT (bbs_code) DO UPDATE SET
           name_en = EXCLUDED.name_en,
           name_bn = EXCLUDED.name_bn,
           geom = EXCLUDED.geom,
           bbox = EXCLUDED.bbox
         RETURNING id`,
        [d.bbs_code, d.name, d.bn_name, slugify(d.name), lng, lat, JSON.stringify(geom)]
      );
      divIdMap.set(d.id, res.rows[0]!.id);
      divBbsMap.set(d.bbs_code, res.rows[0]!.id);
    }
    await client.query("COMMIT");
    console.log(`   Imported ${divIdMap.size} divisions.`);

    console.log("2/6 Loading Districts...");
    const districts = readPhpMyAdminTable<RawDistrict>(
      path.join(geocodeDir, "districts", "districts.json")
    );
    const distFc1 = JSON.parse(
      fs.readFileSync(path.join(geocodeDir, "geojson", "districts.geojson"), "utf8")
    ) as GeoJsonFC;
    const distFc2 = JSON.parse(
      fs.readFileSync(path.join(gbDir, "BGD-ADM2.geojson"), "utf8")
    ) as GeoJsonFC;

    const distGeomMap = new Map<string, GeoJSON.Geometry>();
    for (const f of distFc2.features) {
      distGeomMap.set(normName(String(f.properties.shapeName ?? "")), f.geometry);
    }
    for (const f of distFc1.features) {
      distGeomMap.set(normName(String(f.properties.ADM2_EN ?? "")), f.geometry);
    }

    const distIdMap = new Map<string, number>();
    const distBbsMap = new Map<string, number>();
    await client.query("BEGIN");
    for (const d of districts) {
      const divId = divIdMap.get(d.division_id);
      if (!divId) continue;
      const geom = distGeomMap.get(normName(d.name));
      const lat = Number(d.lat);
      const lng = Number(d.lon);
      const geomExpr = geom
        ? `ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)))`
        : `ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, 18000)::geometry)`;
      const bboxExpr = geom
        ? `ARRAY[ST_XMin(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)), ST_YMin(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)), ST_XMax(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326)), ST_YMax(ST_SetSRID(ST_GeomFromGeoJSON($7), 4326))]`
        : `ARRAY[$5 - 0.15, $6 - 0.15, $5 + 0.15, $6 + 0.15]`;
      const params = geom
        ? [divId, d.bbs_code, d.name, d.bn_name, lng, lat, JSON.stringify(geom)]
        : [divId, d.bbs_code, d.name, d.bn_name, lng, lat];

      const res = await client.query<{ id: number }>(
        `INSERT INTO admin_districts (division_id, bbs_code, name_en, name_bn, url_slug, centroid, geom, bbox)
         VALUES ($1, $2, $3, $4, '${slugify(d.name).replace(/'/g, "")}', ST_SetSRID(ST_MakePoint($5, $6), 4326), ${geomExpr}, ${bboxExpr})
         ON CONFLICT (bbs_code) DO UPDATE SET
           division_id = EXCLUDED.division_id,
           name_en = EXCLUDED.name_en,
           name_bn = EXCLUDED.name_bn,
           geom = EXCLUDED.geom,
           bbox = EXCLUDED.bbox
         RETURNING id`,
        params
      );
      distIdMap.set(d.id, res.rows[0]!.id);
      distBbsMap.set(d.bbs_code, res.rows[0]!.id);
    }
    await client.query("COMMIT");
    console.log(`   Imported ${distIdMap.size} districts.`);

    console.log("3/6 Loading Upazilas...");
    const upazilas = readPhpMyAdminTable<RawUpazila>(
      path.join(geocodeDir, "upazilas", "upazilas.json")
    );
    const upaFc = JSON.parse(
      fs.readFileSync(path.join(bgGeoDir, "bd-upazilas.json").replace("bd-upazilas.json", "bangladesh.geojson"), "utf8")
    ) as GeoJsonFC;

    const upaGeomByKey = new Map<string, GeoJSON.Geometry>();
    const upaGeomByName = new Map<string, GeoJSON.Geometry>();
    for (const f of upaFc.features) {
      const name = normName(String(f.properties.name ?? ""));
      const distName = normName(String(f.properties.district_name ?? ""));
      if (name && distName) upaGeomByKey.set(`${distName}:${name}`, f.geometry);
      if (name) upaGeomByName.set(name, f.geometry);
    }

    const districtById = new Map<string, RawDistrict>(districts.map((d) => [d.id, d]));
    const upaIdMap = new Map<string, number>();
    const upaBbsMap = new Map<string, number>();
    const upaCoordsMap = new Map<string, { lat: number; lng: number }>();

    await client.query("BEGIN");
    for (const u of upazilas) {
      const distId = distIdMap.get(u.district_id);
      const rawDist = districtById.get(u.district_id);
      if (!distId || !rawDist) continue;

      const lat = u.lat ? Number(u.lat) : Number(rawDist.lat);
      const lng = u.lon ? Number(u.lon) : Number(rawDist.lon);
      upaCoordsMap.set(u.id, { lat, lng });

      const bbsCode = u.bbs_code || `BD-UPZ-${u.id}`;
      const geom =
        upaGeomByKey.get(`${normName(rawDist.name)}:${normName(u.name)}`) ??
        upaGeomByName.get(normName(u.name)) ??
        null;

      const geomExpr = geom
        ? `ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326)))`
        : `ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, 4500)::geometry)`;
      const bboxExpr = geom
        ? `ARRAY[ST_XMin(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326)), ST_YMin(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326)), ST_XMax(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326)), ST_YMax(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326))]`
        : `ARRAY[$5 - 0.04, $6 - 0.04, $5 + 0.04, $6 + 0.04]`;
      const isCity = /city|metro|thana/i.test(u.name);
      const params = geom
        ? [distId, bbsCode, u.name, u.bn_name, lng, lat, isCity, JSON.stringify(geom)]
        : [distId, bbsCode, u.name, u.bn_name, lng, lat, isCity];

      const res = await client.query<{ id: number }>(
        `INSERT INTO admin_upazilas (district_id, bbs_code, name_en, name_bn, is_city_corp, centroid, geom, bbox)
         VALUES ($1, $2, $3, $4, $7, ST_SetSRID(ST_MakePoint($5, $6), 4326), ${geomExpr}, ${bboxExpr})
         ON CONFLICT (bbs_code) DO UPDATE SET
           district_id = EXCLUDED.district_id,
           name_en = EXCLUDED.name_en,
           name_bn = EXCLUDED.name_bn,
           geom = EXCLUDED.geom,
           bbox = EXCLUDED.bbox
         RETURNING id`,
        params
      );
      upaIdMap.set(u.id, res.rows[0]!.id);
      upaBbsMap.set(bbsCode, res.rows[0]!.id);
    }

    // Also import metropolitan city-corporation thanas from BGD-ADM3.geojson that aren't in upazilas.json
    const adm3Fc = JSON.parse(
      fs.readFileSync(path.join(gbDir, "BGD-ADM3.geojson"), "utf8")
    ) as GeoJsonFC;
    let metroCount = 0;
    for (const f of adm3Fc.features) {
      const shapeName = String(f.properties.shapeName ?? "").trim();
      const shapeId = String(f.properties.shapeID ?? "").trim();
      if (!shapeName || !shapeId) continue;

      const geomJson = JSON.stringify(f.geometry);
      const checkRes = await client.query<{
        covered: boolean;
        dist_id: number | null;
      }>(
        `WITH g AS (
           SELECT ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))) AS poly
         ), pt AS (
           SELECT ST_PointOnSurface(poly) AS p, poly FROM g
         )
         SELECT
           EXISTS(SELECT 1 FROM admin_upazilas u, pt WHERE ST_Contains(u.geom, pt.p)) AS covered,
           (SELECT d.id FROM admin_districts d, pt WHERE ST_Contains(d.geom, pt.p) LIMIT 1) AS dist_id`,
        [geomJson]
      );
      const check = checkRes.rows[0];
      if (!check || check.covered || !check.dist_id) continue;

      const metroCode = `M-${shapeId.slice(0, 9)}`;
      await client.query(
        `INSERT INTO admin_upazilas (district_id, bbs_code, name_en, name_bn, is_city_corp, centroid, geom, bbox)
         SELECT
           $1, $2, $3, $3, TRUE,
           ST_PointOnSurface(poly),
           poly,
           ARRAY[ST_XMin(poly), ST_YMin(poly), ST_XMax(poly), ST_YMax(poly)]
         FROM (SELECT ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326))) AS poly) s
         ON CONFLICT (bbs_code) DO NOTHING`,
        [check.dist_id, metroCode, shapeName, geomJson]
      );
      metroCount += 1;
    }

    await client.query("COMMIT");
    console.log(`   Imported ${upaIdMap.size} upazilas + ${metroCount} metro/thana polygons.`);

    console.log("4/6 Loading Unions and ADM4 boundaries...");
    const unions = readPhpMyAdminTable<RawUnion>(
      path.join(geocodeDir, "unions", "unions.json")
    );
    const adm4Fc = JSON.parse(
      fs.readFileSync(path.join(gbDir, "BGD-ADM4.geojson"), "utf8")
    ) as GeoJsonFC;

    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE tmp_adm4 (
        shape_name TEXT,
        geom GEOMETRY(MultiPolygon, 4326),
        bbox DOUBLE PRECISION[4]
      ) ON COMMIT DROP;
    `);
    for (const f of adm4Fc.features) {
      await client.query(
        `INSERT INTO tmp_adm4 (shape_name, geom, bbox)
         VALUES (
           $1,
           ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))),
           ARRAY[
             ST_XMin(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)),
             ST_YMin(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)),
             ST_XMax(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)),
             ST_YMax(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))
           ]
         )`,
        [String(f.properties.shapeName ?? ""), JSON.stringify(f.geometry)]
      );
    }
    await client.query(`CREATE INDEX idx_tmp_adm4_geom ON tmp_adm4 USING GIST (geom);`);

    const unionBbsMap = new Map<string, number>();
    let unionCount = 0;
    for (const un of unions) {
      const upazilaId = upaIdMap.get(un.upazilla_id);
      if (!upazilaId) continue;
      const fallback = upaCoordsMap.get(un.upazilla_id) ?? { lat: 23.81, lng: 90.41 };
      const lat = un.lat ? Number(un.lat) : fallback.lat;
      const lng = un.lon ? Number(un.lon) : fallback.lng;
      const bbsCode = un.bbs_code || `BD-UN-${un.id}`;

      const res = await client.query<{ id: number }>(
        `INSERT INTO admin_unions (upazila_id, bbs_code, name_en, name_bn, centroid)
         VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326))
         ON CONFLICT (bbs_code) DO UPDATE SET
           upazila_id = EXCLUDED.upazila_id,
           name_en = EXCLUDED.name_en,
           name_bn = EXCLUDED.name_bn,
           centroid = EXCLUDED.centroid
         RETURNING id`,
        [upazilaId, bbsCode, un.name, un.bn_name, lng, lat]
      );
      unionBbsMap.set(bbsCode, res.rows[0]!.id);
      unionCount += 1;
    }

    // Spatially attach ADM4 polygons to unions whose centroid lies inside them
    await client.query(`
      UPDATE admin_unions u
      SET geom = t.geom,
          bbox = t.bbox
      FROM tmp_adm4 t
      WHERE u.geom IS NULL
        AND ST_Contains(t.geom, u.centroid);
    `);
    await client.query("COMMIT");
    console.log(`   Imported ${unionCount} unions and enriched ADM4 boundary polygons.`);

    console.log("5/6 Importing Villages / Populated Places (HDX OSM)...");
    const popFile = path.join(hdxDir, "populated_places.geojson");
    if (fs.existsSync(popFile)) {
      const popFc = JSON.parse(fs.readFileSync(popFile, "utf8")) as GeoJsonFC;
      await importPlacesBatch(client, popFc.features, divBbsMap, distBbsMap, upaBbsMap, unionBbsMap);
    }

    console.log("6/6 Importing Landmarks (Bazars), Post Offices & Major Roads...");
    const bazarFile = path.join(bgGeoDir, "bd-bazars.geojson");
    if (fs.existsSync(bazarFile)) {
      const bazars = JSON.parse(fs.readFileSync(bazarFile, "utf8")) as GeoJsonFC;
      await client.query("BEGIN");
      for (const f of bazars.features) {
        const name = String(f.properties.name ?? "").trim();
        if (!name || f.geometry.type !== "Point") continue;
        const nameBn = String(f.properties.bn_name ?? "").trim() || null;
        const osmNumeric = parseOsmNumericId(String(f.properties.osm_id ?? ""));
        await client.query(
          `INSERT INTO geo_places (feature_type, name_en, name_bn, osm_id, geom)
           VALUES ('LANDMARK', $1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326))
           ON CONFLICT (feature_type, osm_id) WHERE osm_id IS NOT NULL DO NOTHING`,
          [name, nameBn, osmNumeric, JSON.stringify(f.geometry)]
        );
      }
      await client.query("COMMIT");
      console.log(`   Imported landmarks from bd-bazars.geojson.`);
    }

    const postcodes = readPhpMyAdminTable<RawPostcode>(
      path.join(geocodeDir, "postcodes", "postcodes.json")
    );
    await client.query("BEGIN");
    await client.query(`DELETE FROM geo_places WHERE feature_type = 'POST_OFFICE'`);
    for (const pc of postcodes) {
      if (!pc.lat || !pc.lon) continue;
      const lat = Number(pc.lat);
      const lng = Number(pc.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      await client.query(
        `INSERT INTO geo_places (division_id, district_id, upazila_id, feature_type, name_en, postcode, geom)
         VALUES ($1, $2, $3, 'POST_OFFICE', $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326))`,
        [
          divIdMap.get(pc.division_id) ?? null,
          distIdMap.get(pc.district_id) ?? null,
          pc.upazila_id ? upaIdMap.get(pc.upazila_id) ?? null : null,
          `${pc.post_office} (${pc.postcode})`,
          pc.postcode,
          lng,
          lat,
        ]
      );
    }
    await client.query("COMMIT");
    console.log(`   Imported ${postcodes.length} post office entries.`);

    const routesFile = path.join(bgGeoDir, "bd-major-routes.geojson");
    if (fs.existsSync(routesFile)) {
      const routes = JSON.parse(fs.readFileSync(routesFile, "utf8")) as GeoJsonFC;
      await client.query("BEGIN");
      let routeCnt = 0;
      for (const f of routes.features) {
        const name = String(f.properties.name ?? "").trim();
        if (!name) continue;
        const osmNumeric = parseOsmNumericId(String(f.properties.osm_id ?? ""));
        await client.query(
          `INSERT INTO geo_places (feature_type, name_en, osm_id, geom)
           VALUES ('ROAD', $1, $2, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))
           ON CONFLICT (feature_type, osm_id) WHERE osm_id IS NOT NULL DO NOTHING`,
          [name, osmNumeric, JSON.stringify(f.geometry)]
        );
        routeCnt += 1;
      }
      await client.query("COMMIT");
      console.log(`   Imported ${routeCnt} major road segments.`);
    }

    // Spatially backfill division/district/upazila for any geo_places missing parent IDs
    await client.query(`
      UPDATE geo_places p
      SET district_id = d.id,
          division_id = d.division_id
      FROM admin_districts d
      WHERE p.district_id IS NULL
        AND ST_Intersects(d.geom, ST_Centroid(p.geom));
    `);

    console.log("Bangladesh Geographical ETL completed successfully!");
  } finally {
    client.release();
    await pool.end();
  }
}

function parseOsmNumericId(raw: string): number | null {
  const m = raw.match(/(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) ? n : null;
}

async function importPlacesBatch(
  client: PoolClient,
  features: GeoJsonFC["features"],
  divBbsMap: Map<string, number>,
  distBbsMap: Map<string, number>,
  upaBbsMap: Map<string, number>,
  unionBbsMap: Map<string, number>
): Promise<void> {
  let count = 0;
  const CHUNK = 500;
  for (let i = 0; i < features.length; i += CHUNK) {
    const slice = features.slice(i, i + CHUNK);
    await client.query("BEGIN");
    for (const f of slice) {
      const p = f.properties;
      const nameEn = String(p.name_en ?? p.name ?? p.name_latin ?? "").trim();
      if (!nameEn) continue;
      const nameBn = p.name_bn ? String(p.name_bn).trim() : null;
      const osmId = parseOsmNumericId(String(p.id ?? ""));
      const divId = divBbsMap.get(String(p.adm1_pcode ?? "")) ?? null;
      const distId = distBbsMap.get(String(p.adm2_pcode ?? "")) ?? null;
      const upaId = upaBbsMap.get(String(p.adm3_pcode ?? "")) ?? null;
      const unionId = unionBbsMap.get(String(p.adm4_pcode ?? "")) ?? null;

      await client.query(
        `INSERT INTO geo_places (union_id, upazila_id, district_id, division_id, feature_type, name_en, name_bn, osm_id, geom)
         VALUES ($1, $2, $3, $4, 'VILLAGE', $5, $6, $7, ST_Centroid(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326)))
         ON CONFLICT (feature_type, osm_id) WHERE osm_id IS NOT NULL DO NOTHING`,
        [unionId, upaId, distId, divId, nameEn, nameBn, osmId, JSON.stringify(f.geometry)]
      );
      count += 1;
    }
    await client.query("COMMIT");
  }
  console.log(`   Imported ${count} populated places / villages.`);
}

importAll().catch((err) => {
  console.error("Geographical ETL failed:", err);
  process.exit(1);
});
