import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { computeBirthdayOffsetDays } from './assistant.service.js';

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  silent?: boolean;
}

export interface PushPreferences {
  notify_birthdays: boolean;
  notify_followups: boolean;
  notify_silent: boolean;
}

interface StoredSubRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  notify_birthdays?: boolean;
  notify_followups?: boolean;
  notify_silent?: boolean;
}

interface VapidKeyPair {
  publicKey: string; // 65-byte uncompressed P-256 point in base64url
  privateKeyPem: string;
}

let cachedVapid: VapidKeyPair | null = null;

function b64url(buf: Buffer): string {
  return buf.toString('base64url');
}

function fromB64url(str: string): Buffer {
  return Buffer.from(str, 'base64url');
}

/**
 * 產生標準 P-256 VAPID 金鑰對（零外部套件，使用 Node 原生 crypto）
 */
export function generateVapidKeyPair(): VapidKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  // 從 SPKI DER 取出最後 65 bytes 未壓縮公鑰（0x04 || X(32) || Y(32)）
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  const uncompressedPub = spkiDer.subarray(spkiDer.length - 65);
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  return {
    publicKey: b64url(uncompressedPub),
    privateKeyPem,
  };
}

/**
 * 簽發 RFC 8292 VAPID ES256 Authorization Header
 */
