import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { query } from "@/server/db/pool";
import { readStoredMedia } from "@/server/media/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid media id." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const variant = searchParams.get("variant") === "thumb" ? "thumb" : "display";

  const res = await query<{
    storage_key: string;
    thumb_key: string;
    mime_type: string;
    is_publicly_visible: boolean;
    status: string;
    reporter_id: string;
  }>(
    `SELECT m.storage_key, m.thumb_key, m.mime_type,
            r.is_publicly_visible, r.status, r.reporter_id
     FROM report_media m
     JOIN missing_reports r ON r.id = m.report_id
     WHERE m.id = $1`,
    [id]
  );

  const row = res.rows[0];
  if (!row) {
    return NextResponse.json({ error: "Media not found." }, { status: 404 });
  }

  const isPublic =
    row.is_publicly_visible &&
    (row.status === "APPROVED" || row.status === "FOUND");

  if (!isPublic) {
    const user = await getCurrentUser();
    const allowed =
      user &&
      (user.id === row.reporter_id ||
        user.role === "ADMIN" ||
        user.role === "MODERATOR");
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  }

  const key = variant === "thumb" ? row.thumb_key : row.storage_key;
  const buf = await readStoredMedia(key);
  if (!buf) {
    return NextResponse.json({ error: "Media file missing." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": row.mime_type,
      "Cache-Control": isPublic
        ? "public, max-age=3600"
        : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
