import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import type { UserRole } from '../types/index.js';
import { HttpError } from '../middleware/errorHandler.js';

export type ApiKeyScope = 'readonly';

export interface ApiKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  scope: ApiKeyScope;
  include_gift_amounts: boolean;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface AuthenticatedApiKey {
  keyId: string;
  keyName: string;
  userId: string;
  userEmail: string;
  role: UserRole;
  scope: ApiKeyScope;
  includeGiftAmounts: boolean;
}

interface RawApiKeyRow {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  scope: ApiKeyScope;
  include_gift_amounts: boolean;
  last_used_at: Date | string | null;
  revoked_at: Date | string | null;
  created_at: Date | string;
}

interface RawAuthKeyRow extends RawApiKeyRow {
  user_email: string;
  user_role: UserRole;
  user_is_active: boolean;
}

const MAX_ACTIVE_KEYS_PER_USER = 10;
const KEY_CACHE_TTL_MS = 30 * 1000;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

const authKeyCache = new Map<string, { value: AuthenticatedApiKey | null; expiresAt: number }>();
const lastTouchAt = new Map<string, number>();

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export function generateReadOnlyApiKey(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const secretPart = crypto.randomBytes(24).toString('base64url');
  const rawKey = `ncs_ro_${secretPart}`;
  const keyPrefix = `${rawKey.slice(0, 14)}...`;
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function invalidateApiKeyCache(): void {
  authKeyCache.clear();
}

function toIso(val: Date | string | null): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function mapSummary(row: RawApiKeyRow): ApiKeySummary {
  return {
    id: row.id,
    name: row.name,
    key_prefix: row.key_prefix,
    scope: row.scope,
    include_gift_amounts: Boolean(row.include_gift_amounts),
    last_used_at: toIso(row.last_used_at),
    revoked_at: toIso(row.revoked_at),
    created_at: toIso(row.created_at) ?? new Date().toISOString(),
  };
}

class ApiKeyService {
  public async listKeys(userId: string): Promise<ApiKeySummary[]> {
    const res = await query<RawApiKeyRow>(
      `
      SELECT id, user_id, name, key_prefix, scope, include_gift_amounts,
             last_used_at, revoked_at, created_at
      FROM api_keys
      WHERE user_id = $1::uuid AND revoked_at IS NULL
      ORDER BY created_at DESC
      LIMIT 20
      `,
      [userId]
    );
    return res.rows.map(mapSummary);
  }

  public async createKey(
    userId: string,
    name: string,
    includeGiftAmounts = false
  ): Promise<{ key: ApiKeySummary; plaintext_key: string }> {
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) {
      throw new HttpError(400, '請填寫助理金鑰名稱（例如：Muse 助理）');
    }

    const countRes = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM api_keys WHERE user_id = $1::uuid AND revoked_at IS NULL`,
      [userId]
    );
    if (Number(countRes.rows[0]?.cnt ?? 0) >= MAX_ACTIVE_KEYS_PER_USER) {
      throw new HttpError(400, `最多同時建立 ${MAX_ACTIVE_KEYS_PER_USER} 組有效助理金鑰，請先撤銷不再使用的金鑰`);
    }

    const { rawKey, keyPrefix, keyHash } = generateReadOnlyApiKey();

    const res = await query<RawApiKeyRow>(
      `
      INSERT INTO api_keys (user_id, name, key_prefix, key_hash, scope, include_gift_amounts)
      VALUES ($1::uuid, $2, $3, $4, 'readonly', $5)
      RETURNING id, user_id, name, key_prefix, scope, include_gift_amounts,
                last_used_at, revoked_at, created_at
      `,
      [userId, cleanName, keyPrefix, keyHash, Boolean(includeGiftAmounts)]
    );

    return {
      key: mapSummary(res.rows[0]),
      plaintext_key: rawKey,
    };
  }

  public async updateKey(
    userId: string,
    keyId: string,
    patch: { name?: string; include_gift_amounts?: boolean }
  ): Promise<ApiKeySummary> {
    const fields: string[] = [];
    const values: unknown[] = [userId, keyId];

    if (patch.name !== undefined) {
      const cleanName = patch.name.trim().slice(0, 80);
      if (!cleanName) throw new HttpError(400, '金鑰名稱不可為空');
      values.push(cleanName);
      fields.push(`name = $${values.length}`);
    }
    if (patch.include_gift_amounts !== undefined) {
      values.push(Boolean(patch.include_gift_amounts));
      fields.push(`include_gift_amounts = $${values.length}`);
    }

    if (fields.length === 0) {
      throw new HttpError(400, '沒有可更新的欄位');
    }

    const res = await query<RawApiKeyRow>(
      `
      UPDATE api_keys
      SET ${fields.join(', ')}
      WHERE user_id = $1::uuid AND id = $2::uuid AND revoked_at IS NULL
      RETURNING id, user_id, name, key_prefix, scope, include_gift_amounts,
                last_used_at, revoked_at, created_at
      `,
      values
    );

    if (!res.rows[0]) {
      throw new HttpError(404, '找不到指定的有效金鑰');
    }

    invalidateApiKeyCache();
    return mapSummary(res.rows[0]);
  }

  public async revokeKey(userId: string, keyId: string): Promise<boolean> {
    const res = await query<{ id: string }>(
      `
      UPDATE api_keys
      SET revoked_at = NOW()
      WHERE user_id = $1::uuid AND id = $2::uuid AND revoked_at IS NULL
      RETURNING id
      `,
      [userId, keyId]
    );
    invalidateApiKeyCache();
    return res.rows.length > 0;
  }

  public async authenticateRawKey(rawKey: string): Promise<AuthenticatedApiKey | null> {
    const trimmed = rawKey.trim();
    if (!trimmed.startsWith('ncs_ro_') || trimmed.length < 24 || trimmed.length > 128) {
      return null;
    }

    const keyHash = hashApiKey(trimmed);
    const now = Date.now();
    const cached = authKeyCache.get(keyHash);
    if (cached && cached.expiresAt > now) {
      if (cached.value) this.touchLastUsedIfStale(cached.value.keyId, now);
      return cached.value;
    }

    const res = await query<RawAuthKeyRow>(
      `
      SELECT
        k.id, k.user_id, k.name, k.key_prefix, k.scope, k.include_gift_amounts,
        k.last_used_at, k.revoked_at, k.created_at,
        u.email AS user_email, u.role AS user_role, u.is_active AS user_is_active
      FROM api_keys k
      JOIN users u ON u.id = k.user_id
      WHERE k.key_hash = $1 AND k.revoked_at IS NULL
      LIMIT 1
      `,
      [keyHash]
    );

    const row = res.rows[0];
    const authValue: AuthenticatedApiKey | null =
      row && row.user_is_active && row.scope === 'readonly'
        ? {
            keyId: row.id,
            keyName: row.name,
            userId: row.user_id,
            userEmail: row.user_email,
            role: row.user_role,
            scope: row.scope,
            includeGiftAmounts: Boolean(row.include_gift_amounts),
          }
        : null;

    if (authKeyCache.size > 500) authKeyCache.clear();
    authKeyCache.set(keyHash, { value: authValue, expiresAt: now + KEY_CACHE_TTL_MS });

    if (authValue) {
      this.touchLastUsedIfStale(authValue.keyId, now);
    }
    return authValue;
  }

  private touchLastUsedIfStale(keyId: string, now: number): void {
    const last = lastTouchAt.get(keyId) ?? 0;
    if (now - last < TOUCH_INTERVAL_MS) return;
    lastTouchAt.set(keyId, now);
    void query(`UPDATE api_keys SET last_used_at = NOW() WHERE id = $1::uuid`, [keyId]).catch(
      () => {}
    );
  }
}

export const apiKeyService = new ApiKeyService();
