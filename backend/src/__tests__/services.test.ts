import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { normalizeExtractedCard, sanitizeTaxId } from '../services/geminiVision.service.js';
import { verifyAssertionSignature } from '../services/webauthn.service.js';
import {
  classifyNonApplicableEntity,
  cleanCompanyNameForSearch,
  rocDateToIso,
  scoreFuzzyCandidate,
} from '../services/moeaGcis.service.js';
import { cardToVCard, escapeVCardValue } from '../services/vcard.service.js';
import { generateExcelBackup } from '../services/excel.service.js';
import { parseVcfToCards } from '../services/vcfImport.service.js';
import { hashPassword, verifyPasswordHash } from '../services/user.service.js';
import { issueUserToken, isTokenVersionValid, parseUserToken } from '../middleware/auth.js';
import { generateCsvByFormat } from '../services/syncExport.service.js';
import {
  extractJsonObjectFromText,
  normalizeGiftAnalysis,
} from '../services/giftVision.service.js';
import {
  assertSafeWebhookUrl,
  checkLoginLockout,
  clearLoginFailure,
  consumeDownloadTicket,
  issueDownloadTicket,
  recordLoginFailure,
} from '../middleware/security.js';
import type { CandidateCompany, CardRecord } from '../types/index.js';

describe('Gemini Vision Normalization & Anti-Hallucination', () => {
  it('sanitizes 8-digit Taiwan tax IDs and rejects invalid lengths', () => {
    assert.equal(sanitizeTaxId('統編：2453-6806'), '24536806');
    assert.equal(sanitizeTaxId('1234567'), null);
    assert.equal(sanitizeTaxId(''), null);
  });

  it('marks needs_review=true when ai_confidence < 0.75 and strips null-like strings', () => {
    const lowConf = normalizeExtractedCard({
      full_name: '林志明',
      english_name: 'N/A',
      titles: ['技術長', 'null', '技術長'],
      company_tax_id: '2453 6806',
      phones: [{ type: 'mobile', number: '0912-345-678', ext: null }],
      emails: ['jason@cloudwisdom.tw', 'invalid-email'],
      ai_confidence: 0.68,
    });

    assert.equal(lowConf.full_name, '林志明');
    assert.equal(lowConf.english_name, null);
    assert.deepEqual(lowConf.titles, ['技術長']);
    assert.equal(lowConf.company_tax_id, '24536806');
    assert.deepEqual(lowConf.emails, ['jason@cloudwisdom.tw']);
    assert.equal(lowConf.needs_review, true);
    assert.equal(lowConf.front_rotation_degrees, 0);

    const rotated = normalizeExtractedCard({
      front_rotation_degrees: 90,
      back_rotation_degrees: 270,
      ai_confidence: 0.9,
    });
    assert.equal(rotated.front_rotation_degrees, 90);
    assert.equal(rotated.back_rotation_degrees, 270);
  });
});

describe('WebAuthn Face ID / Touch ID Cryptographic Verification', () => {
  it('verifies a genuine ECDSA P-256 WebAuthn assertion with UV flag set', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
    });
    const spkiBase64 = (publicKey.export({ format: 'der', type: 'spki' }) as Buffer).toString('base64');
    const rpId = 'go1798.github.io';
    const challenge = crypto.randomBytes(32).toString('base64url');

    const clientDataBuf = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge,
        origin: 'https://go1798.github.io',
      })
    );

    const rpHash = crypto.createHash('sha256').update(rpId).digest();
    const flags = Buffer.from([0x05]); // UP (0x01) + UV (0x04)
    const signCount = Buffer.alloc(4);
    signCount.writeUInt32BE(1, 0);
    const authData = Buffer.concat([rpHash, flags, signCount]);

    const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
    const sig = crypto.sign('sha256', Buffer.concat([authData, clientDataHash]), privateKey);

    const result = verifyAssertionSignature({
      publicKeySpkiBase64: spkiBase64,
      authenticatorDataBase64Url: authData.toString('base64url'),
      clientDataJsonBase64Url: clientDataBuf.toString('base64url'),
      signatureBase64Url: sig.toString('base64url'),
      expectedChallenge: challenge,
      expectedRpId: rpId,
    });

    assert.equal(result.ok, true);
    assert.equal(result.signCount, 1);
  });
});

