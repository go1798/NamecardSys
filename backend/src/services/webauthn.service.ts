import crypto from 'node:crypto';
import { query } from '../db/pool.js';

export interface WebAuthnCredentialRecord {
  id: string;
  user_id: string | null;
  credential_id: string;
  public_key_spki: string;
  algorithm: number;
  rp_id: string;
  device_label: string;
  sign_count: number;
  last_used_at: string | null;
  created_at: string;
}

interface PendingChallenge {
  challenge: string;
  rpId: string;
  type: 'register' | 'login';
  expiresAt: number;
}

const pendingChallenges = new Map<string, PendingChallenge>();
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function cleanupExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, item] of pendingChallenges.entries()) {
    if (item.expiresAt < now) pendingChallenges.delete(key);
  }
}

export function createChallenge(rpId: string, type: 'register' | 'login'): string {
  cleanupExpiredChallenges();
  const challenge = crypto.randomBytes(32).toString('base64url');
  pendingChallenges.set(challenge, {
    challenge,
    rpId,
    type,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });
  return challenge;
}

export function consumeChallenge(
  challenge: string,
  expectedRpId: string,
  expectedType: 'register' | 'login'
): boolean {
  cleanupExpiredChallenges();
  const entry = pendingChallenges.get(challenge);
  if (!entry) return false;
  pendingChallenges.delete(challenge);
  return (
    entry.expiresAt >= Date.now() &&
    entry.rpId === expectedRpId &&
    entry.type === expectedType
  );
}

/**
 * 驗證 WebAuthn Assertion 簽章（純 Node.js crypto 支援 Apple Face ID / Touch ID ES256 & RS256）
 */
export function verifyAssertionSignature(params: {
  publicKeySpkiBase64: string;
  authenticatorDataBase64Url: string;
  clientDataJsonBase64Url: string;
  signatureBase64Url: string;
  expectedChallenge: string;
  expectedRpId: string;
}): { ok: boolean; signCount: number; reason?: string } {
  try {
    const clientDataBuf = Buffer.from(params.clientDataJsonBase64Url, 'base64url');
    const clientData = JSON.parse(clientDataBuf.toString('utf-8')) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };

    if (clientData.type !== 'webauthn.get') {
      return { ok: false, signCount: 0, reason: '無效的 WebAuthn 類型' };
    }
    if (clientData.challenge !== params.expectedChallenge) {
      return { ok: false, signCount: 0, reason: 'Challenge 不相符' };
    }

    const authData = Buffer.from(params.authenticatorDataBase64Url, 'base64url');
    if (authData.length < 37) {
      return { ok: false, signCount: 0, reason: 'authenticatorData 長度不足' };
    }

    // 驗證 rpIdHash (前 32 bytes)
    const expectedRpHash = crypto.createHash('sha256').update(params.expectedRpId).digest();
    if (!crypto.timingSafeEqual(authData.subarray(0, 32), expectedRpHash)) {
      return { ok: false, signCount: 0, reason: 'RP ID 雜湊驗證失敗' };
    }

    // Flags: bit 0 = User Present (UP), bit 2 = User Verified (UV, Face ID / Touch ID)
    const flags = authData[32];
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    if (!userPresent || !userVerified) {
      return { ok: false, signCount: 0, reason: '未通過生物辨識驗證 (UV)' };
    }

    const signCount = authData.readUInt32BE(33);

    // 驗證簽章：sign(authData || sha256(clientDataJSON))
    const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
    const signedPayload = Buffer.concat([authData, clientDataHash]);
    const signatureBuf = Buffer.from(params.signatureBase64Url, 'base64url');
    const spkiBuf = Buffer.from(params.publicKeySpkiBase64, 'base64');

    const publicKey = crypto.createPublicKey({
      key: spkiBuf,
      format: 'der',
      type: 'spki',
    });

    const verified = crypto.verify('sha256', signedPayload, publicKey, signatureBuf);
    if (!verified) {
      return { ok: false, signCount, reason: '生物辨識數位簽章無效' };
    }

    return { ok: true, signCount };
  } catch (err) {
    return {
      ok: false,
      signCount: 0,
      reason: err instanceof Error ? err.message : '驗證發生錯誤',
    };
  }
}

const WEBAUTHN_COLUMNS_SQL = `
  id, user_id, credential_id, public_key_spki, algorithm, rp_id, device_label, sign_count, last_used_at, created_at
`;
const WEBAUTHN_COUNT_CACHE_TTL_MS = 30 * 1000;
const credentialCountCache = new Map<string, { count: number; expiresAt: number }>();

