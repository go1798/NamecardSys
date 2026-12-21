import type { Request } from 'express';
import { query } from '../db/pool.js';
import type { AuditLogRecord } from '../types/index.js';
import { getClientIp } from '../middleware/security.js';

interface RawAuditRow {
  id: string;
  user_id: string | null;
  user_email: string | null;
  action: string;
  detail: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: Date | string;
}

class AuditService {
  /**
   * 寫入高敏資安稽核日誌（非阻塞防呆：若寫入異常不中斷主業務流程）
   */
  public async record(params: {
    userId?: string | null;
    userEmail?: string | null;
    action: string;
    detail?: Record<string, unknown>;
    req?: Request;
  }): Promise<void> {
    try {
      const ip = params.req ? getClientIp(params.req) : null;
      const ua = params.req ? String(params.req.headers['user-agent'] || '').slice(0, 300) : null;
      await query(
        `
        INSERT INTO audit_logs (user_id, user_email, action, detail, ip_address, user_agent)
        VALUES ($1::uuid, $2, $3, $4::jsonb, $5, $6)
        `,
        [
          params.userId ?? null,
          params.userEmail ?? null,
          params.action,
          JSON.stringify(params.detail ?? {}),
          ip,
          ua,
        ]
      );
    } catch (err) {
      console.warn('[Audit] Failed to record audit log:', err instanceof Error ? err.message : err);
    }
  }

  public async listRecent(limit = 50): Promise<AuditLogRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, limit));
    const res = await query<RawAuditRow>(
      `SELECT id, user_id, user_email, action, detail, ip_address, user_agent, created_at FROM audit_logs ORDER BY created_at DESC LIMIT $1`,
      [safeLimit]
    );
    return res.rows.map((row) => ({
      id: row.id,
      user_id: row.user_id,
      user_email: row.user_email,
      action: row.action,
      detail: row.detail ?? {},
      ip_address: row.ip_address,
      user_agent: row.user_agent,
      created_at:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    }));
  }
}

export const auditService = new AuditService();
