import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AuthError,
  createSessionCookie,
  requireAuthenticatedUser,
} from "@/server/auth/session";
import { issueOtpToken, verifyOtpToken } from "@/server/auth/otp";
import { checkRateLimit, getClientIp } from "@/server/security/rate-limit";
import { recordAuditLog } from "@/server/audit/logger";

const verifySchema = z.object({
  channel: z.enum(["EMAIL", "PHONE"]),
  code: z.string().trim().length(6),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`verify-otp:${ip}`, 15, 300_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const user = await requireAuthenticatedUser();
    const body = await request.json();

    if (body?.resend === true) {
      const channel = body.channel === "PHONE" ? "PHONE" : "EMAIL";
      const destination = channel === "EMAIL" ? user.email : user.phone;
      if (!destination) {
        return NextResponse.json(
          { error: `No ${channel.toLowerCase()} is linked to this account.` },
          { status: 400 }
        );
      }
      const otp = await issueOtpToken(user.id, channel, destination);
      return NextResponse.json({
        resent: true,
        expiresAt: otp.expiresAt.toISOString(),
        devCodePreview: otp.devCodePreview,
      });
    }

    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter the 6-digit verification code." },
        { status: 400 }
      );
    }

    const verified = await verifyOtpToken(
      user.id,
      parsed.data.channel,
      parsed.data.code
    );
    if (!verified) {
      return NextResponse.json(
        { error: "Invalid or expired verification code." },
        { status: 400 }
      );
    }

    await createSessionCookie({
      sub: user.id,
      role: user.role,
      fullName: user.fullName,
      verified: true,
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: "USER_VERIFIED",
      targetType: "user",
      targetId: user.id,
      ip,
      metadata: { channel: parsed.data.channel },
    });

    return NextResponse.json({ ok: true, isVerified: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Verify OTP error:", error);
    return NextResponse.json(
      { error: "Failed to verify account." },
      { status: 500 }
    );
  }
}