export function buildVapidAuthHeader(
  endpoint: string,
  vapid: VapidKeyPair,
  subject = 'mailto:admin@ncs-namecard.local'
): { authorization: string } {
  const url = new URL(endpoint);
  const audience = `${url.protocol}//${url.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const headerB64 = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = b64url(
    Buffer.from(JSON.stringify({ aud: audience, exp, sub: subject }))
  );
  const unsigned = `${headerB64}.${payloadB64}`;

  const sig = crypto.sign('sha256', Buffer.from(unsigned), {
    key: vapid.privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });

  const jwt = `${unsigned}.${b64url(sig)}`;
  return {
    authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
  };
}

/**
 * 依 RFC 8291（Content-Encoding: aes128gcm）加密 Web Push Payload（零外部套件）
 */
export function encryptWebPushPayload(
  plaintext: string,
  clientPublicKeyB64: string,
  clientAuthB64: string
): Buffer {
  const uaPublic = fromB64url(clientPublicKeyB64);
  const authSecret = fromB64url(clientAuthB64);

  const serverEcdh = crypto.createECDH('prime256v1');
  serverEcdh.generateKeys();
  const asPublic = serverEcdh.getPublicKey(); // 65 bytes uncompressed
  const sharedSecret = serverEcdh.computeSecret(uaPublic);

  const salt = crypto.randomBytes(16);

  // 1. IKM = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, len=32)
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));

  // 2. CEK (16 bytes) & Nonce (12 bytes)
  const cek = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
  );

  // 3. Encrypt (plaintext || 0x02 delimiter) with AES-128-GCM
  const paddedPlaintext = Buffer.concat([Buffer.from(plaintext, 'utf8'), Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(paddedPlaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // 4. RFC 8188 Header: salt(16) || rs(4, BE=4096) || idlen(1=65) || keyid(65)
  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  const idLenBuf = Buffer.from([asPublic.length]);

  return Buffer.concat([salt, rsBuf, idLenBuf, asPublic, ciphertext, authTag]);
}

class WebPushService {
  /**
   * 取得或自動初始化持久化 VAPID 金鑰對（免手動設定 Render 環境變數即可使用）
   */
  public async getOrInitVapidKeys(): Promise<VapidKeyPair> {
    if (cachedVapid) return cachedVapid;

    const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
    const envPriv = process.env.VAPID_PRIVATE_KEY_PEM?.trim();
    if (envPub && envPriv) {
      cachedVapid = { publicKey: envPub, privateKeyPem: envPriv };
      return cachedVapid;
    }

    const res = await query<{ key: string; value: string }>(
      `SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key_pem')`
    );
    const map = new Map(res.rows.map((r) => [r.key, r.value]));
    const dbPub = map.get('vapid_public_key');
    const dbPriv = map.get('vapid_private_key_pem');
    if (dbPub && dbPriv) {
      cachedVapid = { publicKey: dbPub, privateKeyPem: dbPriv };
      return cachedVapid;
    }

    const generated = generateVapidKeyPair();
    await query(
      `
      INSERT INTO app_settings (key, value)
      VALUES ('vapid_public_key', $1), ('vapid_private_key_pem', $2)
      ON CONFLICT (key) DO NOTHING
      `,
      [generated.publicKey, generated.privateKeyPem]
    );

    // 再讀一次確保多執行個體併發時一致
    const reload = await query<{ key: string; value: string }>(
      `SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key_pem')`
    );
    const rMap = new Map(reload.rows.map((r) => [r.key, r.value]));
    cachedVapid = {
      publicKey: rMap.get('vapid_public_key') || generated.publicKey,
      privateKeyPem: rMap.get('vapid_private_key_pem') || generated.privateKeyPem,
    };
    return cachedVapid;
  }

  public async getOrInitCronSecret(): Promise<string> {
    if (process.env.PUSH_CRON_SECRET?.trim()) {
      return process.env.PUSH_CRON_SECRET.trim();
    }
    const res = await query<{ value: string }>(
      `SELECT value FROM app_settings WHERE key = 'push_cron_secret' LIMIT 1`
    );
    if (res.rows[0]?.value) return res.rows[0].value;
    const generated = `ncs_cron_${crypto.randomBytes(18).toString('base64url')}`;
    await query(
      `INSERT INTO app_settings (key, value) VALUES ('push_cron_secret', $1) ON CONFLICT (key) DO NOTHING`,
      [generated]
    );
    const reload = await query<{ value: string }>(
      `SELECT value FROM app_settings WHERE key = 'push_cron_secret' LIMIT 1`
    );
    return reload.rows[0]?.value || generated;
  }

  public async getUserPreferences(userId: string): Promise<PushPreferences> {
    const res = await query<{
      notify_birthdays: boolean;
      notify_followups: boolean;
      notify_silent: boolean;
    }>(
      `SELECT notify_birthdays, notify_followups, notify_silent
       FROM push_subscriptions
       WHERE user_id = $1::uuid
       ORDER BY updated_at DESC
       LIMIT 1`,
      [userId]
    );
    const row = res.rows[0];
    return {
      notify_birthdays: row ? Boolean(row.notify_birthdays) : true,
      notify_followups: row ? Boolean(row.notify_followups) : true,
      notify_silent: row ? Boolean(row.notify_silent) : false,
    };
  }

  public async updateUserPreferences(
    userId: string,
    patch: Partial<PushPreferences>
  ): Promise<PushPreferences> {
    const fields: string[] = [];
    const values: unknown[] = [userId];
    if (patch.notify_birthdays !== undefined) {
      values.push(Boolean(patch.notify_birthdays));
      fields.push(`notify_birthdays = $${values.length}`);
    }
    if (patch.notify_followups !== undefined) {
      values.push(Boolean(patch.notify_followups));
      fields.push(`notify_followups = $${values.length}`);
    }
    if (patch.notify_silent !== undefined) {
      values.push(Boolean(patch.notify_silent));
      fields.push(`notify_silent = $${values.length}`);
    }
    if (fields.length > 0) {
      await query(
        `UPDATE push_subscriptions SET ${fields.join(', ')} WHERE user_id = $1::uuid`,
        values
      );
    }
    return this.getUserPreferences(userId);
  }

  public async countUserSubscriptions(userId: string): Promise<number> {
    const res = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM push_subscriptions WHERE user_id = $1::uuid`,
      [userId]
    );
    return Number(res.rows[0]?.cnt ?? 0);
  }

  public async upsertSubscription(
    userId: string,
    sub: PushSubscriptionInput,
    userAgent?: string
  ): Promise<void> {
    await query(
      `
      INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth_secret, user_agent)
      VALUES ($1::uuid, $2, $3, $4, $5)
      ON CONFLICT (endpoint) DO UPDATE
        SET user_id = EXCLUDED.user_id,
            p256dh = EXCLUDED.p256dh,
            auth_secret = EXCLUDED.auth_secret,
            user_agent = EXCLUDED.user_agent,
            updated_at = NOW()
      `,
      [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, (userAgent || '').slice(0, 300)]
    );
  }

  public async removeSubscription(userId: string, endpoint?: string): Promise<number> {
    if (endpoint) {
      const res = await query<{ id: string }>(
        `DELETE FROM push_subscriptions WHERE user_id = $1::uuid AND endpoint = $2 RETURNING id`,
        [userId, endpoint]
      );
      return res.rows.length;
    }
    const res = await query<{ id: string }>(
      `DELETE FROM push_subscriptions WHERE user_id = $1::uuid RETURNING id`,
      [userId]
    );
    return res.rows.length;
  }

  public async sendToSubscription(
    sub: StoredSubRow,
    payload: PushPayload,
    vapid: VapidKeyPair
  ): Promise<{ ok: boolean; status: number; expired?: boolean }> {
    const body = encryptWebPushPayload(JSON.stringify(payload), sub.p256dh, sub.auth_secret);
    const { authorization } = buildVapidAuthHeader(sub.endpoint, vapid);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const resp = await fetch(sub.endpoint, {
        method: 'POST',
        headers: {
          Authorization: authorization,
          TTL: '86400',
          Urgency: 'normal',
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          'Content-Length': String(body.length),
        },
        body: new Uint8Array(body),
        signal: controller.signal,
      });

      if (resp.status === 404 || resp.status === 410) {
        await query(`DELETE FROM push_subscriptions WHERE id = $1::uuid`, [sub.id]).catch(() => {});
        return { ok: false, status: resp.status, expired: true };
      }
      return { ok: resp.status >= 200 && resp.status < 300, status: resp.status };
    } catch {
      return { ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  public async sendToUser(
    userId: string,
    payload: PushPayload
  ): Promise<{ sent: number; failed: number; total: number }> {
    const subs = await query<StoredSubRow>(
      `SELECT id, user_id, endpoint, p256dh, auth_secret, notify_birthdays, notify_followups, notify_silent
       FROM push_subscriptions WHERE user_id = $1::uuid`,
      [userId]
    );
    if (subs.rows.length === 0) {
      return { sent: 0, failed: 0, total: 0 };
    }
    const vapid = await this.getOrInitVapidKeys();
    const results = await Promise.all(
      subs.rows.map((sub) =>
        this.sendToSubscription(
          sub,
          { ...payload, silent: payload.silent ?? Boolean(sub.notify_silent) },
          vapid
        )
      )
    );
    const sent = results.filter((r) => r.ok).length;
    return { sent, failed: results.length - sent, total: results.length };
  }

  /**
   * 每日定時推播：掃描所有已訂閱推播的用戶，推送今日／明日壽星與今日待跟進提醒
   */
  public async dispatchDailyReminders(): Promise<{
    users_checked: number;
    notifications_sent: number;
  }> {
    const usersRes = await query<{ user_id: string }>(
      `SELECT DISTINCT user_id FROM push_subscriptions`
    );
    const now = new Date();
    let notificationsSent = 0;

    for (const { user_id: userId } of usersRes.rows) {
      const prefs = await this.getUserPreferences(userId);
      if (!prefs.notify_birthdays && !prefs.notify_followups) continue;

      const [bdayRes, fuRes] = await Promise.all([
        prefs.notify_birthdays
          ? query<{ full_name: string | null; english_name: string | null; birthday: Date | string }>(
              `SELECT full_name, english_name, birthday FROM cards WHERE user_id = $1::uuid AND birthday IS NOT NULL`,
              [userId]
            )
          : Promise.resolve({ rows: [] }),
        prefs.notify_followups
          ? query<{ full_name: string | null; english_name: string | null; content: string }>(
              `
              SELECT c.full_name, c.english_name, n.content
              FROM card_notes n
              JOIN cards c ON c.id = n.card_id
              WHERE c.user_id = $1::uuid
                AND n.next_followup_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Taipei')::date
              LIMIT 5
              `,
              [userId]
            )
          : Promise.resolve({ rows: [] }),
      ]);

      const todayBdays: string[] = [];
      const soonBdays: string[] = [];
      for (const r of bdayRes.rows) {
        const iso = r.birthday instanceof Date ? r.birthday.toISOString().slice(0, 10) : String(r.birthday).slice(0, 10);
        const calc = computeBirthdayOffsetDays(iso, now);
        if (!calc) continue;
        const name = r.full_name || r.english_name || '聯絡人';
        if (calc.offsetDays === 0) todayBdays.push(name);
        else if (calc.offsetDays === 1) soonBdays.push(name);
      }

      const parts: string[] = [];
      if (todayBdays.length > 0) parts.push(`🎂 今日壽星：${todayBdays.slice(0, 3).join('、')}`);
      if (soonBdays.length > 0) parts.push(`🎁 明日壽星：${soonBdays.slice(0, 3).join('、')}`);
      if (fuRes.rows.length > 0) {
        const names = fuRes.rows.map((r) => r.full_name || r.english_name || '客戶').slice(0, 3);
        parts.push(`📌 今日跟進：${names.join('、')}`);
      }

      if (parts.length > 0) {
        const res = await this.sendToUser(userId, {
          title: 'NCS鑫雲人脈提醒',
          body: parts.join(' ｜ '),
          url: './',
          tag: `ncs-daily-${now.toISOString().slice(0, 10)}`,
        });
        notificationsSent += res.sent;
      }
    }

    return {
      users_checked: usersRes.rows.length,
      notifications_sent: notificationsSent,
    };
  }
}

export const webPushService = new WebPushService();
