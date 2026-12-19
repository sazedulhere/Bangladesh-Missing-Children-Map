import { cookies } from "next/headers";
import { query } from "@/server/db/pool";
import {
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
  type UserRole,
} from "@/server/security/crypto";

export const SESSION_COOKIE_NAME = "bd_map_session";

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  emailVerified: boolean;
  phoneVerified: boolean;
  isVerified: boolean;
  isSuspended: boolean;
}

export async function createSessionCookie(payload: SessionPayload): Promise<string> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return token;
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const res = await query<{
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    role: UserRole;
    email_verified_at: Date | null;
    phone_verified_at: Date | null;
    is_suspended: boolean;
  }>(
    `SELECT id, full_name, email, phone, role, email_verified_at, phone_verified_at, is_suspended
     FROM users WHERE id = $1`,
    [session.sub]
  );

  const row = res.rows[0];
  if (!row || row.is_suspended) return null;

  const emailVerified = Boolean(row.email_verified_at);
  const phoneVerified = Boolean(row.phone_verified_at);

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    emailVerified,
    phoneVerified,
    isVerified: emailVerified || phoneVerified,
    isSuspended: row.is_suspended,
  };
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Authentication required.", 401);
  }
  return user;
}

export async function requireVerifiedReporter(): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  if (!user.isVerified) {
    throw new AuthError(
      "Please verify your email or phone number before submitting a report.",
      403
    );
  }
  return user;
}

export async function requireAdminUser(): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  if (user.role !== "ADMIN" && user.role !== "MODERATOR") {
    throw new AuthError("Administrator privileges required.", 403);
  }
  return user;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
