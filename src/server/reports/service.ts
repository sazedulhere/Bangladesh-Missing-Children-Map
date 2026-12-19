import crypto from "node:crypto";
import { query, withTransaction } from "@/server/db/pool";
import { recordAuditLog } from "@/server/audit/logger";
import { computePublicPrivacyPoint, isWithinBangladesh } from "@/server/geo/validation";
import { resolveCoordinates } from "@/server/geo/service";
import type { UserRole } from "@/server/security/crypto";

export type ReportStatus =
  | "PENDING_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "FOUND"
  | "ARCHIVED";

export type ChildGender = "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";

export interface PublicMissingReportDTO {
  id: string;
  caseCode: string;
  status: "APPROVED" | "FOUND";
  childName: string | null;
  approxAge: number | null;
  gender: ChildGender;
  physicalDescription: string;
  clothingDescription: string;
  lastSeenAt: string;
  lastSeenLandmark: string;
  additionalNotes: string | null;
  lat: number;
  lng: number;
  division: { id: number; nameEn: string; nameBn: string };
  district: { id: number; nameEn: string; nameBn: string };
  upazila: { id: number; nameEn: string; nameBn: string };
  union: { id: number; nameEn: string; nameBn: string } | null;
  villageName: string | null;
  photoUrl: string | null;
  thumbUrl: string | null;
  createdAt: string;
}

export interface PrivateMissingReportDTO extends Omit<PublicMissingReportDTO, "status"> {
  status: ReportStatus;
  isPubliclyVisible: boolean;
  exactLat: number;
  exactLng: number;
  reporterId: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
  privateContact: {
    reporterContactName: string;
    reporterPhonePrimary: string;
    reporterPhoneSecondary: string | null;
    reporterEmail: string | null;
    exactResidentialAddress: string | null;
    relationshipToChild: string;
    moderationInternalNote: string | null;
  } | null;
}

export interface CreateReportInput {
  reporterId: string;
  childName?: string | null;
  approxAge?: number | null;
  gender: ChildGender;
  physicalDescription: string;
  clothingDescription: string;
  lastSeenAt: string;
  lastSeenLandmark: string;
  additionalNotes?: string | null;
  lat: number;
  lng: number;
  divisionId?: number;
  districtId?: number;
  upazilaId?: number;
  unionId?: number | null;
  villageName?: string | null;
  reporterContactName: string;
  reporterPhonePrimary: string;
  reporterPhoneSecondary?: string | null;
  reporterEmail?: string | null;
  exactResidentialAddress?: string | null;
  relationshipToChild: string;
  media?: {
    storageKey: string;
    thumbKey: string;
    mimeType: string;
    width: number;
    height: number;
    sizeBytes: number;
  } | null;
  ip?: string | null;
}

function generateCaseCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomInt(100_000, 999_999);
  return `BD-${year}-${suffix}`;
}

