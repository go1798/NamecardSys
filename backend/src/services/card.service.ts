import type { PoolClient } from 'pg';
import { query, withTransaction } from '../db/pool.js';
import type {
  AddressEntry,
  CandidateCompany,
  CardGift,
  CardIdentityRecord,
  CardNote,
  CardRecord,
  CompanyMatchStatus,
  CompanyRecord,
  DuplicateMatch,
  PhoneEntry,
  SocialLinks,
  TagRecord,
} from '../types/index.js';
import type {
  AddIdentityInput,
  CreateCardInput,
  CreateNoteInput,
  CreateTagInput,
  ListCardsQuery,
  UpdateCardInput,
} from '../schemas/validation.js';
import { moeaGcisService } from './moeaGcis.service.js';

interface RawCardRow {
  id: string;
  company_id: string | null;
  referrer_id: string | null;
  full_name: string | null;
  english_name: string | null;
  nickname?: string | null;
  titles: string[];
  department: string | null;
  company_name: string | null;
  company_sort_name?: string | null;
  company_tax_id: string | null;
  phones: PhoneEntry[];
  emails: string[];
  social_links: SocialLinks;
  website: string | null;
  address: string | null;
  extra_addresses?: AddressEntry[];
  front_image_url: string | null;
  back_image_url: string | null;
  crop_corners: CardRecord['crop_corners'];
  met_at: string | null;
  industry_category: string | null;
  candidate_companies: CandidateCompany[];
  raw_ocr_text: string | null;
  ai_confidence: string | number | null;
  is_starred: boolean;
  needs_review: boolean;
  birthday: Date | string | null;
  birthday_year_known: boolean;
  personal_preferences: string | null;
  memo?: string | null;
  synced_to_phone_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  // Joined company columns (prefixed comp_)
  comp_id?: string | null;
  comp_tax_id?: string | null;
  comp_official_name?: string | null;
  comp_entity_type?: CompanyRecord['entity_type'] | null;
  comp_registration_status?: string | null;
  comp_representative?: string | null;
  comp_authorized_capital?: string | number | null;
  comp_paid_in_capital?: string | number | null;
  comp_established_date?: Date | string | null;
  comp_registered_address?: string | null;
  comp_business_items?: string[] | null;
  comp_match_status?: CompanyMatchStatus | null;
  comp_raw_gov_data?: Record<string, unknown> | null;
  comp_last_synced_at?: Date | string | null;
  comp_created_at?: Date | string | null;
  comp_updated_at?: Date | string | null;
  // Joined referrer
  ref_id?: string | null;
  ref_full_name?: string | null;
  ref_company_name?: string | null;
  total_count?: string;
  updated_at_us?: string;
}

export interface ListCardsOptions {
  includeImages?: boolean;
  includeTags?: boolean;
  includeNotes?: boolean;
  includeGifts?: boolean;
  includeIdentities?: boolean;
}

