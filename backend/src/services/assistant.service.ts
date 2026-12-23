import { query } from '../db/pool.js';
import { buildYearDateRange } from './gift.service.js';
import type {
  CardGift,
  CardIdentityRecord,
  CardNote,
  GiftDirection,
  PhoneEntry,
  SocialLinks,
} from '../types/index.js';

/**
 * 專為 AI 助理（MCP / Muse）最佳化的超精簡回傳工具：
 * 1. 嚴格剔除所有 null / 空字串 / 空陣列 / Base64 圖片 / 圖片 URL / OCR 原文 / 經濟部原始 JSON
 * 2. 以最短鍵名與扁平結構輸出，單筆摘要僅約 60~90 Tokens，較完整 API 省下 85%~90% Token
 */
export function stripEmpty<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0) {
      continue;
    }
    out[k] = v;
  }
  return out as Partial<T>;
}

export function formatPhoneCompact(phones: PhoneEntry[] | null | undefined): string[] {
  if (!Array.isArray(phones)) return [];
  const res: string[] = [];
  for (const p of phones) {
    if (!p?.number) continue;
    const ext = p.ext ? `#${p.ext}` : '';
    const prefix = p.type === 'mobile' ? '手機:' : p.type === 'fax' ? '傳真:' : '';
    res.push(`${prefix}${p.number}${ext}`);
  }
  return res;
}

export function formatCapitalWan(val: number | string | null | undefined): string | undefined {
  if (val === null || val === undefined) return undefined;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const wan = Math.round(num / 10_000);
  if (wan >= 10_000) {
    return `${(wan / 10_000).toFixed(wan % 10_000 === 0 ? 0 : 1)}億元`;
  }
  return `${wan.toLocaleString('en-US')}萬元`;
}

