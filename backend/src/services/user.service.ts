import crypto from 'node:crypto';
import { query, withTransaction } from '../db/pool.js';
import { env } from '../config/env.js';
import type { SecuritySettings, UserRole, UserSummary } from '../types/index.js';

const USER_PUBLIC_COLUMNS_SQL = `
  id, email, display_name, role, is_active, allow_batch_export,
  monthly_scan_quota, ai_scan_count, ai_scan_month, webhook_url,
  last_login_at, created_at
`;

const USER_AUTH_COLUMNS_SQL = `
  ${USER_PUBLIC_COLUMNS_SQL}, password_hash, token_version
`;

const SETTINGS_CACHE_TTL_MS = 60 * 1000;
const HAS_USER_TRUE_TTL_MS = 5 * 60 * 1000;

interface CacheBox<T> {
  value: T;
  expiresAt: number;
}

let securitySettingsCache: CacheBox<SecuritySettings> | null = null;
let inviteCodeCache: CacheBox<string> | null = null;
let hasAnyUserCache: CacheBox<boolean> | null = null;

export function clearUserServiceCaches(): void {
  securitySettingsCache = null;
  inviteCodeCache = null;
  hasAnyUserCache = null;
}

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
  token_version?: number;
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

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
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

/**
 * 非阻塞密碼雜湊（進入 libuv threadpool，避免於單核環境凍結 Node.js Event Loop）
 */
