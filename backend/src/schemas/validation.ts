import { z } from 'zod';

export const phoneEntrySchema = z.object({
  type: z.enum(['mobile', 'office', 'fax', 'other']).default('other'),
  number: z.string().trim().min(1).max(64),
  ext: z.string().trim().max(24).nullable().optional().transform((v) => v || null),
  label: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
});

export const addressEntrySchema = z.object({
  label: z.string().trim().max(40).default('其他'),
  address: z.string().trim().min(1).max(512),
});

export const socialLinksSchema = z
  .object({
    line: z.string().trim().max(128).nullable().optional().transform((v) => v || null),
    linkedin: z.string().trim().max(256).nullable().optional().transform((v) => v || null),
    wechat: z.string().trim().max(128).nullable().optional().transform((v) => v || null),
    facebook: z.string().trim().max(256).nullable().optional().transform((v) => v || null),
    instagram: z.string().trim().max(128).nullable().optional().transform((v) => v || null),
    whatsapp: z.string().trim().max(64).nullable().optional().transform((v) => v || null),
  })
  .default({ line: null, linkedin: null, wechat: null, facebook: null, instagram: null, whatsapp: null });

export const cropPointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const cropCornersSchema = z.object({
  topLeft: cropPointSchema,
  topRight: cropPointSchema,
  bottomRight: cropPointSchema,
  bottomLeft: cropPointSchema,
});

export const candidateCompanySchema = z.object({
  tax_id: z
    .string()
    .regex(/^[0-9]{8}$/)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  official_name: z.string().trim().min(1).max(255),
  entity_type: z
    .enum(['company', 'business', 'organization', 'foreign', 'unknown'])
    .default('company'),
  registration_status: z.string().max(64).nullable().optional().transform((v) => v ?? null),
  representative: z.string().max(120).nullable().optional().transform((v) => v ?? null),
  authorized_capital: z.number().int().nonnegative().nullable().optional().transform((v) => v ?? null),
  paid_in_capital: z.number().int().nonnegative().nullable().optional().transform((v) => v ?? null),
  established_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  registered_address: z.string().nullable().optional().transform((v) => v ?? null),
  business_items: z.array(z.string()).default([]),
  match_score: z.number().default(0),
  match_reasons: z.array(z.string()).default([]),
  raw_gov_data: z.record(z.unknown()).nullable().optional().transform((v) => v ?? null),
});

export const createCardSchema = z.object({
  full_name: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
  english_name: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
  nickname: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
  titles: z.array(z.string().trim().min(1).max(120)).default([]),
  department: z.string().trim().max(160).nullable().optional().transform((v) => v || null),
  company_name: z.string().trim().max(255).nullable().optional().transform((v) => v || null),
  company_sort_name: z.string().trim().max(160).nullable().optional().transform((v) => v || null),
  company_tax_id: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => {
      if (!v) return null;
      const digits = v.replace(/\D/g, '');
      return digits.length === 8 ? digits : null;
    }),
  phones: z.array(phoneEntrySchema).default([]),
  emails: z.array(z.string().trim().email().max(255)).default([]),
  social_links: socialLinksSchema.optional().default({
    line: null,
    linkedin: null,
    wechat: null,
    facebook: null,
    instagram: null,
    whatsapp: null,
  }),
  website: z.string().trim().max(512).nullable().optional().transform((v) => v || null),
  address: z.string().trim().max(512).nullable().optional().transform((v) => v || null),
  extra_addresses: z.array(addressEntrySchema).max(10).optional(),
  front_image_url: z.string().nullable().optional().transform((v) => v || null),
  back_image_url: z.string().nullable().optional().transform((v) => v || null),
  crop_corners: z
    .object({
      front: cropCornersSchema.optional(),
      back: cropCornersSchema.optional(),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  met_at: z.string().trim().max(255).nullable().optional().transform((v) => v || null),
  industry_category: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
  referrer_id: z.string().uuid().nullable().optional().transform((v) => v || null),
  candidate_companies: z.array(candidateCompanySchema).default([]),
  selected_company: candidateCompanySchema.nullable().optional().transform((v) => v ?? null),
  company_match_status: z
    .enum(['exact', 'fuzzy_matched', 'ambiguous', 'not_found', 'not_applicable', 'unmatched'])
    .optional(),
  raw_ocr_text: z.string().nullable().optional().transform((v) => v || null),
  ai_confidence: z.number().min(0).max(1).nullable().optional().transform((v) => v ?? null),
  is_starred: z.boolean().default(false),
  needs_review: z.boolean().default(false),
  birthday: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '生日格式需為 YYYY-MM-DD')
    .nullable()
    .optional()
    .transform((v) => v || null),
  birthday_year_known: z.boolean().default(true),
  personal_preferences: z.string().trim().max(1000).nullable().optional().transform((v) => v || null),
  memo: z.string().trim().max(3000).nullable().optional().transform((v) => v || null),
  tag_ids: z.array(z.string().uuid()).default([]),
  skip_moea_lookup: z.boolean().default(false),
});

export const updateCardSchema = createCardSchema.partial();

export const listCardsQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  starred: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  needs_review: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  tag_id: z.string().uuid().optional(),
  unsynced_only: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export const createNoteSchema = z.object({
  note_type: z.enum(['meeting', 'call', 'negotiation', 'followup', 'general']).default('general'),
  content: z.string().trim().min(1, '備忘內容不得為空').max(5000),
  event_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式需為 YYYY-MM-DD')
    .optional(),
  next_followup_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式需為 YYYY-MM-DD')
    .nullable()
    .optional()
    .transform((v) => v || null),
});

