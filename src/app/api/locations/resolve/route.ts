import { NextResponse } from "next/server";
import { resolveCoordinates } from "@/server/geo/service";
import { isWithinBangladesh } from "@/server/geo/validation";
import { checkRateLimit, getClientIp } from "@/server/security/rate-limit";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`resolve:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  if (!isWithinBangladesh(lat, lng)) {
    return NextResponse.json(
      {
        error:
          "Coordinates are outside Bangladesh boundaries (Lat 20.34–26.64, Lng 88.01–92.68).",
      },
      { status: 400 }
    );
  }

  try {
    const resolved = await resolveCoordinates(lat, lng);
    return NextResponse.json(resolved);
  } catch (error) {
    console.error("Resolve location error:", error);
    return NextResponse.json(
      { error: "Failed to resolve geographical location." },
      { status: 500 }
    );
  }
}
