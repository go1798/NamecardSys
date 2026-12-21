import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { computeSchemaHash } from '../db/migrate.js';
import { streamExcelBackup } from '../services/excel.service.js';
import { generateCsvByFormat, streamCsvExport } from '../services/syncExport.service.js';
import type { CardRecord } from '../types/index.js';

function makeCard(id: string, name: string, capital: number): CardRecord {
  return {
    id,
    company_id: '22222222-2222-4222-8222-222222222201',
    referrer_id: null,
    full_name: name,
    english_name: 'Test User',
    titles: ['總經理'],
    department: '管理部',
    company_name: '鑫動力測試股份有限公司',
    company_tax_id: '24536806',
    phones: [{ type: 'mobile', number: '0912-345-678', ext: null }],
    emails: ['test@example.com'],
    social_links: { line: 'line_id', linkedin: null, wechat: null },
    website: 'https://example.com',
    address: '臺北市信義區松仁路100號',
    front_image_url: null,
    back_image_url: null,
    crop_corners: null,
    met_at: '商會活動',
    industry_category: '科技',
    candidate_companies: [],
    raw_ocr_text: null,
    ai_confidence: 0.95,
    is_starred: true,
    needs_review: false,
    birthday: '1988-05-20',
    birthday_year_known: true,
    personal_preferences: '烏龍茶',
    synced_to_phone_at: null,
    created_at: '2026-06-04T08:00:00.000Z',
    updated_at: '2026-06-04T08:00:00.000Z',
    company: {
      id: '22222222-2222-4222-8222-222222222201',
      tax_id: '24536806',
      official_name: '鑫動力測試股份有限公司',
      entity_type: 'company',
      registration_status: '核准設立',
      representative: name,
      authorized_capital: capital,
      paid_in_capital: capital,
      established_date: '2018-01-01',
      registered_address: '臺北市信義區松仁路100號',
      business_items: ['I301010 資訊軟體服務業'],
      match_status: 'exact',
      raw_gov_data: null,
      last_synced_at: '2026-06-04T08:00:00.000Z',
      created_at: '2026-06-04T08:00:00.000Z',
      updated_at: '2026-06-04T08:00:00.000Z',
    },
    referrer: null,
    tags: [{ id: '11111111-1111-4111-8111-111111111101', name: 'VIP', color: '#2563EB' }],
    notes: [
      {
        id: '44444444-4444-4444-8444-444444444401',
        card_id: id,
        note_type: 'meeting',
        content: '季度合作會議',
        event_date: '2026-06-04',
        next_followup_date: null,
        created_at: '2026-06-04T09:00:00.000Z',
        updated_at: '2026-06-04T09:00:00.000Z',
      },
    ],
    gifts: [
      {
        id: '55555555-5555-4555-8555-555555555501',
        card_id: id,
        direction: 'sent',
        occasion: '中秋',
        gift_name: '高山茶禮盒',
        quantity: 1,
        estimated_value: 2400,
        gift_date: '2026-09-15',
        photo_url: null,
        notes: null,
        created_at: '2026-09-15T09:00:00.000Z',
        updated_at: '2026-09-15T09:00:00.000Z',
      },
    ],
    identities: [],
  };
}

describe('Phase 2 Streaming Exports & Migration Fingerprinting', () => {
  it('computeSchemaHash produces deterministic SHA-256 digests and detects any SQL change', () => {
    const h1 = computeSchemaHash('CREATE TABLE a (id int);');
    const h2 = computeSchemaHash('CREATE TABLE a (id int);');
    const h3 = computeSchemaHash('CREATE TABLE a (id bigint);');
    assert.equal(h1.length, 64);
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
  });

  it('streamCsvExport matches generateCsvByFormat byte-for-byte across multiple batches', async () => {
    const cards = [
      makeCard('33333333-3333-4333-8333-333333333301', '林劍鑫', 50_000_000),
      makeCard('33333333-3333-4333-8333-333333333302', '陳柏宇', 30_000_000),
    ];

    async function* makeBatches() {
      yield [cards[0]];
      yield [cards[1]];
    }

    for (const format of ['google', 'outlook', 'crm'] as const) {
      const stream = new PassThrough();
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      const { totalCards } = await streamCsvExport(format, makeBatches(), stream);
      stream.end();

      const streamedCsv = Buffer.concat(chunks).toString('utf-8');
      const expectedCsv = generateCsvByFormat(format, cards);
      assert.equal(totalCards, 2);
      assert.equal(streamedCsv, expectedCsv);
    }
  });

  it('streamExcelBackup produces a valid 3-sheet .xlsx workbook via WorkbookWriter', async () => {
    const cards = [
      makeCard('33333333-3333-4333-8333-333333333301', '林劍鑫', 85_000_000),
      makeCard('33333333-3333-4333-8333-333333333302', '陳柏宇', 12_000_000),
    ];

    async function* makeBatches() {
      yield [cards[0]];
      yield [cards[1]];
    }

    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on('data', (c: Buffer) => chunks.push(c));

    const done = new Promise<void>((resolve, reject) => {
      stream.once('finish', resolve);
      stream.once('error', reject);
    });

    const { totalCards } = await streamExcelBackup(makeBatches(), stream);
    await done;

    assert.equal(totalCards, 2);
    const buf = Buffer.concat(chunks);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    assert.equal(wb.worksheets.length, 3);
    assert.equal(wb.worksheets[0].name, '名片與商工總表');
    assert.equal(wb.worksheets[0].rowCount, 3); // header + 2 rows
    assert.equal(wb.worksheets[1].name, '互動跟進紀錄');
    assert.equal(wb.worksheets[1].rowCount, 3);
    assert.equal(wb.worksheets[2].name, '收送禮往來紀錄');
    assert.equal(wb.worksheets[2].rowCount, 3);
  });
});
