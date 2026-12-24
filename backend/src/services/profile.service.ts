import crypto from 'node:crypto';
import { query, withTransaction } from '../db/pool.js';
import type {
  MyProfile,
  PhoneEntry,
  ProfileExtraLink,
  ProfileThemePreset,
  SocialLinks,
} from '../types/index.js';
import type { CreateProfileInput, UpdateProfileInput } from '../schemas/validation.js';
import { escapeVCardValue } from './vcard.service.js';

interface RawProfileRow {
  id: string;
  slug: string;
  identity_label: string;
  theme_preset: ProfileThemePreset;
  custom_bg_color: string | null;
  custom_bg_image_url: string | null;
  avatar_url: string | null;
  company_logo_url: string | null;
  show_avatar: boolean;
  show_company_logo: boolean;
  card_front_image_url: string | null;
  card_back_image_url: string | null;
  full_name: string;
  english_name: string | null;
  title: string | null;
  company_name: string | null;
  company_tax_id: string | null;
  phones: PhoneEntry[];
  emails: string[];
  website: string | null;
  address: string | null;
  social_links: SocialLinks;
  extra_links: ProfileExtraLink[];
  bio: string | null;
  is_default: boolean;
  is_public: boolean;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapProfileRow(row: RawProfileRow): MyProfile {
  return {
    id: row.id,
    slug: row.slug,
    identity_label: row.identity_label,
    theme_preset: row.theme_preset,
    custom_bg_color: row.custom_bg_color ?? null,
    custom_bg_image_url: row.custom_bg_image_url ?? null,
    avatar_url: row.avatar_url,
    company_logo_url: row.company_logo_url ?? null,
    show_avatar: row.show_avatar !== false,
    show_company_logo: row.show_company_logo !== false,
    card_front_image_url: row.card_front_image_url ?? null,
    card_back_image_url: row.card_back_image_url ?? null,
    full_name: row.full_name,
    english_name: row.english_name,
    title: row.title,
    company_name: row.company_name,
    company_tax_id: row.company_tax_id,
    phones: Array.isArray(row.phones) ? row.phones : [],
    emails: Array.isArray(row.emails) ? row.emails : [],
    website: row.website,
    address: row.address,
    social_links: row.social_links ?? { line: null, linkedin: null, wechat: null },
    extra_links: Array.isArray(row.extra_links) ? row.extra_links : [],
    bio: row.bio,
    is_default: Boolean(row.is_default),
    is_public: Boolean(row.is_public),
    sort_order: Number(row.sort_order ?? 0),
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

const PROFILE_COLUMNS_SQL = `
  id, slug, identity_label, theme_preset, custom_bg_color, custom_bg_image_url,
  avatar_url, company_logo_url, show_avatar, show_company_logo,
  card_front_image_url, card_back_image_url,
  full_name, english_name, title, company_name, company_tax_id,
  phones, emails, website, address, social_links, extra_links, bio,
  is_default, is_public, sort_order, created_at, updated_at
`;

export function generateProfileSlug(input: { english_name?: string | null; identity_label?: string | null }): string {
  const base = (input.english_name || input.identity_label || 'card')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString('hex');
  return base ? `${base}-${suffix}` : `card-${suffix}`;
}

export function profileToVCard(profile: MyProfile): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`FN;CHARSET=UTF-8:${escapeVCardValue(profile.full_name)}`);
  if (/^[\u4e00-\u9fff]{2,4}$/.test(profile.full_name.trim())) {
    const t = profile.full_name.trim();
    lines.push(`N;CHARSET=UTF-8:${escapeVCardValue(t.slice(0, 1))};${escapeVCardValue(t.slice(1))};;;`);
  } else {
    lines.push(`N;CHARSET=UTF-8:${escapeVCardValue(profile.full_name)};;;;`);
  }
  if (profile.english_name) {
    lines.push(`NICKNAME;CHARSET=UTF-8:${escapeVCardValue(profile.english_name)}`);
  }
  if (profile.company_name) {
    lines.push(`ORG;CHARSET=UTF-8:${escapeVCardValue(profile.company_name)};`);
  }
  if (profile.title) {
    lines.push(`TITLE;CHARSET=UTF-8:${escapeVCardValue(profile.title)}`);
  }
  for (const p of profile.phones) {
    const type = p.type === 'mobile' ? 'CELL,VOICE' : p.type === 'fax' ? 'WORK,FAX' : 'WORK,VOICE';
    lines.push(`TEL;TYPE=${type}:${p.ext ? `${p.number},${p.ext}` : p.number}`);
  }
  for (const em of profile.emails) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${escapeVCardValue(em)}`);
  }
  if (profile.website) {
    const url = /^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`;
    lines.push(`URL:${url}`);
  }
  if (profile.address) {
    lines.push(`ADR;TYPE=WORK;CHARSET=UTF-8:;;${escapeVCardValue(profile.address)};;;;`);
  }
  const noteParts: string[] = [];
  if (profile.company_tax_id) noteParts.push(`統一編號：${profile.company_tax_id}`);
  if (profile.social_links?.line) noteParts.push(`LINE：${profile.social_links.line}`);
  if (profile.social_links?.linkedin) noteParts.push(`LinkedIn：${profile.social_links.linkedin}`);
  if (profile.social_links?.wechat) noteParts.push(`WeChat：${profile.social_links.wechat}`);
  if (profile.bio) noteParts.push(profile.bio);
  if (noteParts.length > 0) {
    lines.push(`NOTE;CHARSET=UTF-8:${escapeVCardValue(noteParts.join('\n'))}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n') + '\r\n';
}

export class ProfileService {
  public async listProfiles(userId: string): Promise<MyProfile[]> {
    const res = await query<RawProfileRow>(
      `SELECT ${PROFILE_COLUMNS_SQL} FROM my_profiles WHERE user_id = $1::uuid ORDER BY is_default DESC, sort_order ASC, created_at ASC`,
      [userId]
    );
    return res.rows.map(mapProfileRow);
  }

  public async getPublicProfileBySlug(slug: string): Promise<MyProfile | null> {
    const res = await query<RawProfileRow>(
      `SELECT ${PROFILE_COLUMNS_SQL} FROM my_profiles WHERE slug = $1 AND is_public = TRUE LIMIT 1`,
      [slug]
    );
    return res.rows[0] ? mapProfileRow(res.rows[0]) : null;
  }

  public async createProfile(userId: string, input: CreateProfileInput): Promise<MyProfile> {
    return withTransaction(async (client) => {
      const existingCount = await client.query<{ has_any: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM my_profiles WHERE user_id = $1::uuid) AS has_any`,
        [userId]
      );
      const shouldBeDefault = input.is_default || !existingCount.rows[0]?.has_any;

      if (shouldBeDefault) {
        await client.query(
          `UPDATE my_profiles SET is_default = FALSE WHERE user_id = $1::uuid AND is_default = TRUE`,
          [userId]
        );
      }

      const slug = input.slug || generateProfileSlug(input);
      const res = await client.query<RawProfileRow>(
        `
        INSERT INTO my_profiles (
          user_id, slug, identity_label, theme_preset, custom_bg_color, custom_bg_image_url,
          avatar_url, company_logo_url, show_avatar, show_company_logo,
          card_front_image_url, card_back_image_url,
          full_name, english_name, title, company_name, company_tax_id,
          phones, emails, website, address, social_links, extra_links, bio,
          is_default, is_public, sort_order
        ) VALUES (
          $1::uuid, $2, $3, $4, $5, $6,
          $7, $8, $9, $10,
          $11, $12,
          $13, $14, $15, $16, $17,
          $18::jsonb, $19::jsonb, $20, $21, $22::jsonb, $23::jsonb, $24,
          $25, $26, $27
        )
        RETURNING ${PROFILE_COLUMNS_SQL}
        `,
        [
          userId,
          slug,
          input.identity_label,
          input.theme_preset,
          input.custom_bg_color ?? null,
          input.custom_bg_image_url ?? null,
          input.avatar_url ?? null,
          input.company_logo_url ?? null,
          input.show_avatar ?? true,
          input.show_company_logo ?? true,
          input.card_front_image_url ?? null,
          input.card_back_image_url ?? null,
          input.full_name,
          input.english_name ?? null,
          input.title ?? null,
          input.company_name ?? null,
          input.company_tax_id ?? null,
          JSON.stringify(input.phones ?? []),
          JSON.stringify(input.emails ?? []),
          input.website ?? null,
          input.address ?? null,
          JSON.stringify(input.social_links ?? { line: null, linkedin: null, wechat: null }),
          JSON.stringify(input.extra_links ?? []),
          input.bio ?? null,
          shouldBeDefault,
          input.is_public ?? true,
          input.sort_order ?? 0,
        ]
      );
      return mapProfileRow(res.rows[0]);
    });
  }

  public async updateProfile(
    userId: string,
    id: string,
    input: UpdateProfileInput
  ): Promise<MyProfile | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    const push = (col: string, val: unknown, isJsonb = false) => {
      values.push(isJsonb && val !== null ? JSON.stringify(val) : val);
      fields.push(`${col} = $${values.length}${isJsonb ? '::jsonb' : ''}`);
    };

    if (input.slug !== undefined) push('slug', input.slug);
    if (input.identity_label !== undefined) push('identity_label', input.identity_label);
    if (input.theme_preset !== undefined) push('theme_preset', input.theme_preset);
    if (input.custom_bg_color !== undefined) push('custom_bg_color', input.custom_bg_color);
    if (input.custom_bg_image_url !== undefined) {
      push('custom_bg_image_url', input.custom_bg_image_url);
    }
    if (input.avatar_url !== undefined) push('avatar_url', input.avatar_url);
    if (input.company_logo_url !== undefined) push('company_logo_url', input.company_logo_url);
    if (input.show_avatar !== undefined) push('show_avatar', input.show_avatar);
    if (input.show_company_logo !== undefined) push('show_company_logo', input.show_company_logo);
    if (input.card_front_image_url !== undefined) {
      push('card_front_image_url', input.card_front_image_url);
    }
    if (input.card_back_image_url !== undefined) {
      push('card_back_image_url', input.card_back_image_url);
    }
    if (input.full_name !== undefined) push('full_name', input.full_name);
    if (input.english_name !== undefined) push('english_name', input.english_name);
    if (input.title !== undefined) push('title', input.title);
    if (input.company_name !== undefined) push('company_name', input.company_name);
    if (input.company_tax_id !== undefined) push('company_tax_id', input.company_tax_id);
    if (input.phones !== undefined) push('phones', input.phones, true);
    if (input.emails !== undefined) push('emails', input.emails, true);
    if (input.website !== undefined) push('website', input.website);
    if (input.address !== undefined) push('address', input.address);
    if (input.social_links !== undefined) push('social_links', input.social_links, true);
    if (input.extra_links !== undefined) push('extra_links', input.extra_links, true);
    if (input.bio !== undefined) push('bio', input.bio);
    if (input.is_default !== undefined) push('is_default', input.is_default);
    if (input.is_public !== undefined) push('is_public', input.is_public);
    if (input.sort_order !== undefined) push('sort_order', input.sort_order);

    // 未切換預設名片時走單次原子查詢快速路徑（省去 BEGIN/COMMIT 2 輪 RTT）
    if (!input.is_default) {
      if (fields.length === 0) {
        const cur = await query<RawProfileRow>(
          `SELECT ${PROFILE_COLUMNS_SQL} FROM my_profiles WHERE id = $1::uuid AND user_id = $2::uuid`,
          [id, userId]
        );
        return cur.rows[0] ? mapProfileRow(cur.rows[0]) : null;
      }
      values.push(id, userId);
      const res = await query<RawProfileRow>(
        `UPDATE my_profiles SET ${fields.join(', ')} WHERE id = $${values.length - 1}::uuid AND user_id = $${values.length}::uuid RETURNING ${PROFILE_COLUMNS_SQL}`,
        values
      );
      return res.rows[0] ? mapProfileRow(res.rows[0]) : null;
    }

    return withTransaction(async (client) => {
      await client.query(
        `UPDATE my_profiles SET is_default = FALSE WHERE user_id = $1::uuid AND id <> $2::uuid AND is_default = TRUE`,
        [userId, id]
      );

      values.push(id, userId);
      const res = await client.query<RawProfileRow>(
        `UPDATE my_profiles SET ${fields.join(', ')} WHERE id = $${values.length - 1}::uuid AND user_id = $${values.length}::uuid RETURNING ${PROFILE_COLUMNS_SQL}`,
        values
      );
      return res.rows[0] ? mapProfileRow(res.rows[0]) : null;
    });
  }

  public async deleteProfile(userId: string, id: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM my_profiles WHERE id = $1::uuid AND user_id = $2::uuid`,
      [id, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }
}

export const profileService = new ProfileService();
