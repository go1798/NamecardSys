import { z } from 'zod';
import type { CardRecord, MyProfile, TagRecord } from '../types/index.js';
import { cardService } from './card.service.js';
import { giftService } from './gift.service.js';
import { profileService } from './profile.service.js';
import {
  createCardSchema,
  createGiftSchema,
  createNoteSchema,
  createProfileSchema,
  createTagSchema,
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

export interface AccountJsonBackup {
  app: 'NamecardSys';
  version: '3.0';
  exported_at: string;
  tags: TagRecord[];
  my_profiles: MyProfile[];
  cards: CardRecord[];
}

export async function buildFullAccountJsonBackup(userId: string): Promise<AccountJsonBackup> {
  const [{ items: cards }, tags, my_profiles] = await Promise.all([
    cardService.listCards(userId, { limit: 200, offset: 0 }),
    cardService.listTags(userId),
    profileService.listProfiles(userId),
  ]);

  // 若超過 200 張名片則分頁補齊所有名片
  let allCards = [...cards];
  if (cards.length === 200) {
    let offset = 200;
    while (offset < 2000) {
      const next = await cardService.listCards(userId, { limit: 200, offset });
      if (next.items.length === 0) break;
      allCards = allCards.concat(next.items);
      if (next.items.length < 200) break;
      offset += 200;
    }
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

  // 1. 還原標籤（以名稱對映新舊 ID）
  const existingTags = await cardService.listTags(userId);
  const tagNameToId = new Map<string, string>(existingTags.map((t) => [t.name, t.id]));
  let importedTags = 0;

  for (const rawTag of backup.tags) {
    const parsed = createTagSchema.safeParse({
      name: rawTag.name,
      color: rawTag.color || '#3B82F6',
    });
    if (!parsed.success) continue;
    if (!tagNameToId.has(parsed.data.name)) {
      const created = await cardService.createTag(userId, parsed.data);
      tagNameToId.set(created.name, created.id);
      importedTags += 1;
    }
  }

  // 2. 還原個人數位名片
  const existingProfiles = await profileService.listProfiles(userId);
  const existingProfileLabels = new Set(
    existingProfiles.map((p) => `${p.identity_label}::${p.full_name}`)
  );
  let importedProfiles = 0;

  for (const rawProfile of backup.my_profiles) {
    const key = `${String(rawProfile.identity_label || '')}::${String(rawProfile.full_name || '')}`;
    if (existingProfileLabels.has(key)) continue;
    const { slug: _ignoredSlug, id: _id, created_at: _c, updated_at: _u, ...rest } = rawProfile;
    const parsed = createProfileSchema.safeParse(rest);
    if (!parsed.success) continue;
    try {
      await profileService.createProfile(userId, parsed.data);
      existingProfileLabels.add(key);
      importedProfiles += 1;
    } catch {
      // 略過重複或格式異常
    }
  }

  // 3. 還原名片、互動備忘與收送禮紀錄
  let importedCards = 0;
  let importedNotes = 0;
  let importedGifts = 0;
  let skippedCards = 0;

  for (const rawCard of backup.cards) {
    const rawTags = Array.isArray(rawCard.tags) ? (rawCard.tags as Array<{ name?: string }>) : [];
    const mappedTagIds: string[] = [];
    for (const rt of rawTags) {
      if (rt?.name && tagNameToId.has(rt.name)) {
        mappedTagIds.push(tagNameToId.get(rt.name)!);
      }
    }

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
      tag_ids: mappedTagIds,
      skip_moea_lookup: true,
    });

    if (!parsedCard.success) {
      skippedCards += 1;
      continue;
    }

    try {
      const { card } = await cardService.createCard(userId, parsedCard.data);
      importedCards += 1;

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
          if (parsedNote.success) {
            await cardService.addNote(card.id, parsedNote.data);
            importedNotes += 1;
          }
        }
      }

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
          if (parsedGift.success) {
            await giftService.addGift(card.id, parsedGift.data);
            importedGifts += 1;
          }
        }
      }
    } catch {
      skippedCards += 1;
    }
  }

  return {
    imported_tags: importedTags,
    imported_profiles: importedProfiles,
    imported_cards: importedCards,
    imported_notes: importedNotes,
    imported_gifts: importedGifts,
    skipped_cards: skippedCards,
  };
}