export interface KeysetIterateOptions extends ListCardsOptions {
  batchSize?: number;
  maxTotal?: number;
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

function toIsoString(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  return val instanceof Date ? val.toISOString() : String(val);
}

function toDateOnlyString(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toNullableNumber(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function mergePhonesUnique(a: PhoneEntry[] = [], b: PhoneEntry[] = []): PhoneEntry[] {
  const seen = new Set<string>();
  const result: PhoneEntry[] = [];
  for (const entry of [...a, ...b]) {
    const num = entry.number?.trim();
    if (!num) continue;
    const digits = normalizePhoneDigits(num);
    const ext = entry.ext?.trim() ?? '';
    const key = `${digits || num.toLowerCase()}#${ext}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      type: entry.type || 'other',
      number: num,
      ext: ext || null,
    });
  }
  return result;
}

export function mergeStringsUnique(a: string[] = [], b: string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of [...a, ...b]) {
    const trimmed = item?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function mergeSocialLinks(
  primary?: SocialLinks | null,
  secondary?: SocialLinks | null
): SocialLinks {
  const pick = (k: keyof SocialLinks): string | null => {
    const pVal = primary?.[k]?.trim();
    if (pVal) return pVal;
    const sVal = secondary?.[k]?.trim();
    if (sVal) return sVal;
    return null;
  };
  return {
    line: pick('line'),
    linkedin: pick('linkedin'),
    wechat: pick('wechat'),
    facebook: pick('facebook'),
    instagram: pick('instagram'),
    whatsapp: pick('whatsapp'),
  };
}

export function mergeMultilineText(primary?: string | null, secondary?: string | null): string | null {
  const p = primary?.trim() || '';
  const s = secondary?.trim() || '';
  if (!p) return s || null;
  if (!s) return p;
  if (p.includes(s)) return p;
  return `${p}\n---\n${s}`;
}

interface RawIdentityRow {
  id: string;
  card_id: string;
  company_id: string | null;
  company_name: string | null;
  company_tax_id: string | null;
  titles: string[];
  department: string | null;
  phones: PhoneEntry[];
  emails: string[];
  website: string | null;
  address: string | null;
  extra_addresses?: AddressEntry[];
  front_image_url: string | null;
  back_image_url: string | null;
  industry_category: string | null;
  candidate_companies: CandidateCompany[];
  is_historical: boolean;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
  comp_id?: string | null;
  comp_tax_id?: string | null;
  comp_official_name?: string | null;
  comp_entity_type?: CompanyRecord['entity_type'] | null;
  comp_registration_status?: string | null;
  comp_representative?: string | null;
  comp_authorized_capital?: string | number | null;
  comp_paid_in_capital?: string | number | null;
  comp_established_date?: Date | string | null;
  comp_registered_address?: string | null;
  comp_business_items?: string[] | null;
  comp_match_status?: CompanyMatchStatus | null;
  comp_raw_gov_data?: Record<string, unknown> | null;
  comp_last_synced_at?: Date | string | null;
  comp_created_at?: Date | string | null;
  comp_updated_at?: Date | string | null;
}

const NOTE_COLUMNS_SQL = `
  id, card_id, note_type, content, event_date, next_followup_date, created_at, updated_at
`;

interface RawNoteRow {
  id: string;
  card_id: string;
  note_type: CardNote['note_type'];
  content: string;
  event_date: Date | string;
  next_followup_date: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RawGiftRow {
  id: string;
  card_id: string;
  direction: CardGift['direction'];
  occasion: string;
  gift_name: string;
  quantity: number;
  estimated_value: number | string | null;
  gift_date: Date | string;
  photo_url: string | null;
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapNoteRow(row: RawNoteRow): CardNote {
  return {
    id: row.id,
    card_id: row.card_id,
    note_type: row.note_type,
    content: row.content,
    event_date: toDateOnlyString(row.event_date) ?? new Date().toISOString().slice(0, 10),
    next_followup_date: toDateOnlyString(row.next_followup_date),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

function mapGiftRow(row: RawGiftRow): CardGift {
  return {
    id: row.id,
    card_id: row.card_id,
    direction: row.direction,
    occasion: row.occasion,
    gift_name: row.gift_name,
    quantity: Number(row.quantity ?? 1),
    estimated_value: toNullableNumber(row.estimated_value),
    gift_date: toDateOnlyString(row.gift_date) ?? new Date().toISOString().slice(0, 10),
    photo_url: row.photo_url,
    notes: row.notes,
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

function buildGiftColumnsSql(includeImages: boolean): string {
  return `
    id, card_id, direction, occasion, gift_name,
    quantity, estimated_value, gift_date,
    ${includeImages ? 'photo_url' : 'NULL::text AS photo_url'},
    notes, created_at, updated_at
  `;
}

function buildIdentitySelectSql(includeImages: boolean): string {
  return `
    SELECT
      ci.id, ci.card_id, ci.company_id, ci.company_name, ci.company_tax_id,
      ci.titles, ci.department, ci.phones, ci.emails, ci.website, ci.address,
      ${includeImages ? 'ci.front_image_url, ci.back_image_url' : 'NULL::text AS front_image_url, NULL::text AS back_image_url'},
      ci.industry_category,
      ${includeImages ? 'ci.candidate_companies' : "'[]'::jsonb AS candidate_companies"},
      ci.is_historical, ci.sort_order, ci.created_at, ci.updated_at,
      comp.id AS comp_id,
      comp.tax_id AS comp_tax_id,
      comp.official_name AS comp_official_name,
      comp.entity_type AS comp_entity_type,
      comp.registration_status AS comp_registration_status,
      comp.representative AS comp_representative,
      comp.authorized_capital AS comp_authorized_capital,
      comp.paid_in_capital AS comp_paid_in_capital,
      comp.established_date AS comp_established_date,
      comp.registered_address AS comp_registered_address,
      comp.business_items AS comp_business_items,
      comp.match_status AS comp_match_status,
      NULL::jsonb AS comp_raw_gov_data,
      comp.last_synced_at AS comp_last_synced_at,
      comp.created_at AS comp_created_at,
      comp.updated_at AS comp_updated_at
    FROM card_identities ci
    LEFT JOIN companies comp ON ci.company_id = comp.id
  `;
}

const IDENTITY_SELECT_SQL = buildIdentitySelectSql(true);

function mapCompanyFromJoined(row: {
  comp_id?: string | null;
  comp_tax_id?: string | null;
  comp_official_name?: string | null;
  comp_entity_type?: CompanyRecord['entity_type'] | null;
  comp_registration_status?: string | null;
  comp_representative?: string | null;
  comp_authorized_capital?: string | number | null;
  comp_paid_in_capital?: string | number | null;
  comp_established_date?: Date | string | null;
  comp_registered_address?: string | null;
  comp_business_items?: string[] | null;
  comp_match_status?: CompanyMatchStatus | null;
  comp_raw_gov_data?: Record<string, unknown> | null;
  comp_last_synced_at?: Date | string | null;
  comp_created_at?: Date | string | null;
  comp_updated_at?: Date | string | null;
}): CompanyRecord | null {
  if (!row.comp_id) return null;
  return {
    id: row.comp_id,
    tax_id: row.comp_tax_id ?? null,
    official_name: row.comp_official_name ?? '',
    entity_type: row.comp_entity_type ?? 'unknown',
    registration_status: row.comp_registration_status ?? null,
    representative: row.comp_representative ?? null,
    authorized_capital: toNullableNumber(row.comp_authorized_capital),
    paid_in_capital: toNullableNumber(row.comp_paid_in_capital),
    established_date: toDateOnlyString(row.comp_established_date),
    registered_address: row.comp_registered_address ?? null,
    business_items: Array.isArray(row.comp_business_items) ? row.comp_business_items : [],
    match_status: row.comp_match_status ?? 'unmatched',
    raw_gov_data: row.comp_raw_gov_data ?? null,
    last_synced_at: row.comp_last_synced_at ? toIsoString(row.comp_last_synced_at) : null,
    created_at: toIsoString(row.comp_created_at),
    updated_at: toIsoString(row.comp_updated_at),
  };
}

function mapIdentityRow(row: RawIdentityRow): CardIdentityRecord {
  return {
    id: row.id,
    card_id: row.card_id,
    company_id: row.company_id,
    company_name: row.company_name,
    company_tax_id: row.company_tax_id,
    titles: Array.isArray(row.titles) ? row.titles : [],
    department: row.department,
    phones: Array.isArray(row.phones) ? row.phones : [],
    emails: Array.isArray(row.emails) ? row.emails : [],
    website: row.website,
    address: row.address,
    extra_addresses: Array.isArray(row.extra_addresses) ? row.extra_addresses : [],
    front_image_url: row.front_image_url,
    back_image_url: row.back_image_url,
    industry_category: row.industry_category,
    candidate_companies: Array.isArray(row.candidate_companies) ? row.candidate_companies : [],
    is_historical: Boolean(row.is_historical),
    sort_order: Number(row.sort_order ?? 0),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
    company: mapCompanyFromJoined(row),
  };
}

const CARD_BASE_COLUMNS_SQL = `
  id, company_id, referrer_id, full_name, english_name, nickname,
  titles, department, company_name, company_sort_name, company_tax_id,
  phones, emails, social_links, website, address, extra_addresses,
  front_image_url, back_image_url, crop_corners,
  met_at, industry_category, candidate_companies,
  raw_ocr_text, ai_confidence, is_starred, needs_review,
  birthday, birthday_year_known, personal_preferences, memo,
  synced_to_phone_at, created_at, updated_at
`;

function buildCardSelectSql(
  includeImages = true,
  includeTotalCount = false,
  includeCursorTimestamp = false
): string {
  return `
    SELECT
      c.id, c.company_id, c.referrer_id, c.full_name, c.english_name, c.nickname,
      c.titles, c.department, c.company_name, c.company_sort_name, c.company_tax_id,
      c.phones, c.emails, c.social_links, c.website, c.address, c.extra_addresses,
      ${
        includeImages
          ? 'c.front_image_url, c.back_image_url, c.crop_corners'
          : 'NULL::text AS front_image_url, NULL::text AS back_image_url, NULL::jsonb AS crop_corners'
      },
      c.met_at, c.industry_category,
      ${
        includeImages
          ? 'c.candidate_companies, c.raw_ocr_text'
          : "'[]'::jsonb AS candidate_companies, NULL::text AS raw_ocr_text"
      },
      c.ai_confidence, c.is_starred, c.needs_review,
      c.birthday, c.birthday_year_known, c.personal_preferences, c.memo,
      c.synced_to_phone_at, c.created_at, c.updated_at,
      comp.id AS comp_id,
      comp.tax_id AS comp_tax_id,
      comp.official_name AS comp_official_name,
      comp.entity_type AS comp_entity_type,
      comp.registration_status AS comp_registration_status,
      comp.representative AS comp_representative,
      comp.authorized_capital AS comp_authorized_capital,
      comp.paid_in_capital AS comp_paid_in_capital,
      comp.established_date AS comp_established_date,
      comp.registered_address AS comp_registered_address,
      comp.business_items AS comp_business_items,
      comp.match_status AS comp_match_status,
      NULL::jsonb AS comp_raw_gov_data,
      comp.last_synced_at AS comp_last_synced_at,
      comp.created_at AS comp_created_at,
      comp.updated_at AS comp_updated_at,
      ref.id AS ref_id,
      ref.full_name AS ref_full_name,
      ref.company_name AS ref_company_name${
        includeTotalCount ? ',\n      COUNT(*) OVER()::text AS total_count' : ''
      }${
        includeCursorTimestamp
          ? `,\n      to_char(c.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_us`
          : ''
      }
    FROM cards c
    LEFT JOIN companies comp ON c.company_id = comp.id
    LEFT JOIN cards ref ON c.referrer_id = ref.id
  `;
}

const CARD_SELECT_SQL = buildCardSelectSql(true, false);

function mapCardRow(
  row: RawCardRow,
  tagsMap: Map<string, TagRecord[]>,
  notesMap: Map<string, CardNote[]>,
  giftsMap: Map<string, CardGift[]>,
  identitiesMap: Map<string, CardIdentityRecord[]>
): CardRecord {
  const company = mapCompanyFromJoined(row);

  return {
    id: row.id,
    company_id: row.company_id,
    referrer_id: row.referrer_id,
    full_name: row.full_name,
    english_name: row.english_name,
    nickname: row.nickname ?? null,
    titles: Array.isArray(row.titles) ? row.titles : [],
    department: row.department,
    company_name: row.company_name,
    company_sort_name: row.company_sort_name ?? null,
    company_tax_id: row.company_tax_id,
    phones: Array.isArray(row.phones) ? row.phones : [],
    emails: Array.isArray(row.emails) ? row.emails : [],
    social_links: row.social_links ?? { line: null, linkedin: null, wechat: null },
    website: row.website,
    address: row.address,
    extra_addresses: Array.isArray(row.extra_addresses) ? row.extra_addresses : [],
    front_image_url: row.front_image_url,
    back_image_url: row.back_image_url,
    crop_corners: row.crop_corners ?? null,
    met_at: row.met_at,
    industry_category: row.industry_category,
    candidate_companies: Array.isArray(row.candidate_companies) ? row.candidate_companies : [],
    raw_ocr_text: row.raw_ocr_text,
    ai_confidence: toNullableNumber(row.ai_confidence),
    is_starred: Boolean(row.is_starred),
    needs_review: Boolean(row.needs_review),
    birthday: toDateOnlyString(row.birthday),
    birthday_year_known: row.birthday_year_known !== false,
    personal_preferences: row.personal_preferences ?? null,
    memo: row.memo ?? null,
    synced_to_phone_at: row.synced_to_phone_at ? toIsoString(row.synced_to_phone_at) : null,
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
    company,
    referrer: row.ref_id
      ? {
          id: row.ref_id,
          full_name: row.ref_full_name ?? null,
          company_name: row.ref_company_name ?? null,
        }
      : null,
    tags: tagsMap.get(row.id) ?? [],
    notes: notesMap.get(row.id) ?? [],
    gifts: giftsMap.get(row.id) ?? [],
    identities: identitiesMap.get(row.id) ?? [],
  };
}

/**
 * 在既有交易內 upsert 商工登記公司主檔（有統編時依 tax_id ON CONFLICT 更新，無統編時依官銜新建）
 */
async function upsertCompanyInTx(
  client: PoolClient,
  candidate: CandidateCompany,
  matchStatus: CompanyMatchStatus
): Promise<string> {
  if (candidate.tax_id) {
    const res = await client.query<{ id: string }>(
      `
      INSERT INTO companies (
        tax_id, official_name, entity_type, registration_status,
        representative, authorized_capital, paid_in_capital,
        established_date, registered_address, business_items,
        match_status, raw_gov_data, last_synced_at
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6, $7,
        $8, $9, $10::jsonb,
        $11, $12::jsonb, NOW()
      )
      ON CONFLICT (tax_id) DO UPDATE SET
        official_name = EXCLUDED.official_name,
        entity_type = EXCLUDED.entity_type,
        registration_status = EXCLUDED.registration_status,
        representative = EXCLUDED.representative,
        authorized_capital = EXCLUDED.authorized_capital,
        paid_in_capital = EXCLUDED.paid_in_capital,
        established_date = EXCLUDED.established_date,
        registered_address = EXCLUDED.registered_address,
        business_items = CASE
          WHEN jsonb_array_length(EXCLUDED.business_items) > 0 THEN EXCLUDED.business_items
          ELSE companies.business_items
        END,
        match_status = EXCLUDED.match_status,
        raw_gov_data = COALESCE(EXCLUDED.raw_gov_data, companies.raw_gov_data),
        last_synced_at = NOW()
      RETURNING id
      `,
      [
        candidate.tax_id,
        candidate.official_name,
        candidate.entity_type,
        candidate.registration_status,
        candidate.representative,
        candidate.authorized_capital,
        candidate.paid_in_capital,
        candidate.established_date,
        candidate.registered_address,
        JSON.stringify(candidate.business_items ?? []),
        matchStatus,
        candidate.raw_gov_data ? JSON.stringify(candidate.raw_gov_data) : null,
      ]
    );
    return res.rows[0].id;
  }

  // 無統編（例如協會／基金會／外商 not_applicable）
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM companies WHERE tax_id IS NULL AND official_name = $1 LIMIT 1`,
    [candidate.official_name]
  );
  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }

  const inserted = await client.query<{ id: string }>(
    `
    INSERT INTO companies (
      tax_id, official_name, entity_type, registration_status,
      representative, authorized_capital, paid_in_capital,
      established_date, registered_address, business_items,
      match_status, raw_gov_data, last_synced_at
    ) VALUES (
      NULL, $1, $2, $3,
      $4, $5, $6,
      $7, $8, $9::jsonb,
      $10, $11::jsonb, NOW()
    )
    RETURNING id
    `,
    [
      candidate.official_name,
      candidate.entity_type,
      candidate.registration_status,
      candidate.representative,
      candidate.authorized_capital,
      candidate.paid_in_capital,
      candidate.established_date,
      candidate.registered_address,
      JSON.stringify(candidate.business_items ?? []),
      matchStatus,
      candidate.raw_gov_data ? JSON.stringify(candidate.raw_gov_data) : null,
    ]
  );
  return inserted.rows[0].id;
}

export class CardService {
  private async hydrateRelations(
    rows: RawCardRow[],
    options: ListCardsOptions = {}
  ): Promise<CardRecord[]> {
    if (rows.length === 0) return [];
    const cardIds = rows.map((r) => r.id);
    const includeImages = options.includeImages !== false;
    const includeTags = options.includeTags !== false;
    const includeNotes = options.includeNotes !== false;
    const includeGifts = options.includeGifts !== false;
    const includeIdentities = options.includeIdentities !== false;

    const [tagsRows, notesRows, giftsRows, identitiesRows] = await Promise.all([
      includeTags
        ? query<{ card_id: string; id: string; name: string; color: string }>(
            `
            SELECT ct.card_id, t.id, t.name, t.color
            FROM card_tags ct
            JOIN tags t ON ct.tag_id = t.id
            WHERE ct.card_id = ANY($1::uuid[])
            ORDER BY t.name ASC
            `,
            [cardIds]
          ).then((r) => r.rows)
        : Promise.resolve([]),
      includeNotes
        ? query<RawNoteRow>(
            `
            SELECT ${NOTE_COLUMNS_SQL}
            FROM card_notes
            WHERE card_id = ANY($1::uuid[])
            ORDER BY event_date DESC, created_at DESC
            `,
            [cardIds]
          ).then((r) => r.rows)
        : Promise.resolve([]),
      includeGifts
        ? query<RawGiftRow>(
            `
            SELECT ${buildGiftColumnsSql(includeImages)}
            FROM card_gifts
            WHERE card_id = ANY($1::uuid[])
            ORDER BY gift_date DESC, created_at DESC
            `,
            [cardIds]
          ).then((r) => r.rows)
        : Promise.resolve([]),
      includeIdentities
        ? query<RawIdentityRow>(
            `
            ${buildIdentitySelectSql(includeImages)}
            WHERE ci.card_id = ANY($1::uuid[])
            ORDER BY ci.is_historical ASC, ci.sort_order ASC, ci.created_at DESC
            `,
            [cardIds]
          ).then((r) => r.rows)
        : Promise.resolve([]),
    ]);

    const tagsMap = new Map<string, TagRecord[]>();
    for (const row of tagsRows) {
      const list = tagsMap.get(row.card_id) ?? [];
      list.push({ id: row.id, name: row.name, color: row.color });
      tagsMap.set(row.card_id, list);
    }

    const notesMap = new Map<string, CardNote[]>();
    for (const row of notesRows) {
      const list = notesMap.get(row.card_id) ?? [];
      list.push(mapNoteRow(row));
      notesMap.set(row.card_id, list);
    }

    const giftsMap = new Map<string, CardGift[]>();
    for (const row of giftsRows) {
      const list = giftsMap.get(row.card_id) ?? [];
      list.push(mapGiftRow(row));
      giftsMap.set(row.card_id, list);
    }

    const identitiesMap = new Map<string, CardIdentityRecord[]>();
    for (const row of identitiesRows) {
      const list = identitiesMap.get(row.card_id) ?? [];
      list.push(mapIdentityRow(row));
      identitiesMap.set(row.card_id, list);
    }

    return rows.map((row) => mapCardRow(row, tagsMap, notesMap, giftsMap, identitiesMap));
  }

  /**
   * 去重與同人偵測：比對同一用戶下相同「姓名＋公司」、同名聯絡人（跨公司多身份）、相同手機號碼或相同 Email
   */
  public async findDuplicates(params: {
    userId: string;
    fullName?: string | null;
    companyName?: string | null;
    phones?: PhoneEntry[];
    emails?: string[];
    excludeCardId?: string;
  }): Promise<DuplicateMatch[]> {
    const cleanName = params.fullName?.trim() || null;
    const cleanCompany = params.companyName?.trim() || null;
    const targetEmails = (params.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);
    const targetPhones = (params.phones ?? [])
      .map((p) => normalizePhoneDigits(p.number))
      .filter((digits) => digits.length >= 7);

    if (!cleanName && targetEmails.length === 0 && targetPhones.length === 0) {
      return [];
    }

    const conditions: string[] = [];
    const values: unknown[] = [params.userId];

    if (cleanName && cleanName.length >= 2) {
      values.push(cleanName);
      conditions.push(`LOWER(TRIM(full_name)) = LOWER($${values.length})`);
    } else if (cleanName && cleanCompany) {
      values.push(cleanName, cleanCompany);
      conditions.push(
        `(LOWER(TRIM(full_name)) = LOWER($${values.length - 1}) AND LOWER(TRIM(company_name)) = LOWER($${values.length}))`
      );
    }

    if (targetEmails.length > 0) {
      values.push(targetEmails);
      conditions.push(
        `EXISTS (SELECT 1 FROM jsonb_array_elements_text(emails) AS em WHERE LOWER(em) = ANY($${values.length}::text[]))`
      );
    }

    if (targetPhones.length > 0) {
      values.push(targetPhones);
      conditions.push(
        `EXISTS (SELECT 1 FROM jsonb_array_elements(phones) AS ph WHERE regexp_replace(ph->>'number', '\\D', '', 'g') = ANY($${values.length}::text[]))`
      );
    }

    if (conditions.length === 0) return [];

    let whereSql = `user_id = $1::uuid AND (${conditions.join(' OR ')})`;
    if (params.excludeCardId) {
      values.push(params.excludeCardId);
      whereSql += ` AND id <> $${values.length}::uuid`;
    }

    const res = await query<{
      id: string;
      full_name: string | null;
      company_name: string | null;
      phones: PhoneEntry[];
      emails: string[];
    }>(`SELECT id, full_name, company_name, phones, emails FROM cards WHERE ${whereSql} LIMIT 10`, values);

    const scored = res.rows.map((row) => {
      const reasons: string[] = [];
      let score = 0;

      const sameName = Boolean(
        cleanName && row.full_name?.trim().toLowerCase() === cleanName.toLowerCase()
      );
      const sameCompany = Boolean(
        cleanCompany && row.company_name?.trim().toLowerCase() === cleanCompany.toLowerCase()
      );

      if (sameName && sameCompany) {
        reasons.push('姓名與公司名稱完全相同');
        score += 100;
      } else if (sameName) {
        reasons.push('同名聯絡人（可併入為同一人的多張名片）');
        score += 40;
      }

      const rowEmails = (row.emails ?? []).map((e) => e.trim().toLowerCase());
      const matchedEmail = targetEmails.find((e) => rowEmails.includes(e));
      if (matchedEmail) {
        reasons.push(`相同 Email：${matchedEmail}`);
        score += 80;
      }

      const rowPhones = (row.phones ?? []).map((p) => normalizePhoneDigits(p.number));
      const matchedPhone = targetPhones.find((p) => rowPhones.includes(p));
      if (matchedPhone) {
        reasons.push(`相同電話號碼：${matchedPhone}`);
        score += 90;
      }

      return {
        score,
        match: {
          card_id: row.id,
          full_name: row.full_name,
          company_name: row.company_name,
          reasons: reasons.length > 0 ? reasons : ['疑似同一位聯絡人'],
        },
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.match);
  }

  private buildListCardsFilterSql(
    userId: string,
    filters: Pick<
      ListCardsQuery & { unsynced_only?: boolean },
      'q' | 'starred' | 'needs_review' | 'tag_id' | 'unsynced_only'
    >
  ): {
    whereClauses: string[];
    values: unknown[];
    orderBySql: string;
    hasSearchQuery: boolean;
  } {
    const whereClauses: string[] = ['c.user_id = $1::uuid'];
    const values: unknown[] = [userId];

    if (filters.unsynced_only) {
      whereClauses.push(`c.synced_to_phone_at IS NULL`);
    }

    if (filters.starred !== undefined) {
      values.push(filters.starred);
      whereClauses.push(`c.is_starred = $${values.length}`);
    }

    if (filters.needs_review !== undefined) {
      values.push(filters.needs_review);
      whereClauses.push(`c.needs_review = $${values.length}`);
    }

    if (filters.tag_id) {
      values.push(filters.tag_id);
      whereClauses.push(
        `EXISTS (SELECT 1 FROM card_tags ct WHERE ct.card_id = c.id AND ct.tag_id = $${values.length}::uuid)`
      );
    }

    let orderBySql = 'c.is_starred DESC, c.updated_at DESC, c.id DESC';
    let hasSearchQuery = false;

    if (filters.q && filters.q.trim().length > 0) {
      hasSearchQuery = true;
      const q = filters.q.trim();
      values.push(q);
      const qIdx = values.length;
      values.push(`%${q}%`);
      const likeIdx = values.length;

      whereClauses.push(`(
        c.full_name ILIKE $${likeIdx}
        OR c.english_name ILIKE $${likeIdx}
        OR c.nickname ILIKE $${likeIdx}
        OR c.memo ILIKE $${likeIdx}
        OR c.company_name ILIKE $${likeIdx}
        OR c.company_tax_id ILIKE $${likeIdx}
        OR c.met_at ILIKE $${likeIdx}
        OR c.raw_ocr_text ILIKE $${likeIdx}
        OR comp.official_name ILIKE $${likeIdx}
        OR comp.representative ILIKE $${likeIdx}
        OR comp.tax_id ILIKE $${likeIdx}
        OR c.full_name % $${qIdx}
        OR c.company_name % $${qIdx}
        OR comp.representative % $${qIdx}
        OR EXISTS (
          SELECT 1
          FROM card_identities ci
          LEFT JOIN companies icomp ON ci.company_id = icomp.id
          WHERE ci.card_id = c.id
            AND (
              ci.company_name ILIKE $${likeIdx}
              OR ci.company_tax_id ILIKE $${likeIdx}
              OR icomp.official_name ILIKE $${likeIdx}
              OR icomp.representative ILIKE $${likeIdx}
            )
        )
      )`);

      orderBySql = `
        GREATEST(
          COALESCE(similarity(c.full_name, $${qIdx}), 0),
          COALESCE(similarity(c.english_name, $${qIdx}), 0),
          COALESCE(similarity(c.company_name, $${qIdx}), 0),
          COALESCE(similarity(comp.representative, $${qIdx}), 0),
          COALESCE(similarity(c.met_at, $${qIdx}), 0)
        ) DESC,
        c.is_starred DESC,
        c.updated_at DESC,
        c.id DESC
      `;
    }

    return { whereClauses, values, orderBySql, hasSearchQuery };
  }

  /**
   * 多維度 pg_trgm 模糊搜尋與篩選（嚴格依 user_id 隔離）
   */
  public async listCards(
    userId: string,
    filters: ListCardsQuery & { unsynced_only?: boolean },
    options: ListCardsOptions = {}
  ): Promise<{
    items: CardRecord[];
    total: number;
  }> {
    const { whereClauses, values, orderBySql } = this.buildListCardsFilterSql(userId, filters);
    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const includeImages = options.includeImages !== false;

    const limitIdx = values.length + 1;
    const offsetIdx = values.length + 2;
    const listRes = await query<RawCardRow>(
      `${buildCardSelectSql(includeImages, true)} ${whereSql} ORDER BY ${orderBySql} LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...values, filters.limit, filters.offset]
    );

    let total = 0;
    if (listRes.rows.length > 0) {
      total = Number(listRes.rows[0].total_count ?? listRes.rows.length);
    } else if (filters.offset > 0) {
      const countRes = await query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM cards c LEFT JOIN companies comp ON c.company_id = comp.id ${whereSql}`,
        values
      );
      total = Number(countRes.rows[0]?.total ?? 0);
    }

    const items = await this.hydrateRelations(listRes.rows, options);
    return {
      items,
      total,
    };
  }

  /**
   * 大資料集微秒精準 Keyset 分頁批次迭代器（供串流匯出 VCF / CSV / XLSX / JSON 備份使用，記憶體常駐 O(batchSize)）
   */
  public async *iterateCardsKeyset(
    userId: string,
    filters: Pick<
      ListCardsQuery & { unsynced_only?: boolean },
      'q' | 'starred' | 'needs_review' | 'tag_id' | 'unsynced_only'
    > = {},
    options: KeysetIterateOptions = {}
  ): AsyncGenerator<CardRecord[], void, undefined> {
    const batchSize = Math.max(20, Math.min(500, options.batchSize ?? 200));
    const maxTotal = Math.max(batchSize, options.maxTotal ?? 50_000);
    const includeImages = options.includeImages !== false;

    const { whereClauses, values, orderBySql, hasSearchQuery } = this.buildListCardsFilterSql(
      userId,
      filters
    );

    let yieldedTotal = 0;

    if (hasSearchQuery) {
      // 有關鍵字搜尋時保留 similarity 排序，改用分批 OFFSET 串流
      const whereSql = `WHERE ${whereClauses.join(' AND ')}`;
      let offset = 0;
      while (yieldedTotal < maxTotal) {
        const remaining = maxTotal - yieldedTotal;
        const pageSize = Math.min(batchSize, remaining);
        const limitIdx = values.length + 1;
        const offsetIdx = values.length + 2;
        const pageRes = await query<RawCardRow>(
          `${buildCardSelectSql(includeImages, false, false)} ${whereSql} ORDER BY ${orderBySql} LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
          [...values, pageSize, offset]
        );
        if (pageRes.rows.length === 0) break;
        const hydrated = await this.hydrateRelations(pageRes.rows, options);
        yield hydrated;
        yieldedTotal += pageRes.rows.length;
        if (pageRes.rows.length < pageSize) break;
        offset += pageRes.rows.length;
      }
      return;
    }

    // 標準匯出／備份：使用 PostgreSQL 原生三元組 Keyset 游標 (is_starred, updated_at, id)，O(log N) 永不隨頁數變慢
    let cursor: { isStarred: boolean; updatedAtUs: string; id: string } | null = null;
    while (yieldedTotal < maxTotal) {
      const remaining = maxTotal - yieldedTotal;
      const pageSize = Math.min(batchSize, remaining);
      const pageClauses = [...whereClauses];
      const pageValues = [...values];

      if (cursor) {
        pageValues.push(cursor.isStarred, cursor.updatedAtUs, cursor.id);
        const sIdx = pageValues.length - 2;
        const uIdx = pageValues.length - 1;
        const idIdx = pageValues.length;
        pageClauses.push(
          `(c.is_starred, c.updated_at, c.id) < ($${sIdx}::boolean, $${uIdx}::timestamptz, $${idIdx}::uuid)`
        );
      }

      const limitIdx = pageValues.length + 1;
      pageValues.push(pageSize);
      const whereSql = `WHERE ${pageClauses.join(' AND ')}`;

      const pageRes = await query<RawCardRow>(
        `${buildCardSelectSql(includeImages, false, true)} ${whereSql} ORDER BY c.is_starred DESC, c.updated_at DESC, c.id DESC LIMIT $${limitIdx}`,
        pageValues
      );

      if (pageRes.rows.length === 0) break;
      const lastRow = pageRes.rows[pageRes.rows.length - 1];
      cursor = {
        isStarred: Boolean(lastRow.is_starred),
        updatedAtUs: lastRow.updated_at_us ?? toIsoString(lastRow.updated_at),
        id: lastRow.id,
      };

      const hydrated = await this.hydrateRelations(pageRes.rows, options);
      yield hydrated;
      yieldedTotal += pageRes.rows.length;
      if (pageRes.rows.length < pageSize) break;
    }
  }

  public async getCardById(userId: string, id: string): Promise<CardRecord | null> {
    // 單筆查詢將名片主檔與關聯（標籤／互動／禮品／多身份名片）全部平行查詢，將 2 次跨區往返壓縮為 1 次
    const [cardRes, tagsRes, notesRes, giftsRes, identitiesRes] = await Promise.all([
      query<RawCardRow>(
        `${CARD_SELECT_SQL} WHERE c.id = $1::uuid AND c.user_id = $2::uuid`,
        [id, userId]
      ),
      query<{ card_id: string; id: string; name: string; color: string }>(
        `
        SELECT ct.card_id, t.id, t.name, t.color
        FROM card_tags ct
        INNER JOIN tags t ON t.id = ct.tag_id
        WHERE ct.card_id = $1::uuid
        ORDER BY t.name ASC
        `,
        [id]
      ),
      query<RawNoteRow>(
        `
        SELECT ${NOTE_COLUMNS_SQL}
        FROM card_notes
        WHERE card_id = $1::uuid
        ORDER BY event_date DESC, created_at DESC
        `,
        [id]
      ),
      query<RawGiftRow>(
        `
        SELECT ${buildGiftColumnsSql(true)}
        FROM card_gifts
        WHERE card_id = $1::uuid
        ORDER BY gift_date DESC, created_at DESC
        `,
        [id]
      ),
      query<RawIdentityRow>(
        `
        ${IDENTITY_SELECT_SQL}
        WHERE ci.card_id = $1::uuid
        ORDER BY ci.is_historical ASC, ci.sort_order ASC, ci.created_at DESC
        `,
        [id]
      ),
    ]);

    const row = cardRes.rows[0];
    if (!row) return null;

    const tagsMap = new Map<string, TagRecord[]>([
      [row.id, tagsRes.rows.map((r) => ({ id: r.id, name: r.name, color: r.color }))],
    ]);
    const notesMap = new Map<string, CardNote[]>([[row.id, notesRes.rows.map(mapNoteRow)]]);
    const giftsMap = new Map<string, CardGift[]>([[row.id, giftsRes.rows.map(mapGiftRow)]]);
    const identitiesMap = new Map<string, CardIdentityRecord[]>([
      [row.id, identitiesRes.rows.map(mapIdentityRow)],
    ]);

    return mapCardRow(row, tagsMap, notesMap, giftsMap, identitiesMap);
  }

  /**
   * 交易安全建檔：將 companies upsert + cards insert + card_tags 寫入包在同一個 BEGIN/COMMIT/ROLLBACK 交易中
   */
  public async createCard(
    userId: string,
    input: CreateCardInput
  ): Promise<{
    card: CardRecord;
    duplicates: DuplicateMatch[];
  }> {
    let selectedCompany: CandidateCompany | null = input.selected_company ?? null;
    let candidateCompanies: CandidateCompany[] = input.candidate_companies ?? [];
    let matchStatus: CompanyMatchStatus = input.company_match_status ?? 'unmatched';

    // 若未帶入已查好的商工資料且未明確略過，於寫入交易前先呼叫經濟部雙軌查詢
    if (!selectedCompany && !input.skip_moea_lookup && (input.company_tax_id || input.company_name)) {
      const moea = await moeaGcisService.enrich({
        taxId: input.company_tax_id,
        companyName: input.company_name,
        address: input.address,
        fullName: input.full_name,
      });
      selectedCompany = moea.selected;
      candidateCompanies = moea.candidates;
      matchStatus = moea.match_status;
    }

    const duplicates = await this.findDuplicates({
      userId,
      fullName: input.full_name,
      companyName: input.company_name,
      phones: input.phones,
      emails: input.emails,
    });

    const computedNeedsReview =
      input.needs_review ||
      (input.ai_confidence !== null && input.ai_confidence < 0.75) ||
      matchStatus === 'ambiguous' ||
      duplicates.length > 0;

    const card = await withTransaction(async (client) => {
      let companyId: string | null = null;
      let companyRecord: CompanyRecord | null = null;
      if (selectedCompany) {
        companyId = await upsertCompanyInTx(client, selectedCompany, matchStatus);
        const compRes = await client.query<{
          comp_id: string;
          comp_tax_id: string | null;
          comp_official_name: string;
          comp_entity_type: CompanyRecord['entity_type'];
          comp_registration_status: string | null;
          comp_representative: string | null;
          comp_authorized_capital: string | number | null;
          comp_paid_in_capital: string | number | null;
          comp_established_date: Date | string | null;
          comp_registered_address: string | null;
          comp_business_items: string[] | null;
          comp_match_status: CompanyMatchStatus;
          comp_last_synced_at: Date | string | null;
          comp_created_at: Date | string;
          comp_updated_at: Date | string;
        }>(
          `
          SELECT
            id AS comp_id, tax_id AS comp_tax_id, official_name AS comp_official_name,
            entity_type AS comp_entity_type, registration_status AS comp_registration_status,
            representative AS comp_representative, authorized_capital AS comp_authorized_capital,
            paid_in_capital AS comp_paid_in_capital, established_date AS comp_established_date,
            registered_address AS comp_registered_address, business_items AS comp_business_items,
            match_status AS comp_match_status, last_synced_at AS comp_last_synced_at,
            created_at AS comp_created_at, updated_at AS comp_updated_at
          FROM companies
          WHERE id = $1::uuid
          LIMIT 1
          `,
          [companyId]
        );
        if (compRes.rows[0]) {
          companyRecord = mapCompanyFromJoined(compRes.rows[0]);
        }
      }

      const resolvedTaxId = input.company_tax_id ?? selectedCompany?.tax_id ?? null;

      const cardRes = await client.query<RawCardRow>(
        `
        INSERT INTO cards (
          user_id, company_id, referrer_id, full_name, english_name, nickname,
          titles, department, company_name, company_sort_name, company_tax_id,
          phones, emails, social_links, website, address, extra_addresses,
          front_image_url, back_image_url, crop_corners,
          met_at, industry_category, candidate_companies,
          raw_ocr_text, ai_confidence, is_starred, needs_review,
          birthday, birthday_year_known, personal_preferences, memo
        ) VALUES (
          $1::uuid, $2, $3, $4, $5, $6,
          $7::jsonb, $8, $9, $10, $11,
          $12::jsonb, $13::jsonb, $14::jsonb, $15, $16, $17::jsonb,
          $18, $19, $20::jsonb,
          $21, $22, $23::jsonb,
          $24, $25, $26, $27,
          $28::date, $29, $30, $31
        )
        RETURNING ${CARD_BASE_COLUMNS_SQL}
        `,
        [
          userId,
          companyId,
          input.referrer_id ?? null,
          input.full_name ?? null,
          input.english_name ?? null,
          input.nickname ?? null,
          JSON.stringify(input.titles ?? []),
          input.department ?? null,
          input.company_name ?? null,
          input.company_sort_name ?? null,
          resolvedTaxId,
          JSON.stringify(input.phones ?? []),
          JSON.stringify(input.emails ?? []),
          JSON.stringify(input.social_links ?? { line: null, linkedin: null, wechat: null }),
          input.website ?? null,
          input.address ?? null,
          JSON.stringify(input.extra_addresses ?? []),
          input.front_image_url ?? null,
          input.back_image_url ?? null,
          input.crop_corners ? JSON.stringify(input.crop_corners) : null,
          input.met_at ?? null,
          input.industry_category ?? null,
          JSON.stringify(candidateCompanies),
          input.raw_ocr_text ?? null,
          input.ai_confidence ?? null,
          input.is_starred ?? false,
          computedNeedsReview,
          input.birthday ?? null,
          input.birthday_year_known ?? true,
          input.personal_preferences ?? null,
          input.memo ?? null,
        ]
      );

      const insertedRow = cardRes.rows[0];
      let insertedTags: TagRecord[] = [];
      if (input.tag_ids && input.tag_ids.length > 0) {
        const tagRes = await client.query<{ id: string; name: string; color: string }>(
          `
          WITH inserted AS (
            INSERT INTO card_tags (card_id, tag_id)
            SELECT $1::uuid, t.id
            FROM tags t
            WHERE t.user_id = $2::uuid AND t.id = ANY($3::uuid[])
            ON CONFLICT DO NOTHING
            RETURNING tag_id
          )
          SELECT t.id, t.name, t.color
          FROM inserted i
          JOIN tags t ON t.id = i.tag_id
          ORDER BY t.name ASC
          `,
          [insertedRow.id, userId, input.tag_ids]
        );
        insertedTags = tagRes.rows;
      }

      let referrer: CardRecord['referrer'] = null;
      if (insertedRow.referrer_id) {
        const refRes = await client.query<{
          id: string;
          full_name: string | null;
          company_name: string | null;
        }>(
          `SELECT id, full_name, company_name FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
          [insertedRow.referrer_id, userId]
        );
        if (refRes.rows[0]) {
          referrer = refRes.rows[0];
        }
      }

      const emptyNotes = new Map<string, CardNote[]>();
      const emptyGifts = new Map<string, CardGift[]>();
      const emptyIdentities = new Map<string, CardIdentityRecord[]>();
      const tagsMap = new Map<string, TagRecord[]>([[insertedRow.id, insertedTags]]);
      const built = mapCardRow(insertedRow, tagsMap, emptyNotes, emptyGifts, emptyIdentities);
      built.company = companyRecord;
      built.referrer = referrer;
      return built;
    });

    return { card, duplicates };
  }

  /**
   * 交易安全更新名片欄位與標籤（若更新 selected_company 則一併 upsert companies）
   */
  public async updateCard(
    userId: string,
    id: string,
    input: UpdateCardInput
  ): Promise<CardRecord | null> {
    const buildUpdateColumns = (companyIdOverride?: string | null) => {
      const fields: string[] = [];
      const values: unknown[] = [];

      const pushField = (col: string, val: unknown, isJsonb = false) => {
        values.push(isJsonb && val !== null ? JSON.stringify(val) : val);
        fields.push(`${col} = $${values.length}${isJsonb ? '::jsonb' : ''}`);
      };

      if (companyIdOverride !== undefined) pushField('company_id', companyIdOverride);
      if (input.referrer_id !== undefined) pushField('referrer_id', input.referrer_id);
      if (input.full_name !== undefined) pushField('full_name', input.full_name);
      if (input.english_name !== undefined) pushField('english_name', input.english_name);
      if (input.nickname !== undefined) pushField('nickname', input.nickname);
      if (input.titles !== undefined) pushField('titles', input.titles, true);
      if (input.department !== undefined) pushField('department', input.department);
      if (input.company_name !== undefined) pushField('company_name', input.company_name);
      if (input.company_sort_name !== undefined) pushField('company_sort_name', input.company_sort_name);
      if (input.company_tax_id !== undefined) pushField('company_tax_id', input.company_tax_id);
      if (input.phones !== undefined) pushField('phones', input.phones, true);
      if (input.emails !== undefined) pushField('emails', input.emails, true);
      if (input.social_links !== undefined) pushField('social_links', input.social_links, true);
      if (input.website !== undefined) pushField('website', input.website);
      if (input.address !== undefined) pushField('address', input.address);
      if (input.extra_addresses !== undefined) pushField('extra_addresses', input.extra_addresses, true);
      if (input.front_image_url !== undefined) pushField('front_image_url', input.front_image_url);
      if (input.back_image_url !== undefined) pushField('back_image_url', input.back_image_url);
      if (input.crop_corners !== undefined) pushField('crop_corners', input.crop_corners, true);
      if (input.met_at !== undefined) pushField('met_at', input.met_at);
      if (input.industry_category !== undefined) pushField('industry_category', input.industry_category);
      if (input.candidate_companies !== undefined) {
        pushField('candidate_companies', input.candidate_companies, true);
      }
      if (input.raw_ocr_text !== undefined) pushField('raw_ocr_text', input.raw_ocr_text);
      if (input.ai_confidence !== undefined) pushField('ai_confidence', input.ai_confidence);
      if (input.is_starred !== undefined) pushField('is_starred', input.is_starred);
      if (input.needs_review !== undefined) pushField('needs_review', input.needs_review);
      if (input.birthday !== undefined) pushField('birthday', input.birthday);
      if (input.birthday_year_known !== undefined) {
        pushField('birthday_year_known', input.birthday_year_known);
      }
      if (input.personal_preferences !== undefined) {
        pushField('personal_preferences', input.personal_preferences);
      }
      if (input.memo !== undefined) {
        pushField('memo', input.memo);
      }
      return { fields, values };
    };

    const needsTx = input.selected_company !== undefined || input.tag_ids !== undefined;

    if (!needsTx) {
      // 極速單次原子 UPDATE 路徑（略過前置查詢與 BEGIN/COMMIT，將 7 次跨區往返壓縮為 2 次）
      const { fields, values } = buildUpdateColumns();
      if (fields.length > 0) {
        values.push(id, userId);
        const upd = await query<{ id: string }>(
          `UPDATE cards SET ${fields.join(', ')} WHERE id = $${values.length - 1}::uuid AND user_id = $${values.length}::uuid RETURNING id`,
          values
        );
        if (upd.rows.length === 0) return null;
      }
      return this.getCardById(userId, id);
    }

    // 涉及商工公司主檔或多對多標籤時，以輕量檢查＋完整交易確保一致性
    const existingRes = await query<{ id: string; company_id: string | null }>(
      `SELECT id, company_id FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
      [id, userId]
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    await withTransaction(async (client) => {
      let companyId = existing.company_id;

      if (input.selected_company) {
        companyId = await upsertCompanyInTx(
          client,
          input.selected_company,
          input.company_match_status ?? 'fuzzy_matched'
        );
      }

      const { fields, values } = buildUpdateColumns(
        input.selected_company !== undefined ? companyId : undefined
      );

      if (fields.length > 0) {
        values.push(id, userId);
        await client.query(
          `UPDATE cards SET ${fields.join(', ')} WHERE id = $${values.length - 1}::uuid AND user_id = $${values.length}::uuid`,
          values
        );
      }

      if (input.tag_ids !== undefined) {
        await client.query(`DELETE FROM card_tags WHERE card_id = $1::uuid`, [id]);
        if (input.tag_ids.length > 0) {
          await client.query(
            `
            INSERT INTO card_tags (card_id, tag_id)
            SELECT $1::uuid, UNNEST($2::uuid[])
            ON CONFLICT DO NOTHING
            `,
            [id, input.tag_ids]
          );
        }
      }
    });

    return this.getCardById(userId, id);
  }

  /**
   * 人工切換同名行號／候選商工公司（交易安全更新 companies 與 cards）
   */
  public async selectCandidateCompany(
    userId: string,
    cardId: string,
    candidate: CandidateCompany
  ): Promise<CardRecord | null> {
    const owned = await query<{ id: string }>(
      `SELECT id FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
      [cardId, userId]
    );
    if (owned.rows.length === 0) return null;

    await withTransaction(async (client) => {
      const companyId = await upsertCompanyInTx(client, candidate, 'exact');
      await client.query(
        `
        UPDATE cards
        SET company_id = $1::uuid,
            company_tax_id = COALESCE($2, company_tax_id),
            needs_review = FALSE
        WHERE id = $3::uuid AND user_id = $4::uuid
        `,
        [companyId, candidate.tax_id, cardId, userId]
      );
    });

    return this.getCardById(userId, cardId);
  }

  /**
   * 重新同步該名片的台灣經濟部商工登記情報
   */
  public async resyncCompany(userId: string, cardId: string): Promise<CardRecord | null> {
    const existingRes = await query<{
      id: string;
      company_id: string | null;
      company_tax_id: string | null;
      company_name: string | null;
      address: string | null;
      full_name: string | null;
    }>(
      `SELECT id, company_id, company_tax_id, company_name, address, full_name FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
      [cardId, userId]
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const moea = await moeaGcisService.enrich({
      taxId: existing.company_tax_id,
      companyName: existing.company_name,
      address: existing.address,
      fullName: existing.full_name,
      bypassCache: true,
    });

    await withTransaction(async (client) => {
      let companyId = existing.company_id;
      if (moea.selected) {
        companyId = await upsertCompanyInTx(client, moea.selected, moea.match_status);
      }
      await client.query(
        `
        UPDATE cards
        SET company_id = $1,
            company_tax_id = COALESCE($2, company_tax_id),
            candidate_companies = $3::jsonb
        WHERE id = $4::uuid AND user_id = $5::uuid
        `,
        [companyId, moea.selected?.tax_id ?? null, JSON.stringify(moea.candidates), cardId, userId]
      );
    });

    return this.getCardById(userId, cardId);
  }

  public async deleteCard(userId: string, id: string): Promise<boolean> {
    const res = await query(`DELETE FROM cards WHERE id = $1::uuid AND user_id = $2::uuid`, [
      id,
      userId,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  // --- 一人多張名片：多身份合併、升主卡與拆卡 (card_identities) ---

  /**
   * 掃描辨識後，將新名片併入既有聯絡人（支援「新增為附屬身份」或「覆蓋為主身份並保留舊名片為歷史身份」）
   */
  public async addIdentityToCard(
    userId: string,
    targetCardId: string,
    input: AddIdentityInput
  ): Promise<CardRecord | null> {
    const targetRes = await query<RawCardRow>(
      `SELECT * FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
      [targetCardId, userId]
    );
    const existing = targetRes.rows[0];
    if (!existing) return null;

    let selectedCompany: CandidateCompany | null = input.selected_company ?? null;
    let candidateCompanies: CandidateCompany[] = input.candidate_companies ?? [];
    let matchStatus: CompanyMatchStatus = input.company_match_status ?? 'unmatched';

    if (!selectedCompany && !input.skip_moea_lookup && (input.company_tax_id || input.company_name)) {
      const moea = await moeaGcisService.enrich({
        taxId: input.company_tax_id,
        companyName: input.company_name,
        address: input.address,
        fullName: input.full_name ?? existing.full_name,
      });
      selectedCompany = moea.selected;
      candidateCompanies = moea.candidates;
      matchStatus = moea.match_status;
    }

    await withTransaction(async (client) => {
      let newCompanyId: string | null = null;
      if (selectedCompany) {
        newCompanyId = await upsertCompanyInTx(client, selectedCompany, matchStatus);
      }

      const resolvedTaxId = input.company_tax_id ?? selectedCompany?.tax_id ?? null;
      const existingPhones = Array.isArray(existing.phones) ? existing.phones : [];
      const existingEmails = Array.isArray(existing.emails) ? existing.emails : [];
      const existingMobilePhones = existingPhones.filter((p) => p.type === 'mobile');
      const incomingMobilePhones = (input.phones ?? []).filter((p) => p.type === 'mobile');
      const mergedSocial = mergeSocialLinks(existing.social_links, input.social_links);
      const mergedEnglishName = existing.english_name || input.english_name || null;
      const mergedNickname = existing.nickname || input.nickname || null;
      const mergedOcr = mergeMultilineText(existing.raw_ocr_text, input.raw_ocr_text);

      if (input.mode === 'replace_primary') {
        const hasOldCardData = Boolean(
          existing.company_name ||
            existing.company_id ||
            existing.front_image_url ||
            existing.back_image_url ||
            (Array.isArray(existing.titles) && existing.titles.length > 0)
        );
        if (input.keep_old_as_historical && hasOldCardData) {
          await client.query(
            `
            INSERT INTO card_identities (
              card_id, company_id, company_name, company_tax_id,
              titles, department, phones, emails, website, address,
              front_image_url, back_image_url, industry_category,
              candidate_companies, is_historical
            ) VALUES (
              $1::uuid, $2, $3, $4,
              $5::jsonb, $6, $7::jsonb, $8::jsonb, $9, $10,
              $11, $12, $13,
              $14::jsonb, TRUE
            )
            `,
            [
              targetCardId,
              existing.company_id,
              existing.company_name,
              existing.company_tax_id,
              JSON.stringify(Array.isArray(existing.titles) ? existing.titles : []),
              existing.department,
              JSON.stringify(existingPhones),
              JSON.stringify(existingEmails),
              existing.website,
              existing.address,
              existing.front_image_url,
              existing.back_image_url,
              existing.industry_category,
              JSON.stringify(Array.isArray(existing.candidate_companies) ? existing.candidate_companies : []),
            ]
          );
        }

        const primaryPhones = mergePhonesUnique(input.phones ?? [], existingMobilePhones);
        const primaryEmails = mergeStringsUnique(input.emails ?? [], existingEmails);

        await client.query(
          `
          UPDATE cards
          SET company_id = $1,
              full_name = COALESCE($2, full_name),
              english_name = $3,
              nickname = $4,
              titles = $5::jsonb,
              department = $6,
              company_name = $7,
              company_tax_id = $8,
              phones = $9::jsonb,
              emails = $10::jsonb,
              social_links = $11::jsonb,
              website = $12,
              address = $13,
              front_image_url = COALESCE($14, front_image_url),
              back_image_url = COALESCE($15, back_image_url),
              industry_category = COALESCE($16, industry_category),
              candidate_companies = $17::jsonb,
              raw_ocr_text = $18,
              met_at = COALESCE(met_at, $19),
              memo = $20
          WHERE id = $21::uuid AND user_id = $22::uuid
          `,
          [
            newCompanyId,
            input.full_name ?? null,
            mergedEnglishName,
            mergedNickname,
            JSON.stringify(input.titles ?? []),
            input.department ?? null,
            input.company_name ?? null,
            resolvedTaxId,
            JSON.stringify(primaryPhones),
            JSON.stringify(primaryEmails),
            JSON.stringify(mergedSocial),
            input.website ?? null,
            input.address ?? null,
            input.front_image_url ?? null,
            input.back_image_url ?? null,
            input.industry_category ?? null,
            JSON.stringify(candidateCompanies),
            mergedOcr,
            input.met_at ?? null,
            mergeMultilineText(existing.memo, input.memo),
            targetCardId,
            userId,
          ]
        );
      } else {
        // mode === 'append'：將新名片加入 card_identities，並同步補齊個人共用資訊（手機／Email／社群／英文名）
        await client.query(
          `
          INSERT INTO card_identities (
            card_id, company_id, company_name, company_tax_id,
            titles, department, phones, emails, website, address,
            front_image_url, back_image_url, industry_category,
            candidate_companies, is_historical
          ) VALUES (
            $1::uuid, $2, $3, $4,
            $5::jsonb, $6, $7::jsonb, $8::jsonb, $9, $10,
            $11, $12, $13,
            $14::jsonb, FALSE
          )
          `,
          [
            targetCardId,
            newCompanyId,
            input.company_name ?? null,
            resolvedTaxId,
            JSON.stringify(input.titles ?? []),
            input.department ?? null,
            JSON.stringify(input.phones ?? []),
            JSON.stringify(input.emails ?? []),
            input.website ?? null,
            input.address ?? null,
            input.front_image_url ?? null,
            input.back_image_url ?? null,
            input.industry_category ?? null,
            JSON.stringify(candidateCompanies),
          ]
        );

        const updatedPrimaryPhones = mergePhonesUnique(
          existingPhones,
          existingPhones.length === 0 ? input.phones ?? [] : incomingMobilePhones
        );
        const updatedPrimaryEmails = mergeStringsUnique(existingEmails, input.emails ?? []);

        await client.query(
          `
          UPDATE cards
          SET english_name = $1,
              nickname = $2,
              phones = $3::jsonb,
              emails = $4::jsonb,
              social_links = $5::jsonb,
              raw_ocr_text = $6,
              memo = $7
          WHERE id = $8::uuid AND user_id = $9::uuid
          `,
          [
            mergedEnglishName,
            mergedNickname,
            JSON.stringify(updatedPrimaryPhones),
            JSON.stringify(updatedPrimaryEmails),
            JSON.stringify(mergedSocial),
            mergedOcr,
            mergeMultilineText(existing.memo, input.memo),
            targetCardId,
            userId,
          ]
        );
      }

      if (input.tag_ids && input.tag_ids.length > 0) {
        await client.query(
          `
          INSERT INTO card_tags (card_id, tag_id)
          SELECT $1::uuid, UNNEST($2::uuid[])
          ON CONFLICT DO NOTHING
          `,
          [targetCardId, input.tag_ids]
        );
      }
    });

    return this.getCardById(userId, targetCardId);
  }

  /**
   * 事後手動合併多張名片為同一人（單一交易內完整遷移附屬身份、禮品、互動紀錄、標籤與引薦關聯）
   */
  public async mergeCardsIntoPrimary(
    userId: string,
    primaryCardId: string,
    secondaryCardIds: string[]
  ): Promise<CardRecord | null> {
    const cleanSecondaryIds = Array.from(new Set(secondaryCardIds)).filter(
      (id) => id !== primaryCardId
    );
    if (cleanSecondaryIds.length === 0) {
      return this.getCardById(userId, primaryCardId);
    }

    const allIds = [primaryCardId, ...cleanSecondaryIds];
    // 僅讀取合併個人共用欄位所需之輕量欄位，避免把 Base64 圖片 TOAST 搬進 Node.js 記憶體
    const rowsRes = await query<{
      id: string;
      english_name: string | null;
      nickname: string | null;
      birthday: Date | string | null;
      birthday_year_known: boolean;
      personal_preferences: string | null;
      memo: string | null;
      met_at: string | null;
      is_starred: boolean;
      phones: PhoneEntry[];
      emails: string[];
      social_links: SocialLinks;
      raw_ocr_text: string | null;
    }>(
      `
      SELECT
        id, english_name, nickname, birthday, birthday_year_known,
        personal_preferences, memo, met_at, is_starred,
        phones, emails, social_links, raw_ocr_text
      FROM cards
      WHERE user_id = $1::uuid AND id = ANY($2::uuid[])
      `,
      [userId, allIds]
    );

    const primary = rowsRes.rows.find((r) => r.id === primaryCardId);
    if (!primary) return null;

    const secondaries = rowsRes.rows.filter((r) => r.id !== primaryCardId);
    if (secondaries.length === 0) {
      return this.getCardById(userId, primaryCardId);
    }
    const validSecondaryIds = secondaries.map((s) => s.id);

    await withTransaction(async (client) => {
      // 1. 以單次 set-based INSERT...SELECT 將副卡直接於 DB 內轉入 card_identities（零圖檔搬運）
      await client.query(
        `
        INSERT INTO card_identities (
          card_id, company_id, company_name, company_tax_id,
          titles, department, phones, emails, website, address,
          front_image_url, back_image_url, industry_category,
          candidate_companies, is_historical
        )
        SELECT
          $1::uuid, company_id, company_name, company_tax_id,
          titles, department, phones, emails, website, address,
          front_image_url, back_image_url, industry_category,
          candidate_companies, FALSE
        FROM cards
        WHERE user_id = $3::uuid
          AND id = ANY($2::uuid[])
          AND (
            company_name IS NOT NULL
            OR company_id IS NOT NULL
            OR front_image_url IS NOT NULL
            OR back_image_url IS NOT NULL
            OR jsonb_array_length(titles) > 0
            OR company_tax_id IS NOT NULL
            OR address IS NOT NULL
            OR website IS NOT NULL
            OR jsonb_array_length(phones) > 0
            OR jsonb_array_length(emails) > 0
          )
        `,
        [primaryCardId, validSecondaryIds, userId]
      );

      await client.query(
        `UPDATE card_identities SET card_id = $1::uuid WHERE card_id = ANY($2::uuid[])`,
        [primaryCardId, validSecondaryIds]
      );

      // 2. 完整遷移收送禮、互動紀錄、標籤與引薦人關聯
      await client.query(
        `UPDATE card_gifts SET card_id = $1::uuid WHERE card_id = ANY($2::uuid[])`,
        [primaryCardId, validSecondaryIds]
      );
      await client.query(
        `UPDATE card_notes SET card_id = $1::uuid WHERE card_id = ANY($2::uuid[])`,
        [primaryCardId, validSecondaryIds]
      );
      await client.query(
        `
        INSERT INTO card_tags (card_id, tag_id)
        SELECT $1::uuid, tag_id
        FROM card_tags
        WHERE card_id = ANY($2::uuid[])
        ON CONFLICT DO NOTHING
        `,
        [primaryCardId, validSecondaryIds]
      );
      await client.query(
        `
        UPDATE cards
        SET referrer_id = $1::uuid
        WHERE user_id = $3::uuid AND referrer_id = ANY($2::uuid[]) AND id <> $1::uuid
        `,
        [primaryCardId, validSecondaryIds, userId]
      );

      // 3. 合併個人共用欄位至主聯絡人
      let englishName = primary.english_name;
      let nickname = primary.nickname ?? null;
      let birthday = toDateOnlyString(primary.birthday);
      let birthdayYearKnown = primary.birthday_year_known !== false;
      let personalPreferences = primary.personal_preferences ?? null;
      let memo = primary.memo ?? null;
      let metAt = primary.met_at;
      let isStarred = Boolean(primary.is_starred);
      let phones = Array.isArray(primary.phones) ? [...primary.phones] : [];
      let emails = Array.isArray(primary.emails) ? [...primary.emails] : [];
      let socialLinks = mergeSocialLinks(primary.social_links, null);
      let rawOcrText = primary.raw_ocr_text;

      for (const sec of secondaries) {
        if (!englishName && sec.english_name) englishName = sec.english_name;
        if (!nickname && sec.nickname) nickname = sec.nickname;
        if (!birthday && sec.birthday) {
          birthday = toDateOnlyString(sec.birthday);
          birthdayYearKnown = sec.birthday_year_known !== false;
        }
        personalPreferences = mergeMultilineText(personalPreferences, sec.personal_preferences);
        memo = mergeMultilineText(memo, sec.memo);
        if (!metAt && sec.met_at) metAt = sec.met_at;
        if (sec.is_starred) isStarred = true;

        const secPhones = Array.isArray(sec.phones) ? sec.phones : [];
        const secMobilePhones = secPhones.filter((p) => p.type === 'mobile');
        phones = mergePhonesUnique(phones, phones.length === 0 ? secPhones : secMobilePhones);

        const secEmails = Array.isArray(sec.emails) ? sec.emails : [];
        emails = mergeStringsUnique(emails, secEmails);
        socialLinks = mergeSocialLinks(socialLinks, sec.social_links);
        rawOcrText = mergeMultilineText(rawOcrText, sec.raw_ocr_text);
      }

      await client.query(
        `
        UPDATE cards
        SET english_name = $1,
            nickname = $2,
            birthday = $3::date,
            birthday_year_known = $4,
            personal_preferences = $5,
            memo = $6,
            met_at = $7,
            is_starred = $8,
            phones = $9::jsonb,
            emails = $10::jsonb,
            social_links = $11::jsonb,
            raw_ocr_text = $12
        WHERE id = $13::uuid AND user_id = $14::uuid
        `,
        [
          englishName,
          nickname,
          birthday,
          birthdayYearKnown,
          personalPreferences,
          memo,
          metAt,
          isStarred,
          JSON.stringify(phones),
          JSON.stringify(emails),
          JSON.stringify(socialLinks),
          rawOcrText,
          primaryCardId,
          userId,
        ]
      );

      // 4. 刪除已合併的重複名片列
      await client.query(
        `DELETE FROM cards WHERE user_id = $1::uuid AND id = ANY($2::uuid[])`,
        [userId, validSecondaryIds]
      );
    });

    return this.getCardById(userId, primaryCardId);
  }

  /**
   * 將某張附屬身份名片升為主身份（與主卡公司／職稱／圖片互換，保留個人共用資產）
   */
  public async promoteIdentityToPrimary(
    userId: string,
    cardId: string,
    identityId: string
  ): Promise<CardRecord | null> {
    const swapped = await withTransaction(async (client) => {
      const cardRes = await client.query<RawCardRow>(
        `SELECT * FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
        [cardId, userId]
      );
      const primary = cardRes.rows[0];
      if (!primary) return false;

      const idRes = await client.query<RawIdentityRow>(
        `SELECT * FROM card_identities WHERE id = $1::uuid AND card_id = $2::uuid LIMIT 1`,
        [identityId, cardId]
      );
      const identity = idRes.rows[0];
      if (!identity) return false;

      const primaryPhones = Array.isArray(primary.phones) ? primary.phones : [];
      const identityPhones = Array.isArray(identity.phones) ? identity.phones : [];
      const primaryMobile = primaryPhones.filter((p) => p.type === 'mobile');
      const promotedPhones = mergePhonesUnique(identityPhones, primaryMobile);
      const primaryEmails = Array.isArray(primary.emails) ? primary.emails : [];
      const identityEmails = Array.isArray(identity.emails) ? identity.emails : [];
      const promotedEmails = identityEmails.length > 0 ? identityEmails : primaryEmails;

      // 將原主身份存回該 identity 列
      await client.query(
        `
        UPDATE card_identities
        SET company_id = $1,
            company_name = $2,
            company_tax_id = $3,
            titles = $4::jsonb,
            department = $5,
            phones = $6::jsonb,
            emails = $7::jsonb,
            website = $8,
            address = $9,
            front_image_url = $10,
            back_image_url = $11,
            industry_category = $12,
            candidate_companies = $13::jsonb,
            is_historical = FALSE
        WHERE id = $14::uuid AND card_id = $15::uuid
        `,
        [
          primary.company_id,
          primary.company_name,
          primary.company_tax_id,
          JSON.stringify(Array.isArray(primary.titles) ? primary.titles : []),
          primary.department,
          JSON.stringify(primaryPhones),
          JSON.stringify(primaryEmails),
          primary.website,
          primary.address,
          primary.front_image_url,
          primary.back_image_url,
          primary.industry_category,
          JSON.stringify(Array.isArray(primary.candidate_companies) ? primary.candidate_companies : []),
          identityId,
          cardId,
        ]
      );

      // 將目標身份升為主卡
      await client.query(
        `
        UPDATE cards
        SET company_id = $1,
            company_name = $2,
            company_tax_id = $3,
            titles = $4::jsonb,
            department = $5,
            phones = $6::jsonb,
            emails = $7::jsonb,
            website = $8,
            address = $9,
            front_image_url = $10,
            back_image_url = $11,
            industry_category = $12,
            candidate_companies = $13::jsonb
        WHERE id = $14::uuid AND user_id = $15::uuid
        `,
        [
          identity.company_id,
          identity.company_name,
          identity.company_tax_id,
          JSON.stringify(Array.isArray(identity.titles) ? identity.titles : []),
          identity.department,
          JSON.stringify(promotedPhones),
          JSON.stringify(promotedEmails),
          identity.website,
          identity.address,
          identity.front_image_url,
          identity.back_image_url,
          identity.industry_category,
          JSON.stringify(Array.isArray(identity.candidate_companies) ? identity.candidate_companies : []),
          cardId,
          userId,
        ]
      );

      return true;
    });

    if (!swapped) return null;
    return this.getCardById(userId, cardId);
  }

  /**
   * 將誤合併的附屬身份名片拆回獨立聯絡人
   */
  public async splitIdentityToNewCard(
    userId: string,
    cardId: string,
    identityId: string
  ): Promise<{ primary_card: CardRecord; new_card: CardRecord } | null> {
    const newCardId = await withTransaction(async (client) => {
      const cardRes = await client.query<RawCardRow>(
        `SELECT * FROM cards WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
        [cardId, userId]
      );
      const primary = cardRes.rows[0];
      if (!primary) return null;

      const idRes = await client.query<RawIdentityRow>(
        `SELECT * FROM card_identities WHERE id = $1::uuid AND card_id = $2::uuid LIMIT 1`,
        [identityId, cardId]
      );
      const identity = idRes.rows[0];
      if (!identity) return null;

      const inserted = await client.query<{ id: string }>(
        `
        INSERT INTO cards (
          user_id, company_id, full_name, english_name,
          titles, department, company_name, company_tax_id,
          phones, emails, social_links, website, address,
          front_image_url, back_image_url, industry_category,
          candidate_companies
        ) VALUES (
          $1::uuid, $2, $3, $4,
          $5::jsonb, $6, $7, $8,
          $9::jsonb, $10::jsonb, $11::jsonb, $12, $13,
          $14, $15, $16,
          $17::jsonb
        )
        RETURNING id
        `,
        [
          userId,
          identity.company_id,
          primary.full_name,
          primary.english_name,
          JSON.stringify(Array.isArray(identity.titles) ? identity.titles : []),
          identity.department,
          identity.company_name,
          identity.company_tax_id,
          JSON.stringify(Array.isArray(identity.phones) ? identity.phones : []),
          JSON.stringify(Array.isArray(identity.emails) ? identity.emails : []),
          JSON.stringify(primary.social_links ?? { line: null, linkedin: null, wechat: null }),
          identity.website,
          identity.address,
          identity.front_image_url,
          identity.back_image_url,
          identity.industry_category,
          JSON.stringify(Array.isArray(identity.candidate_companies) ? identity.candidate_companies : []),
        ]
      );

      await client.query(`DELETE FROM card_identities WHERE id = $1::uuid AND card_id = $2::uuid`, [
        identityId,
        cardId,
      ]);

      return inserted.rows[0].id;
    });

    if (!newCardId) return null;
    const [primaryCard, newCard] = await Promise.all([
      this.getCardById(userId, cardId),
      this.getCardById(userId, newCardId),
    ]);
    if (!primaryCard || !newCard) return null;
    return { primary_card: primaryCard, new_card: newCard };
  }

  /**
   * 刪除單一附屬身份名片（單次原子 DELETE ... USING cards 驗權並刪除）
   */
  public async deleteIdentity(
    userId: string,
    cardId: string,
    identityId: string
  ): Promise<CardRecord | null> {
    const delRes = await query(
      `
      DELETE FROM card_identities ci
      USING cards c
      WHERE ci.id = $1::uuid AND ci.card_id = $2::uuid
        AND c.id = ci.card_id AND c.user_id = $3::uuid
      `,
      [identityId, cardId, userId]
    );
    if ((delRes.rowCount ?? 0) === 0) return null;
    return this.getCardById(userId, cardId);
  }

  public async markCardsSyncedToPhone(userId: string, cardIds?: string[]): Promise<number> {
    const res =
      cardIds && cardIds.length > 0
        ? await query(
            `UPDATE cards SET synced_to_phone_at = NOW() WHERE user_id = $1::uuid AND id = ANY($2::uuid[])`,
            [userId, cardIds]
          )
        : await query(
            `UPDATE cards SET synced_to_phone_at = NOW() WHERE user_id = $1::uuid AND synced_to_phone_at IS NULL`,
            [userId]
          );
    return res.rowCount ?? 0;
  }

  /**
   * 批次交易安全匯入（供 .vcf 舊名片搬家使用：分批 UNNEST 多列批次寫入，將 N×(1+T) 次 RTT 壓縮為每 200 筆 2 次）
   */
  public async importCardsBatch(
    userId: string,
    cardsToImport: CreateCardInput[],
    tagIds: string[] = []
  ): Promise<{ imported: number; skipped: number }> {
    const validCards: CreateCardInput[] = [];
    let skipped = 0;
    for (const item of cardsToImport) {
      if (!item.full_name && !item.company_name && item.phones.length === 0) {
        skipped += 1;
      } else {
        validCards.push(item);
      }
    }

    if (validCards.length === 0) {
      return { imported: 0, skipped };
    }

    const cleanTagIds = Array.from(new Set(tagIds));
    const batches = chunkArray(validCards, 200);
    let imported = 0;

    await withTransaction(async (client) => {
      for (const batch of batches) {
        const inserted = await client.query<{ id: string }>(
          `
          INSERT INTO cards (
            user_id, full_name, english_name, titles, department,
            company_name, company_tax_id, phones, emails,
            social_links, website, address, met_at,
            raw_ocr_text, birthday, birthday_year_known, personal_preferences
          )
          SELECT
            $1::uuid, u.full_name, u.english_name, u.titles, u.department,
            u.company_name, u.company_tax_id, u.phones, u.emails,
            u.social_links, u.website, u.address, u.met_at,
            u.raw_ocr_text, u.birthday, u.birthday_year_known, u.personal_preferences
          FROM UNNEST(
            $2::text[], $3::text[], $4::jsonb[], $5::text[],
            $6::text[], $7::text[], $8::jsonb[], $9::jsonb[],
            $10::jsonb[], $11::text[], $12::text[], $13::text[],
            $14::text[], $15::date[], $16::boolean[], $17::text[]
          ) AS u(
            full_name, english_name, titles, department,
            company_name, company_tax_id, phones, emails,
            social_links, website, address, met_at,
            raw_ocr_text, birthday, birthday_year_known, personal_preferences
          )
          RETURNING id
          `,
          [
            userId,
            batch.map((i) => i.full_name ?? null),
            batch.map((i) => i.english_name ?? null),
            batch.map((i) => JSON.stringify(i.titles ?? [])),
            batch.map((i) => i.department ?? null),
            batch.map((i) => i.company_name ?? null),
            batch.map((i) => i.company_tax_id ?? null),
            batch.map((i) => JSON.stringify(i.phones ?? [])),
            batch.map((i) => JSON.stringify(i.emails ?? [])),
            batch.map((i) =>
              JSON.stringify(i.social_links ?? { line: null, linkedin: null, wechat: null })
            ),
            batch.map((i) => i.website ?? null),
            batch.map((i) => i.address ?? null),
            batch.map((i) => i.met_at ?? null),
            batch.map((i) => i.raw_ocr_text ?? null),
            batch.map((i) => i.birthday ?? null),
            batch.map((i) => i.birthday_year_known ?? true),
            batch.map((i) => i.personal_preferences ?? null),
          ]
        );

        const insertedIds = inserted.rows.map((r) => r.id);
        imported += insertedIds.length;

        if (cleanTagIds.length > 0 && insertedIds.length > 0) {
          await client.query(
            `
            INSERT INTO card_tags (card_id, tag_id)
            SELECT cid, t.id
            FROM UNNEST($1::uuid[]) AS cid
            CROSS JOIN tags t
            WHERE t.user_id = $2::uuid AND t.id = ANY($3::uuid[])
            ON CONFLICT DO NOTHING
            `,
            [insertedIds, userId, cleanTagIds]
          );
        }
      }
    });

    return { imported, skipped };
  }

  // --- 互動跟進紀錄 (card_notes) ---

  public async addNote(cardId: string, input: CreateNoteInput): Promise<CardNote> {
    const res = await query<RawNoteRow>(
      `
      INSERT INTO card_notes (card_id, note_type, content, event_date, next_followup_date)
      VALUES ($1::uuid, $2, $3, COALESCE($4::date, CURRENT_DATE), $5::date)
      RETURNING ${NOTE_COLUMNS_SQL}
      `,
      [cardId, input.note_type, input.content, input.event_date ?? null, input.next_followup_date ?? null]
    );
    return mapNoteRow(res.rows[0]);
  }

  /**
   * 單輪原子 SQL：同時確認名片歸屬 userId 並新增互動紀錄（省去前置 5 表 getCardById 與 1 次 RTT）
   */
  public async addNoteForUser(
    userId: string,
    cardId: string,
    input: CreateNoteInput
  ): Promise<CardNote | null> {
    const res = await query<RawNoteRow>(
      `
      INSERT INTO card_notes (card_id, note_type, content, event_date, next_followup_date)
      SELECT c.id, $3, $4, COALESCE($5::date, CURRENT_DATE), $6::date
      FROM cards c
      WHERE c.id = $1::uuid AND c.user_id = $2::uuid
      RETURNING ${NOTE_COLUMNS_SQL}
      `,
      [
        cardId,
        userId,
        input.note_type,
        input.content,
        input.event_date ?? null,
        input.next_followup_date ?? null,
      ]
    );
    return res.rows[0] ? mapNoteRow(res.rows[0]) : null;
  }

  public async deleteNote(cardId: string, noteId: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM card_notes WHERE id = $1::uuid AND card_id = $2::uuid`,
      [noteId, cardId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  /**
   * 單輪 CTE 原子刪除：一次確認名片歸屬並刪除互動紀錄
   */
  public async deleteNoteForUser(
    userId: string,
    cardId: string,
    noteId: string
  ): Promise<'deleted' | 'not_found_card' | 'not_found_note'> {
    const res = await query<{ card_exists: boolean; deleted: boolean }>(
      `
      WITH target_card AS (
        SELECT id FROM cards WHERE id = $1::uuid AND user_id = $2::uuid
      ),
      deleted_note AS (
        DELETE FROM card_notes n
        USING target_card tc
        WHERE n.id = $3::uuid AND n.card_id = tc.id
        RETURNING n.id
      )
      SELECT
        EXISTS (SELECT 1 FROM target_card) AS card_exists,
        EXISTS (SELECT 1 FROM deleted_note) AS deleted
      `,
      [cardId, userId, noteId]
    );
    const row = res.rows[0];
    if (!row?.card_exists) return 'not_found_card';
    return row.deleted ? 'deleted' : 'not_found_note';
  }

  // --- 標籤系統 (tags & card_tags，依用戶隔離) ---

  public async listTags(userId: string): Promise<TagRecord[]> {
    const res = await query<{
      id: string;
      name: string;
      color: string;
      card_count: string;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `
      SELECT t.*, COUNT(ct.card_id)::text AS card_count
      FROM tags t
      LEFT JOIN card_tags ct ON t.id = ct.tag_id
      WHERE t.user_id = $1::uuid
      GROUP BY t.id
      ORDER BY t.name ASC
      `,
      [userId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      card_count: Number(r.card_count),
      created_at: toIsoString(r.created_at),
      updated_at: toIsoString(r.updated_at),
    }));
  }

  public async createTag(userId: string, input: CreateTagInput): Promise<TagRecord> {
    const res = await query<{
      id: string;
      name: string;
      color: string;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `
      INSERT INTO tags (user_id, name, color)
      VALUES ($1::uuid, $2, $3)
      RETURNING *
      `,
      [userId, input.name, input.color]
    );

    const row = res.rows[0];
    return {
      id: row.id,
      name: row.name,
      color: row.color,
      card_count: 0,
      created_at: toIsoString(row.created_at),
      updated_at: toIsoString(row.updated_at),
    };
  }

  public async deleteTag(userId: string, id: string): Promise<boolean> {
    const res = await query(`DELETE FROM tags WHERE id = $1::uuid AND user_id = $2::uuid`, [
      id,
      userId,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  /**
   * 單輪原子 SQL：將多張名片一次批次加入指定分組標籤（嚴格隔離 user_id）
   */
  public async addTagsToCardsBatch(
    userId: string,
    cardIds: string[],
    tagIds: string[]
  ): Promise<{ added: number }> {
    const cleanCardIds = Array.from(new Set(cardIds));
    const cleanTagIds = Array.from(new Set(tagIds));
    if (cleanCardIds.length === 0 || cleanTagIds.length === 0) {
      return { added: 0 };
    }
    const res = await query(
      `
      INSERT INTO card_tags (card_id, tag_id)
      SELECT c.id, t.id
      FROM cards c
      CROSS JOIN tags t
      WHERE c.user_id = $1::uuid
        AND c.id = ANY($2::uuid[])
        AND t.user_id = $1::uuid
        AND t.id = ANY($3::uuid[])
      ON CONFLICT DO NOTHING
      `,
      [userId, cleanCardIds, cleanTagIds]
    );
    return { added: res.rowCount ?? 0 };
  }
}

export const cardService = new CardService();
