import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateReadOnlyApiKey, hashApiKey } from '../services/apiKey.service.js';
import {
  computeBirthdayOffsetDays,
  formatCapitalWan,
  formatPhoneCompact,
  stripEmpty,
} from '../services/assistant.service.js';
import { extractAssistantApiKey, requireAssistantReadOnly } from '../middleware/assistantAuth.js';
import type { Request, Response } from 'express';

describe('Assistant Read-Only API Keys & Compact Formatters', () => {
  it('generateReadOnlyApiKey 產生 ncs_ro_ 前綴金鑰並以 SHA-256 雜湊保存', () => {
    const { rawKey, keyPrefix, keyHash } = generateReadOnlyApiKey();
    assert.ok(rawKey.startsWith('ncs_ro_'));
    assert.ok(rawKey.length >= 35);
    assert.equal(keyPrefix, `${rawKey.slice(0, 14)}...`);
    assert.equal(keyHash, hashApiKey(rawKey));
    assert.equal(keyHash.length, 64);
  });

  it('requireAssistantReadOnly 嚴格拒絕非 GET/HEAD 請求並要求金鑰', async () => {
    const makeRes = () => {
      let statusCode = 200;
      let body: unknown = null;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          body = payload;
          return this;
        },
      } as unknown as Response;
      return { res, getStatus: () => statusCode, getBody: () => body };
    };

    // 1. 禁止 POST 寫入
    const postRes = makeRes();
    let nextCalled = false;
    await requireAssistantReadOnly(
      { method: 'POST', headers: { authorization: 'Bearer ncs_ro_fake' } } as unknown as Request,
      postRes.res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(postRes.getStatus(), 403);

    // 2. 缺金鑰回 401
    const noKeyRes = makeRes();
    await requireAssistantReadOnly(
      { method: 'GET', headers: {} } as unknown as Request,
      noKeyRes.res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(noKeyRes.getStatus(), 401);

    // 3. 支援 X-API-Key 與 Bearer 擷取
    assert.equal(
      extractAssistantApiKey({ headers: { 'x-api-key': 'ncs_ro_abc' } } as unknown as Request),
      'ncs_ro_abc'
    );
    assert.equal(
      extractAssistantApiKey({ headers: { authorization: 'Bearer ncs_ro_xyz' } } as unknown as Request),
      'ncs_ro_xyz'
    );
  });

  it('stripEmpty、formatPhoneCompact、formatCapitalWan 與 computeBirthdayOffsetDays 精準省 Token', () => {
    const cleaned = stripEmpty({
      name: '陳冠豪',
      en: null,
      nick: '',
      tags: [],
      social: {},
      company: '芯測科技股份有限公司',
    });
    assert.deepEqual(cleaned, { name: '陳冠豪', company: '芯測科技股份有限公司' });

    assert.deepEqual(
      formatPhoneCompact([
        { type: 'mobile', number: '0912-345-678', ext: null },
        { type: 'office', number: '03-5601667', ext: '101' },
      ]),
      ['手機:0912-345-678', '03-5601667#101']
    );

    assert.equal(formatCapitalWan(250_000_000), '2.5億元');
    assert.equal(formatCapitalWan(50_000_000), '5,000萬元');
    assert.equal(formatCapitalWan(null), undefined);

    // 2026-12-23 台北時間，12-25 為 +2 天，12-20 為 -3 天
    const refDate = new Date('2026-12-23T04:00:00Z'); // 台北 12:00
    assert.deepEqual(computeBirthdayOffsetDays('1985-12-25', refDate), {
      offsetDays: 2,
      monthDay: '12-25',
    });
    assert.deepEqual(computeBirthdayOffsetDays('1985-12-20', refDate), {
      offsetDays: -3,
      monthDay: '12-20',
    });
  });
});
