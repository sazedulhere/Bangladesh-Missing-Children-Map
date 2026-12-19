import { NextResponse } from "next/server";
import { AuthError, requireAdminUser } from "@/server/auth/session";
import { query } from "@/server/db/pool";

export async function GET(request: Request) {
  try {
    await requireAdminUser();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() ?? "";
    const params: unknown[] = [];
    let where = "";
    if (q) {
      params.push(`%${q}%`);
      where = `WHERE u.full_name ILIKE $1 OR COALESCE(u.email, '') ILIKE $1 OR COALESCE(u.phone, '') ILIKE $1`;
    }

    const res = await query<{
      id: string;
      full_name: string;
      email: string | null;
      phone: string | null;
      role: string;
      email_verified_at: Date | null;
      phone_verified_at: Date | null;
      is_suspended: boolean;
      created_at: Date;
      report_count: string;
    }>(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role,
              u.email_verified_at, u.phone_verified_at, u.is_suspended, u.created_at,
              COUNT(r.id)::text AS report_count
       FROM users u
       LEFT JOIN missing_reports r ON r.reporter_id = u.id
       ${where}
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT 100`,
      params
    );

    return NextResponse.json({
      items: res.rows.map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        isVerified: Boolean(u.email_verified_at || u.phone_verified_at),
        isSuspended: u.is_suspended,
        reportCount: Number(u.report_count),
        createdAt: u.created_at.toISOString(),
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Failed to load users." }, { status: 500 });
  }
}