describe('MOEA GCIS Dual-Track Utilities', () => {
  it('converts ROC dates to ISO YYYY-MM-DD', () => {
    assert.equal(rocDateToIso('1050518'), '2016-05-18');
    assert.equal(rocDateToIso('0980315'), '2009-03-15');
    assert.equal(rocDateToIso('111/03/10'), '2022-03-10');
    assert.equal(rocDateToIso('2020-01-02'), '2020-01-02');
    assert.equal(rocDateToIso('invalid'), null);
  });

  it('detects associations, foundations, and foreign entities as not_applicable', () => {
    assert.equal(classifyNonApplicableEntity('中華民國軟體協會'), 'organization');
    assert.equal(classifyNonApplicableEntity('財團法人資訊工業策進會基金會'), 'organization');
    assert.equal(classifyNonApplicableEntity('Acme Cloud Inc.'), 'foreign');
    assert.equal(classifyNonApplicableEntity('雲端智匯科技股份有限公司'), null);
  });

  it('cleans company suffixes and applies +60/+30/+20 weighted fuzzy scoring', () => {
    assert.equal(cleanCompanyNameForSearch('雲端智匯科技股份有限公司'), '雲端智匯科技');
    assert.equal(cleanCompanyNameForSearch('嶼光設計工作室'), '嶼光設計');

    const candidate: CandidateCompany = {
      tax_id: '24536806',
      official_name: '雲端智匯科技股份有限公司',
      entity_type: 'company',
      registration_status: '核准設立',
      representative: '林志明',
      authorized_capital: 150000000,
      paid_in_capital: 85000000,
      established_date: '2016-05-18',
      registered_address: '臺北市信義區松仁路100號18樓',
      business_items: [],
      match_score: 0,
      match_reasons: [],
    };

    const scored = scoreFuzzyCandidate(candidate, {
      companyName: '雲端智匯科技股份有限公司',
      address: '台北市信義區松仁路100號',
      fullName: '林志明',
    });

    assert.equal(scored.match_score, 110);
    assert.equal(scored.match_reasons.length, 3);
  });
});

