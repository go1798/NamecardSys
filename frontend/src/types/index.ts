export type UserRole = 'admin' | 'member';

export interface UserSummary {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  allow_batch_export?: boolean;
  monthly_scan_quota: number;
  ai_scan_count: number;
  ai_scan_month: string;
  webhook_url: string | null;
  last_login_at: string | null;
  created_at: string;
  card_count?: number;
}

export interface SecuritySettings {
  anti_copy_enabled: boolean;
  watermark_enabled: boolean;
}

export interface AuditLogRecord {
  id: string;
  user_id: string | null;
  user_email: string | null;
  action: string;
  detail: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export type PhoneType = 'mobile' | 'office' | 'fax' | 'other';

export interface PhoneEntry {
  type: PhoneType;
  number: string;
  ext: string | null;
  label?: string | null;
}

export interface AddressEntry {
  label: string;
  address: string;
}

export interface AdditionalCompanyEntry {
  company_name: string;
  company_tax_id: string | null;
  titles: string[];
  department: string | null;
  phones: PhoneEntry[];
  emails: string[];
  address: string | null;
  website: string | null;
}

export interface SocialLinks {
  line: string | null;
  linkedin: string | null;
  wechat: string | null;
  facebook?: string | null;
  instagram?: string | null;
  whatsapp?: string | null;
}

export interface CropPoint {
  x: number;
  y: number;
}

export interface CropCorners {
  topLeft: CropPoint;
  topRight: CropPoint;
  bottomRight: CropPoint;
  bottomLeft: CropPoint;
}

export type CompanyEntityType = 'company' | 'business' | 'organization' | 'foreign' | 'unknown';

export type CompanyMatchStatus =
  | 'exact'
  | 'fuzzy_matched'
  | 'ambiguous'
  | 'not_found'
  | 'not_applicable'
  | 'unmatched';

export interface CandidateCompany {
  tax_id: string | null;
  official_name: string;
  entity_type: CompanyEntityType;
  registration_status: string | null;
  representative: string | null;
  authorized_capital: number | null;
  paid_in_capital: number | null;
  established_date: string | null;
  registered_address: string | null;
  business_items: string[];
  match_score: number;
  match_reasons: string[];
}

export interface CompanyRecord {
  id: string;
  tax_id: string | null;
  official_name: string;
  entity_type: CompanyEntityType;
  registration_status: string | null;
  representative: string | null;
  authorized_capital: number | null;
  paid_in_capital: number | null;
  established_date: string | null;
  registered_address: string | null;
  business_items: string[];
  match_status: CompanyMatchStatus;
  last_synced_at: string | null;
}

export type NoteType = 'meeting' | 'call' | 'negotiation' | 'followup' | 'general';

export interface CardNote {
  id: string;
  card_id: string;
  note_type: NoteType;
  content: string;
  event_date: string;
  next_followup_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface TagRecord {
  id: string;
  name: string;
  color: string;
  card_count?: number;
}

export interface CardReferrerSummary {
  id: string;
  full_name: string | null;
  company_name: string | null;
}

export type GiftDirection = 'sent' | 'received';

export interface CardGift {
  id: string;
  card_id: string;
  direction: GiftDirection;
  occasion: string;
  gift_name: string;
  quantity: number;
  estimated_value: number | null;
  gift_date: string;
  photo_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  card_full_name?: string | null;
  card_company_name?: string | null;
}

export interface GiftPriceSourceLink {
  title: string;
  url: string;
}

export interface GiftPhotoAnalysisResult {
  gift_name: string;
  brand: string | null;
  estimated_value: number | null;
  price_range: string | null;
  price_source: string;
  suggested_occasion: string | null;
  google_shopping_query: string;
  used_web_search: boolean;
  sources: GiftPriceSourceLink[];
}

export type ProfileThemePreset = 'violet' | 'obsidian' | 'emerald' | 'ocean' | 'gold' | 'crimson';

export interface ProfileExtraLink {
  platform: string;
  label?: string | null;
  value: string;
}

export interface MyProfile {
  id: string;
  slug: string;
  identity_label: string;
  theme_preset: ProfileThemePreset;
  custom_bg_color?: string | null;
  custom_bg_image_url?: string | null;
  avatar_url: string | null;
  company_logo_url?: string | null;
  show_avatar?: boolean;
  show_company_logo?: boolean;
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
  extra_links?: ProfileExtraLink[];
  bio: string | null;
  is_default: boolean;
  is_public: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface VoiceSummaryResult {
  transcript: string;
  summary: string;
  suggested_note_type: NoteType;
  next_followup_date: string | null;
  detected_gift: {
    direction: GiftDirection;
    occasion: string;
    gift_name: string;
    estimated_value: number | null;
  } | null;
}

export interface CardIdentityRecord {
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
  created_at: string;
  updated_at: string;
  company?: CompanyRecord | null;
}

export interface CardRecord {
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
  crop_corners: { front?: CropCorners; back?: CropCorners } | null;
  met_at: string | null;
  industry_category: string | null;
  candidate_companies: CandidateCompany[];
  raw_ocr_text: string | null;
  ai_confidence: number | null;
  is_starred: boolean;
  needs_review: boolean;
  birthday: string | null;
  birthday_year_known: boolean;
  personal_preferences: string | null;
  memo?: string | null;
  synced_to_phone_at?: string | null;
  created_at: string;
  updated_at: string;
  company?: CompanyRecord | null;
  referrer?: CardReferrerSummary | null;
  tags: TagRecord[];
  notes: CardNote[];
  gifts: CardGift[];
  identities?: CardIdentityRecord[];
}

export interface ExtractedCardData {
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
  website: string | null;
  address: string | null;
  social_links: SocialLinks;
  industry_category: string | null;
  raw_ocr_text: string | null;
  ai_confidence: number;
  needs_review: boolean;
  front_rotation_degrees?: 0 | 90 | 180 | 270;
  back_rotation_degrees?: 0 | 90 | 180 | 270;
  additional_companies?: AdditionalCompanyEntry[];
}

export interface MoeaEnrichmentResult {
  match_status: CompanyMatchStatus;
  selected: CandidateCompany | null;
  candidates: CandidateCompany[];
}

export interface DuplicateMatch {
  card_id: string;
  full_name: string | null;
  company_name: string | null;
  reasons: string[];
}

export interface AnalyzeScanResponse {
  front_image_url: string;
  back_image_url: string | null;
  extracted: ExtractedCardData;
  moea: MoeaEnrichmentResult;
  duplicates: DuplicateMatch[];
}

export interface CardFilters {
  q: string;
  starred?: boolean;
  needs_review?: boolean;
  tag_id?: string;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  scope: 'readonly';
  include_gift_amounts: boolean;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}
