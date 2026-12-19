import { NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/server/db/pool";
import {
  AuthError,
  createSessionCookie,
  getCurrentUser,
  requireAuthenticatedUser,
} from "@/server/auth/session";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ user });
}

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthenticatedUser();
    const body = await request.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid profile data." },
        { status: 400 }
      );
    }

    await query(
      `UPDATE users SET full_name = $2, updated_at = NOW() WHERE id = $1`,
      [user.id, parsed.data.fullName]
    );

    await createSessionCookie({
      sub: user.id,
      role: user.role,
      fullName: parsed.data.fullName,
      verified: user.isVerified,
    });

    return NextResponse.json({
      user: { ...user, fullName: parsed.data.fullName },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Profile update error:", error);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}
