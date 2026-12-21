import { query } from '../db/pool.js';
import type { CardGift, GiftDirection } from '../types/index.js';
import type { CreateGiftInput, UpdateGiftInput } from '../schemas/validation.js';

interface RawGiftRow {
  id: string;
  card_id: string;
  direction: GiftDirection;
  occasion: string;
  gift_name: string;
  quantity: number;
  estimated_value: number | string | null;
  gift_date: Date | string;
  photo_url: string | null;
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  card_full_name?: string | null;
  card_company_name?: string | null;
}

function toDateOnly(val: Date | string): string {
  return val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
}

function mapGiftRow(row: RawGiftRow): CardGift {
  return {
    id: row.id,
    card_id: row.card_id,
    direction: row.direction,
    occasion: row.occasion,
    gift_name: row.gift_name,
    quantity: Number(row.quantity ?? 1),
    estimated_value:
      row.estimated_value !== null && row.estimated_value !== undefined
        ? Number(row.estimated_value)
        : null,
    gift_date: toDateOnly(row.gift_date),
    photo_url: row.photo_url,
    notes: row.notes,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    ...(row.card_full_name !== undefined ? { card_full_name: row.card_full_name } : {}),
    ...(row.card_company_name !== undefined ? { card_company_name: row.card_company_name } : {}),
  };
}

const GIFT_COLUMNS_SQL = `
  id, card_id, direction, occasion, gift_name,
  quantity, estimated_value, gift_date, photo_url, notes,
  created_at, updated_at
`;

export function buildYearDateRange(year: string): { start: string; end: string } | null {
  if (!/^\d{4}$/.test(year)) return null;
  const yr = Number(year);
  if (!Number.isInteger(yr) || yr < 1900 || yr > 2200) return null;
  return {
    start: `${yr}-01-01`,
    end: `${yr + 1}-01-01`,
  };
}

export class GiftService {
  public async listAllGifts(
    userId: string,
    filters?: {
      year?: string;
      occasion?: string;
      direction?: GiftDirection;
    }
  ): Promise<CardGift[]> {
    const where: string[] = ['c.user_id = $1::uuid'];
    const values: unknown[] = [userId];

    if (filters?.year) {
      const range = buildYearDateRange(filters.year);
      if (range) {
        values.push(range.start, range.end);
        where.push(
          `g.gift_date >= $${values.length - 1}::date AND g.gift_date < $${values.length}::date`
        );
      }
    }
    if (filters?.occasion) {
      values.push(filters.occasion);
      where.push(`g.occasion = $${values.length}`);
    }
    if (filters?.direction) {
      values.push(filters.direction);
      where.push(`g.direction = $${values.length}`);
    }

    const whereSql = `WHERE ${where.join(' AND ')}`;
    const res = await query<RawGiftRow>(
      `
      SELECT
        g.id, g.card_id, g.direction, g.occasion, g.gift_name,
        g.quantity, g.estimated_value, g.gift_date, g.photo_url, g.notes,
        g.created_at, g.updated_at,
        c.full_name AS card_full_name, c.company_name AS card_company_name
      FROM card_gifts g
      JOIN cards c ON c.id = g.card_id
      ${whereSql}
      ORDER BY g.gift_date DESC, g.created_at DESC
      LIMIT 500
      `,
      values
    );

    return res.rows.map(mapGiftRow);
  }

  public async addGift(cardId: string, input: CreateGiftInput): Promise<CardGift> {
    const res = await query<RawGiftRow>(
      `
      INSERT INTO card_gifts (
        card_id, direction, occasion, gift_name,
        quantity, estimated_value, gift_date, photo_url, notes
      ) VALUES (
        $1::uuid, $2, $3, $4,
        $5, $6, COALESCE($7::date, CURRENT_DATE), $8, $9
      )
      RETURNING ${GIFT_COLUMNS_SQL}
      `,
      [
        cardId,
        input.direction,
        input.occasion,
        input.gift_name,
        input.quantity,
        input.estimated_value ?? null,
        input.gift_date ?? null,
        input.photo_url ?? null,
        input.notes ?? null,
      ]
    );
    return mapGiftRow(res.rows[0]);
  }

