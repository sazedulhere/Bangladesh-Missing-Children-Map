import { NextResponse } from "next/server";
import { listPublicReports, type ChildGender } from "@/server/reports/service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const divisionId = Number(searchParams.get("divisionId") ?? 0) || undefined;
  const districtId = Number(searchParams.get("districtId") ?? 0) || undefined;
  const upazilaId = Number(searchParams.get("upazilaId") ?? 0) || undefined;
  const unionId = Number(searchParams.get("unionId") ?? 0) || undefined;
  const statusParam = searchParams.get("status");
  const status =
    statusParam === "APPROVED" || statusParam === "FOUND"
      ? statusParam
      : "ALL_PUBLIC";
  const genderParam = searchParams.get("gender");
  const gender =
    genderParam === "MALE" ||
    genderParam === "FEMALE" ||
    genderParam === "OTHER" ||
    genderParam === "UNKNOWN"
      ? (genderParam as ChildGender)
      : undefined;
  const q = searchParams.get("q") ?? undefined;
  const page = Number(searchParams.get("page") ?? 1);
  const limit = Number(searchParams.get("limit") ?? 100);

  let bbox: [number, number, number, number] | undefined;
  const bboxRaw = searchParams.get("bbox");
  if (bboxRaw) {
    const parts = bboxRaw.split(",").map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      bbox = [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
    }
  }

  try {
    const data = await listPublicReports({
      divisionId,
      districtId,
      upazilaId,
      unionId,
      status,
      gender,
      q,
      bbox,
      page,
      limit,
    });

    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, max-age=15, stale-while-revalidate=60",
      },
    });
  } catch (error) {
    console.error("Public reports error:", error);
    return NextResponse.json(
      { error: "Failed to load public reports." },
      { status: 500 }
    );
  }
}
