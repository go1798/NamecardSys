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
import { useTheme } from './hooks/useTheme';
import { FloatingDock, type AppTab } from './components/FloatingDock';
import { CardFolderList } from './components/CardFolderList';
import { CardDetail } from './components/CardDetail';
import { HomeView } from './components/HomeView';
import { ToolboxView } from './components/ToolboxView';
import { SettingsView } from './components/SettingsView';
import { GroupFilterSheet } from './components/GroupFilterSheet';
import { NotificationSheet } from './components/NotificationSheet';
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
  const { preference: themePreference, setPreference: setThemePreference } = useTheme();

  const [initializing, setInitializing] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('cards');
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [allUnfilteredCards, setAllUnfilteredCards] = useState<CardRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [filters, setFilters] = useState<CardFilters>({ q: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const [groupSheetOpen, setGroupSheetOpen] = useState(false);
  const [notificationSheetOpen, setNotificationSheetOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanInitialStep, setScanInitialStep] = useState<'upload' | 'camera'>('camera');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const connectAndLoad = useCallback(async (): Promise<boolean> => {
    const health = await apiClient.checkHealth();
    if (health.ok) {
      setIsDemoMode(false);
      const [cardsRes, tagsRes] = await Promise.all([
        apiClient.listCards({ q: '' }),
        apiClient.listTags(),
      ]);
      setCards(cardsRes.items);
      setAllUnfilteredCards(cardsRes.items);
      setTags(tagsRes.items);
      setSelectedId((prev) =>
        prev && cardsRes.items.some((c) => c.id === prev) ? prev : (cardsRes.items[0]?.id ?? null)
      );
      return true;
    }
    setIsDemoMode(true);
    setCards(DEMO_CARDS);
    setAllUnfilteredCards(DEMO_CARDS);
    setTags(DEMO_TAGS);
    setSelectedId((prev) =>
      prev && DEMO_CARDS.some((c) => c.id === prev) ? prev : (DEMO_CARDS[0]?.id ?? null)
    );
    return false;
  }, []);

  useEffect(() => {
    let cancelled = false;
    connectAndLoad().finally(() => {
      if (!cancelled) setInitializing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [connectAndLoad]);

  // 雲端連線模式時，篩選條件變更即呼叫後端 pg_trgm API
  useEffect(() => {
    if (initializing || isDemoMode) return;
    let cancelled = false;
    apiClient
      .listCards(filters)
      .then((res) => {
        if (cancelled) return;
        setCards(res.items);
        if (!filters.q && !filters.starred && !filters.needs_review && !filters.tag_id) {
          setAllUnfilteredCards(res.items);
        }
        setSelectedId((prev) =>
          prev && res.items.some((c) => c.id === prev) ? prev : (res.items[0]?.id ?? null)
        );
      })
      .catch(() => {
        if (!cancelled) {
          setIsDemoMode(true);
          setCards(DEMO_CARDS);
          setAllUnfilteredCards(DEMO_CARDS);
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

  const statsSource = isDemoMode ? cards : allUnfilteredCards;
  const starredCount = useMemo(
    () => statsSource.filter((c) => c.is_starred).length,
    [statsSource]
  );
  const reviewCount = useMemo(
    () => statsSource.filter((c) => c.needs_review).length,
    [statsSource]
  );
  const followupCount = useMemo(
    () =>
      statsSource.reduce(
        (acc, c) => acc + c.notes.filter((n) => Boolean(n.next_followup_date)).length,
        0
      ),
    [statsSource]
  );
  const alertCount = reviewCount + followupCount;

  const handleOpenQuickCamera = () => {
    setScanInitialStep('camera');
    setScanOpen(true);
  };

  const handleOpenAddModal = () => {
    setScanInitialStep('upload');
    setScanOpen(true);
  };

  const handleSelectCard = (id: string) => {
    setSelectedId(id);
    setActiveTab('cards');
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

  const handleDeleteTag = async (id: string) => {
    if (!isDemoMode) {
      await apiClient.deleteTag(id);
    }
    setTags((prev) => prev.filter((t) => t.id !== id));
    if (filters.tag_id === id) {
      setFilters((f) => ({ ...f, tag_id: undefined }));
    }
    showToast('已刪除標籤');
  };

  const syncCardPatchInState = (updated: CardRecord) => {
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setAllUnfilteredCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleUpdateCard = async (
    id: string,
    patch: Partial<CardRecord> & { tag_ids?: string[] }
  ) => {
    if (isDemoMode) {
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) => {
          if (c.id !== id) return c;
          const nextTags = patch.tag_ids
            ? tags.filter((t) => patch.tag_ids!.includes(t.id))
            : c.tags;
          const nextReferrer =
            patch.referrer_id !== undefined
              ? patch.referrer_id
                ? (() => {
                    const ref = list.find((r) => r.id === patch.referrer_id);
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
        });
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast('已更新名片資料');
      return;
    }

    const updated = await apiClient.updateCard(id, patch);
    syncCardPatchInState(updated);
    showToast('已更新名片資料');
  };

  const handleDeleteCard = async (id: string) => {
    if (!isDemoMode) {
      await apiClient.deleteCard(id);
    }
    setCards((prev) => {
      const next = prev.filter((c) => c.id !== id);
      setSelectedId((curr) => (curr === id ? (next[0]?.id ?? null) : curr));
      return next;
    });
    setAllUnfilteredCards((prev) => prev.filter((c) => c.id !== id));
    setMobileShowDetail(false);
    showToast('已刪除名片');
  };

  const handleDeleteBatch = async (ids: string[]) => {
    if (!isDemoMode) {
      await Promise.all(ids.map((id) => apiClient.deleteCard(id)));
    }
    const idSet = new Set(ids);
    setCards((prev) => {
      const next = prev.filter((c) => !idSet.has(c.id));
      setSelectedId((curr) => (curr && idSet.has(curr) ? (next[0]?.id ?? null) : curr));
      return next;
    });
    setAllUnfilteredCards((prev) => prev.filter((c) => !idSet.has(c.id)));
    showToast(`已批次刪除 ${ids.length} 張名片`);
  };

  const handleSelectCandidate = async (cardId: string, candidate: CandidateCompany) => {
    if (isDemoMode) {
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) =>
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
                  match_status: 'exact' as const,
                  last_synced_at: new Date().toISOString(),
                },
              }
            : c
        );
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast(`已切換商工主檔為「${candidate.official_name}」`);
      return;
    }
    const updated = await apiClient.selectCompany(cardId, candidate);
    syncCardPatchInState(updated);
    showToast(`已切換商工主檔為「${candidate.official_name}」`);
  };

  const handleResyncCompany = async (cardId: string) => {
    if (isDemoMode) {
      showToast('試用模式已完成商工資料模擬同步');
      return;
    }
    const updated = await apiClient.resyncCompany(cardId);
    syncCardPatchInState(updated);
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
    const apply = (list: CardRecord[]) =>
      list.map((c) => (c.id === cardId ? { ...c, notes: [created, ...c.notes] } : c));
    setCards(apply);
    setAllUnfilteredCards(apply);
    showToast('已新增互動跟進紀錄');
  };

  const handleDeleteNote = async (cardId: string, noteId: string) => {
    if (!isDemoMode) {
      await apiClient.deleteNote(cardId, noteId);
    }
    const apply = (list: CardRecord[]) =>
      list.map((c) =>
        c.id === cardId ? { ...c, notes: c.notes.filter((n) => n.id !== noteId) } : c
      );
    setCards(apply);
    setAllUnfilteredCards(apply);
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
      setAllUnfilteredCards((prev) => [newCard, ...prev]);
      setSelectedId(newCard.id);
      setActiveTab('cards');
      showToast(`已建立「${newCard.full_name || '新名片'}」（試用模式本機暫存）`);
      return;
    }

    const { card, duplicates } = await apiClient.createCard(payload);
    setCards((prev) => [card, ...prev]);
    setAllUnfilteredCards((prev) => [card, ...prev]);
    setSelectedId(card.id);
    setActiveTab('cards');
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

  const handleExportSelectedVcf = (selectedCards: CardRecord[]) => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadVCardFile(selectedCards, `namecards-selected-${dateStamp}.vcf`);
    showToast(`已匯出選取的 ${selectedCards.length} 筆聯絡人 (.vcf)`);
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
      showToast('試用模式已匯出 Excel 相容 CSV 備份');
      return;
    }
    window.location.href = apiClient.getExportXlsxUrl(filters);
  };

  const handleRetryCloudConnection = async () => {
    const ok = await connectAndLoad();
    showToast(ok ? '已成功連線雲端 API 與 PostgreSQL！' : '尚未連線到雲端後端，維持範例試用模式');
    return ok;
  };

  if (initializing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#f5f5f7] text-slate-600 dark:bg-[#0b0b0d] dark:text-zinc-300">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
        <p className="text-sm font-medium">正在載入 NamecardSys 名片夾...</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#f5f5f7] text-slate-900 dark:bg-[#0b0b0d] dark:text-[#f5f5f7]">
      {/* 主分頁內容區 */}
      {activeTab === 'home' && (
        <div className="flex-1 overflow-y-auto">
          <HomeView
            cards={statsSource}
            isDemoMode={isDemoMode}
            onSelectCard={handleSelectCard}
            onOpenQuickScan={handleOpenQuickCamera}
            onGoToFolder={(preset) => {
              setFilters({
                q: '',
                starred: preset?.starred,
                needs_review: preset?.needs_review,
              });
              setMobileShowDetail(false);
              setActiveTab('cards');
            }}
          />
        </div>
      )}

      {activeTab === 'cards' && (
        <div className="mx-auto grid w-full max-w-[1520px] flex-1 min-h-0 grid-cols-1 lg:grid-cols-[410px_1fr]">
          {/* 左側：名片夾（日期分組縮圖清單） */}
          <div className={`min-h-0 ${mobileShowDetail ? 'hidden lg:block' : 'block'}`}>
            <CardFolderList
              cards={visibleCards}
              allCardsCount={statsSource.length}
              tags={tags}
              filters={filters}
              selectedId={selectedCard?.id ?? null}
              isDemoMode={isDemoMode}
              alertCount={alertCount}
              reviewCount={reviewCount}
              followupCount={followupCount}
              onFiltersChange={setFilters}
              onSelectCard={handleSelectCard}
              onOpenNotifications={() => setNotificationSheetOpen(true)}
              onOpenGroupSheet={() => setGroupSheetOpen(true)}
              onOpenAddModal={handleOpenAddModal}
              onOpenSettings={() => setActiveTab('settings')}
              onToggleStar={(card) =>
                void handleUpdateCard(card.id, { is_starred: !card.is_starred })
              }
              onExportSingleVcf={handleExportSingleVcf}
              onExportSelectedVcf={handleExportSelectedVcf}
              onDeleteCard={handleDeleteCard}
              onDeleteBatch={handleDeleteBatch}
            />
          </div>

          {/* 右側：名片詳細檢視（手機版全頁 / 桌面版即時右欄） */}
          <div
            className={`min-h-0 flex flex-col ${
              mobileShowDetail ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {mobileShowDetail && (
              <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-[#f5f5f7]/90 px-4 py-3 backdrop-blur-xl lg:hidden dark:border-white/10 dark:bg-[#0b0b0d]/90">
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  名片夾
                </button>
                <span className="truncate max-w-[60%] text-sm font-bold text-slate-900 dark:text-white">
                  {selectedCard?.full_name || selectedCard?.english_name || '名片詳情'}
                </span>
                <span className="w-12" />
              </div>
            )}

            {selectedCard ? (
              <CardDetail
                card={selectedCard}
                allCards={statsSource}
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
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400 dark:text-zinc-500">
                <ScanLine className="h-12 w-12 mb-3 opacity-35" />
                <p className="text-base font-semibold text-slate-600 dark:text-zinc-300">
                  尚未選擇名片
                </p>
                <p className="mt-1 text-xs">
                  點選左側名片即可檢視完整資料與台灣商工情報，或點擊底部相機立即掃描。
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'toolbox' && (
        <div className="flex-1 overflow-y-auto">
          <ToolboxView
            totalCards={visibleCards.length}
            tags={tags}
            isDemoMode={isDemoMode}
            onExportVcf={handleExportBatchVcf}
            onExportXlsx={handleExportXlsx}
            onCreateTag={handleCreateTag}
            onDeleteTag={handleDeleteTag}
          />
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="flex-1 overflow-y-auto">
          <SettingsView
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            isDemoMode={isDemoMode}
            onRetryCloudConnection={handleRetryCloudConnection}
            totalCards={statsSource.length}
          />
        </div>
      )}

      {/* 底部懸浮毛玻璃導覽列（手機詳情頁時隱藏以免遮住底部操作；其餘常駐） */}
      {!(activeTab === 'cards' && mobileShowDetail) && (
        <FloatingDock
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            setMobileShowDetail(false);
          }}
          onQuickScan={handleOpenQuickCamera}
          alertCount={alertCount}
        />
      )}

      {/* 分組篩選抽屜 */}
      <GroupFilterSheet
        isOpen={groupSheetOpen}
        filters={filters}
        tags={tags}
        totalCount={statsSource.length}
        starredCount={starredCount}
        reviewCount={reviewCount}
        onSelect={setFilters}
        onClose={() => setGroupSheetOpen(false)}
      />

      {/* 通知提醒抽屜 */}
      <NotificationSheet
        isOpen={notificationSheetOpen}
        cards={statsSource}
        onSelectCard={handleSelectCard}
        onClose={() => setNotificationSheetOpen(false)}
      />

      {/* 掃描與即時相機建檔 */}
      <ScanModal
        isOpen={scanOpen}
        initialStep={scanInitialStep}
        isDemoMode={isDemoMode}
        tags={tags}
        onClose={() => setScanOpen(false)}
        onSaveCard={handleSaveNewCard}
      />

      {/* Toast 提示訊息 */}
      {toast && (
        <div className="fixed top-5 left-1/2 z-[70] -translate-x-1/2 rounded-full border border-white/15 bg-slate-900/95 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur dark:bg-white dark:text-slate-950">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