  /**
   * 單輪原子 SQL：同時確認名片歸屬 userId 並寫入收送禮紀錄（省去前置 5 表 getCardById 與 1 次 RTT）
   */
  public async addGiftForUser(
    userId: string,
    cardId: string,
    input: CreateGiftInput
  ): Promise<CardGift | null> {
    const res = await query<RawGiftRow>(
      `
      INSERT INTO card_gifts (
        card_id, direction, occasion, gift_name,
        quantity, estimated_value, gift_date, photo_url, notes
      )
      SELECT
        c.id, $3, $4, $5,
        $6, $7, COALESCE($8::date, CURRENT_DATE), $9, $10
      FROM cards c
      WHERE c.id = $1::uuid AND c.user_id = $2::uuid
      RETURNING ${GIFT_COLUMNS_SQL}
      `,
      [
        cardId,
        userId,
        input.direction,
        input.occasion,
        input.gift_name,
        input.quantity,
        input.estimated_value ?? null,
        input.gift_date ?? null,
        input.photo_url ?? null,
        input.notes ?? null,
      ]
    );
    return res.rows[0] ? mapGiftRow(res.rows[0]) : null;
  }

  public async updateGift(
    cardId: string,
    giftId: string,
    input: UpdateGiftInput
  ): Promise<CardGift | null> {
    const fields: string[] = [];
    const values: unknown[] = [];

    const push = (col: string, val: unknown, cast = '') => {
      values.push(val);
      fields.push(`${col} = $${values.length}${cast}`);
    };

    if (input.direction !== undefined) push('direction', input.direction);
    if (input.occasion !== undefined) push('occasion', input.occasion);
    if (input.gift_name !== undefined) push('gift_name', input.gift_name);
    if (input.quantity !== undefined) push('quantity', input.quantity);
    if (input.estimated_value !== undefined) push('estimated_value', input.estimated_value);
    if (input.gift_date !== undefined) push('gift_date', input.gift_date, '::date');
    if (input.photo_url !== undefined) push('photo_url', input.photo_url);
    if (input.notes !== undefined) push('notes', input.notes);

    if (fields.length === 0) {
      const existing = await query<RawGiftRow>(
        `SELECT ${GIFT_COLUMNS_SQL} FROM card_gifts WHERE id = $1::uuid AND card_id = $2::uuid LIMIT 1`,
        [giftId, cardId]
      );
      return existing.rows[0] ? mapGiftRow(existing.rows[0]) : null;
    }

    values.push(giftId, cardId);
    const res = await query<RawGiftRow>(
      `
      UPDATE card_gifts
      SET ${fields.join(', ')}
      WHERE id = $${values.length - 1}::uuid AND card_id = $${values.length}::uuid
      RETURNING ${GIFT_COLUMNS_SQL}
      `,
      values
    );
    return res.rows[0] ? mapGiftRow(res.rows[0]) : null;
  }