export async function createMissingChildReport(
  input: CreateReportInput
): Promise<{ id: string; caseCode: string; status: ReportStatus }> {
  if (!isWithinBangladesh(input.lat, input.lng)) {
    throw new Error("Selected coordinates must be within Bangladesh.");
  }

  const resolved = await resolveCoordinates(input.lat, input.lng);
  const divisionId = input.divisionId ?? resolved.division?.id;
  const districtId = input.districtId ?? resolved.district?.id;
  const upazilaId = input.upazilaId ?? resolved.upazila?.id;
  const unionId = input.unionId !== undefined ? input.unionId : resolved.union?.id ?? null;

  if (!divisionId || !districtId || !upazilaId) {
    throw new Error(
      "Could not resolve Division, District, and Upazila for the selected point."
    );
  }

  const caseCode = generateCaseCode();
  const publicCoords = computePublicPrivacyPoint(input.lat, input.lng, caseCode);

  return withTransaction(async (client) => {
    const insertRes = await client.query<{ id: string; case_code: string; status: ReportStatus }>(
      `INSERT INTO missing_reports (
         case_code, reporter_id, status, is_publicly_visible,
         child_name, approx_age, gender, physical_description, clothing_description,
         last_seen_at, last_seen_landmark, additional_notes,
         exact_point, public_point, division_id, district_id, upazila_id, union_id, village_name
       ) VALUES (
         $1, $2, 'PENDING_REVIEW', FALSE,
         $3, $4, $5, $6, $7,
         $8, $9, $10,
         ST_SetSRID(ST_MakePoint($11, $12), 4326),
         ST_SetSRID(ST_MakePoint($13, $14), 4326),
         $15, $16, $17, $18, $19
       )
       RETURNING id, case_code, status`,
      [
        caseCode,
        input.reporterId,
        input.childName?.trim() || null,
        input.approxAge ?? null,
        input.gender,
        input.physicalDescription.trim(),
        input.clothingDescription.trim(),
        new Date(input.lastSeenAt),
        input.lastSeenLandmark.trim(),
        input.additionalNotes?.trim() || null,
        input.lng,
        input.lat,
        publicCoords.lng,
        publicCoords.lat,
        divisionId,
        districtId,
        upazilaId,
        unionId,
        input.villageName?.trim() || resolved.nearestPlace?.nameEn || null,
      ]
    );

    const report = insertRes.rows[0]!;

    await client.query(
      `INSERT INTO missing_report_private (
         report_id, reporter_contact_name, reporter_phone_primary,
         reporter_phone_secondary, reporter_email, exact_residential_address,
         relationship_to_child
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        report.id,
        input.reporterContactName.trim(),
        input.reporterPhonePrimary.trim(),
        input.reporterPhoneSecondary?.trim() || null,
        input.reporterEmail?.trim() || null,
        input.exactResidentialAddress?.trim() || null,
        input.relationshipToChild.trim(),
      ]
    );

    if (input.media) {
      await client.query(
        `INSERT INTO report_media (
           report_id, storage_key, thumb_key, mime_type, width, height, size_bytes, is_primary
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
        [
          report.id,
          input.media.storageKey,
          input.media.thumbKey,
          input.media.mimeType,
          input.media.width,
          input.media.height,
          input.media.sizeBytes,
        ]
      );
    }

    await client.query(
      `INSERT INTO report_status_history (report_id, actor_id, from_status, to_status, note)
       VALUES ($1, $2, NULL, 'PENDING_REVIEW', 'Submitted by verified user')`,
      [report.id, input.reporterId]
    );

    await recordAuditLog(
      {
        actorId: input.reporterId,
        actorRole: "USER",
        action: "REPORT_SUBMITTED",
        targetType: "missing_report",
        targetId: report.id,
        ip: input.ip,
        metadata: { caseCode: report.case_code, divisionId, districtId, upazilaId },
      },
      client
    );

    return { id: report.id, caseCode: report.case_code, status: report.status };
  });
}

export interface PublicReportFilter {
  divisionId?: number;
  districtId?: number;
  upazilaId?: number;
  unionId?: number;
  status?: "APPROVED" | "FOUND" | "ALL_PUBLIC";
  gender?: ChildGender;
  q?: string;
  bbox?: [number, number, number, number];
  page?: number;
  limit?: number;
}

/**
 * STRICT PUBLIC ALLOWLIST QUERY:
 * Never joins missing_report_private and never selects exact_point.
 */
