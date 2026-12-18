import crypto from 'node:crypto';
import { query, withTransaction } from '../db/pool.js';
import { env } from '../config/env.js';
import type { SecuritySettings, UserRole, UserSummary } from '../types/index.js';

interface RawUserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  allow_batch_export?: boolean;
  monthly_scan_quota: number;
  ai_scan_count: number;
  ai_scan_month: string;
  webhook_url: string | null;
  last_login_at: Date | string | null;
  created_at: Date | string;
  card_count?: string;
}

function mapUser(row: RawUserRow): UserSummary {
  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    role: row.role,
    is_active: Boolean(row.is_active),
    allow_batch_export: row.role === 'admin' ? true : row.allow_batch_export !== false,
    monthly_scan_quota: Number(row.monthly_scan_quota ?? 100),
    ai_scan_count: Number(row.ai_scan_count ?? 0),
    ai_scan_month: row.ai_scan_month,
    webhook_url: row.webhook_url ?? null,
    last_login_at: row.last_login_at
      ? row.last_login_at instanceof Date
        ? row.last_login_at.toISOString()
        : String(row.last_login_at)
      : null,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    ...(row.card_count !== undefined ? { card_count: Number(row.card_count) } : {}),
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export class UserService {
  public async countUsers(): Promise<number> {
    const res = await query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM users`);
    return Number(res.rows[0]?.cnt ?? 0);
  }

  public async getInviteCode(): Promise<string> {
    const res = await query<{ value: string }>(
      `SELECT value FROM app_settings WHERE key = 'invite_code' LIMIT 1`
    );
    return res.rows[0]?.value ?? (env.INVITE_CODE || 'VIP2026');
  }

  public async setInviteCode(code: string): Promise<string> {
    const trimmed = code.trim();
    await query(
      `
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('invite_code', $1, NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `,
      [trimmed]
    );
    return trimmed;
  }

  public async findById(id: string): Promise<UserSummary | null> {
    const res = await query<RawUserRow>(`SELECT * FROM users WHERE id = $1::uuid LIMIT 1`, [id]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  public async findByEmailWithHash(email: string): Promise<RawUserRow | null> {
    const res = await query<RawUserRow>(
      `SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email.trim()]
    );
    return res.rows[0] ?? null;
  }

  /**
   * 建立新用戶：
   * - 若系統中尚無任何用戶，第 1 位自動成為 admin，並將所有既有 user_id IS NULL 的資料無痛繼承到名下！
   * - 後續用戶需通過邀請碼驗證，預設為 member（每月 100 次 AI 掃描配額）
   */
  public async registerUser(params: {
    email: string;
    password: string;
    displayName: string;
    inviteCode?: string;
  }): Promise<UserSummary> {
    const email = params.email.trim().toLowerCase();
    const existing = await this.findByEmailWithHash(email);
    if (existing) {
      throw new Error('此 Email 已經註冊過，請直接登入');
    }

    const totalUsers = await this.countUsers();
    const isFirstAdmin = totalUsers === 0;

    if (!isFirstAdmin) {
      const currentCode = await this.getInviteCode();
      if (!params.inviteCode || params.inviteCode.trim() !== currentCode) {
        throw new Error('邀請碼不正確，請向系統管理員索取有效邀請碼');
      }
    }

    const role: UserRole = isFirstAdmin ? 'admin' : 'member';
    const quota = isFirstAdmin ? 999999 : 100;
    const passwordHash = hashPassword(params.password);

    return withTransaction(async (client) => {
      const res = await client.query<RawUserRow>(
        `
        INSERT INTO users (email, password_hash, display_name, role, monthly_scan_quota, last_login_at)
        VALUES ($1, $2, $3, $4, $5, NOW())
        RETURNING *
        `,
        [email, passwordHash, params.displayName.trim(), role, quota]
      );
      const user = res.rows[0];

      // 首次建立管理員帳號時，無痛接管所有單人時期的既有資料
      if (isFirstAdmin) {
        await client.query(`UPDATE cards SET user_id = $1::uuid WHERE user_id IS NULL`, [user.id]);
        await client.query(`UPDATE tags SET user_id = $1::uuid WHERE user_id IS NULL`, [user.id]);
        await client.query(`UPDATE my_profiles SET user_id = $1::uuid WHERE user_id IS NULL`, [user.id]);
        await client.query(
          `UPDATE webauthn_credentials SET user_id = $1::uuid WHERE user_id IS NULL`,
          [user.id]
        );
      }

      return mapUser(user);
    });
  }

  public async authenticate(email: string, password: string): Promise<UserSummary | null> {
    const row = await this.findByEmailWithHash(email);
    if (!row || !row.is_active) return null;
    if (!verifyPasswordHash(password, row.password_hash)) return null;
    await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1::uuid`, [row.id]);
    return mapUser(row);
  }

  public async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    const res = await query<RawUserRow>(`SELECT * FROM users WHERE id = $1::uuid LIMIT 1`, [userId]);
    const row = res.rows[0];
    if (!row) throw new Error('找不到用戶帳號');
    if (!verifyPasswordHash(currentPassword, row.password_hash)) {
      throw new Error('目前密碼輸入錯誤');
    }
    const newHash = hashPassword(newPassword);
    await query(`UPDATE users SET password_hash = $1 WHERE id = $2::uuid`, [newHash, userId]);
  }

  public async updateProfileSettings(
    userId: string,
    patch: { display_name?: string; webhook_url?: string | null }
  ): Promise<UserSummary | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    if (patch.display_name !== undefined) {
      values.push(patch.display_name.trim());
      fields.push(`display_name = $${values.length}`);
    }
    if (patch.webhook_url !== undefined) {
      values.push(patch.webhook_url ? patch.webhook_url.trim() : null);
      fields.push(`webhook_url = $${values.length}`);
    }
    if (fields.length === 0) return this.findById(userId);
    values.push(userId);
    const res = await query<RawUserRow>(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length}::uuid RETURNING *`,
      values
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  /**
   * 僅預先檢查當月 AI 掃描配額是否仍有餘額（不扣次；管理員無上限）
   */
  public async assertAiScanQuotaAvailable(userId: string): Promise<void> {
    const month = new Date().toISOString().slice(0, 7);
    const res = await query<RawUserRow>(`SELECT * FROM users WHERE id = $1::uuid LIMIT 1`, [userId]);
    const user = res.rows[0];
    if (!user || user.role === 'admin') return;

    const currentCount = user.ai_scan_month === month ? user.ai_scan_count : 0;
    if (currentCount >= user.monthly_scan_quota) {
      throw new Error(`本月 AI 掃描次數已達上限 (${user.monthly_scan_quota} 次)，請聯繫管理員調整配額`);
    }
  }

  /**
   * 於 AI 辨識實際成功後，累計當月掃描次數（避免 503 暫時故障誤扣配額）
   */
  public async recordAiScanUsage(userId: string): Promise<void> {
    const month = new Date().toISOString().slice(0, 7);
    await query(
      `
      UPDATE users
      SET ai_scan_count = CASE WHEN ai_scan_month = $1 THEN ai_scan_count + 1 ELSE 1 END,
          ai_scan_month = $1
      WHERE id = $2::uuid
      `,
      [month, userId]
    );
  }

  /**
   * 檢查並累計當月 AI 掃描配額（管理員無上限）
   */
  public async consumeAiScanQuota(userId: string): Promise<void> {
    await this.assertAiScanQuotaAvailable(userId);
    await this.recordAiScanUsage(userId);
  }

  // --- 管理員功能 ---
  public async listAllUsers(): Promise<UserSummary[]> {
    const res = await query<RawUserRow>(
      `
      SELECT u.*, COUNT(c.id)::text AS card_count
      FROM users u
      LEFT JOIN cards c ON c.user_id = u.id
      GROUP BY u.id
      ORDER BY u.role ASC, u.created_at ASC
      `
    );
    return res.rows.map(mapUser);
  }

  public async getSecuritySettings(): Promise<SecuritySettings> {
    const res = await query<{ key: string; value: string }>(
      `SELECT key, value FROM app_settings WHERE key IN ('anti_copy_enabled', 'watermark_enabled')`
    );
    const map = new Map(res.rows.map((r) => [r.key, r.value]));
    return {
      anti_copy_enabled: map.get('anti_copy_enabled') === 'true',
      watermark_enabled: map.get('watermark_enabled') === 'true',
    };
  }

  public async setSecuritySettings(patch: Partial<SecuritySettings>): Promise<SecuritySettings> {
    if (patch.anti_copy_enabled !== undefined) {
      await query(
        `
        INSERT INTO app_settings (key, value, updated_at)
        VALUES ('anti_copy_enabled', $1, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
        `,
        [String(Boolean(patch.anti_copy_enabled))]
      );
    }
    if (patch.watermark_enabled !== undefined) {
      await query(
        `
        INSERT INTO app_settings (key, value, updated_at)
        VALUES ('watermark_enabled', $1, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
        `,
        [String(Boolean(patch.watermark_enabled))]
      );
    }
    return this.getSecuritySettings();
  }

  public async adminUpdateUser(
    targetUserId: string,
    patch: {
      is_active?: boolean;
      allow_batch_export?: boolean;
      monthly_scan_quota?: number;
      role?: UserRole;
    }
  ): Promise<UserSummary | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    if (patch.is_active !== undefined) {
      values.push(patch.is_active);
      fields.push(`is_active = $${values.length}`);
    }
    if (patch.allow_batch_export !== undefined) {
      values.push(patch.allow_batch_export);
      fields.push(`allow_batch_export = $${values.length}`);
    }
    if (patch.monthly_scan_quota !== undefined) {
      values.push(patch.monthly_scan_quota);
      fields.push(`monthly_scan_quota = $${values.length}`);
    }
    if (patch.role !== undefined) {
      values.push(patch.role);
      fields.push(`role = $${values.length}`);
    }
    if (fields.length === 0) return this.findById(targetUserId);
    values.push(targetUserId);
    const res = await query<RawUserRow>(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length}::uuid RETURNING *`,
      values
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }
}

export const userService = new UserService();