describe('vCard 3.0 & ExcelJS Export', () => {
  const sampleCard: CardRecord = {
    id: '33333333-3333-4333-8333-333333333301',
    company_id: '22222222-2222-4222-8222-222222222201',
    referrer_id: null,
    full_name: '林志明',
    english_name: 'Jason Lin',
    titles: ['共同創辦人', 'CTO'],
    department: '研發中心',
    company_name: '雲端智匯科技股份有限公司',
    company_tax_id: '24536806',
    phones: [
      { type: 'mobile', number: '0912-345-678', ext: null },
      { type: 'office', number: '02-2720-8899', ext: '201' },
    ],
    emails: ['jason.lin@cloudwisdom.tw'],
    social_links: { line: 'jasonlin_tw', linkedin: null, wechat: null },
    website: 'https://www.cloudwisdom.tw',
    address: '臺北市信義區松仁路100號, 18樓; A室',
    front_image_url: null,
    back_image_url: null,
    crop_corners: null,
    met_at: '2026 COMPUTEX',
    industry_category: '軟體科技',
    candidate_companies: [],
    raw_ocr_text: null,
    ai_confidence: 0.96,
    is_starred: true,
    needs_review: false,
    birthday: '1986-08-15',
    birthday_year_known: true,
    personal_preferences: '偏好烏龍茶，不喝酒',
    synced_to_phone_at: null,
    created_at: '2026-06-04T08:00:00.000Z',
    updated_at: '2026-06-04T08:00:00.000Z',
    company: {
      id: '22222222-2222-4222-8222-222222222201',
      tax_id: '24536806',
      official_name: '雲端智匯科技股份有限公司',
      entity_type: 'company',
      registration_status: '核准設立',
      representative: '林志明',
      authorized_capital: 150000000,
      paid_in_capital: 85000000,
      established_date: '2016-05-18',
      registered_address: '臺北市信義區松仁路100號18樓',
      business_items: ['I301010 資訊軟體服務業'],
      match_status: 'exact',
      raw_gov_data: null,
      last_synced_at: '2026-06-04T08:00:00.000Z',
      created_at: '2026-06-04T08:00:00.000Z',
      updated_at: '2026-06-04T08:00:00.000Z',
    },
    referrer: null,
    tags: [{ id: '11111111-1111-4111-8111-111111111102', name: '技術夥伴', color: '#2563EB' }],
    notes: [
      {
        id: '44444444-4444-4444-8444-444444444401',
        card_id: '33333333-3333-4333-8333-333333333301',
        note_type: 'meeting',
        content: '討論企業 AI 導入方案',
        event_date: '2026-06-04',
        next_followup_date: '2026-06-18',
        created_at: '2026-06-04T09:00:00.000Z',
        updated_at: '2026-06-04T09:00:00.000Z',
      },
    ],
    gifts: [
      {
        id: '55555555-5555-4555-8555-555555555501',
        card_id: '33333333-3333-4333-8333-333333333301',
        direction: 'sent',
        occasion: '中秋',
        gift_name: '微熱山丘鳳梨酥禮盒',
        quantity: 2,
        estimated_value: 1600,
        gift_date: '2026-09-20',
        photo_url: null,
        notes: '寄公司地址',
        created_at: '2026-09-20T08:00:00.000Z',
        updated_at: '2026-09-20T08:00:00.000Z',
      },
    ],
    identities: [],
  };

  it('escapes RFC 2426 characters and formats CRLF vCard 3.0 with MOEA NOTE', () => {
    assert.equal(escapeVCardValue('A,B;C\\D\nE'), 'A\\,B\\;C\\\\D\\nE');
    const vcf = cardToVCard(sampleCard);
    assert.ok(vcf.includes('\r\n'));
    assert.ok(vcf.includes('VERSION:3.0'));
    assert.ok(vcf.includes('TEL;TYPE=WORK,VOICE:02-2720-8899,201'));
    assert.ok(vcf.includes('統一編號：24536806'));
    assert.ok(vcf.includes('代表人：林志明'));
    assert.ok(vcf.includes('資本額：NT$ 8\\,500 萬元'));
    assert.ok(vcf.includes('#技術夥伴'));
  });

  it('generates multi-sheet Excel workbook with frozen headers and #,##0 capital formatting', async () => {
    const buffer = await generateExcelBackup([sampleCard]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);

    const summary = wb.getWorksheet('名片與商工總表');
    const notes = wb.getWorksheet('互動跟進紀錄');
    const gifts = wb.getWorksheet('收送禮往來紀錄');
    assert.ok(summary, 'Summary worksheet should exist');
    assert.ok(notes, 'Notes worksheet should exist');
    assert.ok(gifts, 'Gifts worksheet should exist');

    assert.equal(summary.views[0]?.state, 'frozen');
    // Column 22 = 資本總額 (NT$), Column 23 = 實收資本額 (NT$)
    assert.equal(summary.getRow(1).getCell(22).value, '資本總額 (NT$)');
    assert.equal(summary.getRow(1).getCell(23).value, '實收資本額 (NT$)');
    assert.equal(summary.getRow(2).getCell(22).numFmt, '#,##0');
    assert.equal(summary.getRow(2).getCell(23).numFmt, '#,##0');
    assert.equal(summary.getRow(2).getCell(22).value, 150000000);
    assert.equal(summary.getRow(2).getCell(23).value, 85000000);
    assert.equal(summary.rowCount, 2);
    assert.equal(notes.rowCount, 2);
    assert.equal(gifts.rowCount, 2);
    assert.equal(gifts.getRow(2).getCell(8).value, 1600);
    assert.equal(gifts.getRow(2).getCell(8).numFmt, '#,##0');
  });

  it('parses batch .vcf files with BDAY, phones, emails, and Chinese org fields', () => {
    const sampleVcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:陳雅玫',
      'ORG:頂粵吉品股份有限公司;餐飲部',
      'TITLE:餐飲副總經理',
      'TEL;TYPE=CELL:0911-222-333',
      'EMAIL:amy@example.com',
      'BDAY:--0815',
      'NOTE:統一編號：24536806\\nLINE：amy_tw',
      'END:VCARD',
    ].join('\r\n');

    const parsed = parseVcfToCards(sampleVcf);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].full_name, '陳雅玫');
    assert.equal(parsed[0].company_name, '頂粵吉品股份有限公司');
    assert.equal(parsed[0].company_tax_id, '24536806');
    assert.equal(parsed[0].birthday, '2000-08-15');
    assert.equal(parsed[0].birthday_year_known, false);
    assert.equal(parsed[0].social_links.line, 'amy_tw');
  });

  it('generates Google, Outlook, and CRM UTF-8 BOM CSV exports with proper escaping', () => {
    const googleCsv = generateCsvByFormat('google', [sampleCard]);
    assert.ok(googleCsv.startsWith('\uFEFFName,Given Name,'));
    assert.ok(googleCsv.includes('林志明 Jason Lin'));
    assert.ok(googleCsv.includes('* myContacts ::: 技術夥伴'));
    assert.ok(googleCsv.includes('"臺北市信義區松仁路100號, 18樓; A室"'));

    const outlookCsv = generateCsvByFormat('outlook', [sampleCard]);
    assert.ok(outlookCsv.startsWith('\uFEFFFirst Name,Last Name,Company,'));
    assert.ok(outlookCsv.includes('志明,林,雲端智匯科技股份有限公司'));

    const crmCsv = generateCsvByFormat('crm', [sampleCard]);
    assert.ok(crmCsv.startsWith('\uFEFFFull Name,English Name,Company,Tax ID,'));
    assert.ok(crmCsv.includes('24536806'));
    assert.ok(crmCsv.includes('85000000'));
  });
});

