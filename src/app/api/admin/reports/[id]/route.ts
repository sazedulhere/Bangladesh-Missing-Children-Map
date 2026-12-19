import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireAdminUser } from "@/server/auth/session";
import { query, withTransaction } from "@/server/db/pool";
import { recordAuditLog } from "@/server/audit/logger";
import { moderateReportByAdmin } from "@/server/reports/service";
import { getClientIp } from "@/server/security/rate-limit";

const adminModerateSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "MARK_FOUND", "ARCHIVE", "UPDATE_FIELDS"]),
  rejectionReason: z.string().trim().max(500).optional().nullable(),
  moderationNote: z.string().trim().max(1000).optional().nullable(),
  isPubliclyVisible: z.boolean().optional(),
  childName: z.string().trim().max(120).optional().nullable(),
  approxAge: z.coerce.number().int().min(0).max(17).optional().nullable(),
  physicalDescription: z.string().trim().min(5).max(1500).optional(),
  clothingDescription: z.string().trim().min(3).max(1000).optional(),
  lastSeenLandmark: z.string().trim().min(3).max(500).optional(),
  additionalNotes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminUser();
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid report id." }, { status: 400 });
    }

    const historyRes = await query<{
      id: string;
      from_status: string | null;
      to_status: string;
      note: string | null;
      created_at: Date;
      actor_name: string;
    }>(
      `SELECT h.id::text, h.from_status, h.to_status, h.note, h.created_at, u.full_name AS actor_name
       FROM report_status_history h
       JOIN users u ON u.id = h.actor_id
       WHERE h.report_id = $1
       ORDER BY h.created_at DESC`,
      [id]
    );

    return NextResponse.json({
      history: historyRes.rows.map((r) => ({
        id: r.id,
        fromStatus: r.from_status,
        toStatus: r.to_status,
        note: r.note,
        createdAt: r.created_at.toISOString(),
        actorName: r.actor_name,
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Failed to load report history." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid report id." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = adminModerateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid moderation payload." },
        { status: 400 }
      );
    }

    const result = await moderateReportByAdmin({
      reportId: id,
      adminId: admin.id,
      adminRole: admin.role,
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
    console.error("Admin moderate report error:", error);
    return NextResponse.json(
      { error: "Failed to moderate report." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid report id." }, { status: 400 });
    }

    await withTransaction(async (client) => {
      const del = await client.query<{ case_code: string }>(
        `DELETE FROM missing_reports WHERE id = $1 RETURNING case_code`,
        [id]
      );
      if (del.rows[0]) {
        await recordAuditLog(
          {
            actorId: admin.id,
            actorRole: admin.role,
            action: "ADMIN_REPORT_DELETED",
            targetType: "missing_report",
            targetId: id,
            ip,
            metadata: { caseCode: del.rows[0].case_code },
          },
          client
        );
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Admin delete report error:", error);
    return NextResponse.json(
      { error: "Failed to remove report." },
      { status: 500 }
    );
  }
}