export const createTagSchema = z.object({
  name: z.string().trim().min(1, '標籤名稱不得為空').max(64),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, '色碼格式需為 #RRGGBB')
    .default('#3B82F6'),
});

export const selectCompanySchema = z.object({
  candidate: candidateCompanySchema,
});

export const uuidParamSchema = z.object({
  id: z.string().uuid('無效的 UUID 格式'),
});

export const moeaLookupBodySchema = z.object({
  tax_id: z.string().trim().nullable().optional(),
  company_name: z.string().trim().nullable().optional(),
  address: z.string().trim().nullable().optional(),
  full_name: z.string().trim().nullable().optional(),
});

export const createGiftSchema = z.object({
  direction: z.enum(['sent', 'received']),
  occasion: z.string().trim().min(1).max(64).default('其他'),
  gift_name: z.string().trim().min(1, '禮品名稱不得為空').max(255),
  quantity: z.coerce.number().int().positive().max(9999).default(1),
  estimated_value: z.coerce
    .number()
    .int()
    .nonnegative()
    .max(100_000_000)
    .nullable()
    .optional()
    .transform((v) => (v === undefined || Number.isNaN(v) ? null : v)),
  gift_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式需為 YYYY-MM-DD')
    .optional(),
  photo_url: z.string().nullable().optional().transform((v) => v || null),
  notes: z.string().trim().max(1000).nullable().optional().transform((v) => v || null),
});

export const updateGiftSchema = createGiftSchema.partial();

export const createProfileSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, '短網址僅允許小寫英數與連字號')
    .min(2)
    .max(80)
    .optional(),
  identity_label: z.string().trim().min(1, '請填寫身份名稱').max(80),
  theme_preset: z
    .enum(['violet', 'obsidian', 'emerald', 'ocean', 'gold', 'crimson'])
    .default('violet'),
  custom_bg_color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, '色碼格式需為 #RRGGBB')
    .nullable()
    .optional()
    .transform((v) => v || null),
  custom_bg_image_url: z.string().nullable().optional().transform((v) => v || null),
  avatar_url: z.string().nullable().optional().transform((v) => v || null),
  company_logo_url: z.string().nullable().optional().transform((v) => v || null),
  show_avatar: z.boolean().optional().default(true),
  show_company_logo: z.boolean().optional().default(true),
  card_front_image_url: z.string().nullable().optional().transform((v) => v || null),
  card_back_image_url: z.string().nullable().optional().transform((v) => v || null),
  full_name: z.string().trim().min(1, '姓名不得為空').max(120),
  english_name: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
  title: z.string().trim().max(160).nullable().optional().transform((v) => v || null),
  company_name: z.string().trim().max(255).nullable().optional().transform((v) => v || null),
  company_tax_id: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => {
      if (!v) return null;
      const digits = v.replace(/\D/g, '');
      return digits.length === 8 ? digits : null;
    }),
  phones: z.array(phoneEntrySchema).default([]),
  emails: z.array(z.string().trim().email().max(255)).default([]),
  website: z.string().trim().max(512).nullable().optional().transform((v) => v || null),
  address: z.string().trim().max(512).nullable().optional().transform((v) => v || null),
  social_links: socialLinksSchema.optional().default({
    line: null,
    linkedin: null,
    wechat: null,
    facebook: null,
    instagram: null,
    whatsapp: null,
  }),
  extra_links: z
    .array(
      z.object({
        platform: z.string().trim().min(1).max(40),
        label: z.string().trim().max(60).nullable().optional().transform((v) => v || null),
        value: z.string().trim().min(1).max(512),
      })
    )
    .max(30)
    .optional()
    .default([]),
  bio: z.string().trim().max(600).nullable().optional().transform((v) => v || null),
  is_default: z.boolean().default(false),
  is_public: z.boolean().default(true),
  sort_order: z.coerce.number().int().default(0),
});

export const updateProfileSchema = createProfileSchema.partial();

export const importVcfBodySchema = z.object({
  vcf_content: z.string().min(10, 'VCF 內容不得為空'),
  tag_ids: z.array(z.string().uuid()).optional().default([]),
});

export const mergeCardsSchema = z.object({
  primary_card_id: z.string().uuid('無效的主名片 ID'),
  secondary_card_ids: z
    .array(z.string().uuid('無效的被合併名片 ID'))
    .min(1, '請至少選擇 1 張待合併的名片')
    .max(20),
});

export const addIdentityBodySchema = createCardSchema.extend({
  mode: z.enum(['append', 'replace_primary']).default('append'),
  keep_old_as_historical: z.boolean().default(true),
});

export const batchAddTagsSchema = z.object({
  card_ids: z.array(z.string().uuid('無效的名片 ID')).min(1, '請至少選取 1 張名片').max(500),
  tag_ids: z.array(z.string().uuid('無效的分組標籤 ID')).min(1, '請至少選擇 1 個分組標籤').max(50),
});

export type CreateCardInput = z.infer<typeof createCardSchema>;
export type UpdateCardInput = z.infer<typeof updateCardSchema>;
export type ListCardsQuery = z.infer<typeof listCardsQuerySchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type CreateTagInput = z.infer<typeof createTagSchema>;
export type CreateGiftInput = z.infer<typeof createGiftSchema>;
export type UpdateGiftInput = z.infer<typeof updateGiftSchema>;
export type CreateProfileInput = z.infer<typeof createProfileSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type MergeCardsInput = z.infer<typeof mergeCardsSchema>;
export type AddIdentityInput = z.infer<typeof addIdentityBodySchema>;
