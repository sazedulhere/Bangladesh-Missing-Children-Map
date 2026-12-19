import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireAdminUser } from "@/server/auth/session";
import { query } from "@/server/db/pool";
import { recordAuditLog } from "@/server/audit/logger";
import { getClientIp } from "@/server/security/rate-limit";

const userPatchSchema = z.object({
  isSuspended: z.boolean().optional(),
  role: z.enum(["USER", "MODERATOR", "ADMIN"]).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
    }
    if (id === admin.id) {
      return NextResponse.json(
        { error: "You cannot suspend or demote your own active admin account." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = userPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid user update." }, { status: 400 });
    }

    if (parsed.data.role && admin.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only full ADMIN accounts can change user roles." },
        { status: 403 }
      );
    }

    await query(
      `UPDATE users
       SET is_suspended = COALESCE($2, is_suspended),
           role = COALESCE($3::user_role, role),
           updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        parsed.data.isSuspended ?? null,
        parsed.data.role ?? null,
      ]
    );

    await recordAuditLog({
      actorId: admin.id,
      actorRole: admin.role,
      action: "ADMIN_USER_UPDATED",
      targetType: "user",
      targetId: id,
      ip,
      metadata: parsed.data,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Failed to update user." }, { status: 500 });
  }
}
