import { NextResponse } from "next/server";
import { generateAdminMvtTile } from "@/server/geo/service";

const VALID_LEVELS = new Set(["division", "district", "upazila", "union", "place"]);

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ level: string; z: string; x: string; y: string }>;
  }
) {
  const { level, z: zRaw, x: xRaw, y: yRaw } = await context.params;
  if (!VALID_LEVELS.has(level)) {
    return NextResponse.json({ error: "Invalid tile level." }, { status: 400 });
  }

  const z = Number(zRaw);
  const x = Number(xRaw);
  const y = Number(yRaw.replace(/\.mvt$/, ""));

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 18 ||
    x < 0 ||
    y < 0
  ) {
    return NextResponse.json({ error: "Invalid tile coordinates." }, { status: 400 });
  }

  try {
    const buffer = await generateAdminMvtTile(
      level as "division" | "district" | "upazila" | "union" | "place",
      z,
      x,
      y
    );
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.mapbox-vector-tile",
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("MVT tile generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate vector tile." },
      { status: 500 }
    );
  }
}
