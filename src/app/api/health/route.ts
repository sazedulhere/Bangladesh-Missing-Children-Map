import { NextResponse } from "next/server";
import { query } from "@/server/db/pool";

export async function GET() {
  try {
    const res = await query<{ postgis_version: string; divisions: string }>(
      `SELECT PostGIS_Version() AS postgis_version,
              (SELECT COUNT(*)::text FROM admin_divisions) AS divisions`
    );
    const row = res.rows[0];
    return NextResponse.json({
      ok: true,
      database: "connected",
      postgis: row?.postgis_version ?? "unknown",
      divisionsLoaded: Number(row?.divisions ?? 0),
    });
  } catch (error) {
    console.error("Health check error:", error);
    return NextResponse.json(
      { ok: false, error: "Database connection failed" },
      { status: 503 }
    );
  }
}
