import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVapidAuthHeader,
  encryptWebPushPayload,
  generateVapidKeyPair,
} from '../services/webPush.service.js';
import { normalizeExtractedCard } from '../services/geminiVision.service.js';

describe('Web Push (VAPID ES256 + RFC 8291 aes128gcm) & Additional Companies', () => {
  it('generateVapidKeyPair 與 buildVapidAuthHeader 產生合法 P-256 金鑰與可驗證 JWT', () => {
    const vapid = generateVapidKeyPair();
    const pubBytes = Buffer.from(vapid.publicKey, 'base64url');
    assert.equal(pubBytes.length, 65);
    assert.equal(pubBytes[0], 0x04);

    const { authorization } = buildVapidAuthHeader(
      'https://fcm.googleapis.com/fcm/send/sample-token',
      vapid
    );
    assert.ok(authorization.startsWith('vapid t='));
    assert.ok(authorization.includes(`, k=${vapid.publicKey}`));

    // 驗證 ES256 簽章
    const jwt = authorization.slice('vapid t='.length).split(',')[0];
    const [hdr, pay, sigB64] = jwt.split('.');
    const parsedPay = JSON.parse(Buffer.from(pay, 'base64url').toString('utf8')) as {
      aud: string;
    };
    assert.equal(parsedPay.aud, 'https://fcm.googleapis.com');

    const pubObj = crypto.createPublicKey(vapid.privateKeyPem);
    const verified = crypto.verify(
      'sha256',
      Buffer.from(`${hdr}.${pay}`),
      { key: pubObj, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sigB64, 'base64url')
    );
    assert.equal(verified, true);
  });

  it('encryptWebPushPayload 依 RFC 8291 加密且可由瀏覽器端 ECDH 金鑰完整解密', () => {
    const uaEcdh = crypto.createECDH('prime256v1');
    uaEcdh.generateKeys();
    const uaPub = uaEcdh.getPublicKey();
    const authSecret = crypto.randomBytes(16);

    const original = JSON.stringify({ title: 'NCS鑫雲人脈提醒', body: '🎂 今日壽星：王小明' });
    const encrypted = encryptWebPushPayload(
      original,
      uaPub.toString('base64url'),
      authSecret.toString('base64url')
    );

    // 解開 RFC 8188 標頭：salt(16) + rs(4) + idlen(1=65) + asPublic(65)
    const salt = encrypted.subarray(0, 16);
    const rs = encrypted.readUInt32BE(16);
    const idLen = encrypted[20];
    assert.equal(rs, 4096);
    assert.equal(idLen, 65);

    const asPub = encrypted.subarray(21, 21 + idLen);
    const cipherAndTag = encrypted.subarray(21 + idLen);
    const ciphertext = cipherAndTag.subarray(0, cipherAndTag.length - 16);
    const authTag = cipherAndTag.subarray(cipherAndTag.length - 16);

    const sharedSecret = uaEcdh.computeSecret(asPub);
    const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPub, asPub]);
    const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
    const cek = Buffer.from(
      crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
    );
    const nonce = Buffer.from(
      crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
    );

    const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
    decipher.setAuthTag(authTag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    assert.equal(plain[plain.length - 1], 0x02);
    assert.equal(plain.subarray(0, plain.length - 1).toString('utf8'), original);
  });

  it('normalizeExtractedCard 正確拆出 additional_companies 並排除與主公司重複項目', () => {
    const card = normalizeExtractedCard({
      full_name: '林泰宇',
      company_name: '鴻宇通運股份有限公司',
      company_tax_id: '12980872',
      titles: ['CEO'],
      ai_confidence: 0.92,
      additional_companies: [
        {
          company_name: '鴻宇通運股份有限公司',
          company_tax_id: '12980872',
          titles: ['CEO'],
          department: null,
          address: null,
          phone: null,
          website: null,
        },
        {
          company_name: '鴻宇健康事業股份有限公司',
          company_tax_id: '89643759',
          titles: ['董事長'],
          department: null,
          address: '新北市中和區',
          phone: '02-6608-1195',
          website: null,
        },
      ],
    });

    assert.equal(card.additional_companies?.length, 1);
    assert.equal(card.additional_companies?.[0].company_name, '鴻宇健康事業股份有限公司');
    assert.equal(card.additional_companies?.[0].company_tax_id, '89643759');
    assert.equal(card.additional_companies?.[0].phones[0]?.number, '02-6608-1195');
  });
});