export function computeBirthdayOffsetDays(
  birthdayIso: string,
  nowDate: Date = new Date()
): { offsetDays: number; monthDay: string } | null {
  const match = birthdayIso.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // 以台灣時區 (UTC+8) 計算當日，避免跨午夜誤差
  const taipeiNow = new Date(nowDate.getTime() + 8 * 60 * 60 * 1000);
  const todayUtc = Date.UTC(
    taipeiNow.getUTCFullYear(),
    taipeiNow.getUTCMonth(),
    taipeiNow.getUTCDate()
  );

  let bestOffset = Number.POSITIVE_INFINITY;
  for (const yr of [
    taipeiNow.getUTCFullYear() - 1,
    taipeiNow.getUTCFullYear(),
    taipeiNow.getUTCFullYear() + 1,
  ]) {
    const candUtc = Date.UTC(yr, month - 1, day);
    const diff = Math.round((candUtc - todayUtc) / 86_400_000);
    if (Math.abs(diff) < Math.abs(bestOffset)) {
      bestOffset = diff;
    }
  }

  return {
    offsetDays: bestOffset,
    monthDay: `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function toDateStr(val: Date | string | null | undefined): string | undefined {
  if (!val) return undefined;
  return val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
}

interface SearchCardRow {
  id: string;
  full_name: string | null;
  english_name: string | null;
  nickname: string | null;
  titles: string[];
  company_name: string | null;
  company_tax_id: string | null;
  phones: PhoneEntry[];
  emails: string[];
  is_starred: boolean;
  tags: string[];
  identities_count: number;
  total_count: string;
}

interface DetailCardRow {
  id: string;
  full_name: string | null;
  english_name: string | null;
  nickname: string | null;
  titles: string[];
  department: string | null;
  company_name: string | null;
  company_tax_id: string | null;
  phones: PhoneEntry[];
  emails: string[];
  social_links: SocialLinks;
  website: string | null;
  address: string | null;
  met_at: string | null;
  industry_category: string | null;
  is_starred: boolean;
  birthday: Date | string | null;
  birthday_year_known: boolean;
  personal_preferences: string | null;
  memo: string | null;
  referrer_name: string | null;
  referrer_company: string | null;
  comp_official_name: string | null;
  comp_tax_id: string | null;
  comp_entity_type: string | null;
  comp_status: string | null;
  comp_rep: string | null;
  comp_paid_in: string | number | null;
  comp_authorized: string | number | null;
  comp_est_date: Date | string | null;
  comp_items: string[] | null;
}

class AssistantService {
  /**
   * 1. 極簡名片搜尋（預設 5 筆、上限 15 筆，純文字零圖檔）
   */
  public async searchContacts(
    userId: string,
    params: { q?: string; tag?: string; starred?: boolean; limit?: number }
  ) {
    const limit = Math.max(1, Math.min(15, params.limit ?? 5));
    const where: string[] = ['c.user_id = $1::uuid'];
    const values: unknown[] = [userId];

    if (params.q && params.q.trim()) {
      values.push(`%${params.q.trim()}%`);
      const p = `$${values.length}`;
      where.push(`(
        COALESCE(c.full_name, '') ILIKE ${p}
        OR COALESCE(c.english_name, '') ILIKE ${p}
        OR COALESCE(c.nickname, '') ILIKE ${p}
        OR COALESCE(c.company_name, '') ILIKE ${p}
        OR COALESCE(c.company_tax_id, '') ILIKE ${p}
        OR COALESCE(c.met_at, '') ILIKE ${p}
        OR COALESCE(c.memo, '') ILIKE ${p}
        OR COALESCE(c.personal_preferences, '') ILIKE ${p}
        OR COALESCE(c.raw_ocr_text, '') ILIKE ${p}
        OR COALESCE(comp.official_name, '') ILIKE ${p}
        OR COALESCE(comp.representative, '') ILIKE ${p}
        OR EXISTS (
          SELECT 1 FROM card_identities ci
          WHERE ci.card_id = c.id AND (
            COALESCE(ci.company_name, '') ILIKE ${p}
            OR COALESCE(ci.company_tax_id, '') ILIKE ${p}
            OR COALESCE(ci.titles::text, '') ILIKE ${p}
          )
        )
      )`);
    }

    if (params.tag && params.tag.trim()) {
      const tagTerm = params.tag.trim();
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tagTerm);
      if (isUuid) {
        values.push(tagTerm);
        where.push(
          `EXISTS (SELECT 1 FROM card_tags ct WHERE ct.card_id = c.id AND ct.tag_id = $${values.length}::uuid)`
        );
      } else {
        values.push(`%${tagTerm}%`);
        where.push(
          `EXISTS (
            SELECT 1 FROM card_tags ct
            JOIN tags t ON t.id = ct.tag_id
            WHERE ct.card_id = c.id AND t.user_id = $1::uuid AND t.name ILIKE $${values.length}
          )`
        );
      }
    }

    if (params.starred) {
      where.push('c.is_starred = TRUE');
    }

    values.push(limit);
    const limitParam = `$${values.length}`;

    const res = await query<SearchCardRow>(
      `
      SELECT
        c.id, c.full_name, c.english_name, c.nickname,
        c.titles, c.company_name, c.company_tax_id,
        c.phones, c.emails, c.is_starred,
        COALESCE(
          (SELECT array_agg(t.name ORDER BY t.name)
           FROM card_tags ct JOIN tags t ON t.id = ct.tag_id
           WHERE ct.card_id = c.id),
          ARRAY[]::text[]
        ) AS tags,
        (SELECT COUNT(*)::int FROM card_identities ci WHERE ci.card_id = c.id) AS identities_count,
        COUNT(*) OVER()::text AS total_count
      FROM cards c
      LEFT JOIN companies comp ON comp.id = c.company_id
      WHERE ${where.join(' AND ')}
      ORDER BY c.is_starred DESC, c.updated_at DESC
      LIMIT ${limitParam}
      `,
      values
    );

    const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
    const items = res.rows.map((r) => {
      const phones = formatPhoneCompact(r.phones);
      return stripEmpty({
        id: r.id,
        name: r.full_name || r.english_name || '未命名',
        en: r.full_name && r.english_name ? r.english_name : undefined,
        nick: r.nickname || undefined,
        company: r.company_name || undefined,
        title: Array.isArray(r.titles) && r.titles.length > 0 ? r.titles.join(' / ') : undefined,
        phone: phones[0],
        email: Array.isArray(r.emails) ? r.emails[0] : undefined,
        tax_id: r.company_tax_id || undefined,
        tags: r.tags?.length ? r.tags : undefined,
        extra_cards: r.identities_count > 0 ? r.identities_count : undefined,
        starred: r.is_starred ? true : undefined,
      });
    });

    return { total, shown: items.length, items };
  }

  /**
   * 2. 單一聯絡人完整精簡檔案（1 次呼叫涵蓋多身份、商工重點、近 5 筆互動與近 5 筆送禮）
   */
  public async getContactDetail(
    userId: string,
    cardId: string,
    includeGiftAmounts: boolean
  ) {
    const cardRes = await query<DetailCardRow>(
      `
      SELECT
        c.id, c.full_name, c.english_name, c.nickname,
        c.titles, c.department, c.company_name, c.company_tax_id,
        c.phones, c.emails, c.social_links, c.website, c.address,
        c.met_at, c.industry_category, c.is_starred,
        c.birthday, c.birthday_year_known, c.personal_preferences, c.memo,
        ref.full_name AS referrer_name, ref.company_name AS referrer_company,
        comp.official_name AS comp_official_name,
        comp.tax_id AS comp_tax_id,
        comp.entity_type AS comp_entity_type,
        comp.registration_status AS comp_status,
        comp.representative AS comp_rep,
        comp.paid_in_capital AS comp_paid_in,
        comp.authorized_capital AS comp_authorized,
        comp.established_date AS comp_est_date,
        comp.business_items AS comp_items
      FROM cards c
      LEFT JOIN companies comp ON comp.id = c.company_id
      LEFT JOIN cards ref ON ref.id = c.referrer_id
      WHERE c.user_id = $1::uuid AND c.id = $2::uuid
      LIMIT 1
      `,
      [userId, cardId]
    );

    const row = cardRes.rows[0];
    if (!row) return null;

    // 平行一次撈齊標籤、多身份、近 5 筆互動與近 5 筆送禮（零圖片欄位）
    const [tagsRes, idRes, notesRes, giftsRes] = await Promise.all([
      query<{ name: string }>(
        `SELECT t.name FROM card_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.card_id = $1::uuid ORDER BY t.name`,
        [cardId]
      ),
      query<
        Pick<
          CardIdentityRecord,
          'company_name' | 'company_tax_id' | 'titles' | 'department' | 'phones' | 'emails' | 'is_historical'
        >
      >(
        `SELECT company_name, company_tax_id, titles, department, phones, emails, is_historical
         FROM card_identities
         WHERE card_id = $1::uuid
         ORDER BY is_historical ASC, sort_order ASC, created_at DESC
         LIMIT 10`,
        [cardId]
      ),
      query<Pick<CardNote, 'note_type' | 'content' | 'event_date' | 'next_followup_date'>>(
        `SELECT note_type, content, event_date, next_followup_date
         FROM card_notes
         WHERE card_id = $1::uuid
         ORDER BY event_date DESC, created_at DESC
         LIMIT 5`,
        [cardId]
      ),
      query<
        Pick<
          CardGift,
          'direction' | 'occasion' | 'gift_name' | 'quantity' | 'estimated_value' | 'gift_date' | 'notes'
        >
      >(
        `SELECT direction, occasion, gift_name, quantity, estimated_value, gift_date, notes
         FROM card_gifts
         WHERE card_id = $1::uuid
         ORDER BY gift_date DESC, created_at DESC
         LIMIT 5`,
        [cardId]
      ),
    ]);

    const socialClean = stripEmpty((row.social_links ?? {}) as unknown as Record<string, unknown>);
    const birthdayStr = toDateStr(row.birthday);
    const birthdayDisplay = birthdayStr
      ? row.birthday_year_known
        ? birthdayStr
        : birthdayStr.slice(5)
      : undefined;

    const companyGov = row.comp_official_name
      ? stripEmpty({
          name: row.comp_official_name,
          tax_id: row.comp_tax_id || undefined,
          status: row.comp_status || undefined,
          rep: row.comp_rep || undefined,
          capital: formatCapitalWan(row.comp_paid_in ?? row.comp_authorized),
          est: toDateStr(row.comp_est_date),
          items:
            Array.isArray(row.comp_items) && row.comp_items.length > 0
              ? row.comp_items.slice(0, 3)
              : undefined,
        })
      : undefined;

    const identities = idRes.rows.map((idn) =>
      stripEmpty({
        company: idn.company_name || undefined,
        tax_id: idn.company_tax_id || undefined,
        titles: Array.isArray(idn.titles) && idn.titles.length > 0 ? idn.titles : undefined,
        dept: idn.department || undefined,
        phones: formatPhoneCompact(idn.phones),
        emails: Array.isArray(idn.emails) && idn.emails.length > 0 ? idn.emails : undefined,
        historical: idn.is_historical ? true : undefined,
      })
    );

    const recentNotes = notesRes.rows.map((n) =>
      stripEmpty({
        date: toDateStr(n.event_date),
        type: n.note_type,
        text: n.content.slice(0, 220),
        followup: toDateStr(n.next_followup_date),
      })
    );

    const recentGifts = giftsRes.rows.map((g) =>
      stripEmpty({
        date: toDateStr(g.gift_date),
        dir: g.direction === 'sent' ? '送出' : '收到',
        occasion: g.occasion,
        item: g.gift_name,
        qty: Number(g.quantity ?? 1) > 1 ? Number(g.quantity) : undefined,
        value_ntd:
          includeGiftAmounts && g.estimated_value !== null && g.estimated_value !== undefined
            ? Number(g.estimated_value)
            : undefined,
        notes: g.notes ? g.notes.slice(0, 120) : undefined,
      })
    );

    return stripEmpty({
      id: row.id,
      name: row.full_name || row.english_name || '未命名',
      en: row.english_name || undefined,
      nick: row.nickname || undefined,
      titles: Array.isArray(row.titles) && row.titles.length > 0 ? row.titles : undefined,
      dept: row.department || undefined,
      company: row.company_name || undefined,
      tax_id: row.company_tax_id || undefined,
      phones: formatPhoneCompact(row.phones),
      emails: Array.isArray(row.emails) && row.emails.length > 0 ? row.emails : undefined,
      social: Object.keys(socialClean).length > 0 ? socialClean : undefined,
      website: row.website || undefined,
      address: row.address || undefined,
      met_at: row.met_at || undefined,
      industry: row.industry_category || undefined,
      birthday: birthdayDisplay,
      prefs: row.personal_preferences || undefined,
      memo: row.memo ? row.memo.slice(0, 300) : undefined,
      referrer: row.referrer_name
        ? `${row.referrer_name}${row.referrer_company ? ` (${row.referrer_company})` : ''}`
        : undefined,
      starred: row.is_starred ? true : undefined,
      tags: tagsRes.rows.map((t) => t.name),
      identities: identities.length > 0 ? identities : undefined,
      company_gov: companyGov,
      recent_notes: recentNotes.length > 0 ? recentNotes : undefined,
      recent_gifts: recentGifts.length > 0 ? recentGifts : undefined,
    });
  }

  /**
   * 3. 整合查詢「近期壽星 ＋ 待跟進事項」（1 次呼叫取代 2 輪往返）
   */
  public async listReminders(
    userId: string,
    params: { type?: 'all' | 'birthdays' | 'followups'; days?: number }
  ) {
    const type = params.type ?? 'all';
    const days = Math.max(1, Math.min(60, params.days ?? 14));
    const wantBirthdays = type === 'all' || type === 'birthdays';
    const wantFollowups = type === 'all' || type === 'followups';

    const [bdayRows, followupRows] = await Promise.all([
      wantBirthdays
        ? query<{
            id: string;
            full_name: string | null;
            english_name: string | null;
            company_name: string | null;
            birthday: Date | string;
            personal_preferences: string | null;
            last_gift: string | null;
          }>(
            `
            SELECT
              c.id, c.full_name, c.english_name, c.company_name,
              c.birthday, c.personal_preferences,
              (SELECT g.gift_name FROM card_gifts g
               WHERE g.card_id = c.id AND g.direction = 'sent'
               ORDER BY g.gift_date DESC LIMIT 1) AS last_gift
            FROM cards c
            WHERE c.user_id = $1::uuid AND c.birthday IS NOT NULL
            `,
            [userId]
          )
        : Promise.resolve({ rows: [] }),
      wantFollowups
        ? query<{
            card_id: string;
            full_name: string | null;
            english_name: string | null;
            company_name: string | null;
            note_type: string;
            content: string;
            next_followup_date: Date | string;
          }>(
            `
            SELECT
              n.card_id, c.full_name, c.english_name, c.company_name,
              n.note_type, n.content, n.next_followup_date
            FROM card_notes n
            JOIN cards c ON c.id = n.card_id
            WHERE c.user_id = $1::uuid
              AND n.next_followup_date IS NOT NULL
              AND n.next_followup_date >= (CURRENT_DATE - INTERVAL '30 days')
              AND n.next_followup_date <= (CURRENT_DATE + ($2 || ' days')::interval)
            ORDER BY n.next_followup_date ASC
            LIMIT 15
            `,
            [userId, days]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    const now = new Date();
    const birthdays = bdayRows.rows
      .map((r) => {
        const iso = toDateStr(r.birthday);
        if (!iso) return null;
        const calc = computeBirthdayOffsetDays(iso, now);
        if (!calc || calc.offsetDays < -7 || calc.offsetDays > days) return null;
        return {
          offsetDays: calc.offsetDays,
          item: stripEmpty({
            id: r.id,
            name: r.full_name || r.english_name || '未命名',
            company: r.company_name || undefined,
            mmdd: calc.monthDay,
            in_days: calc.offsetDays,
            prefs: r.personal_preferences || undefined,
            last_gift: r.last_gift || undefined,
          }),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.offsetDays - b.offsetDays)
      .slice(0, 15)
      .map((x) => x.item);

    const followups = followupRows.rows.map((r) =>
      stripEmpty({
        card_id: r.card_id,
        name: r.full_name || r.english_name || '未命名',
        company: r.company_name || undefined,
        due: toDateStr(r.next_followup_date),
        type: r.note_type,
        text: r.content.slice(0, 160),
      })
    );

    return stripEmpty({
      window_days: days,
      birthdays: wantBirthdays ? birthdays : undefined,
      followups: wantFollowups ? followups : undefined,
    });
  }

  /**
   * 4. 收送禮往來精簡查詢（預設不含金額省 Token，僅在金鑰開啟授權時回傳）
   */
  public async searchGifts(
    userId: string,
    includeGiftAmounts: boolean,
    params: {
      q?: string;
      year?: string;
      direction?: GiftDirection;
      occasion?: string;
      limit?: number;
    }
  ) {
    const limit = Math.max(1, Math.min(25, params.limit ?? 10));
    const where: string[] = ['c.user_id = $1::uuid'];
    const values: unknown[] = [userId];

    if (params.q && params.q.trim()) {
      values.push(`%${params.q.trim()}%`);
      const p = `$${values.length}`;
      where.push(`(
        COALESCE(c.full_name, '') ILIKE ${p}
        OR COALESCE(c.company_name, '') ILIKE ${p}
        OR COALESCE(g.gift_name, '') ILIKE ${p}
        OR COALESCE(g.occasion, '') ILIKE ${p}
        OR COALESCE(g.notes, '') ILIKE ${p}
      )`);
    }

    if (params.year) {
      const range = buildYearDateRange(params.year);
      if (range) {
        values.push(range.start, range.end);
        where.push(
          `g.gift_date >= $${values.length - 1}::date AND g.gift_date < $${values.length}::date`
        );
      }
    }

    if (params.direction === 'sent' || params.direction === 'received') {
      values.push(params.direction);
      where.push(`g.direction = $${values.length}`);
    }

    if (params.occasion && params.occasion.trim()) {
      values.push(`%${params.occasion.trim()}%`);
      where.push(`g.occasion ILIKE $${values.length}`);
    }

    values.push(limit);
    const res = await query<{
      card_id: string;
      full_name: string | null;
      company_name: string | null;
      direction: GiftDirection;
      occasion: string;
      gift_name: string;
      quantity: number;
      estimated_value: string | number | null;
      gift_date: Date | string;
      notes: string | null;
      total_count: string;
    }>(
      `
      SELECT
        g.card_id, c.full_name, c.company_name,
        g.direction, g.occasion, g.gift_name,
        g.quantity, g.estimated_value, g.gift_date, g.notes,
        COUNT(*) OVER()::text AS total_count
      FROM card_gifts g
      JOIN cards c ON c.id = g.card_id
      WHERE ${where.join(' AND ')}
      ORDER BY g.gift_date DESC, g.created_at DESC
      LIMIT $${values.length}
      `,
      values
    );

    const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
    const items = res.rows.map((r) =>
      stripEmpty({
        card_id: r.card_id,
        name: r.full_name || '未命名',
        company: r.company_name || undefined,
        date: toDateStr(r.gift_date),
        dir: r.direction === 'sent' ? '送出' : '收到',
        occasion: r.occasion,
        item: r.gift_name,
        qty: Number(r.quantity ?? 1) > 1 ? Number(r.quantity) : undefined,
        value_ntd:
          includeGiftAmounts && r.estimated_value !== null && r.estimated_value !== undefined
            ? Number(r.estimated_value)
            : undefined,
        notes: r.notes ? r.notes.slice(0, 120) : undefined,
      })
    );

    return {
      total,
      shown: items.length,
      amounts_included: includeGiftAmounts,
      items,
    };
  }
}

export const assistantService = new AssistantService();