export function invalidateWebAuthnCountCache(): void {
  credentialCountCache.clear();
}

export class WebAuthnService {
  /**
   * 輕量計數查詢（僅回傳數量，不搬運 public_key_spki，附 30 秒快取供 /bootstrap 與 /status 使用）
   */
  public async countCredentials(rpId?: string): Promise<number> {
    const cacheKey = rpId || '__all__';
    const now = Date.now();
    const hit = credentialCountCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return hit.count;
    }

    const res = rpId
      ? await query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM webauthn_credentials WHERE rp_id = $1`,
          [rpId]
        )
      : await query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM webauthn_credentials`);
    const count = Number(res.rows[0]?.cnt ?? 0);
    if (credentialCountCache.size > 100) credentialCountCache.clear();
    credentialCountCache.set(cacheKey, { count, expiresAt: now + WEBAUTHN_COUNT_CACHE_TTL_MS });
    return count;
  }

  public async listCredentialSummaries(
    userId: string
  ): Promise<
    Array<{
      id: string;
      device_label: string;
      rp_id: string;
      last_used_at: string | null;
      created_at: string;
    }>
  > {
    const res = await query<{
      id: string;
      device_label: string;
      rp_id: string;
      last_used_at: string | null;
      created_at: string;
    }>(
      `
      SELECT id, device_label, rp_id, last_used_at, created_at
      FROM webauthn_credentials
      WHERE user_id = $1::uuid
      ORDER BY created_at DESC
      `,
      [userId]
    );
    return res.rows;
  }

  public async listCredentials(rpId?: string, userId?: string): Promise<WebAuthnCredentialRecord[]> {
    const where: string[] = [];
    const vals: unknown[] = [];
    if (rpId) {
      vals.push(rpId);
      where.push(`rp_id = $${vals.length}`);
    }
    if (userId) {
      vals.push(userId);
      where.push(`user_id = $${vals.length}::uuid`);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await query<WebAuthnCredentialRecord>(
      `SELECT ${WEBAUTHN_COLUMNS_SQL} FROM webauthn_credentials ${whereSql} ORDER BY created_at DESC`,
      vals
    );
    return res.rows;
  }

  public async findByCredentialId(credentialId: string): Promise<WebAuthnCredentialRecord | null> {
    const res = await query<WebAuthnCredentialRecord>(
      `SELECT ${WEBAUTHN_COLUMNS_SQL} FROM webauthn_credentials WHERE credential_id = $1 LIMIT 1`,
      [credentialId]
    );
    return res.rows[0] ?? null;
  }

  public async saveCredential(params: {
    userId: string;
    credentialId: string;
    publicKeySpki: string;
    algorithm: number;
    rpId: string;
    deviceLabel: string;
  }): Promise<WebAuthnCredentialRecord> {
    crypto.createPublicKey({
      key: Buffer.from(params.publicKeySpki, 'base64'),
      format: 'der',
      type: 'spki',
    });

    const res = await query<WebAuthnCredentialRecord>(
      `
      INSERT INTO webauthn_credentials (
        user_id, credential_id, public_key_spki, algorithm, rp_id, device_label
      ) VALUES ($1::uuid, $2, $3, $4, $5, $6)
      ON CONFLICT (credential_id) DO UPDATE SET
        user_id = EXCLUDED.user_id,
        public_key_spki = EXCLUDED.public_key_spki,
        device_label = EXCLUDED.device_label
      RETURNING ${WEBAUTHN_COLUMNS_SQL}
      `,
      [
        params.userId,
        params.credentialId,
        params.publicKeySpki,
        params.algorithm,
        params.rpId,
        params.deviceLabel,
      ]
    );
    invalidateWebAuthnCountCache();
    return res.rows[0];
  }

  public async recordUsage(credentialId: string, signCount: number): Promise<void> {
    await query(
      `UPDATE webauthn_credentials SET sign_count = $1, last_used_at = NOW() WHERE credential_id = $2`,
      [signCount, credentialId]
    );
  }

  public async deleteCredential(id: string, userId: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM webauthn_credentials WHERE id = $1::uuid AND user_id = $2::uuid`,
      [id, userId]
    );
    if ((res.rowCount ?? 0) > 0) {
      invalidateWebAuthnCountCache();
      return true;
    }
    return false;
  }
}

export const webAuthnService = new WebAuthnService();
