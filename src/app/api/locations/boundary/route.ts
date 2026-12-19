import { NextResponse } from "next/server";
import { getBoundaryFeatureGeoJson } from "@/server/geo/hierarchy";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const level = searchParams.get("level");
  const id = Number(searchParams.get("id"));

  if (
    (level !== "division" &&
      level !== "district" &&
      level !== "upazila" &&
      level !== "union") ||
    !Number.isInteger(id) ||
    id <= 0
  ) {
    return NextResponse.json(
      { error: "Invalid boundary level or id." },
      { status: 400 }
    );
  }

  try {
    const feature = await getBoundaryFeatureGeoJson(level, id);
    if (!feature) {
      return NextResponse.json({ error: "Boundary not found." }, { status: 404 });
    }
    return NextResponse.json(feature, {
      headers: {
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("Boundary GeoJSON error:", error);
    return NextResponse.json(
      { error: "Failed to fetch boundary." },
      { status: 500 }
    );
  }
}