export async function listPublicReports(
  filter: PublicReportFilter
): Promise<{ items: PublicMissingReportDTO[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, filter.page ?? 1);
  const limit = Math.min(Math.max(1, filter.limit ?? 50), 200);
  const offset = (page - 1) * limit;

  const conditions: string[] = [
    "r.is_publicly_visible = TRUE",
    "r.status IN ('APPROVED', 'FOUND')",
  ];
  const params: unknown[] = [];

  if (filter.status === "APPROVED" || filter.status === "FOUND") {
    params.push(filter.status);
    conditions.push(`r.status = $${params.length}`);
  }
  if (filter.divisionId) {
    params.push(filter.divisionId);
    conditions.push(`r.division_id = $${params.length}`);
  }
  if (filter.districtId) {
    params.push(filter.districtId);
    conditions.push(`r.district_id = $${params.length}`);
  }
  if (filter.upazilaId) {
    params.push(filter.upazilaId);
    conditions.push(`r.upazila_id = $${params.length}`);
  }
  if (filter.unionId) {
    params.push(filter.unionId);
    conditions.push(`r.union_id = $${params.length}`);
  }
  if (filter.gender) {
    params.push(filter.gender);
    conditions.push(`r.gender = $${params.length}`);
  }
  if (filter.q?.trim()) {
    params.push(`%${filter.q.trim()}%`);
    conditions.push(
      `(COALESCE(r.child_name, '') ILIKE $${params.length} OR r.case_code ILIKE $${params.length} OR r.last_seen_landmark ILIKE $${params.length} OR COALESCE(r.village_name, '') ILIKE $${params.length})`
    );
  }
  if (filter.bbox) {
    params.push(filter.bbox[0], filter.bbox[1], filter.bbox[2], filter.bbox[3]);
    const idx = params.length - 3;
    conditions.push(
      `r.public_point && ST_MakeEnvelope($${idx}, $${idx + 1}, $${idx + 2}, $${idx + 3}, 4326)`
    );
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;

  const countRes = await query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM missing_reports r ${whereClause}`,
    params
  );

  const listParams = [...params, limit, offset];
  const rowsRes = await query<{
    id: string;
    case_code: string;
    status: "APPROVED" | "FOUND";
    child_name: string | null;
    approx_age: number | null;
    gender: ChildGender;
    physical_description: string;
    clothing_description: string;
    last_seen_at: Date;
    last_seen_landmark: string;
    additional_notes: string | null;
    lat: number;
    lng: number;
    division_id: number;
    division_en: string;
    division_bn: string;
    district_id: number;
    district_en: string;
    district_bn: string;
    upazila_id: number;
    upazila_en: string;
    upazila_bn: string;
    union_id: number | null;
    union_en: string | null;
    union_bn: string | null;
    village_name: string | null;
    media_id: string | null;
    created_at: Date;
  }>(
    `SELECT
       r.id, r.case_code, r.status, r.child_name, r.approx_age, r.gender,
       r.physical_description, r.clothing_description, r.last_seen_at,
       r.last_seen_landmark, r.additional_notes,
       ST_Y(r.public_point) AS lat, ST_X(r.public_point) AS lng,
       dv.id AS division_id, dv.name_en AS division_en, dv.name_bn AS division_bn,
       ds.id AS district_id, ds.name_en AS district_en, ds.name_bn AS district_bn,
       up.id AS upazila_id, up.name_en AS upazila_en, up.name_bn AS upazila_bn,
       un.id AS union_id, un.name_en AS union_en, un.name_bn AS union_bn,
       r.village_name,
       m.id AS media_id,
       r.created_at
     FROM missing_reports r
     JOIN admin_divisions dv ON dv.id = r.division_id
     JOIN admin_districts ds ON ds.id = r.district_id
     JOIN admin_upazilas up ON up.id = r.upazila_id
     LEFT JOIN admin_unions un ON un.id = r.union_id
     LEFT JOIN LATERAL (
       SELECT id FROM report_media WHERE report_id = r.id AND is_primary = TRUE LIMIT 1
     ) m ON TRUE
     ${whereClause}
     ORDER BY r.last_seen_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rowsRes.rows.map((row) => ({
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
      division: {
        id: row.division_id,
        nameEn: row.division_en,
        nameBn: row.division_bn,
      },
      district: {
        id: row.district_id,
        nameEn: row.district_en,
        nameBn: row.district_bn,
      },
      upazila: {
        id: row.upazila_id,
        nameEn: row.upazila_en,
        nameBn: row.upazila_bn,
      },
      union: row.union_id
        ? {
            id: row.union_id,
            nameEn: row.union_en ?? "",
            nameBn: row.union_bn ?? "",
          }
        : null,
      villageName: row.village_name,
      photoUrl: row.media_id ? `/api/media/${row.media_id}?variant=display` : null,
      thumbUrl: row.media_id ? `/api/media/${row.media_id}?variant=thumb` : null,
      createdAt: row.created_at.toISOString(),
    })),
    total: Number(countRes.rows[0]?.cnt ?? 0),
    page,
    limit,
  };
}

export async function listReportsForOwner(
  userId: string
): Promise<PrivateMissingReportDTO[]> {
  return queryPrivateReports("WHERE r.reporter_id = $1", [userId]);
}

