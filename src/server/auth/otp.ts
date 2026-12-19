import { getEnv } from "@/server/config/env";
import { query, withTransaction } from "@/server/db/pool";
import { generateOtpCode, hashToken } from "@/server/security/crypto";

export type OtpChannel = "EMAIL" | "PHONE";

export interface IssuedOtp {
  expiresAt: Date;
  devCodePreview?: string;
}

export async function issueOtpToken(
  userId: string,
  channel: OtpChannel,
  destination: string
): Promise<IssuedOtp> {
  const code = generateOtpCode();
  const codeHash = hashToken(code);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await query(
    `INSERT INTO verification_tokens (user_id, channel, code_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, channel, codeHash, expiresAt]
  );

  const env = getEnv();
  if (env.OTP_DELIVERY_MODE === "console" || process.env.NODE_ENV !== "production") {
    console.info(`[OTP:${channel}] destination=${destination} code=${code}`);
    return {
      expiresAt,
      devCodePreview: process.env.NODE_ENV !== "production" ? code : undefined,
    };
  }

  // Production hook for SMTP / Bangladesh SMS gateway integration
  return { expiresAt };
}

export async function verifyOtpToken(
  userId: string,
  channel: OtpChannel,
  rawCode: string
): Promise<boolean> {
  const codeHash = hashToken(rawCode.trim());
  return withTransaction(async (client) => {
    const tokenRes = await client.query<{ id: string }>(
      `SELECT id
       FROM verification_tokens
       WHERE user_id = $1
         AND channel = $2
         AND code_hash = $3
         AND consumed_at IS NULL
         AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, channel, codeHash]
    );

    const token = tokenRes.rows[0];
    if (!token) return false;

    await client.query(
      `UPDATE verification_tokens SET consumed_at = NOW() WHERE id = $1`,
      [token.id]
    );

    if (channel === "EMAIL") {
      await client.query(
        `UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [userId]
      );
    } else {
      await client.query(
        `UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [userId]
      );
    }
    return true;
  });
}
