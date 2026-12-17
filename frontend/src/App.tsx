import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, ScanLine } from 'lucide-react';
import type {
  CandidateCompany,
  CardFilters,
  CardNote,
  CardRecord,
  NoteType,
  TagRecord,
} from './types';
import { DEMO_CARDS, DEMO_TAGS } from './data/mockData';
import { apiClient, type CreateCardPayload } from './services/api';
import { downloadOfflineCsvFallback, downloadVCardFile } from './utils/vcardClient';
import { TopBar } from './components/TopBar';
import { CardList } from './components/CardList';
import { CardDetail } from './components/CardDetail';
import { ScanModal } from './components/ScanModal';

function filterCardsLocally(cards: CardRecord[], filters: CardFilters): CardRecord[] {
  const q = filters.q.trim().toLowerCase();
  return cards.filter((c) => {
    if (filters.starred && !c.is_starred) return false;
    if (filters.needs_review && !c.needs_review) return false;
    if (filters.tag_id && !c.tags.some((t) => t.id === filters.tag_id)) return false;
    if (!q) return true;
    const haystack = [
      c.full_name,
      c.english_name,
      c.company_name,
      c.company_tax_id,
      c.company?.official_name,
      c.company?.representative,
      c.company?.tax_id,
      c.met_at,
      c.raw_ocr_text,
      ...c.titles,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function App() {
  const [initializing, setInitializing] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [cards, setCards] = useState<CardRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [filters, setFilters] = useState<CardFilters>({ q: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  // 啟動時偵測後端 API；若尚未連線，自動降級為「範例試用模式」
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      const health = await apiClient.checkHealth();
      if (cancelled) return;

      if (health.ok) {
        setIsDemoMode(false);
        const [cardsRes, tagsRes] = await Promise.all([
          apiClient.listCards({ q: '' }),
          apiClient.listTags(),
        ]);
        if (cancelled) return;
        setCards(cardsRes.items);
        setTags(tagsRes.items);
        setSelectedId(cardsRes.items[0]?.id ?? null);
      } else {
        setIsDemoMode(true);
        setCards(DEMO_CARDS);
        setTags(DEMO_TAGS);
        setSelectedId(DEMO_CARDS[0]?.id ?? null);
      }
      setInitializing(false);
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // 雲端連線模式時，篩選條件變更即呼叫後端 pg_trgm API
  useEffect(() => {
    if (initializing || isDemoMode) return;
    let cancelled = false;
    apiClient
      .listCards(filters)
      .then((res) => {
        if (cancelled) return;
        setCards(res.items);
        setSelectedId((prev) =>
          prev && res.items.some((c) => c.id === prev) ? prev : (res.items[0]?.id ?? null)
        );
      })
      .catch(() => {
        if (!cancelled) {
          setIsDemoMode(true);
          setCards(DEMO_CARDS);
          setTags(DEMO_TAGS);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filters, initializing, isDemoMode]);

  const visibleCards = useMemo(
    () => (isDemoMode ? filterCardsLocally(cards, filters) : cards),
    [cards, filters, isDemoMode]
  );

  const selectedCard = useMemo(
    () => visibleCards.find((c) => c.id === selectedId) ?? visibleCards[0] ?? null,
    [visibleCards, selectedId]
  );

  const handleSelectCard = (id: string) => {
    setSelectedId(id);
    setMobileShowDetail(true);
  };

  const handleCreateTag = async (name: string, color: string) => {
    if (isDemoMode) {
      const created: TagRecord = { id: crypto.randomUUID(), name, color };
      setTags((prev) => [...prev, created]);
      showToast(`已新增標籤「${name}」`);
      return;
    }
    const created = await apiClient.createTag(name, color);
    setTags((prev) => [...prev, created]);
    showToast(`已新增標籤「${name}」`);
  };

  const handleUpdateCard = async (
    id: string,
    patch: Partial<CardRecord> & { tag_ids?: string[] }
  ) => {
    if (isDemoMode) {
      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          const nextTags = patch.tag_ids
            ? tags.filter((t) => patch.tag_ids!.includes(t.id))
            : c.tags;
          const nextReferrer =
            patch.referrer_id !== undefined
              ? patch.referrer_id
                ? (() => {
                    const ref = prev.find((r) => r.id === patch.referrer_id);
                    return ref
                      ? { id: ref.id, full_name: ref.full_name, company_name: ref.company_name }
                      : null;
                  })()
                : null
              : c.referrer;
          return {
            ...c,
            ...patch,
            tags: nextTags,
            referrer: nextReferrer,
            updated_at: new Date().toISOString(),
          };
        })
      );
      showToast('已更新名片資料');
      return;
    }

    const updated = await apiClient.updateCard(id, patch);
    setCards((prev) => prev.map((c) => (c.id === id ? updated : c)));
    showToast('已更新名片資料');
  };

  const handleDeleteCard = async (id: string) => {
    if (!isDemoMode) {
      await apiClient.deleteCard(id);
    }
    setCards((prev) => {
      const next = prev.filter((c) => c.id !== id);
      setSelectedId(next[0]?.id ?? null);
      return next;
    });
    setMobileShowDetail(false);
    showToast('已刪除名片');
  };

  const handleSelectCandidate = async (cardId: string, candidate: CandidateCompany) => {
    if (isDemoMode) {
      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                company_tax_id: candidate.tax_id ?? c.company_tax_id,
                needs_review: false,
                company: {
                  id: c.company?.id ?? crypto.randomUUID(),
                  tax_id: candidate.tax_id,
                  official_name: candidate.official_name,
                  entity_type: candidate.entity_type,
                  registration_status: candidate.registration_status,
                  representative: candidate.representative,
                  authorized_capital: candidate.authorized_capital,
                  paid_in_capital: candidate.paid_in_capital,
                  established_date: candidate.established_date,
                  registered_address: candidate.registered_address,
                  business_items: candidate.business_items,
                  match_status: 'exact',
                  last_synced_at: new Date().toISOString(),
                },
              }
            : c
        )
      );
      showToast(`已切換商工主檔為「${candidate.official_name}」`);
      return;
    }
    const updated = await apiClient.selectCompany(cardId, candidate);
    setCards((prev) => prev.map((c) => (c.id === cardId ? updated : c)));
    showToast(`已切換商工主檔為「${candidate.official_name}」`);
  };

  const handleResyncCompany = async (cardId: string) => {
    if (isDemoMode) {
      showToast('試用模式已完成商工資料模擬同步');
      return;
    }
    const updated = await apiClient.resyncCompany(cardId);
    setCards((prev) => prev.map((c) => (c.id === cardId ? updated : c)));
    showToast('已重新同步經濟部商工情報');
  };

  const handleAddNote = async (
    cardId: string,
    payload: {
      note_type: NoteType;
      content: string;
      event_date: string;
      next_followup_date: string | null;
    }
  ) => {
    let created: CardNote;
    if (isDemoMode) {
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        card_id: cardId,
        note_type: payload.note_type,
        content: payload.content,
        event_date: payload.event_date,
        next_followup_date: payload.next_followup_date,
        created_at: now,
        updated_at: now,
      };
    } else {
      created = await apiClient.addNote(cardId, payload);
    }
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, notes: [created, ...c.notes] } : c))
    );
    showToast('已新增互動跟進紀錄');
  };

  const handleDeleteNote = async (cardId: string, noteId: string) => {
    if (!isDemoMode) {
      await apiClient.deleteNote(cardId, noteId);
    }
    setCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, notes: c.notes.filter((n) => n.id !== noteId) } : c
      )
    );
    showToast('已刪除互動紀錄');
  };

  const handleSaveNewCard = async (payload: CreateCardPayload) => {
    if (isDemoMode) {
      const now = new Date().toISOString();
      const newCard: CardRecord = {
        id: crypto.randomUUID(),
        company_id: payload.selected_company ? crypto.randomUUID() : null,
        referrer_id: payload.referrer_id ?? null,
        full_name: payload.full_name,
        english_name: payload.english_name,
        titles: payload.titles,
        department: payload.department,
        company_name: payload.company_name,
        company_tax_id: payload.company_tax_id,
        phones: payload.phones,
        emails: payload.emails,
        social_links: payload.social_links,
        website: payload.website,
        address: payload.address,
        front_image_url: payload.front_image_url,
        back_image_url: payload.back_image_url,
        crop_corners: null,
        met_at: payload.met_at,
        industry_category: payload.industry_category,
        candidate_companies: payload.candidate_companies ?? [],
        raw_ocr_text: payload.raw_ocr_text ?? null,
        ai_confidence: payload.ai_confidence ?? null,
        is_starred: false,
        needs_review: payload.needs_review ?? false,
        created_at: now,
        updated_at: now,
        company: payload.selected_company
          ? {
              id: crypto.randomUUID(),
              tax_id: payload.selected_company.tax_id,
              official_name: payload.selected_company.official_name,
              entity_type: payload.selected_company.entity_type,
              registration_status: payload.selected_company.registration_status,
              representative: payload.selected_company.representative,
              authorized_capital: payload.selected_company.authorized_capital,
              paid_in_capital: payload.selected_company.paid_in_capital,
              established_date: payload.selected_company.established_date,
              registered_address: payload.selected_company.registered_address,
              business_items: payload.selected_company.business_items,
              match_status: payload.company_match_status ?? 'exact',
              last_synced_at: now,
            }
          : null,
        referrer: null,
        tags: tags.filter((t) => (payload.tag_ids ?? []).includes(t.id)),
        notes: [],
      };
      setCards((prev) => [newCard, ...prev]);
      setSelectedId(newCard.id);
      showToast(`已建立「${newCard.full_name || '新名片'}」（試用模式本機暫存）`);
      return;
    }

    const { card, duplicates } = await apiClient.createCard(payload);
    setCards((prev) => [card, ...prev]);
    setSelectedId(card.id);
    showToast(
      duplicates.length > 0
        ? `已建檔，偵測到 ${duplicates.length} 筆疑似重複已標記待複核`
        : `已成功建檔「${card.full_name || '新名片'}」`
    );
  };

  const handleExportBatchVcf = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (isDemoMode) {
      downloadVCardFile(visibleCards, `namecards-demo-${dateStamp}.vcf`);
      showToast(`已匯出 ${visibleCards.length} 筆聯絡人為 vCard 3.0 (.vcf)`);
      return;
    }
    window.location.href = apiClient.getExportVcfUrl(filters);
  };

  const handleExportSingleVcf = (card: CardRecord) => {
    if (isDemoMode) {
      downloadVCardFile([card], `${card.full_name || card.english_name || 'contact'}.vcf`);
      showToast(`已匯出「${card.full_name || '聯絡人'}」vCard 3.0`);
      return;
    }
    window.location.href = apiClient.getExportVcfUrl(filters, card.id);
  };

  const handleExportXlsx = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (isDemoMode) {
      downloadOfflineCsvFallback(visibleCards, `namecards-demo-${dateStamp}.csv`);
      showToast('試用模式已匯出 Excel 相容 CSV 備份（連線後端可匯出雙工作表 .xlsx）');
      return;
    }
    window.location.href = apiClient.getExportXlsxUrl(filters);
  };

  if (initializing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-50 text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
        <p className="text-sm font-medium">正在載入 NamecardSys 雲端名片人脈系統...</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      <TopBar
        filters={filters}
        onFiltersChange={setFilters}
        tags={tags}
        onCreateTag={handleCreateTag}
        onExportVcf={handleExportBatchVcf}
        onExportXlsx={handleExportXlsx}
        onOpenScanner={() => setScanOpen(true)}
        isDemoMode={isDemoMode}
        totalCount={visibleCards.length}
      />

      {/* 桌面雙欄檢視 / 行動版單欄切換 */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 min-h-0 grid-cols-1 lg:grid-cols-[380px_1fr]">
        <div
          className={`min-h-0 ${mobileShowDetail ? 'hidden lg:block' : 'block'}`}
        >
          <CardList
            cards={visibleCards}
            selectedId={selectedCard?.id ?? null}
            onSelect={handleSelectCard}
            onToggleStar={(card) =>
              handleUpdateCard(card.id, { is_starred: !card.is_starred })
            }
          />
        </div>

        <div
          className={`min-h-0 flex flex-col ${
            mobileShowDetail ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {mobileShowDetail && (
            <div className="flex items-center border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600"
              >
                <ArrowLeft className="h-4 w-4" />
                返回名片清單
              </button>
            </div>
          )}

          {selectedCard ? (
            <CardDetail
              card={selectedCard}
              allCards={cards}
              allTags={tags}
              onUpdateCard={handleUpdateCard}
              onDeleteCard={handleDeleteCard}
              onSelectCandidate={handleSelectCandidate}
              onResyncCompany={handleResyncCompany}
              onAddNote={handleAddNote}
              onDeleteNote={handleDeleteNote}
              onExportSingleVcf={handleExportSingleVcf}
              onSelectReferrerCard={handleSelectCard}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <ScanLine className="h-12 w-12 mb-3 opacity-35" />
              <p className="text-base font-semibold text-slate-600">尚未選擇名片</p>
              <p className="mt-1 text-xs">
                請由左側點選聯絡人，或點擊「掃描新名片」快速建立您的人脈資料庫。
              </p>
            </div>
          )}
        </div>
      </div>

      <ScanModal
        isOpen={scanOpen}
        isDemoMode={isDemoMode}
        tags={tags}
        onClose={() => setScanOpen(false)}
        onSaveCard={handleSaveNewCard}
      />

      {/* Toast 提示訊息 */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