export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export async function verifyPasswordHashAsync(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const derived = await scryptAsync(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export class UserService {
  public async hasAnyUser(): Promise<boolean> {
    const now = Date.now();
    if (hasAnyUserCache && hasAnyUserCache.expiresAt > now) {
      return hasAnyUserCache.value;
    }
    const res = await query<{ has_any: boolean }>(`SELECT EXISTS (SELECT 1 FROM users) AS has_any`);
    const hasAny = Boolean(res.rows[0]?.has_any);
    hasAnyUserCache = {
      value: hasAny,
      expiresAt: now + (hasAny ? HAS_USER_TRUE_TTL_MS : 10_000),
    };
    return hasAny;
  }

  public async countUsers(): Promise<number> {
    const res = await query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM users`);
    return Number(res.rows[0]?.cnt ?? 0);
  }

  public async getInviteCode(): Promise<string> {
    const now = Date.now();
    if (inviteCodeCache && inviteCodeCache.expiresAt > now) {
      return inviteCodeCache.value;
    }
    const res = await query<{ value: string }>(
      `SELECT value FROM app_settings WHERE key = 'invite_code' LIMIT 1`
    );
    const code = res.rows[0]?.value ?? (env.INVITE_CODE || 'VIP2026');
    inviteCodeCache = { value: code, expiresAt: now + SETTINGS_CACHE_TTL_MS };
    return code;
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
    inviteCodeCache = { value: trimmed, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS };
    return trimmed;
  }

  public async findById(id: string): Promise<UserSummary | null> {
    const res = await query<RawUserRow>(
      `SELECT ${USER_PUBLIC_COLUMNS_SQL} FROM users WHERE id = $1::uuid LIMIT 1`,
      [id]
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  public async findAuthSnapshotById(
    id: string
  ): Promise<{ user: UserSummary; tokenVersion: number } | null> {
    const res = await query<RawUserRow>(
      `SELECT ${USER_PUBLIC_COLUMNS_SQL}, token_version FROM users WHERE id = $1::uuid LIMIT 1`,
      [id]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      user: mapUser(row),
      tokenVersion: Number(row.token_version ?? 1),
    };
  }

  public async bumpTokenVersion(userId: string): Promise<number> {
    const res = await query<{ token_version: number }>(
      `UPDATE users SET token_version = token_version + 1 WHERE id = $1::uuid RETURNING token_version`,
      [userId]
    );
    return Number(res.rows[0]?.token_version ?? 1);
  }

  public async findByEmailWithHash(email: string): Promise<RawUserRow | null> {
    const res = await query<RawUserRow>(
      `SELECT ${USER_AUTH_COLUMNS_SQL} FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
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

    const hasAny = await this.hasAnyUser();
    const isFirstAdmin = !hasAny;

    if (!isFirstAdmin) {
      const currentCode = await this.getInviteCode();
      if (!params.inviteCode || params.inviteCode.trim() !== currentCode) {
        throw new Error('邀請碼不正確，請向系統管理員索取有效邀請碼');
      }
    }

    const role: UserRole = isFirstAdmin ? 'admin' : 'member';
    const quota = isFirstAdmin ? 999999 : 100;
    const passwordHash = await hashPasswordAsync(params.password);

    const created = await withTransaction(async (client) => {
      const res = await client.query<RawUserRow>(
        `
        INSERT INTO users (email, password_hash, display_name, role, monthly_scan_quota, last_login_at)
        VALUES ($1, $2, $3, $4, $5, NOW())
        RETURNING ${USER_PUBLIC_COLUMNS_SQL}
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

    hasAnyUserCache = { value: true, expiresAt: Date.now() + HAS_USER_TRUE_TTL_MS };
    return created;
  }

  public async authenticate(
    email: string,
    password: string
  ): Promise<{ user: UserSummary; tokenVersion: number } | null> {
    const row = await this.findByEmailWithHash(email);
    if (!row || !row.is_active) return null;
    if (!(await verifyPasswordHashAsync(password, row.password_hash))) return null;
    await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1::uuid`, [row.id]);
    return {
      user: mapUser(row),
      tokenVersion: Number(row.token_version ?? 1),
    };
  }

  public async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<number> {
    const res = await query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = $1::uuid LIMIT 1`,
      [userId]
    );
    const row = res.rows[0];
    if (!row) throw new Error('找不到用戶帳號');
    if (!(await verifyPasswordHashAsync(currentPassword, row.password_hash))) {
      throw new Error('目前密碼輸入錯誤');
    }
    const newHash = await hashPasswordAsync(newPassword);
    const updated = await query<{ token_version: number }>(
      `UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2::uuid RETURNING token_version`,
      [newHash, userId]
    );
    return Number(updated.rows[0]?.token_version ?? 2);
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
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length}::uuid RETURNING ${USER_PUBLIC_COLUMNS_SQL}`,
      values
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  /**
   * 僅預先檢查當月 AI 掃描配額是否仍有餘額（不扣次；管理員無上限）
   */
  public async assertAiScanQuotaAvailable(userId: string): Promise<void> {
    const month = new Date().toISOString().slice(0, 7);
    const res = await query<{
      role: UserRole;
      ai_scan_month: string;
      ai_scan_count: number;
      monthly_scan_quota: number;
    }>(
      `SELECT role, ai_scan_month, ai_scan_count, monthly_scan_quota FROM users WHERE id = $1::uuid LIMIT 1`,
      [userId]
    );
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
      SELECT
        u.id, u.email, u.display_name, u.role, u.is_active, u.allow_batch_export,
        u.monthly_scan_quota, u.ai_scan_count, u.ai_scan_month, u.webhook_url,
        u.last_login_at, u.created_at,
        COUNT(c.id)::text AS card_count
      FROM users u
      LEFT JOIN cards c ON c.user_id = u.id
      GROUP BY u.id
      ORDER BY u.role ASC, u.created_at ASC
      `
    );
    return res.rows.map(mapUser);
  }

  public async getSecuritySettings(): Promise<SecuritySettings> {
    const now = Date.now();
    if (securitySettingsCache && securitySettingsCache.expiresAt > now) {
      return securitySettingsCache.value;
    }
    const res = await query<{ key: string; value: string }>(
      `SELECT key, value FROM app_settings WHERE key IN ('anti_copy_enabled', 'watermark_enabled')`
    );
    const map = new Map(res.rows.map((r) => [r.key, r.value]));
    const settings: SecuritySettings = {
      anti_copy_enabled: map.get('anti_copy_enabled') === 'true',
      watermark_enabled: map.get('watermark_enabled') === 'true',
    };
    securitySettingsCache = { value: settings, expiresAt: now + SETTINGS_CACHE_TTL_MS };
    return settings;
  }

  public async setSecuritySettings(patch: Partial<SecuritySettings>): Promise<SecuritySettings> {
    const entries: Array<[string, string]> = [];
    if (patch.anti_copy_enabled !== undefined) {
      entries.push(['anti_copy_enabled', String(Boolean(patch.anti_copy_enabled))]);
    }
    if (patch.watermark_enabled !== undefined) {
      entries.push(['watermark_enabled', String(Boolean(patch.watermark_enabled))]);
    }
    if (entries.length > 0) {
      await query(
        `
        INSERT INTO app_settings (key, value, updated_at)
        SELECT u.key, u.value, NOW()
        FROM UNNEST($1::text[], $2::text[]) AS u(key, value)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
        `,
        [entries.map((e) => e[0]), entries.map((e) => e[1])]
      );
      securitySettingsCache = null;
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
    // 停用帳號或變更角色時，立即遞增 token_version 強制踢除所有已登入裝置
    if (patch.is_active === false || patch.role !== undefined) {
      fields.push(`token_version = token_version + 1`);
    }
    if (fields.length === 0) return this.findById(targetUserId);
    values.push(targetUserId);
    const res = await query<RawUserRow>(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length}::uuid RETURNING ${USER_PUBLIC_COLUMNS_SQL}`,
      values
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }
}

export const userService = new UserService();
