import crypto from 'node:crypto';
import type { Writable } from 'node:stream';
import { z } from 'zod';
import { withTransaction } from '../db/pool.js';
import type { CardRecord, MyProfile, TagRecord } from '../types/index.js';
import { cardService, chunkArray } from './card.service.js';
import { generateProfileSlug, profileService } from './profile.service.js';
import {
  createCardSchema,
  createGiftSchema,
  createNoteSchema,
  createProfileSchema,
  createTagSchema,
  type CreateCardInput,
  type CreateGiftInput,
  type CreateNoteInput,
  type CreateProfileInput,
  type CreateTagInput,
} from '../schemas/validation.js';

export type CsvExportFormat = 'google' | 'outlook' | 'crm';

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvLines(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function splitName(fullName: string | null, englishName: string | null): { first: string; last: string } {
  const name = (fullName || englishName || '').trim();
  if (!name) return { first: '', last: '' };
  // 英文名含空白
  if (/^[A-Za-z.\s-]+$/.test(name) && name.includes(' ')) {
    const parts = name.split(/\s+/);
    const last = parts.pop() || '';
    return { first: parts.join(' '), last };
  }
  // 中文姓名（2~4 字）
  if (/^[\u4e00-\u9fff]{2,4}$/.test(name)) {
    return { last: name.slice(0, 1), first: name.slice(1) };
  }
  return { first: name, last: '' };
}

function buildContactNote(card: CardRecord): string {
  const parts: string[] = [];
  if (card.company_tax_id) parts.push(`統編: ${card.company_tax_id}`);
  if (card.company?.representative) parts.push(`代表人: ${card.company.representative}`);
  if (card.company?.paid_in_capital) {
    parts.push(`資本額: ${Math.round(card.company.paid_in_capital / 10000).toLocaleString()} 萬`);
  }
  if (card.met_at) parts.push(`認識場合: ${card.met_at}`);
  if (card.personal_preferences) parts.push(`偏好備註: ${card.personal_preferences}`);
  if (card.social_links?.line) parts.push(`LINE: ${card.social_links.line}`);
  if (card.social_links?.linkedin) parts.push(`LinkedIn: ${card.social_links.linkedin}`);
  if (card.tags && card.tags.length > 0) {
    parts.push(`標籤: ${card.tags.map((t) => t.name).join(' / ')}`);
  }
  return parts.join(' | ');
}

function formatPhone(p?: { number: string; ext?: string | null }): string {
  if (!p) return '';
  return p.ext ? `${p.number} #${p.ext}` : p.number;
}

/**
 * Google 通訊錄標準 CSV 格式（可直接於 contacts.google.com 匯入）
 */
export function generateGoogleContactsCsv(cards: CardRecord[]): string {
  const headers = [
    'Name',
    'Given Name',
    'Additional Name',
    'Family Name',
    'Organization 1 - Name',
    'Organization 1 - Title',
    'Organization 1 - Department',
    'E-mail 1 - Type',
    'E-mail 1 - Value',
    'Phone 1 - Type',
    'Phone 1 - Value',
    'Phone 2 - Type',
    'Phone 2 - Value',
    'Address 1 - Formatted',
    'Website 1 - Value',
    'Birthday',
    'Group Membership',
    'Notes',
  ];

  const rows = cards.map((card) => {
    const { first, last } = splitName(card.full_name, card.english_name);
    const displayName = [card.full_name, card.english_name].filter(Boolean).join(' ') || card.company_name || '未命名聯絡人';
    const mobile = card.phones.find((p) => p.type === 'mobile');
    const office = card.phones.find((p) => p.type === 'office') || card.phones.find((p) => p !== mobile);
    const groups = ['* myContacts', ...(card.tags || []).map((t) => t.name)].join(' ::: ');

    return [
      displayName,
      first,
      '',
      last,
      card.company?.official_name || card.company_name || '',
      card.titles.join(', '),
      card.department || '',
      card.emails[0] ? 'Work' : '',
      card.emails[0] || '',
      mobile ? 'Mobile' : office ? 'Work' : '',
      formatPhone(mobile || office),
      mobile && office ? 'Work' : '',
      mobile && office ? formatPhone(office) : '',
      card.address || card.company?.registered_address || '',
      card.website || '',
      card.birthday || '',
      groups,
      buildContactNote(card),
    ];
  });

  return toCsvLines(headers, rows);
}

/**
 * Outlook / Microsoft 365 標準聯絡人 CSV 格式
 */
export function generateOutlookCsv(cards: CardRecord[]): string {
  const headers = [
    'First Name',
    'Last Name',
    'Company',
    'Department',
    'Job Title',
    'Mobile Phone',
    'Business Phone',
    'Business Fax',
    'E-mail Address',
    'E-mail 2 Address',
    'Business Street',
    'Web Page',
    'Birthday',
    'Categories',
    'Notes',
  ];

  const rows = cards.map((card) => {
    const { first, last } = splitName(card.full_name, card.english_name);
    const mobile = card.phones.find((p) => p.type === 'mobile');
    const office = card.phones.find((p) => p.type === 'office');
    const fax = card.phones.find((p) => p.type === 'fax');

    return [
      first || card.full_name || card.english_name || '',
      last,
      card.company?.official_name || card.company_name || '',
      card.department || '',
      card.titles.join(', '),
      formatPhone(mobile),
      formatPhone(office),
      formatPhone(fax),
      card.emails[0] || '',
      card.emails[1] || '',
      card.address || card.company?.registered_address || '',
      card.website || '',
      card.birthday || '',
      (card.tags || []).map((t) => t.name).join(';'),
      buildContactNote(card),
    ];
  });

  return toCsvLines(headers, rows);
}

/**
 * Salesforce / HubSpot 標準 CRM Leads CSV 格式
 */
export function generateCrmLeadsCsv(cards: CardRecord[]): string {
  const headers = [
    'Full Name',
    'English Name',
    'Company',
    'Tax ID',
    'Title',
    'Department',
    'Email',
    'Mobile Phone',
    'Office Phone',
    'Website',
    'Address',
    'Industry',
    'Lead Source',
    'Tags',
    'Registered Capital (TWD)',
    'Representative',
    'Description',
  ];

  const rows = cards.map((card) => {
    const mobile = card.phones.find((p) => p.type === 'mobile');
    const office = card.phones.find((p) => p.type === 'office');
    return [
      card.full_name || '',
      card.english_name || '',
      card.company?.official_name || card.company_name || '',
      card.company_tax_id || card.company?.tax_id || '',
      card.titles.join(', '),
      card.department || '',
      card.emails[0] || '',
      formatPhone(mobile),
      formatPhone(office),
      card.website || '',
      card.address || card.company?.registered_address || '',
      card.industry_category || '',
      card.met_at || 'Business Card Scan',
      (card.tags || []).map((t) => t.name).join('; '),
      card.company?.paid_in_capital ?? card.company?.authorized_capital ?? '',
      card.company?.representative || '',
      buildContactNote(card),
    ];
  });

  return toCsvLines(headers, rows);
}

export function getCsvHeaders(format: CsvExportFormat): string[] {
  switch (format) {
    case 'google':
      return [
        'Name',
        'Given Name',
        'Additional Name',
        'Family Name',
        'Organization 1 - Name',
        'Organization 1 - Title',
        'Organization 1 - Department',
        'E-mail 1 - Type',
        'E-mail 1 - Value',
        'Phone 1 - Type',
        'Phone 1 - Value',
        'Phone 2 - Type',
        'Phone 2 - Value',
        'Address 1 - Formatted',
        'Website 1 - Value',
        'Birthday',
        'Group Membership',
        'Notes',
      ];
    case 'outlook':
      return [
        'First Name',
        'Last Name',
        'Company',
        'Department',
        'Job Title',
        'Mobile Phone',
        'Business Phone',
        'Business Fax',
        'E-mail Address',
        'E-mail 2 Address',
        'Business Street',
        'Web Page',
        'Birthday',
        'Categories',
        'Notes',
      ];
    case 'crm':
      return [
        'Full Name',
        'English Name',
        'Company',
        'Tax ID',
        'Title',
        'Department',
        'Email',
        'Mobile Phone',
        'Office Phone',
        'Website',
        'Address',
        'Industry',
        'Lead Source',
        'Tags',
        'Registered Capital (TWD)',
        'Representative',
        'Description',
      ];
  }
}

export function cardToCsvRow(format: CsvExportFormat, card: CardRecord): unknown[] {
  if (format === 'google') {
    const { first, last } = splitName(card.full_name, card.english_name);
    const displayName =
      [card.full_name, card.english_name].filter(Boolean).join(' ') ||
      card.company_name ||
      '未命名聯絡人';
    const mobile = card.phones.find((p) => p.type === 'mobile');
    const office =
      card.phones.find((p) => p.type === 'office') || card.phones.find((p) => p !== mobile);
    const groups = ['* myContacts', ...(card.tags || []).map((t) => t.name)].join(' ::: ');
    return [
      displayName,
      first,
      '',
      last,
      card.company?.official_name || card.company_name || '',
      card.titles.join(', '),
      card.department || '',
      card.emails[0] ? 'Work' : '',
      card.emails[0] || '',
      mobile ? 'Mobile' : office ? 'Work' : '',
      formatPhone(mobile || office),
      mobile && office ? 'Work' : '',
      mobile && office ? formatPhone(office) : '',
      card.address || card.company?.registered_address || '',
      card.website || '',
      card.birthday || '',
      groups,
      buildContactNote(card),
    ];
  }
  if (format === 'outlook') {
    const { first, last } = splitName(card.full_name, card.english_name);
    const mobile = card.phones.find((p) => p.type === 'mobile');
    const office = card.phones.find((p) => p.type === 'office');
    const fax = card.phones.find((p) => p.type === 'fax');
    return [
      first || card.full_name || card.english_name || '',
      last,
      card.company?.official_name || card.company_name || '',
      card.department || '',
      card.titles.join(', '),
      formatPhone(mobile),
      formatPhone(office),
      formatPhone(fax),
      card.emails[0] || '',
      card.emails[1] || '',
      card.address || card.company?.registered_address || '',
      card.website || '',
      card.birthday || '',
      (card.tags || []).map((t) => t.name).join(';'),
      buildContactNote(card),
    ];
  }
  const mobile = card.phones.find((p) => p.type === 'mobile');
  const office = card.phones.find((p) => p.type === 'office');
  return [
    card.full_name || '',
    card.english_name || '',
    card.company?.official_name || card.company_name || '',
    card.company_tax_id || card.company?.tax_id || '',
    card.titles.join(', '),
    card.department || '',
    card.emails[0] || '',
    formatPhone(mobile),
    formatPhone(office),
    card.website || '',
    card.address || card.company?.registered_address || '',
    card.industry_category || '',
    card.met_at || 'Business Card Scan',
    (card.tags || []).map((t) => t.name).join('; '),
    card.company?.paid_in_capital ?? card.company?.authorized_capital ?? '',
    card.company?.representative || '',
    buildContactNote(card),
  ];
}

export function generateCsvByFormat(format: CsvExportFormat, cards: CardRecord[]): string {
  switch (format) {
    case 'google':
      return generateGoogleContactsCsv(cards);
    case 'outlook':
      return generateOutlookCsv(cards);
    case 'crm':
      return generateCrmLeadsCsv(cards);
  }
}

export async function writeStreamChunk(writable: Writable, chunk: string): Promise<void> {
  if (!writable.write(chunk)) {
    await new Promise<void>((resolve, reject) => {
      const onDrain = () => {
        writable.off('error', onError);
        resolve();
      };
      const onError = (err: Error) => {
        writable.off('drain', onDrain);
        reject(err);
      };
      writable.once('drain', onDrain);
      writable.once('error', onError);
    });
  }
}

/**
 * 串流匯出 CSV（支援萬筆以上資料，記憶體常駐 O(batchSize)）
 */
export async function streamCsvExport(
  format: CsvExportFormat,
  batches: AsyncIterable<CardRecord[]>,
  writable: Writable
): Promise<{ totalCards: number }> {
  const headerLine = '\uFEFF' + getCsvHeaders(format).map(csvEscape).join(',') + '\r\n';
  await writeStreamChunk(writable, headerLine);

  let totalCards = 0;
  for await (const batch of batches) {
    if (batch.length === 0) continue;
    const chunk =
      batch.map((card) => cardToCsvRow(format, card).map(csvEscape).join(',')).join('\r\n') +
      '\r\n';
    await writeStreamChunk(writable, chunk);
    totalCards += batch.length;
  }
  return { totalCards };
}

export interface AccountJsonBackup {
  app: 'NamecardSys';
  version: '3.0';
  exported_at: string;
  tags: TagRecord[];
  my_profiles: MyProfile[];
  cards: CardRecord[];
}

export async function buildFullAccountJsonBackup(userId: string): Promise<AccountJsonBackup> {
  const [tags, my_profiles] = await Promise.all([
    cardService.listTags(userId),
    profileService.listProfiles(userId),
  ]);

  const allCards: CardRecord[] = [];
  for await (const batch of cardService.iterateCardsKeyset(userId, {}, { batchSize: 100 })) {
    allCards.push(...batch);
  }

  return {
    app: 'NamecardSys',
    version: '3.0',
    exported_at: new Date().toISOString(),
    tags,
    my_profiles,
    cards: allCards,
  };
}

/**
 * 串流輸出完整帳號 JSON 備份（零整包記憶體組裝，避免含圖備份造成三倍 RAM 尖峰與 OOM）
 */
export async function streamFullAccountJsonBackup(
  userId: string,
  writable: Writable
): Promise<{ cardsCount: number }> {
  const [tags, my_profiles] = await Promise.all([
    cardService.listTags(userId),
    profileService.listProfiles(userId),
  ]);

  const prefix =
    `{"app":"NamecardSys","version":"3.0","exported_at":${JSON.stringify(new Date().toISOString())},` +
    `"tags":${JSON.stringify(tags)},"my_profiles":${JSON.stringify(my_profiles)},"cards":[`;
  await writeStreamChunk(writable, prefix);

  let cardsCount = 0;
  for await (const batch of cardService.iterateCardsKeyset(
    userId,
    {},
    { batchSize: 100, includeImages: true }
  )) {
    for (const card of batch) {
      const piece = (cardsCount > 0 ? ',' : '') + JSON.stringify(card);
      await writeStreamChunk(writable, piece);
      cardsCount += 1;
    }
  }

  await writeStreamChunk(writable, ']}');
  return { cardsCount };
}

const jsonBackupSchema = z.object({
  app: z.string().optional(),
  version: z.string().optional(),
  tags: z.array(z.record(z.unknown())).optional().default([]),
  my_profiles: z.array(z.record(z.unknown())).optional().default([]),
  cards: z.array(z.record(z.unknown())).optional().default([]),
});

export async function restoreFullAccountJsonBackup(
  userId: string,
  rawPayload: unknown
): Promise<{
  imported_tags: number;
  imported_profiles: number;
  imported_cards: number;
  imported_notes: number;
  imported_gifts: number;
  skipped_cards: number;
}> {
  const backup = jsonBackupSchema.parse(rawPayload);

  // 1. 於記憶體前置完成全部 Zod 驗證與資料清理（零 DB 鎖定時間）
  const parsedTagsMap = new Map<string, CreateTagInput>();
  for (const rawTag of backup.tags) {
    const parsed = createTagSchema.safeParse({
      name: rawTag.name,
      color: rawTag.color || '#3B82F6',
    });
    if (parsed.success && !parsedTagsMap.has(parsed.data.name)) {
      parsedTagsMap.set(parsed.data.name, parsed.data);
    }
  }

  const parsedProfiles: Array<{ key: string; data: CreateProfileInput }> = [];
  const seenProfileKeys = new Set<string>();
  for (const rawProfile of backup.my_profiles) {
    const key = `${String(rawProfile.identity_label || '')}::${String(rawProfile.full_name || '')}`;
    if (seenProfileKeys.has(key)) continue;
    const { slug: _ignoredSlug, id: _id, created_at: _c, updated_at: _u, ...rest } = rawProfile;
    const parsed = createProfileSchema.safeParse(rest);
    if (parsed.success) {
      seenProfileKeys.add(key);
      parsedProfiles.push({ key, data: parsed.data });
    }
  }

  interface PreparedCardBundle {
    id: string;
    card: CreateCardInput;
    tagNames: string[];
    notes: CreateNoteInput[];
    gifts: CreateGiftInput[];
  }

  const preparedCards: PreparedCardBundle[] = [];
  let skippedCards = 0;

  for (const rawCard of backup.cards) {
    const rawTags = Array.isArray(rawCard.tags) ? (rawCard.tags as Array<{ name?: string }>) : [];
    const tagNames = rawTags
      .map((rt) => (typeof rt?.name === 'string' ? rt.name.trim() : ''))
      .filter(Boolean);

    const parsedCard = createCardSchema.safeParse({
      full_name: rawCard.full_name,
      english_name: rawCard.english_name,
      nickname: rawCard.nickname,
      titles: Array.isArray(rawCard.titles) ? rawCard.titles : [],
      department: rawCard.department,
      company_name: rawCard.company_name,
      company_tax_id: rawCard.company_tax_id,
      phones: Array.isArray(rawCard.phones) ? rawCard.phones : [],
      emails: Array.isArray(rawCard.emails) ? rawCard.emails : [],
      social_links: rawCard.social_links || { line: null, linkedin: null, wechat: null },
      website: rawCard.website,
      address: rawCard.address,
      front_image_url: rawCard.front_image_url,
      back_image_url: rawCard.back_image_url,
      met_at: rawCard.met_at,
      industry_category: rawCard.industry_category,
      raw_ocr_text: rawCard.raw_ocr_text,
      ai_confidence: typeof rawCard.ai_confidence === 'number' ? rawCard.ai_confidence : null,
      is_starred: Boolean(rawCard.is_starred),
      needs_review: Boolean(rawCard.needs_review),
      birthday: rawCard.birthday,
      birthday_year_known:
        typeof rawCard.birthday_year_known === 'boolean' ? rawCard.birthday_year_known : true,
      personal_preferences: rawCard.personal_preferences,
      memo: rawCard.memo,
      tag_ids: [],
      skip_moea_lookup: true,
    });

    if (!parsedCard.success) {
      skippedCards += 1;
      continue;
    }

    const notes: CreateNoteInput[] = [];
    if (Array.isArray(rawCard.notes)) {
      for (const rawNote of rawCard.notes as Array<Record<string, unknown>>) {
        const parsedNote = createNoteSchema.safeParse({
          note_type: rawNote.note_type || 'general',
          content: rawNote.content,
          event_date:
            typeof rawNote.event_date === 'string' ? rawNote.event_date.slice(0, 10) : undefined,
          next_followup_date:
            typeof rawNote.next_followup_date === 'string'
              ? rawNote.next_followup_date.slice(0, 10)
              : null,
        });
        if (parsedNote.success) notes.push(parsedNote.data);
      }
    }

    const gifts: CreateGiftInput[] = [];
    if (Array.isArray(rawCard.gifts)) {
      for (const rawGift of rawCard.gifts as Array<Record<string, unknown>>) {
        const parsedGift = createGiftSchema.safeParse({
          direction: rawGift.direction,
          occasion: rawGift.occasion || '其他',
          gift_name: rawGift.gift_name,
          quantity: rawGift.quantity ?? 1,
          estimated_value: rawGift.estimated_value ?? null,
          gift_date:
            typeof rawGift.gift_date === 'string' ? rawGift.gift_date.slice(0, 10) : undefined,
          photo_url: rawGift.photo_url ?? null,
          notes: rawGift.notes ?? null,
        });
        if (parsedGift.success) gifts.push(parsedGift.data);
      }
    }

    preparedCards.push({
      id: crypto.randomUUID(),
      card: parsedCard.data,
      tagNames,
      notes,
      gifts,
    });
  }

  // 2. 單一交易內使用 UNNEST 分批多列寫入（將原本 N×M 數千次循序 RTT 壓縮為個位數查詢）
  return withTransaction(async (client) => {
    // 2a. 標籤批次還原
    const existingTagsRes = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM tags WHERE user_id = $1::uuid`,
      [userId]
    );
    const tagNameToId = new Map<string, string>(existingTagsRes.rows.map((t) => [t.name, t.id]));
    const newTags = Array.from(parsedTagsMap.values()).filter((t) => !tagNameToId.has(t.name));
    let importedTags = 0;

    if (newTags.length > 0) {
      const insTags = await client.query<{ id: string; name: string }>(
        `
        INSERT INTO tags (user_id, name, color)
        SELECT $1::uuid, u.name, u.color
        FROM UNNEST($2::text[], $3::text[]) AS u(name, color)
        ON CONFLICT DO NOTHING
        RETURNING id, name
        `,
        [userId, newTags.map((t) => t.name), newTags.map((t) => t.color)]
      );
      for (const row of insTags.rows) {
        tagNameToId.set(row.name, row.id);
      }
      importedTags = insTags.rows.length;
    }

    // 2b. 個人數位名片批次還原
    const existingProfilesRes = await client.query<{
      identity_label: string;
      full_name: string;
      is_default: boolean;
    }>(
      `SELECT identity_label, full_name, is_default FROM my_profiles WHERE user_id = $1::uuid`,
      [userId]
    );
    const existingProfileLabels = new Set(
      existingProfilesRes.rows.map((p) => `${p.identity_label}::${p.full_name}`)
    );
    const hasDefaultProfile = existingProfilesRes.rows.some((p) => p.is_default);
    const newProfiles = parsedProfiles.filter((p) => !existingProfileLabels.has(p.key));
    let importedProfiles = 0;

    if (newProfiles.length > 0) {
      let defaultAssigned = hasDefaultProfile;
      const resolvedDefaults = newProfiles.map((p) => {
        if (!defaultAssigned && p.data.is_default) {
          defaultAssigned = true;
          return true;
        }
        return false;
      });
      if (!defaultAssigned) {
        resolvedDefaults[0] = true;
      }

      const insProfiles = await client.query<{ id: string }>(
        `
        INSERT INTO my_profiles (
          user_id, slug, identity_label, theme_preset, custom_bg_color, custom_bg_image_url,
          avatar_url, card_front_image_url, card_back_image_url,
          full_name, english_name, title, company_name, company_tax_id,
          phones, emails, website, address, social_links, bio,
          is_default, is_public, sort_order
        )
        SELECT
          $1::uuid, u.slug, u.identity_label, u.theme_preset, u.custom_bg_color, u.custom_bg_image_url,
          u.avatar_url, u.card_front_image_url, u.card_back_image_url,
          u.full_name, u.english_name, u.title, u.company_name, u.company_tax_id,
          u.phones, u.emails, u.website, u.address, u.social_links, u.bio,
          u.is_default, u.is_public, u.sort_order
        FROM UNNEST(
          $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
          $7::text[], $8::text[], $9::text[],
          $10::text[], $11::text[], $12::text[], $13::text[], $14::text[],
          $15::jsonb[], $16::jsonb[], $17::text[], $18::text[], $19::jsonb[], $20::text[],
          $21::boolean[], $22::boolean[], $23::int[]
        ) AS u(
          slug, identity_label, theme_preset, custom_bg_color, custom_bg_image_url,
          avatar_url, card_front_image_url, card_back_image_url,
          full_name, english_name, title, company_name, company_tax_id,
          phones, emails, website, address, social_links, bio,
          is_default, is_public, sort_order
        )
        ON CONFLICT (slug) DO NOTHING
        RETURNING id
        `,
        [
          userId,
          newProfiles.map((p) => generateProfileSlug(p.data)),
          newProfiles.map((p) => p.data.identity_label),
          newProfiles.map((p) => p.data.theme_preset),
          newProfiles.map((p) => p.data.custom_bg_color ?? null),
          newProfiles.map((p) => p.data.custom_bg_image_url ?? null),
          newProfiles.map((p) => p.data.avatar_url ?? null),
          newProfiles.map((p) => p.data.card_front_image_url ?? null),
          newProfiles.map((p) => p.data.card_back_image_url ?? null),
          newProfiles.map((p) => p.data.full_name),
          newProfiles.map((p) => p.data.english_name ?? null),
          newProfiles.map((p) => p.data.title ?? null),
          newProfiles.map((p) => p.data.company_name ?? null),
          newProfiles.map((p) => p.data.company_tax_id ?? null),
          newProfiles.map((p) => JSON.stringify(p.data.phones ?? [])),
          newProfiles.map((p) => JSON.stringify(p.data.emails ?? [])),
          newProfiles.map((p) => p.data.website ?? null),
          newProfiles.map((p) => p.data.address ?? null),
          newProfiles.map((p) =>
            JSON.stringify(p.data.social_links ?? { line: null, linkedin: null, wechat: null })
          ),
          newProfiles.map((p) => p.data.bio ?? null),
          resolvedDefaults,
          newProfiles.map((p) => p.data.is_public ?? true),
          newProfiles.map((p) => p.data.sort_order ?? 0),
        ]
      );
      importedProfiles = insProfiles.rows.length;
    }

    // 2c. 名片主檔分批寫入（每批 200 筆，使用預生成 UUID 精確對映標籤／互動／禮品）
    let importedCards = 0;
    const allCardTags: Array<{ cardId: string; tagId: string }> = [];
    const allNotes: Array<{ cardId: string; note: CreateNoteInput }> = [];
    const allGifts: Array<{ cardId: string; gift: CreateGiftInput }> = [];

    for (const batch of chunkArray(preparedCards, 200)) {
      await client.query(
        `
        INSERT INTO cards (
          id, user_id, full_name, english_name, nickname,
          titles, department, company_name, company_tax_id,
          phones, emails, social_links, website, address,
          front_image_url, back_image_url, met_at, industry_category,
          raw_ocr_text, ai_confidence, is_starred, needs_review,
          birthday, birthday_year_known, personal_preferences, memo
        )
        SELECT
          u.id, $1::uuid, u.full_name, u.english_name, u.nickname,
          u.titles, u.department, u.company_name, u.company_tax_id,
          u.phones, u.emails, u.social_links, u.website, u.address,
          u.front_image_url, u.back_image_url, u.met_at, u.industry_category,
          u.raw_ocr_text, u.ai_confidence, u.is_starred, u.needs_review,
          u.birthday, u.birthday_year_known, u.personal_preferences, u.memo
        FROM UNNEST(
          $2::uuid[], $3::text[], $4::text[], $5::text[],
          $6::jsonb[], $7::text[], $8::text[], $9::text[],
          $10::jsonb[], $11::jsonb[], $12::jsonb[], $13::text[], $14::text[],
          $15::text[], $16::text[], $17::text[], $18::text[],
          $19::text[], $20::numeric[], $21::boolean[], $22::boolean[],
          $23::date[], $24::boolean[], $25::text[], $26::text[]
        ) AS u(
          id, full_name, english_name, nickname,
          titles, department, company_name, company_tax_id,
          phones, emails, social_links, website, address,
          front_image_url, back_image_url, met_at, industry_category,
          raw_ocr_text, ai_confidence, is_starred, needs_review,
          birthday, birthday_year_known, personal_preferences, memo
        )
        `,
        [
          userId,
          batch.map((b) => b.id),
          batch.map((b) => b.card.full_name ?? null),
          batch.map((b) => b.card.english_name ?? null),
          batch.map((b) => b.card.nickname ?? null),
          batch.map((b) => JSON.stringify(b.card.titles ?? [])),
          batch.map((b) => b.card.department ?? null),
          batch.map((b) => b.card.company_name ?? null),
          batch.map((b) => b.card.company_tax_id ?? null),
          batch.map((b) => JSON.stringify(b.card.phones ?? [])),
          batch.map((b) => JSON.stringify(b.card.emails ?? [])),
          batch.map((b) =>
            JSON.stringify(b.card.social_links ?? { line: null, linkedin: null, wechat: null })
          ),
          batch.map((b) => b.card.website ?? null),
          batch.map((b) => b.card.address ?? null),
          batch.map((b) => b.card.front_image_url ?? null),
          batch.map((b) => b.card.back_image_url ?? null),
          batch.map((b) => b.card.met_at ?? null),
          batch.map((b) => b.card.industry_category ?? null),
          batch.map((b) => b.card.raw_ocr_text ?? null),
          batch.map((b) => b.card.ai_confidence ?? null),
          batch.map((b) => Boolean(b.card.is_starred)),
          batch.map((b) =>
            Boolean(
              b.card.needs_review ||
                (b.card.ai_confidence !== null && b.card.ai_confidence < 0.75)
            )
          ),
          batch.map((b) => b.card.birthday ?? null),
          batch.map((b) => b.card.birthday_year_known ?? true),
          batch.map((b) => b.card.personal_preferences ?? null),
          batch.map((b) => b.card.memo ?? null),
        ]
      );
      importedCards += batch.length;

      for (const b of batch) {
        for (const tName of b.tagNames) {
          const tagId = tagNameToId.get(tName);
          if (tagId) allCardTags.push({ cardId: b.id, tagId });
        }
        for (const note of b.notes) allNotes.push({ cardId: b.id, note });
        for (const gift of b.gifts) allGifts.push({ cardId: b.id, gift });
      }
    }

    // 2d. 標籤關聯、互動紀錄、收送禮紀錄分批 UNNEST 寫入
    for (const batch of chunkArray(allCardTags, 500)) {
      await client.query(
        `
        INSERT INTO card_tags (card_id, tag_id)
        SELECT u.card_id, u.tag_id
        FROM UNNEST($1::uuid[], $2::uuid[]) AS u(card_id, tag_id)
        ON CONFLICT DO NOTHING
        `,
        [batch.map((x) => x.cardId), batch.map((x) => x.tagId)]
      );
    }

    let importedNotes = 0;
    for (const batch of chunkArray(allNotes, 500)) {
      await client.query(
        `
        INSERT INTO card_notes (card_id, note_type, content, event_date, next_followup_date)
        SELECT u.card_id, u.note_type, u.content, COALESCE(u.event_date, CURRENT_DATE), u.next_followup_date
        FROM UNNEST($1::uuid[], $2::text[], $3::text[], $4::date[], $5::date[]) AS u(
          card_id, note_type, content, event_date, next_followup_date
        )
        `,
        [
          batch.map((x) => x.cardId),
          batch.map((x) => x.note.note_type),
          batch.map((x) => x.note.content),
          batch.map((x) => x.note.event_date ?? null),
          batch.map((x) => x.note.next_followup_date ?? null),
        ]
      );
      importedNotes += batch.length;
    }

    let importedGifts = 0;
    for (const batch of chunkArray(allGifts, 500)) {
      await client.query(
        `
        INSERT INTO card_gifts (
          card_id, direction, occasion, gift_name,
          quantity, estimated_value, gift_date, photo_url, notes
        )
        SELECT
          u.card_id, u.direction, u.occasion, u.gift_name,
          u.quantity, u.estimated_value, COALESCE(u.gift_date, CURRENT_DATE), u.photo_url, u.notes
        FROM UNNEST(
          $1::uuid[], $2::text[], $3::text[], $4::text[],
          $5::int[], $6::int[], $7::date[], $8::text[], $9::text[]
        ) AS u(
          card_id, direction, occasion, gift_name,
          quantity, estimated_value, gift_date, photo_url, notes
        )
        `,
        [
          batch.map((x) => x.cardId),
          batch.map((x) => x.gift.direction),
          batch.map((x) => x.gift.occasion),
          batch.map((x) => x.gift.gift_name),
          batch.map((x) => x.gift.quantity ?? 1),
          batch.map((x) => x.gift.estimated_value ?? null),
          batch.map((x) => x.gift.gift_date ?? null),
          batch.map((x) => x.gift.photo_url ?? null),
          batch.map((x) => x.gift.notes ?? null),
        ]
      );
      importedGifts += batch.length;
    }

    return {
      imported_tags: importedTags,
      imported_profiles: importedProfiles,
      imported_cards: importedCards,
      imported_notes: importedNotes,
      imported_gifts: importedGifts,
      skipped_cards: skippedCards,
    };
  });
}
