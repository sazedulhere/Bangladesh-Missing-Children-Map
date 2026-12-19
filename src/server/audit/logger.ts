import type { PoolClient } from "pg";
import { query } from "@/server/db/pool";
import { hashIp, type UserRole } from "@/server/security/crypto";

export interface AuditInput {
  actorId?: string | null;
  actorRole?: UserRole | null;
  action: string;
  targetType: string;
  targetId: string;
  ip?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(
  input: AuditInput,
  client?: PoolClient
): Promise<void> {
  const sql = `
    INSERT INTO audit_logs (actor_id, actor_role, action, target_type, target_id, ip_hash, metadata)
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
  `;
  const params = [
    input.actorId ?? null,
    input.actorRole ?? null,
    input.action,
    input.targetType,
    input.targetId,
    hashIp(input.ip),
    JSON.stringify(input.metadata ?? {}),
  ];

  if (client) {
    await client.query(sql, params);
  } else {
    await query(sql, params);
  }
}
