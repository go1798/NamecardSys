export type PhoneType = 'mobile' | 'office' | 'fax' | 'other';

export interface PhoneEntry {
  type: PhoneType;
  number: string;
  ext: string | null;
}

export interface SocialLinks {
  line: string | null;
  linkedin: string | null;
  wechat: string | null;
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

export interface CardRecord {
  id: string;
  company_id: string | null;
  referrer_id: string | null;
  full_name: string | null;
  english_name: string | null;
  titles: string[];
  department: string | null;
  company_name: string | null;
  company_tax_id: string | null;
  phones: PhoneEntry[];
  emails: string[];
  social_links: SocialLinks;
  website: string | null;
  address: string | null;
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
  created_at: string;
  updated_at: string;
  company?: CompanyRecord | null;
  referrer?: CardReferrerSummary | null;
  tags: TagRecord[];
  notes: CardNote[];
}

export interface ExtractedCardData {
  full_name: string | null;
  english_name: string | null;
  titles: string[];
  department: string | null;
  company_name: string | null;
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
