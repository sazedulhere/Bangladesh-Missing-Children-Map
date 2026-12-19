import { NextResponse } from "next/server";
import {
  listDistrictsByDivision,
  listDivisions,
  listPlacesByArea,
  listUnionsByUpazila,
  listUpazilasByDistrict,
} from "@/server/geo/hierarchy";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const level = searchParams.get("level") ?? "division";
  const parentId = Number(searchParams.get("parentId") ?? 0);

  try {
    if (level === "division") {
      return NextResponse.json({ items: await listDivisions() });
    }
    if (level === "district" && parentId > 0) {
      return NextResponse.json({ items: await listDistrictsByDivision(parentId) });
    }
    if (level === "upazila" && parentId > 0) {
      return NextResponse.json({ items: await listUpazilasByDistrict(parentId) });
    }
    if (level === "union" && parentId > 0) {
      return NextResponse.json({ items: await listUnionsByUpazila(parentId) });
    }
    if (level === "place" && parentId > 0) {
      const parentType = searchParams.get("parentType") ?? "union";
      const items =
        parentType === "upazila"
          ? await listPlacesByArea({ upazilaId: parentId })
          : await listPlacesByArea({ unionId: parentId });
      return NextResponse.json({ items });
    }
    return NextResponse.json(
      { error: "Invalid level or missing parentId." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Hierarchy query error:", error);
    return NextResponse.json(
      { error: "Failed to load geographical hierarchy." },
      { status: 500 }
    );
  }
}
