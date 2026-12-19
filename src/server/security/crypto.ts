import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { getEnv } from "@/server/config/env";

export type UserRole = "USER" | "MODERATOR" | "ADMIN";

export interface SessionPayload {
  sub: string;
  role: UserRole;
  fullName: string;
  verified: boolean;
}

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function generateOtpCode(): string {
  const num = crypto.randomInt(100_000, 1_000_000);
  return String(num);
}

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const secret = getEnv().AUTH_SECRET;
  return crypto.createHmac("sha256", secret).update(ip).digest("hex").slice(0, 24);
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().AUTH_SECRET);
}

export async function signSessionToken(
  payload: SessionPayload,
  expiresIn = "7d"
): Promise<string> {
  return new SignJWT({
    role: payload.role,
    fullName: payload.fullName,
    verified: payload.verified,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string") return null;
    const role = payload.role;
    if (role !== "USER" && role !== "MODERATOR" && role !== "ADMIN") return null;
    return {
      sub: payload.sub,
      role,
      fullName: typeof payload.fullName === "string" ? payload.fullName : "",
      verified: Boolean(payload.verified),
    };
  } catch {
    return null;
  }
}
