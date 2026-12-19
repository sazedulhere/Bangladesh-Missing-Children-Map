import { NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/server/db/pool";
import { createSessionCookie } from "@/server/auth/session";
import { verifyPassword, type UserRole } from "@/server/security/crypto";
import { verifyHumanChallenge } from "@/server/security/captcha";
import { checkRateLimit, getClientIp } from "@/server/security/rate-limit";
import { recordAuditLog } from "@/server/audit/logger";

const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Email or phone is required"),
  password: z.string().min(1, "Password is required"),
  captchaToken: z.string().optional(),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`login:${ip}`, 20, 300_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login input." },
        { status: 400 }
      );
    }

    const human = await verifyHumanChallenge(parsed.data.captchaToken, ip);
    if (!human.ok) {
      return NextResponse.json({ error: human.error }, { status: 400 });
    }

    const ident = parsed.data.identifier.toLowerCase();
    const res = await query<{
      id: string;
      full_name: string;
      email: string | null;
      phone: string | null;
      password_hash: string;
      role: UserRole;
      email_verified_at: Date | null;
      phone_verified_at: Date | null;
      is_suspended: boolean;
    }>(
      `SELECT id, full_name, email, phone, password_hash, role,
              email_verified_at, phone_verified_at, is_suspended
       FROM users
       WHERE LOWER(email) = $1 OR phone = $2
       LIMIT 1`,
      [ident, parsed.data.identifier.trim()]
    );

    const user = res.rows[0];
    if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
      return NextResponse.json(
        { error: "Invalid email/phone or password." },
        { status: 401 }
      );
    }

    if (user.is_suspended) {
      return NextResponse.json(
        { error: "This account has been suspended by an administrator." },
        { status: 403 }
      );
    }

    const isVerified = Boolean(user.email_verified_at || user.phone_verified_at);
    await createSessionCookie({
      sub: user.id,
      role: user.role,
      fullName: user.full_name,
      verified: isVerified,
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: "USER_LOGIN",
      targetType: "user",
      targetId: user.id,
      ip,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        emailVerified: Boolean(user.email_verified_at),
        phoneVerified: Boolean(user.phone_verified_at),
        isVerified,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Failed to sign in." },
      { status: 500 }
    );
  }
}