describe('Multi-User Auth (scrypt & HMAC-SHA256 tokens)', () => {
  it('hashes and verifies passwords with scrypt timing-safe comparison', () => {
    const hash = hashPassword('MySecurePass123!');
    assert.ok(hash.startsWith('scrypt:'));
    assert.equal(verifyPasswordHash('MySecurePass123!', hash), true);
    assert.equal(verifyPasswordHash('WrongPass', hash), false);
  });

  it('issues and validates v3 user tokens and rejects tampered tokens', () => {
    const token = issueUserToken('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin');
    const parsed = parseUserToken(token);
    assert.ok(parsed);
    assert.equal(parsed?.userId, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    assert.equal(parsed?.role, 'admin');

    const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
    assert.equal(parseUserToken(tampered), null);
  });
});

describe('Gift Vision Price Lookup Normalization', () => {
  it('extracts JSON wrapped in markdown fences and normalizes Taiwan gift estimate', () => {
    const raw = extractJsonObjectFromText(
      '```json\n{"gift_name":"微熱山丘 鳳梨酥 10入裝","brand":"微熱山丘","estimated_value":"NT$ 500","price_range":"NT$ 480 ~ 520","price_source":"台灣官網參考價","suggested_occasion":"中秋","google_shopping_query":"微熱山丘 鳳梨酥 10入"}\n```'
    );
    assert.ok(raw);
    const normalized = normalizeGiftAnalysis(raw!, true, [
      { title: '微熱山丘官網', url: 'https://www.sunnyhills.com.tw' },
    ]);
    assert.equal(normalized.gift_name, '微熱山丘 鳳梨酥 10入裝');
    assert.equal(normalized.estimated_value, 500);
    assert.equal(normalized.used_web_search, true);
    assert.equal(normalized.suggested_occasion, '中秋');
    assert.equal(normalized.sources.length, 1);
  });
});

describe('Enterprise Security Controls (One-Time Download Ticket & Login Lockout)', () => {
  it('issues one-time download tickets that are consumed and rejected on replay', () => {
    const ticket = issueDownloadTicket('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'member');
    const first = consumeDownloadTicket(ticket);
    assert.ok(first);
    assert.equal(first?.userId, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    // Second use (replay attack) must fail
    assert.equal(consumeDownloadTicket(ticket), null);
  });

  it('locks login after 5 consecutive failures and clears on success', () => {
    const email = 'lock-test@example.com';
    clearLoginFailure(email);
    for (let i = 0; i < 4; i++) {
      const r = recordLoginFailure(email);
      assert.equal(r.locked, false);
    }
    const fifth = recordLoginFailure(email);
    assert.equal(fifth.locked, true);
    assert.equal(checkLoginLockout(email).locked, true);
    clearLoginFailure(email);
    assert.equal(checkLoginLockout(email).locked, false);
  });

  it('invalidates older token versions after password change or logout-all', () => {
    const oldToken = issueUserToken('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'member', 1);
    const parsedOld = parseUserToken(oldToken);
    assert.ok(parsedOld);
    assert.equal(isTokenVersionValid(parsedOld!, 1), true);
    assert.equal(isTokenVersionValid(parsedOld!, 2), false);

    const freshToken = issueUserToken('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'member', 2);
    const parsedFresh = parseUserToken(freshToken);
    assert.ok(parsedFresh);
    assert.equal(isTokenVersionValid(parsedFresh!, 2), true);
  });

  it('blocks SSRF webhook URLs targeting localhost, private IPs, metadata, or plain HTTP', async () => {
    await assert.rejects(() => assertSafeWebhookUrl('http://hooks.example.com/test', { skipDnsLookup: true }));
    await assert.rejects(() => assertSafeWebhookUrl('https://localhost:3001/hook', { skipDnsLookup: true }));
    await assert.rejects(() => assertSafeWebhookUrl('https://127.0.0.1/hook', { skipDnsLookup: true }));
    await assert.rejects(() => assertSafeWebhookUrl('https://169.254.169.254/latest/meta-data/', { skipDnsLookup: true }));
    await assert.rejects(() => assertSafeWebhookUrl('https://192.168.1.10/hook', { skipDnsLookup: true }));
    await assert.rejects(() => assertSafeWebhookUrl('https://10.0.0.5/hook', { skipDnsLookup: true }));
    const ok = await assertSafeWebhookUrl('https://hook.us1.make.com/abc123', { skipDnsLookup: true });
    assert.equal(ok, 'https://hook.us1.make.com/abc123');
  });
});
