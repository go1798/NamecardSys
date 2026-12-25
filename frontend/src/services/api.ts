import type {
  AddressEntry,
  AnalyzeScanResponse,
  AuditLogRecord,
  CandidateCompany,
  CardFilters,
  CardGift,
  CardNote,
  CardRecord,
  DuplicateMatch,
  ExtractedCardData,
  GiftDirection,
  GiftPhotoAnalysisResult,
  MoeaEnrichmentResult,
  MyProfile,
  NoteType,
  PhoneEntry,
  ProfileExtraLink,
  ProfileThemePreset,
  SecuritySettings,
  SocialLinks,
  TagRecord,
  UserRole,
  UserSummary,
  VoiceSummaryResult,
} from '../types';
import { getStoredLockPolicy } from '../hooks/usePreferences';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';
const TOKEN_STORAGE_KEY = 'namecard_auth_token';

export function getStoredAuthToken(): string {
  if (typeof window === 'undefined') return '';
  return (
    window.sessionStorage.getItem(TOKEN_STORAGE_KEY) ||
    window.localStorage.getItem(TOKEN_STORAGE_KEY) ||
    ''
  );
}

export function setStoredAuthToken(token: string, sessionOnly?: boolean): void {
  if (typeof window === 'undefined') return;
  const useSession = sessionOnly ?? getStoredLockPolicy() === 'session';
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  if (!token) return;
  if (useSession) {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
}

export function migrateTokenStoragePolicy(policy: '30d' | 'session'): void {
  const token = getStoredAuthToken();
  if (!token) return;
  setStoredAuthToken(token, policy === 'session');
}

export interface CreateCardPayload {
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
  met_at: string | null;
  industry_category: string | null;
  referrer_id?: string | null;
  candidate_companies?: CandidateCompany[];
  selected_company?: CandidateCompany | null;
  company_match_status?: MoeaEnrichmentResult['match_status'];
  raw_ocr_text?: string | null;
  ai_confidence?: number | null;
  is_starred?: boolean;
  needs_review?: boolean;
  birthday?: string | null;
  birthday_year_known?: boolean;
  personal_preferences?: string | null;
  memo?: string | null;
  tag_ids?: string[];
  skip_moea_lookup?: boolean;
}

export interface AddIdentityPayload extends CreateCardPayload {
  mode?: 'append' | 'replace_primary';
  keep_old_as_historical?: boolean;
}

export interface PushPreferences {
  notify_birthdays: boolean;
  notify_followups: boolean;
  notify_silent: boolean;
}

export interface ProfileUpsertPayload {
  slug?: string;
  identity_label: string;
  theme_preset: ProfileThemePreset;
  custom_bg_color?: string | null;
  custom_bg_image_url?: string | null;
  avatar_url?: string | null;
  company_logo_url?: string | null;
  show_avatar?: boolean;
  show_company_logo?: boolean;
  card_front_image_url?: string | null;
  card_back_image_url?: string | null;
  full_name: string;
  english_name?: string | null;
  title?: string | null;
  company_name?: string | null;
  company_tax_id?: string | null;
  phones: PhoneEntry[];
  emails: string[];
  website?: string | null;
  address?: string | null;
  social_links: SocialLinks;
  extra_links?: ProfileExtraLink[];
  bio?: string | null;
  is_default?: boolean;
  is_public?: boolean;
  sort_order?: number;
}

export interface CreateGiftPayload {
  direction: GiftDirection;
  occasion: string;
  gift_name: string;
  quantity?: number;
  estimated_value?: number | null;
  gift_date?: string;
  photo_url?: string | null;
  notes?: string | null;
}

export type UpdateGiftPayload = Partial<CreateGiftPayload>;

export interface HealthStatus {
  ok: boolean;
  ai_configured?: boolean;
  gemini_model?: string;
  storage_driver?: string;
  auth_enabled?: boolean;
  multi_user?: boolean;
  latencyMs?: number;
}

export interface AiProbeResult {
  ok: boolean;
  status:
    | 'ok'
    | 'overloaded'
    | 'quota_exceeded'
    | 'unconfigured'
    | 'auth_error'
    | 'model_error'
    | 'error';
  model: string;
  latencyMs: number;
  message: string;
  resetHint?: string;
  tested_at?: string;
}

export interface AuthStatusResponse {
  auth_enabled: boolean;
  needs_initial_setup: boolean;
  authenticated: boolean;
  user: UserSummary | null;
  security_settings?: SecuritySettings;
  webauthn_registered: boolean;
  webauthn_count: number;
}

export interface BootstrapResponse extends AuthStatusResponse {
  ok: boolean;
  latencyMs?: number;
  ai_configured?: boolean;
  gemini_model?: string;
  storage_driver?: string;
  cards: CardRecord[];
  tags: TagRecord[];
  profiles: MyProfile[];
}

export class UnauthorizedError extends Error {
  constructor(message = '請先登入您的帳號') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });

  if (res.status === 401) {
    throw new UnauthorizedError();
  }

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) errMsg = data.error;
    } catch {
      // ignore non-json errors
    }
    throw new Error(errMsg);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const apiClient = {
  getApiBase(): string {
    return API_BASE;
  },

  async checkHealth(): Promise<HealthStatus> {
    const isRemoteCloud = /^https?:\/\//i.test(API_BASE);
    const timeoutMs = isRemoteCloud ? 15000 : 2500;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${API_BASE}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return { ok: false };
      const data = (await res.json()) as {
        status?: string;
        ai_configured?: boolean;
        gemini_model?: string;
        storage_driver?: string;
        auth_enabled?: boolean;
        multi_user?: boolean;
        database?: { latencyMs?: number };
      };
      return {
        ok: data.status === 'ok',
        ai_configured: data.ai_configured,
        gemini_model: data.gemini_model,
        storage_driver: data.storage_driver,
        auth_enabled: data.auth_enabled,
        multi_user: data.multi_user,
        latencyMs: data.database?.latencyMs,
      };
    } catch {
      return { ok: false };
    }
  },

  async testAiConnection(): Promise<AiProbeResult> {
    return apiFetch<AiProbeResult>('/health/ai-test', {
      method: 'POST',
    });
  },

  async bootstrap(rpId?: string): Promise<BootstrapResponse | null> {
    const isRemoteCloud = /^https?:\/\//i.test(API_BASE);
    const timeoutMs = isRemoteCloud ? 22000 : 3000;
    const token = getStoredAuthToken();
    const qs = rpId ? `?rp_id=${encodeURIComponent(rpId)}` : '';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${API_BASE}/auth/bootstrap${qs}`, {
        signal: controller.signal,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      return (await res.json()) as BootstrapResponse;
    } catch {
      return null;
    }
  },

  async checkAuthStatus(rpId?: string): Promise<AuthStatusResponse> {
    const qs = rpId ? `?rp_id=${encodeURIComponent(rpId)}` : '';
    return apiFetch(`/auth/status${qs}`);
  },

  async register(payload: {
    email: string;
    password: string;
    display_name: string;
    invite_code?: string;
  }): Promise<{ ok: boolean; token: string; user: UserSummary }> {
    const res = await apiFetch<{ ok: boolean; token: string; user: UserSummary }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setStoredAuthToken(res.token);
    return res;
  },

  async login(
    email: string,
    password: string
  ): Promise<{ ok: boolean; token: string; user: UserSummary }> {
    const res = await apiFetch<{ ok: boolean; token: string; user: UserSummary }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) setStoredAuthToken(res.token);
    return res;
  },

  async getMe(): Promise<{ user: UserSummary }> {
    return apiFetch('/auth/me');
  },

  async updateMe(payload: {
    display_name?: string;
    webhook_url?: string | null;
  }): Promise<{ user: UserSummary }> {
    return apiFetch('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async changePassword(
    current_password: string,
    new_password: string
  ): Promise<{ ok: boolean; token?: string }> {
    const res = await apiFetch<{ ok: boolean; token?: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    });
    if (res.token) setStoredAuthToken(res.token);
    return res;
  },

  async logoutAllDevices(keepCurrent = false): Promise<{ ok: boolean; token?: string }> {
    const res = await apiFetch<{ ok: boolean; token?: string }>('/auth/logout-all', {
      method: 'POST',
      body: JSON.stringify({ keep_current: keepCurrent }),
    });
    if (keepCurrent && res.token) {
      setStoredAuthToken(res.token);
    }
    return res;
  },

  async reportSecurityAlert(
    event: 'watermark_tampered' | 'clone_domain_blocked' | 'devtools_copy_blocked',
    detail?: Record<string, unknown>
  ): Promise<void> {
    try {
      await apiFetch('/auth/security-alert', {
        method: 'POST',
        body: JSON.stringify({ event, detail }),
      });
    } catch {
      // 靜默失敗不干擾使用者主流程
    }
  },

  // --- 管理員專屬 API ---
  async getAdminOverview(): Promise<{
    invite_code: string;
    users: UserSummary[];
    security_settings: SecuritySettings;
  }> {
    return apiFetch('/auth/admin/overview');
  },

  async updateInviteCode(invite_code: string): Promise<{ ok: boolean; invite_code: string }> {
    return apiFetch('/auth/admin/invite-code', {
      method: 'PUT',
      body: JSON.stringify({ invite_code }),
    });
  },

  async updateSecuritySettings(
    patch: Partial<SecuritySettings>
  ): Promise<{ ok: boolean; security_settings: SecuritySettings }> {
    return apiFetch('/auth/admin/security-settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  async getAdminAuditLogs(limit = 40): Promise<{ items: AuditLogRecord[] }> {
    return apiFetch(`/auth/admin/audit-logs?limit=${limit}`);
  },

  async adminUpdateUser(
    id: string,
    patch: {
      is_active?: boolean;
      allow_batch_export?: boolean;
      monthly_scan_quota?: number;
      role?: UserRole;
    }
  ): Promise<{ user: UserSummary }> {
    return apiFetch(`/auth/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  // --- Apple Face ID / Touch ID WebAuthn ---
  async listWebAuthnCredentials(): Promise<{
    items: Array<{
      id: string;
      device_label: string;
      rp_id: string;
      last_used_at: string | null;
      created_at: string;
    }>;
  }> {
    return apiFetch('/auth/webauthn/credentials');
  },

  async deleteWebAuthnCredential(id: string): Promise<void> {
    return apiFetch(`/auth/webauthn/credentials/${id}`, { method: 'DELETE' });
  },

  async getWebAuthnRegisterOptions(rpId: string): Promise<{
    challenge: string;
    rp_id: string;
    exclude_credential_ids: string[];
  }> {
    return apiFetch('/auth/webauthn/register-options', {
      method: 'POST',
      body: JSON.stringify({ rp_id: rpId }),
    });
  },

  async verifyWebAuthnRegister(payload: {
    rp_id: string;
    challenge: string;
    credential_id: string;
    public_key_spki: string;
    algorithm: number;
    device_label: string;
  }): Promise<{ id: string; device_label: string; rp_id: string; created_at: string }> {
    return apiFetch('/auth/webauthn/register-verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getWebAuthnLoginOptions(rpId: string): Promise<{
    challenge: string;
    rp_id: string;
    allow_credential_ids: string[];
  }> {
    return apiFetch('/auth/webauthn/login-options', {
      method: 'POST',
      body: JSON.stringify({ rp_id: rpId }),
    });
  },

  async verifyWebAuthnLogin(payload: {
    rp_id: string;
    challenge: string;
    credential_id: string;
    authenticator_data: string;
    client_data_json: string;
    signature: string;
  }): Promise<{ ok: boolean; token: string; user: UserSummary }> {
    const res = await apiFetch<{ ok: boolean; token: string; user: UserSummary }>(
      '/auth/webauthn/login-verify',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (res.token) setStoredAuthToken(res.token);
    return res;
  },

  async listCards(filters: CardFilters): Promise<{ items: CardRecord[]; total: number }> {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.starred) params.set('starred', 'true');
    if (filters.needs_review) params.set('needs_review', 'true');
    if (filters.tag_id) params.set('tag_id', filters.tag_id);
    const qs = params.toString();
    return apiFetch<{ items: CardRecord[]; total: number }>(`/cards${qs ? `?${qs}` : ''}`);
  },

  async createCard(payload: CreateCardPayload): Promise<{
    card: CardRecord;
    duplicates: DuplicateMatch[];
  }> {
    return apiFetch('/cards', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateCard(id: string, payload: Partial<CreateCardPayload>): Promise<CardRecord> {
    return apiFetch(`/cards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteCard(id: string): Promise<void> {
    return apiFetch(`/cards/${id}`, { method: 'DELETE' });
  },

  async mergeCards(primaryCardId: string, secondaryCardIds: string[]): Promise<CardRecord> {
    return apiFetch('/cards/merge', {
      method: 'POST',
      body: JSON.stringify({
        primary_card_id: primaryCardId,
        secondary_card_ids: secondaryCardIds,
      }),
    });
  },

  async batchAddTags(
    cardIds: string[],
    tagIds: string[]
  ): Promise<{ ok: boolean; added: number }> {
    return apiFetch('/cards/batch-tags', {
      method: 'POST',
      body: JSON.stringify({
        card_ids: cardIds,
        tag_ids: tagIds,
      }),
    });
  },

  async addCardIdentity(
    targetCardId: string,
    payload: AddIdentityPayload
  ): Promise<CardRecord> {
    return apiFetch(`/cards/${targetCardId}/identities`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async promoteCardIdentity(cardId: string, identityId: string): Promise<CardRecord> {
    return apiFetch(`/cards/${cardId}/identities/${identityId}/promote`, {
      method: 'POST',
    });
  },

  async splitCardIdentity(
    cardId: string,
    identityId: string
  ): Promise<{ primary_card: CardRecord; new_card: CardRecord }> {
    return apiFetch(`/cards/${cardId}/identities/${identityId}/split`, {
      method: 'POST',
    });
  },

  async deleteCardIdentity(cardId: string, identityId: string): Promise<CardRecord> {
    return apiFetch(`/cards/${cardId}/identities/${identityId}`, {
      method: 'DELETE',
    });
  },

  async importVcf(
    vcfContent: string,
    tagIds: string[] = []
  ): Promise<{ total_parsed: number; imported: number; skipped: number }> {
    return apiFetch('/cards/import-vcf', {
      method: 'POST',
      body: JSON.stringify({ vcf_content: vcfContent, tag_ids: tagIds }),
    });
  },

  async selectCompany(cardId: string, candidate: CandidateCompany): Promise<CardRecord> {
    return apiFetch(`/cards/${cardId}/select-company`, {
      method: 'POST',
      body: JSON.stringify({ candidate }),
    });
  },

  async resyncCompany(cardId: string): Promise<CardRecord> {
    return apiFetch(`/cards/${cardId}/resync-company`, { method: 'POST' });
  },

  async addNote(
    cardId: string,
    payload: {
      note_type: NoteType;
      content: string;
      event_date?: string;
      next_followup_date?: string | null;
    }
  ): Promise<CardNote> {
    return apiFetch(`/cards/${cardId}/notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteNote(cardId: string, noteId: string): Promise<void> {
    return apiFetch(`/cards/${cardId}/notes/${noteId}`, { method: 'DELETE' });
  },

  async addGift(cardId: string, payload: CreateGiftPayload): Promise<CardGift> {
    return apiFetch(`/cards/${cardId}/gifts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateGift(cardId: string, giftId: string, payload: UpdateGiftPayload): Promise<CardGift> {
    return apiFetch(`/cards/${cardId}/gifts/${giftId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteGift(cardId: string, giftId: string): Promise<void> {
    return apiFetch(`/cards/${cardId}/gifts/${giftId}`, { method: 'DELETE' });
  },

  async listAllGifts(filters?: {
    year?: string;
    occasion?: string;
    direction?: GiftDirection;
  }): Promise<{ items: CardGift[] }> {
    const params = new URLSearchParams();
    if (filters?.year) params.set('year', filters.year);
    if (filters?.occasion) params.set('occasion', filters.occasion);
    if (filters?.direction) params.set('direction', filters.direction);
    const qs = params.toString();
    return apiFetch(`/gifts${qs ? `?${qs}` : ''}`);
  },

  async analyzeGiftPhoto(photoDataUrl: string): Promise<GiftPhotoAnalysisResult> {
    return apiFetch('/gifts/analyze-photo', {
      method: 'POST',
      body: JSON.stringify({ photo_data_url: photoDataUrl }),
    });
  },

  async listProfiles(): Promise<{ items: MyProfile[] }> {
    return apiFetch('/my-profiles');
  },

  async createProfile(payload: ProfileUpsertPayload): Promise<MyProfile> {
    return apiFetch('/my-profiles', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateProfile(id: string, payload: Partial<ProfileUpsertPayload>): Promise<MyProfile> {
    return apiFetch(`/my-profiles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteProfile(id: string): Promise<void> {
    return apiFetch(`/my-profiles/${id}`, { method: 'DELETE' });
  },

  async getPublicProfile(slug: string): Promise<MyProfile> {
    const res = await fetch(`${API_BASE}/public/profiles/${encodeURIComponent(slug)}`);
    if (!res.ok) throw new Error('找不到此公開數位名片');
    return (await res.json()) as MyProfile;
  },

  getPublicProfileVcfUrl(slug: string): string {
    return `${API_BASE}/public/profiles/${encodeURIComponent(slug)}/vcf`;
  },

  async summarizeVoice(audioBlob: Blob, contactContext?: string): Promise<VoiceSummaryResult> {
    const form = new FormData();
    const ext = audioBlob.type.includes('mp4') ? 'm4a' : 'webm';
    form.append('audio', audioBlob, `memo.${ext}`);
    if (contactContext) form.append('contact_context', contactContext);
    return apiFetch('/voice/summarize', {
      method: 'POST',
      body: form,
    });
  },

  async listTags(): Promise<{ items: TagRecord[] }> {
    return apiFetch('/tags');
  },

  async createTag(name: string, color: string): Promise<TagRecord> {
    return apiFetch('/tags', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    });
  },

  async deleteTag(id: string): Promise<void> {
    return apiFetch(`/tags/${id}`, { method: 'DELETE' });
  },

  async analyzeScan(
    frontBlob: Blob,
    backBlob?: Blob | null,
    lang?: string,
    options?: { deferMoea?: boolean }
  ): Promise<AnalyzeScanResponse> {
    const form = new FormData();
    const frontExt = frontBlob.type === 'image/jpeg' ? 'jpg' : 'webp';
    form.append('front', frontBlob, `front.${frontExt}`);
    if (backBlob) {
      const backExt = backBlob.type === 'image/jpeg' ? 'jpg' : 'webp';
      form.append('back', backBlob, `back.${backExt}`);
    }
    if (lang && lang !== 'auto') {
      form.append('lang', lang);
    }
    if (options?.deferMoea) {
      form.append('defer_moea', 'true');
    }
    return apiFetch('/scan/analyze', {
      method: 'POST',
      body: form,
    });
  },

  async moeaLookup(payload: {
    tax_id?: string | null;
    company_name?: string | null;
    address?: string | null;
    full_name?: string | null;
  }): Promise<MoeaEnrichmentResult> {
    return apiFetch('/scan/moea-lookup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async markPhoneSynced(cardIds?: string[]): Promise<{ ok: boolean; updated: number }> {
    return apiFetch('/export/mark-phone-synced', {
      method: 'POST',
      body: JSON.stringify(cardIds ? { card_ids: cardIds } : {}),
    });
  },

  async restoreJsonBackup(backupData: unknown): Promise<{
    ok: boolean;
    imported_tags: number;
    imported_profiles: number;
    imported_cards: number;
    imported_notes: number;
    imported_gifts: number;
    skipped_cards: number;
  }> {
    return apiFetch('/export/json-restore', {
      method: 'POST',
      body: JSON.stringify(backupData),
    });
  },

  async createDownloadTicket(scope: 'single' | 'batch' = 'batch'): Promise<string> {
    const res = await apiFetch<{ ticket: string }>('/export/ticket', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    });
    return res.ticket;
  },

  getExportVcfUrl(
    filters: CardFilters,
    singleCardId?: string,
    options?: { unsyncedOnly?: boolean; ticket?: string }
  ): string {
    const params = new URLSearchParams();
    if (options?.ticket) params.set('ticket', options.ticket);
    if (singleCardId) {
      const qs = params.toString();
      return `${API_BASE}/export/vcf/${singleCardId}${qs ? `?${qs}` : ''}`;
    }
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.starred) params.set('starred', 'true');
    if (filters.needs_review) params.set('needs_review', 'true');
    if (filters.tag_id) params.set('tag_id', filters.tag_id);
    if (options?.unsyncedOnly) params.set('unsynced_only', 'true');
    const qs = params.toString();
    return `${API_BASE}/export/vcf${qs ? `?${qs}` : ''}`;
  },

  getExportXlsxUrl(filters: CardFilters, ticket?: string): string {
    const params = new URLSearchParams();
    if (ticket) params.set('ticket', ticket);
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.starred) params.set('starred', 'true');
    if (filters.needs_review) params.set('needs_review', 'true');
    if (filters.tag_id) params.set('tag_id', filters.tag_id);
    const qs = params.toString();
    return `${API_BASE}/export/xlsx${qs ? `?${qs}` : ''}`;
  },

  getExportCsvUrl(
    format: 'google' | 'outlook' | 'crm',
    filters: CardFilters,
    ticket?: string
  ): string {
    const params = new URLSearchParams();
    params.set('format', format);
    if (ticket) params.set('ticket', ticket);
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.starred) params.set('starred', 'true');
    if (filters.needs_review) params.set('needs_review', 'true');
    if (filters.tag_id) params.set('tag_id', filters.tag_id);
    return `${API_BASE}/export/csv?${params.toString()}`;
  },

  getJsonBackupUrl(ticket?: string): string {
    const params = new URLSearchParams();
    if (ticket) params.set('ticket', ticket);
    const qs = params.toString();
    return `${API_BASE}/export/json-backup${qs ? `?${qs}` : ''}`;
  },

  async listApiKeys(): Promise<{ items: import('../types').ApiKeySummary[] }> {
    return apiFetch('/api-keys');
  },

  async createApiKey(payload: {
    name: string;
    include_gift_amounts?: boolean;
  }): Promise<{ key: import('../types').ApiKeySummary; plaintext_key: string }> {
    return apiFetch('/api-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateApiKey(
    id: string,
    payload: { name?: string; include_gift_amounts?: boolean }
  ): Promise<import('../types').ApiKeySummary> {
    return apiFetch(`/api-keys/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async revokeApiKey(id: string): Promise<{ ok: boolean }> {
    return apiFetch(`/api-keys/${id}`, { method: 'DELETE' });
  },

  async replaceCardImage(
    cardId: string,
    imageBlob: Blob,
    side: 'front' | 'back',
    reanalyze = false
  ): Promise<{
    card: CardRecord;
    image_url: string;
    side: 'front' | 'back';
    extracted: ExtractedCardData | null;
  }> {
    const form = new FormData();
    form.append('image', imageBlob, `${side}.webp`);
    form.append('side', side);
    if (reanalyze) form.append('reanalyze', 'true');
    const token = getStoredAuthToken();
    const res = await fetch(`${API_BASE}/cards/${cardId}/image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const msg =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error: unknown }).error)
          : `上傳失敗 (${res.status})`;
      throw new Error(msg);
    }
    return data as {
      card: CardRecord;
      image_url: string;
      side: 'front' | 'back';
      extracted: ExtractedCardData | null;
    };
  },

  async getPushPublicKey(): Promise<{
    public_key: string;
    subscribed_count: number;
    preferences?: PushPreferences;
    cron_secret?: string;
  }> {
    return apiFetch('/push/public-key');
  },

  async updatePushPreferences(
    patch: Partial<PushPreferences>
  ): Promise<{
    ok: boolean;
    preferences: PushPreferences;
  }> {
    return apiFetch('/push/preferences', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async subscribePush(sub: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }): Promise<{ ok: boolean; subscribed_count: number }> {
    return apiFetch('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(sub),
    });
  },

  async unsubscribePush(endpoint?: string): Promise<{ ok: boolean; subscribed_count: number }> {
    return apiFetch('/push/subscribe', {
      method: 'DELETE',
      body: JSON.stringify(endpoint ? { endpoint } : {}),
    });
  },

  async sendTestPush(): Promise<{ ok: boolean; sent: number; failed: number; total: number }> {
    return apiFetch('/push/test', { method: 'POST' });
  },
};
