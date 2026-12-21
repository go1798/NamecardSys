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

    if (filters?.year && /^\d{4}$/.test(filters.year)) {
      values.push(Number(filters.year));
      where.push(`EXTRACT(YEAR FROM g.gift_date) = $${values.length}`);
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
      SELECT g.*, c.full_name AS card_full_name, c.company_name AS card_company_name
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
      RETURNING *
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
        `SELECT * FROM card_gifts WHERE id = $1::uuid AND card_id = $2::uuid LIMIT 1`,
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
      RETURNING *
      `,
      values
    );
    return res.rows[0] ? mapGiftRow(res.rows[0]) : null;
  }

  public async deleteGift(cardId: string, giftId: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM card_gifts WHERE id = $1::uuid AND card_id = $2::uuid`,
      [giftId, cardId]
    );
    return (res.rowCount ?? 0) > 0;
  }
}

export const giftService = new GiftService();
