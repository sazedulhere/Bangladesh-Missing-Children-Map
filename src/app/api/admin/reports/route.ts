import { NextResponse } from "next/server";
import { AuthError, requireAdminUser } from "@/server/auth/session";
import { listReportsForAdmin, type ReportStatus } from "@/server/reports/service";

export async function GET(request: Request) {
  try {
    await requireAdminUser();
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const status =
      statusParam === "PENDING_REVIEW" ||
      statusParam === "APPROVED" ||
      statusParam === "REJECTED" ||
      statusParam === "FOUND" ||
      statusParam === "ARCHIVED"
        ? (statusParam as ReportStatus)
        : undefined;
    const q = searchParams.get("q") ?? undefined;
    const divisionId = Number(searchParams.get("divisionId") ?? 0) || undefined;
    const page = Number(searchParams.get("page") ?? 1);
    const limit = Number(searchParams.get("limit") ?? 100);

    const data = await listReportsForAdmin({
      status,
      q,
      divisionId,
      page,
      limit,
    });
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Admin list reports error:", error);
    return NextResponse.json(
      { error: "Failed to load admin reports." },
      { status: 500 }
    );
  }
}
