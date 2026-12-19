import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireAuthenticatedUser } from "@/server/auth/session";
import { query } from "@/server/db/pool";
import { updateReportByOwner } from "@/server/reports/service";
import { getClientIp } from "@/server/security/rate-limit";

const ownerPatchSchema = z.object({
  childName: z.string().trim().max(120).optional().nullable(),
  approxAge: z.coerce.number().int().min(0).max(17).optional().nullable(),
  physicalDescription: z.string().trim().min(5).max(1500).optional(),
  clothingDescription: z.string().trim().min(3).max(1000).optional(),
  lastSeenLandmark: z.string().trim().min(3).max(500).optional(),
  additionalNotes: z.string().trim().max(2000).optional().nullable(),
  markFound: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid report id." }, { status: 400 });
  }

  // Strictly public-safe fields only
  const res = await query<{
    id: string;
    case_code: string;
    status: string;
    child_name: string | null;
    approx_age: number | null;
    gender: string;
    physical_description: string;
    clothing_description: string;
    last_seen_at: Date;
    last_seen_landmark: string;
    additional_notes: string | null;
    lat: number;
    lng: number;
    division_en: string;
    division_bn: string;
    district_en: string;
    district_bn: string;
    upazila_en: string;
    upazila_bn: string;
    union_en: string | null;
    union_bn: string | null;
    village_name: string | null;
    media_id: string | null;
  }>(
    `SELECT
       r.id, r.case_code, r.status, r.child_name, r.approx_age, r.gender,
       r.physical_description, r.clothing_description, r.last_seen_at,
       r.last_seen_landmark, r.additional_notes,
       ST_Y(r.public_point) AS lat, ST_X(r.public_point) AS lng,
       dv.name_en AS division_en, dv.name_bn AS division_bn,
       ds.name_en AS district_en, ds.name_bn AS district_bn,
       up.name_en AS upazila_en, up.name_bn AS upazila_bn,
       un.name_en AS union_en, un.name_bn AS union_bn,
       r.village_name,
       (SELECT id FROM report_media WHERE report_id = r.id AND is_primary = TRUE LIMIT 1) AS media_id
     FROM missing_reports r
     JOIN admin_divisions dv ON dv.id = r.division_id
     JOIN admin_districts ds ON ds.id = r.district_id
     JOIN admin_upazilas up ON up.id = r.upazila_id
     LEFT JOIN admin_unions un ON un.id = r.union_id
     WHERE r.id = $1 AND r.is_publicly_visible = TRUE AND r.status IN ('APPROVED', 'FOUND')`,
    [id]
  );

  const row = res.rows[0];
  if (!row) {
    return NextResponse.json({ error: "Public report not found." }, { status: 404 });
  }

  return NextResponse.json({
    report: {
      id: row.id,
      caseCode: row.case_code,
      status: row.status,
      childName: row.child_name,
      approxAge: row.approx_age,
      gender: row.gender,
      physicalDescription: row.physical_description,
      clothingDescription: row.clothing_description,
      lastSeenAt: row.last_seen_at.toISOString(),
      lastSeenLandmark: row.last_seen_landmark,
      additionalNotes: row.additional_notes,
      lat: Number(row.lat),
      lng: Number(row.lng),
      division: { nameEn: row.division_en, nameBn: row.division_bn },
      district: { nameEn: row.district_en, nameBn: row.district_bn },
      upazila: { nameEn: row.upazila_en, nameBn: row.upazila_bn },
      union: row.union_en
        ? { nameEn: row.union_en, nameBn: row.union_bn ?? "" }
        : null,
      villageName: row.village_name,
      photoUrl: row.media_id ? `/api/media/${row.media_id}?variant=display` : null,
      thumbUrl: row.media_id ? `/api/media/${row.media_id}?variant=thumb` : null,
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  try {
    const user = await requireAuthenticatedUser();
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid report id." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = ownerPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload." },
        { status: 400 }
      );
    }

    const result = await updateReportByOwner({
      reportId: id,
      userId: user.id,
      ...parsed.data,
      ip,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Update report error:", error);
    return NextResponse.json(
      { error: "Failed to update report." },
      { status: 500 }
    );
  }
}
