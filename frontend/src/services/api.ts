import type {
  AnalyzeScanResponse,
  CandidateCompany,
  CardFilters,
  CardNote,
  CardRecord,
  DuplicateMatch,
  MoeaEnrichmentResult,
  NoteType,
  PhoneEntry,
  SocialLinks,
  TagRecord,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

export interface CreateCardPayload {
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
  tag_ids?: string[];
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
  });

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
  async checkHealth(): Promise<{ ok: boolean; ai_configured?: boolean }> {
    const isRemoteCloud = /^https?:\/\//i.test(API_BASE);
    const timeoutMs = isRemoteCloud ? 15000 : 2500;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${API_BASE}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return { ok: false };
      const data = (await res.json()) as { status?: string; ai_configured?: boolean };
      return { ok: data.status === 'ok', ai_configured: data.ai_configured };
    } catch {
      return { ok: false };
    }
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

  async analyzeScan(frontBlob: Blob, backBlob?: Blob | null): Promise<AnalyzeScanResponse> {
    const form = new FormData();
    form.append('front', frontBlob, 'front.webp');
    if (backBlob) {
      form.append('back', backBlob, 'back.webp');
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

  getExportVcfUrl(filters: CardFilters, singleCardId?: string): string {
    if (singleCardId) return `${API_BASE}/export/vcf/${singleCardId}`;
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.starred) params.set('starred', 'true');
    if (filters.needs_review) params.set('needs_review', 'true');
    if (filters.tag_id) params.set('tag_id', filters.tag_id);
    const qs = params.toString();
    return `${API_BASE}/export/vcf${qs ? `?${qs}` : ''}`;
  },

  getExportXlsxUrl(filters: CardFilters): string {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.starred) params.set('starred', 'true');
    if (filters.needs_review) params.set('needs_review', 'true');
    if (filters.tag_id) params.set('tag_id', filters.tag_id);
    const qs = params.toString();
    return `${API_BASE}/export/xlsx${qs ? `?${qs}` : ''}`;
  },
};
