import { NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/server/db/pool";
import { createSessionCookie } from "@/server/auth/session";
import { issueOtpToken } from "@/server/auth/otp";
import { hashPassword } from "@/server/security/crypto";
import { verifyHumanChallenge } from "@/server/security/captcha";
import { checkRateLimit, getClientIp } from "@/server/security/rate-limit";
import { recordAuditLog } from "@/server/audit/logger";

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name is required").max(120),
    email: z.string().trim().email().optional().or(z.literal("")),
    phone: z
      .string()
      .trim()
      .regex(/^(?:\+?8801|01)[3-9]\d{8}$/, "Enter a valid Bangladesh phone number (01XXXXXXXXX)")
      .optional()
      .or(z.literal("")),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128),
    captchaToken: z.string().optional(),
  })
  .refine((data) => Boolean(data.email) || Boolean(data.phone), {
    message: "Either an email address or a phone number is required.",
  });

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`register:${ip}`, 10, 600_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details." },
        { status: 400 }
      );
    }

    const human = await verifyHumanChallenge(parsed.data.captchaToken, ip);
    if (!human.ok) {
      return NextResponse.json({ error: human.error }, { status: 400 });
    }

    const email = parsed.data.email ? parsed.data.email.toLowerCase() : null;
    const phone = parsed.data.phone ? parsed.data.phone : null;

    const existing = await query<{ id: string }>(
      `SELECT id FROM users WHERE ($1::text IS NOT NULL AND email = $1) OR ($2::text IS NOT NULL AND phone = $2) LIMIT 1`,
      [email, phone]
    );
    if (existing.rows.length > 0) {
      return NextResponse.json(
        { error: "An account with this email or phone already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const insertRes = await query<{
      id: string;
      full_name: string;
      role: "USER";
    }>(
      `INSERT INTO users (full_name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, 'USER')
       RETURNING id, full_name, role`,
      [parsed.data.fullName, email, phone, passwordHash]
    );

    const user = insertRes.rows[0]!;
    const channel = email ? "EMAIL" : "PHONE";
    const destination = (email ?? phone)!;
    const otp = await issueOtpToken(user.id, channel, destination);

    await createSessionCookie({
      sub: user.id,
      role: user.role,
      fullName: user.full_name,
      verified: false,
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: "USER",
      action: "USER_REGISTERED",
      targetType: "user",
      targetId: user.id,
      ip,
      metadata: { channel },
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          fullName: user.full_name,
          email,
          phone,
          role: user.role,
          isVerified: false,
        },
        verificationRequired: {
          channel,
          destination,
          expiresAt: otp.expiresAt.toISOString(),
          devCodePreview: otp.devCodePreview,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Failed to register account." },
      { status: 500 }
    );
  }
}