  /**
   * 單輪 CTE 原子更新：一次區分「名片不存在」與「收送禮紀錄不存在」
   */
  public async updateGiftForUser(
    userId: string,
    cardId: string,
    giftId: string,
    input: UpdateGiftInput
  ): Promise<
    { status: 'ok'; gift: CardGift } | { status: 'not_found_card' } | { status: 'not_found_gift' }
  > {
    const fields: string[] = [];
    const values: unknown[] = [cardId, userId, giftId];

    const push = (col: string, val: unknown, cast = '') => {
      values.push(val);
      fields.push(`${col} = $${values.length}${cast}`);
    };

    if (input.direction !== undefined) push('direction', input.direction);
    if (input.occasion !== undefined) push('occasion', input.occasion);
    if (input.gift_name !== undefined) push('gift_name', input.gift_name);
    if (input.quantity !== undefined) push('quantity', input.quantity);
    if (input.estimated_value !== undefined) push('estimated_value', input.estimated_value);
    if (input.gift_date !== undefined) push('gift_date', input.gift_date, '::date');
    if (input.photo_url !== undefined) push('photo_url', input.photo_url);
    if (input.notes !== undefined) push('notes', input.notes);

    type CteRow = RawGiftRow & { card_exists: boolean };

    if (fields.length === 0) {
      const res = await query<CteRow>(
        `
        WITH target_card AS (
          SELECT id FROM cards WHERE id = $1::uuid AND user_id = $2::uuid
        )
        SELECT
          EXISTS (SELECT 1 FROM target_card) AS card_exists,
          g.id, g.card_id, g.direction, g.occasion, g.gift_name,
          g.quantity, g.estimated_value, g.gift_date, g.photo_url, g.notes,
          g.created_at, g.updated_at
        FROM target_card tc
        LEFT JOIN card_gifts g ON g.id = $3::uuid AND g.card_id = tc.id
        `,
        [cardId, userId, giftId]
      );
      const row = res.rows[0];
      if (!row || !row.card_exists) return { status: 'not_found_card' };
      if (!row.id) return { status: 'not_found_gift' };
      return { status: 'ok', gift: mapGiftRow(row) };
    }

    const res = await query<CteRow>(
      `
      WITH target_card AS (
        SELECT id FROM cards WHERE id = $1::uuid AND user_id = $2::uuid
      ),
      updated_gift AS (
        UPDATE card_gifts g
        SET ${fields.join(', ')}
        FROM target_card tc
        WHERE g.id = $3::uuid AND g.card_id = tc.id
        RETURNING g.id, g.card_id, g.direction, g.occasion, g.gift_name,
          g.quantity, g.estimated_value, g.gift_date, g.photo_url, g.notes,
          g.created_at, g.updated_at
      )
      SELECT
        EXISTS (SELECT 1 FROM target_card) AS card_exists,
        ug.id, ug.card_id, ug.direction, ug.occasion, ug.gift_name,
        ug.quantity, ug.estimated_value, ug.gift_date, ug.photo_url, ug.notes,
        ug.created_at, ug.updated_at
      FROM target_card tc
      LEFT JOIN updated_gift ug ON TRUE
      `,
      values
    );
    const row = res.rows[0];
    if (!row || !row.card_exists) return { status: 'not_found_card' };
    if (!row.id) return { status: 'not_found_gift' };
    return { status: 'ok', gift: mapGiftRow(row) };
  }

  public async deleteGift(cardId: string, giftId: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM card_gifts WHERE id = $1::uuid AND card_id = $2::uuid`,
      [giftId, cardId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  /**
   * 單輪 CTE 原子刪除：一次確認名片歸屬並刪除收送禮紀錄
   */
  public async deleteGiftForUser(
    userId: string,
    cardId: string,
    giftId: string
  ): Promise<'deleted' | 'not_found_card' | 'not_found_gift'> {
    const res = await query<{ card_exists: boolean; deleted: boolean }>(
      `
      WITH target_card AS (
        SELECT id FROM cards WHERE id = $1::uuid AND user_id = $2::uuid
      ),
      deleted_gift AS (
        DELETE FROM card_gifts g
        USING target_card tc
        WHERE g.id = $3::uuid AND g.card_id = tc.id
        RETURNING g.id
      )
      SELECT
        EXISTS (SELECT 1 FROM target_card) AS card_exists,
        EXISTS (SELECT 1 FROM deleted_gift) AS deleted
      `,
      [cardId, userId, giftId]
    );
    const row = res.rows[0];
    if (!row?.card_exists) return 'not_found_card';
    return row.deleted ? 'deleted' : 'not_found_gift';
  }
}

export const giftService = new GiftService();
