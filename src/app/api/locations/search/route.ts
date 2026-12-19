import { NextResponse } from "next/server";
import { searchBangladeshLocations } from "@/server/geo/service";
import { checkRateLimit, getClientIp } from "@/server/security/rate-limit";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`search:${ip}`, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many search requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  const limit = Number(searchParams.get("limit") ?? 15);

  if (q.trim().length < 1) {
    return NextResponse.json({ coordinateMatch: null, results: [] });
  }

  try {
    const data = await searchBangladeshLocations(
      q,
      Number.isFinite(limit) ? limit : 15
    );
    return NextResponse.json(data);
  } catch (error) {
    console.error("Location search error:", error);
    return NextResponse.json(
      { error: "Failed to search locations." },
      { status: 500 }
    );
  }
}
