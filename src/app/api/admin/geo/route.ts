import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireAdminUser } from "@/server/auth/session";
import { query } from "@/server/db/pool";
import { resolveCoordinates } from "@/server/geo/service";
import { recordAuditLog } from "@/server/audit/logger";
import { getClientIp } from "@/server/security/rate-limit";

const addPlaceSchema = z.object({
  featureType: z.enum(["VILLAGE", "LANDMARK", "RIVER", "ROAD", "POST_OFFICE"]),
  nameEn: z.string().trim().min(2).max(160),
  nameBn: z.string().trim().max(160).optional().nullable(),
  lat: z.coerce.number().min(20.34).max(26.64),
  lng: z.coerce.number().min(88.01).max(92.68),
  postcode: z.string().trim().max(12).optional().nullable(),
});

export async function GET(request: Request) {
  try {
    await requireAdminUser();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() ?? "";

    const res = await query<{
      id: string;
      feature_type: string;
      name_en: string;
      name_bn: string | null;
      postcode: string | null;
      lat: number;
      lng: number;
      upazila_en: string | null;
      district_en: string | null;
    }>(
      `SELECT p.id::text, p.feature_type::text, p.name_en, p.name_bn, p.postcode,
              ST_Y(ST_Centroid(p.geom)) AS lat, ST_X(ST_Centroid(p.geom)) AS lng,
              u.name_en AS upazila_en, d.name_en AS district_en
       FROM geo_places p
       LEFT JOIN admin_upazilas u ON u.id = p.upazila_id
       LEFT JOIN admin_districts d ON d.id = p.district_id
       WHERE ($1 = '' OR p.name_en ILIKE $2 OR COALESCE(p.name_bn, '') ILIKE $2)
       ORDER BY p.id DESC
       LIMIT 60`,
      [q, `%${q}%`]
    );

    return NextResponse.json({
      items: res.rows.map((r) => ({
        id: r.id,
        featureType: r.feature_type,
        nameEn: r.name_en,
        nameBn: r.name_bn,
        postcode: r.postcode,
        lat: Number(r.lat),
        lng: Number(r.lng),
        upazilaEn: r.upazila_en,
        districtEn: r.district_en,
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Failed to load geographical entries." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  try {
    const admin = await requireAdminUser();
    const body = await request.json();
    const parsed = addPlaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid place payload." },
        { status: 400 }
      );
    }

    const resolved = await resolveCoordinates(parsed.data.lat, parsed.data.lng);
    const insertRes = await query<{ id: string }>(
      `INSERT INTO geo_places (
         union_id, upazila_id, district_id, division_id,
         feature_type, name_en, name_bn, postcode, geom
       ) VALUES (
         $1, $2, $3, $4,
         $5::geo_feature_type, $6, $7, $8,
         ST_SetSRID(ST_MakePoint($9, $10), 4326)
       )
       RETURNING id::text`,
      [
        resolved.union?.id ?? null,
        resolved.upazila?.id ?? null,
        resolved.district?.id ?? null,
        resolved.division?.id ?? null,
        parsed.data.featureType,
        parsed.data.nameEn,
        parsed.data.nameBn?.trim() || null,
        parsed.data.postcode?.trim() || null,
        parsed.data.lng,
        parsed.data.lat,
      ]
    );

    const createdId = insertRes.rows[0]!.id;
    await recordAuditLog({
      actorId: admin.id,
      actorRole: admin.role,
      action: "ADMIN_GEO_PLACE_CREATED",
      targetType: "geo_place",
      targetId: createdId,
      ip,
      metadata: { nameEn: parsed.data.nameEn, featureType: parsed.data.featureType },
    });

    return NextResponse.json({ id: createdId }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Admin create geo place error:", error);
    return NextResponse.json(
      { error: "Failed to create geographical feature." },
      { status: 500 }
    );
  }
}