export async function listReportsForAdmin(params: {
  status?: ReportStatus;
  q?: string;
  divisionId?: number;
  page?: number;
  limit?: number;
}): Promise<{ items: PrivateMissingReportDTO[]; total: number }> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (params.status) {
    values.push(params.status);
    conditions.push(`r.status = $${values.length}`);
  }
  if (params.divisionId) {
    values.push(params.divisionId);
    conditions.push(`r.division_id = $${values.length}`);
  }
  if (params.q?.trim()) {
    values.push(`%${params.q.trim()}%`);
    conditions.push(
      `(COALESCE(r.child_name, '') ILIKE $${values.length} OR r.case_code ILIKE $${values.length} OR r.last_seen_landmark ILIKE $${values.length})`
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(Math.max(1, params.limit ?? 50), 200);
  const offset = (page - 1) * limit;

  const countRes = await query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM missing_reports r ${where}`,
    values
  );

  const items = await queryPrivateReports(
    where,
    [...values, limit, offset],
    `LIMIT $${values.length + 1} OFFSET $${values.length + 2}`
  );

  return { items, total: Number(countRes.rows[0]?.cnt ?? 0) };
}

async function queryPrivateReports(
  whereClause: string,
  params: unknown[],
  limitOffsetClause = ""
): Promise<PrivateMissingReportDTO[]> {
  const res = await query<{
    id: string;
    case_code: string;
    reporter_id: string;
    status: ReportStatus;
    is_publicly_visible: boolean;
    child_name: string | null;
    approx_age: number | null;
    gender: ChildGender;
    physical_description: string;
    clothing_description: string;
    last_seen_at: Date;
    last_seen_landmark: string;
    additional_notes: string | null;
    pub_lat: number;
    pub_lng: number;
    exact_lat: number;
    exact_lng: number;
    division_id: number;
    division_en: string;
    division_bn: string;
    district_id: number;
    district_en: string;
    district_bn: string;
    upazila_id: number;
    upazila_en: string;
    upazila_bn: string;
    union_id: number | null;
    union_en: string | null;
    union_bn: string | null;
    village_name: string | null;
    media_id: string | null;
    rejection_reason: string | null;
    reviewed_at: Date | null;
    created_at: Date;
    reporter_contact_name: string | null;
    reporter_phone_primary: string | null;
    reporter_phone_secondary: string | null;
    reporter_email: string | null;
    exact_residential_address: string | null;
    relationship_to_child: string | null;
    moderation_internal_note: string | null;
  }>(
    `SELECT
       r.id, r.case_code, r.reporter_id, r.status, r.is_publicly_visible,
       r.child_name, r.approx_age, r.gender,
       r.physical_description, r.clothing_description, r.last_seen_at,
       r.last_seen_landmark, r.additional_notes,
       ST_Y(r.public_point) AS pub_lat, ST_X(r.public_point) AS pub_lng,
       ST_Y(r.exact_point) AS exact_lat, ST_X(r.exact_point) AS exact_lng,
       dv.id AS division_id, dv.name_en AS division_en, dv.name_bn AS division_bn,
       ds.id AS district_id, ds.name_en AS district_en, ds.name_bn AS district_bn,
       up.id AS upazila_id, up.name_en AS upazila_en, up.name_bn AS upazila_bn,
       un.id AS union_id, un.name_en AS union_en, un.name_bn AS union_bn,
       r.village_name,
       m.id AS media_id,
       r.rejection_reason, r.reviewed_at, r.created_at,
       p.reporter_contact_name, p.reporter_phone_primary, p.reporter_phone_secondary,
       p.reporter_email, p.exact_residential_address, p.relationship_to_child,
       p.moderation_internal_note
     FROM missing_reports r
     JOIN admin_divisions dv ON dv.id = r.division_id
     JOIN admin_districts ds ON ds.id = r.district_id
     JOIN admin_upazilas up ON up.id = r.upazila_id
     LEFT JOIN admin_unions un ON un.id = r.union_id
     LEFT JOIN missing_report_private p ON p.report_id = r.id
     LEFT JOIN LATERAL (
       SELECT id FROM report_media WHERE report_id = r.id AND is_primary = TRUE LIMIT 1
     ) m ON TRUE
     ${whereClause}
     ORDER BY r.created_at DESC
     ${limitOffsetClause}`,
    params
  );

  return res.rows.map((row) => ({
    id: row.id,
    caseCode: row.case_code,
    reporterId: row.reporter_id,
    status: row.status,
    isPubliclyVisible: row.is_publicly_visible,
    childName: row.child_name,
    approxAge: row.approx_age,
    gender: row.gender,
    physicalDescription: row.physical_description,
    clothingDescription: row.clothing_description,
    lastSeenAt: row.last_seen_at.toISOString(),
    lastSeenLandmark: row.last_seen_landmark,
    additionalNotes: row.additional_notes,
    lat: Number(row.pub_lat),
    lng: Number(row.pub_lng),
    exactLat: Number(row.exact_lat),
    exactLng: Number(row.exact_lng),
    division: {
      id: row.division_id,
      nameEn: row.division_en,
      nameBn: row.division_bn,
    },
    district: {
      id: row.district_id,
      nameEn: row.district_en,
      nameBn: row.district_bn,
    },
    upazila: {
      id: row.upazila_id,
      nameEn: row.upazila_en,
      nameBn: row.upazila_bn,
    },
    union: row.union_id
      ? {
          id: row.union_id,
          nameEn: row.union_en ?? "",
          nameBn: row.union_bn ?? "",
        }
      : null,
    villageName: row.village_name,
    photoUrl: row.media_id ? `/api/media/${row.media_id}?variant=display` : null,
    thumbUrl: row.media_id ? `/api/media/${row.media_id}?variant=thumb` : null,
    rejectionReason: row.rejection_reason,
    reviewedAt: row.reviewed_at ? row.reviewed_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    privateContact: row.reporter_contact_name
      ? {
          reporterContactName: row.reporter_contact_name,
          reporterPhonePrimary: row.reporter_phone_primary ?? "",
          reporterPhoneSecondary: row.reporter_phone_secondary,
          reporterEmail: row.reporter_email,
          exactResidentialAddress: row.exact_residential_address,
          relationshipToChild: row.relationship_to_child ?? "",
          moderationInternalNote: row.moderation_internal_note,
        }
      : null,
  }));
}

export async function updateReportByOwner(params: {
  reportId: string;
  userId: string;
  childName?: string | null;
  approxAge?: number | null;
  physicalDescription?: string;
  clothingDescription?: string;
  lastSeenLandmark?: string;
  additionalNotes?: string | null;
  markFound?: boolean;
  ip?: string | null;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  return withTransaction(async (client) => {
    const existing = await client.query<{
      id: string;
      reporter_id: string;
      status: ReportStatus;
    }>(
      `SELECT id, reporter_id, status FROM missing_reports WHERE id = $1 FOR UPDATE`,
      [params.reportId]
    );

    const row = existing.rows[0];
    if (!row) {
      return { ok: false, status: 404, error: "Report not found." };
    }
    if (row.reporter_id !== params.userId) {
      return {
        ok: false,
        status: 403,
        error: "You do not have permission to edit another user's report.",
      };
    }

    const nextStatus = params.markFound ? "FOUND" : row.status;
    await client.query(
      `UPDATE missing_reports
       SET child_name = COALESCE($2, child_name),
           approx_age = COALESCE($3, approx_age),
           physical_description = COALESCE($4, physical_description),
           clothing_description = COALESCE($5, clothing_description),
           last_seen_landmark = COALESCE($6, last_seen_landmark),
           additional_notes = COALESCE($7, additional_notes),
           status = $8,
           updated_at = NOW()
       WHERE id = $1`,
      [
        params.reportId,
        params.childName !== undefined ? params.childName : null,
        params.approxAge !== undefined ? params.approxAge : null,
        params.physicalDescription?.trim() || null,
        params.clothingDescription?.trim() || null,
        params.lastSeenLandmark?.trim() || null,
        params.additionalNotes !== undefined ? params.additionalNotes : null,
        nextStatus,
      ]
    );

    if (params.markFound && row.status !== "FOUND") {
      await client.query(
        `INSERT INTO report_status_history (report_id, actor_id, from_status, to_status, note)
         VALUES ($1, $2, $3, 'FOUND', 'Marked as found by reporter')`,
        [params.reportId, params.userId, row.status]
      );
    }

    await recordAuditLog(
      {
        actorId: params.userId,
        actorRole: "USER",
        action: params.markFound ? "REPORT_MARKED_FOUND_BY_OWNER" : "REPORT_EDITED_BY_OWNER",
        targetType: "missing_report",
        targetId: params.reportId,
        ip: params.ip,
      },
      client
    );

    return { ok: true };
  });
}

export async function moderateReportByAdmin(params: {
  reportId: string;
  adminId: string;
  adminRole: UserRole;
  action: "APPROVE" | "REJECT" | "MARK_FOUND" | "ARCHIVE" | "UPDATE_FIELDS";
  rejectionReason?: string | null;
  moderationNote?: string | null;
  isPubliclyVisible?: boolean;
  childName?: string | null;
  approxAge?: number | null;
  physicalDescription?: string;
  clothingDescription?: string;
  lastSeenLandmark?: string;
  additionalNotes?: string | null;
  ip?: string | null;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  return withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
      status: ReportStatus;
      is_publicly_visible: boolean;
    }>(
      `SELECT id, status, is_publicly_visible FROM missing_reports WHERE id = $1 FOR UPDATE`,
      [params.reportId]
    );
    const row = res.rows[0];
    if (!row) return { ok: false, status: 404, error: "Report not found." };

    let nextStatus: ReportStatus = row.status;
    let nextPublic = row.is_publicly_visible;

    if (params.action === "APPROVE") {
      nextStatus = "APPROVED";
      nextPublic = params.isPubliclyVisible ?? true;
    } else if (params.action === "REJECT") {
      nextStatus = "REJECTED";
      nextPublic = false;
    } else if (params.action === "MARK_FOUND") {
      nextStatus = "FOUND";
      nextPublic = params.isPubliclyVisible ?? true;
    } else if (params.action === "ARCHIVE") {
      nextStatus = "ARCHIVED";
      nextPublic = false;
    } else if (params.isPubliclyVisible !== undefined) {
      nextPublic = params.isPubliclyVisible;
    }

    await client.query(
      `UPDATE missing_reports
       SET status = $2,
           is_publicly_visible = $3,
           rejection_reason = COALESCE($4, rejection_reason),
           child_name = COALESCE($5, child_name),
           approx_age = COALESCE($6, approx_age),
           physical_description = COALESCE($7, physical_description),
           clothing_description = COALESCE($8, clothing_description),
           last_seen_landmark = COALESCE($9, last_seen_landmark),
           additional_notes = COALESCE($10, additional_notes),
           reviewed_by = $11,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [
        params.reportId,
        nextStatus,
        nextPublic,
        params.rejectionReason !== undefined ? params.rejectionReason : null,
        params.childName !== undefined ? params.childName : null,
        params.approxAge !== undefined ? params.approxAge : null,
        params.physicalDescription?.trim() || null,
        params.clothingDescription?.trim() || null,
        params.lastSeenLandmark?.trim() || null,
        params.additionalNotes !== undefined ? params.additionalNotes : null,
        params.adminId,
      ]
    );

    if (params.moderationNote !== undefined) {
      await client.query(
        `UPDATE missing_report_private SET moderation_internal_note = $2 WHERE report_id = $1`,
        [params.reportId, params.moderationNote]
      );
    }

    if (nextStatus !== row.status) {
      await client.query(
        `INSERT INTO report_status_history (report_id, actor_id, from_status, to_status, note)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          params.reportId,
          params.adminId,
          row.status,
          nextStatus,
          params.rejectionReason ?? params.moderationNote ?? `Admin action: ${params.action}`,
        ]
      );
    }

    await recordAuditLog(
      {
        actorId: params.adminId,
        actorRole: params.adminRole,
        action: `ADMIN_${params.action}`,
        targetType: "missing_report",
        targetId: params.reportId,
        ip: params.ip,
        metadata: {
          fromStatus: row.status,
          toStatus: nextStatus,
          isPubliclyVisible: nextPublic,
        },
      },
      client
    );

    return { ok: true };
  });
}
