import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ChevronRight,
  CloudOff,
  Download,
  GitMerge,
  Layers,
  ListChecks,
  Loader2,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Plus,
  PlusCircle,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { CardFilters, CardRecord, TagRecord } from '../types';
import type { DisplayOrderOption, SortOrderOption } from '../hooks/usePreferences';
import { getGoogleMapsUrl } from '../utils/format';

interface CardFolderListProps {
  cards: CardRecord[];
  allCardsCount: number;
  tags: TagRecord[];
  filters: CardFilters;
  selectedId: string | null;
  sortOrder?: SortOrderOption;
  displayOrder?: DisplayOrderOption;
  isDemoMode: boolean;
  alertCount: number;
  birthdayCount: number;
  reviewCount: number;
  followupCount: number;
  onFiltersChange: (next: CardFilters) => void;
  onSelectCard: (id: string) => void;
  onOpenNotifications: () => void;
  onOpenGroupSheet: () => void;
  onOpenAddModal: () => void;
  onOpenSettings: () => void;
  onToggleStar: (card: CardRecord) => void;
  onExportSingleVcf: (card: CardRecord) => void;
  onExportSelectedVcf: (selectedCards: CardRecord[]) => void;
  onDeleteCard: (id: string) => Promise<void>;
  onDeleteBatch: (ids: string[]) => Promise<void>;
  onMergeCards: (primaryCardId: string, secondaryCardIds: string[]) => Promise<void>;
  onBatchAssignTags?: (cardIds: string[], tagIds: string[]) => Promise<void>;
  onCreateTag?: (name: string, color: string) => Promise<void>;
}

export function CardFolderList({
  cards,
  allCardsCount,
  tags,
  filters,
  selectedId,
  sortOrder = 'date',
  displayOrder = 'zh_first',
  isDemoMode,
  alertCount,
  birthdayCount,
  reviewCount,
  followupCount,
  onFiltersChange,
  onSelectCard,
  onOpenNotifications,
  onOpenGroupSheet,
  onOpenAddModal,
  onOpenSettings,
  onToggleStar,
  onExportSingleVcf,
  onExportSelectedVcf,
  onDeleteCard,
  onDeleteBatch,
  onMergeCards,
  onBatchAssignTags,
  onCreateTag,
}: CardFolderListProps) {
  const [searchInput, setSearchInput] = useState(filters.q);
  const [manageMode, setManageMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionCard, setActionCard] = useState<CardRecord | null>(null);
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergePrimaryId, setMergePrimaryId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [batchTagModalOpen, setBatchTagModalOpen] = useState(false);
  const [batchTagIds, setBatchTagIds] = useState<string[]>([]);
  const [applyingTags, setApplyingTags] = useState(false);
  const [quickTagName, setQuickTagName] = useState('');
  const [creatingQuickTag, setCreatingQuickTag] = useState(false);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput !== filters.q) {
        onFiltersChange({ ...filters, q: searchInput });
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters, onFiltersChange]);

  // 依使用者偏好的排列順序分組／排序（建立日期 / 姓名 / 公司名稱）
  const groupedByDate = useMemo(() => {
    if (sortOrder === 'name') {
      const sorted = [...cards].sort((a, b) => {
        const na = a.full_name || a.english_name || a.company_name || '';
        const nb = b.full_name || b.english_name || b.company_name || '';
        return na.localeCompare(nb, 'zh-Hant');
      });
      return sorted.length > 0 ? [['依姓名排序', sorted] as [string, CardRecord[]]] : [];
    }
    if (sortOrder === 'company') {
      const sorted = [...cards].sort((a, b) => {
        const ca = a.company_sort_name || a.company_name || a.company?.official_name || '未填寫公司';
        const cb = b.company_sort_name || b.company_name || b.company?.official_name || '未填寫公司';
        return ca.localeCompare(cb, 'zh-Hant');
      });
      return sorted.length > 0 ? [['依公司名稱排序', sorted] as [string, CardRecord[]]] : [];
    }
    const groups = new Map<string, CardRecord[]>();
    const sorted = [...cards].sort((a, b) => b.created_at.localeCompare(a.created_at));
    for (const card of sorted) {
      const dateKey = card.created_at.slice(0, 10);
      const list = groups.get(dateKey) ?? [];
      list.push(card);
      groups.set(dateKey, list);
    }
    return Array.from(groups.entries());
  }, [cards, sortOrder]);

  const activeGroupLabel = useMemo(() => {
    if (filters.starred) return '重點星標';
    if (filters.needs_review) return '待人工複核';
    if (filters.tag_id) {
      return tags.find((t) => t.id === filters.tag_id)?.name ?? '標籤分組';
    }
    return '所有名片';
  }, [filters, tags]);

  const isFiltered = Boolean(filters.starred || filters.needs_review || filters.tag_id);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const exitManageMode = () => {
    setManageMode(false);
    setSelectedIds([]);
    setMergeModalOpen(false);
    setMergePrimaryId(null);
    setBatchTagModalOpen(false);
    setBatchTagIds([]);
    setQuickTagName('');
  };

  const handleConfirmBatchTags = async () => {
    if (!onBatchAssignTags || selectedIds.length === 0 || batchTagIds.length === 0 || applyingTags) {
      return;
    }
    setApplyingTags(true);
    try {
      await onBatchAssignTags(selectedIds, batchTagIds);
      exitManageMode();
    } finally {
      setApplyingTags(false);
    }
  };

  const handleQuickCreateTagInBatchModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTagName.trim();
    if (!trimmed || !onCreateTag || creatingQuickTag) return;
    setCreatingQuickTag(true);
    try {
      await onCreateTag(trimmed, '#2563EB');
      setQuickTagName('');
    } finally {
      setCreatingQuickTag(false);
    }
  };

  const selectedCardsForMerge = useMemo(
    () => cards.filter((c) => selectedIds.includes(c.id)),
    [cards, selectedIds]
  );

  const openMergeModal = () => {
    if (selectedCardsForMerge.length < 2) return;
    // 預設推薦互動／禮品／身份數最多的名片為主身份
    const ranked = [...selectedCardsForMerge].sort((a, b) => {
      const scoreA =
        (a.identities?.length ?? 0) * 3 + (a.gifts?.length ?? 0) * 2 + a.notes.length;
      const scoreB =
        (b.identities?.length ?? 0) * 3 + (b.gifts?.length ?? 0) * 2 + b.notes.length;
      return scoreB - scoreA;
    });
    setMergePrimaryId(ranked[0].id);
    setMergeModalOpen(true);
  };

  const handleConfirmMerge = async () => {
    if (!mergePrimaryId || selectedCardsForMerge.length < 2 || merging) return;
    setMerging(true);
    try {
      const secondaryIds = selectedCardsForMerge
        .map((c) => c.id)
        .filter((id) => id !== mergePrimaryId);
      await onMergeCards(mergePrimaryId, secondaryIds);
      exitManageMode();
    } finally {
      setMerging(false);
    }
  };

  const showSmartBanner =
    isDemoMode || birthdayCount > 0 || reviewCount > 0 || followupCount > 0;

  return (
    <aside className="flex h-full flex-col bg-[#f5f5f7] dark:bg-[#0b0b0d] lg:border-r lg:border-slate-200/80 lg:dark:border-white/10">
      {/* 頂部極簡標題列（通知鈴鐺 / 名片夾 / 新增 +） */}
      <header className="sticky top-0 z-20 bg-[#f5f5f7]/90 px-4 pt-3 pb-2 backdrop-blur-xl dark:bg-[#0b0b0d]/90">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="查看提醒通知"
            className="relative flex h-11 w-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200/70 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <Bell className="h-[22px] w-[22px]" strokeWidth={1.9} />
            {alertCount > 0 && (
              <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#f5f5f7] dark:ring-[#0b0b0d]" />
            )}
          </button>

          <h1 className="text-[17px] font-bold tracking-wide text-slate-900 dark:text-white">
            名片夾
          </h1>

          <button
            type="button"
            onClick={onOpenAddModal}
            aria-label="新增或上傳名片"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200/70 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <PlusCircle className="h-6 w-6" strokeWidth={1.9} />
          </button>
        </div>

        {/* 膠囊搜尋列 */}
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="搜尋姓名、公司、統編、代表人或場合"
            className="w-full rounded-full border border-slate-200/70 bg-white/90 py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/5 dark:bg-[#1c1c1e] dark:text-white dark:placeholder:text-zinc-500"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* 所有名片 N + 分組 / 管理膠囊鈕 */}
        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate text-[15px] font-bold text-slate-900 dark:text-white">
              {activeGroupLabel}
            </span>
            <span className="text-sm font-medium text-slate-400 dark:text-zinc-500">
              {cards.length}
              {isFiltered && cards.length !== allCardsCount ? ` / ${allCardsCount}` : ''}
            </span>
            {isFiltered && (
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({
                    q: filters.q,
                    starred: undefined,
                    needs_review: undefined,
                    tag_id: undefined,
                  })
                }
                className="inline-flex items-center gap-0.5 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer"
              >
                清除
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenGroupSheet}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                isFiltered
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200/80 hover:bg-slate-100 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-200 dark:hover:bg-[#27272a]'
              }`}
            >
              <Layers className="h-4 w-4" />
              分組
            </button>

            <button
              type="button"
              onClick={() => (manageMode ? exitManageMode() : setManageMode(true))}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                manageMode
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200/80 hover:bg-slate-100 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-200 dark:hover:bg-[#27272a]'
              }`}
            >
              <ListChecks className="h-4 w-4" />
              {manageMode ? '完成' : '管理'}
            </button>
          </div>
        </div>

        {/* 批次管理操作條（大按鈕友善設計） */}
        {manageMode && (
          <div className="mt-3 space-y-2 rounded-2xl bg-indigo-600 p-3 text-xs font-semibold text-white shadow-md">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold">已選取 {selectedIds.length} 張名片</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === cards.length ? [] : cards.map((c) => c.id)
                  )
                }
                className="min-h-[36px] rounded-xl bg-white/20 px-3.5 py-1.5 text-xs font-bold hover:bg-white/30 cursor-pointer"
              >
                {selectedIds.length === cards.length ? '取消全選' : '全選全部'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {onBatchAssignTags && (
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => {
                    setBatchTagIds([]);
                    setBatchTagModalOpen(true);
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-violet-600 disabled:opacity-40 cursor-pointer"
                >
                  <Tag className="h-4 w-4" />
                  設分組
                </button>
              )}
              {selectedIds.length >= 2 && (
                <button
                  type="button"
                  onClick={openMergeModal}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-600 cursor-pointer"
                >
                  <GitMerge className="h-4 w-4" />
                  合併為同一人
                </button>
              )}
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  const chosen = cards.filter((c) => selectedIds.includes(c.id));
                  onExportSelectedVcf(chosen);
                  exitManageMode();
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-white/20 px-3 py-2 text-xs font-bold hover:bg-white/30 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                匯出 .vcf
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={async () => {
                  if (window.confirm(`確定要刪除選取的 ${selectedIds.length} 張名片嗎？`)) {
                    await onDeleteBatch(selectedIds);
                    exitManageMode();
                  }
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-bold hover:bg-rose-600 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                刪除
              </button>
            </div>
          </div>
        )}

        {/* 智慧提醒橫幅（對應參考圖淡藍資訊橫條，無提醒時自動隱藏） */}
        {showSmartBanner && !manageMode && (
          <button
            type="button"
            onClick={isDemoMode ? onOpenSettings : onOpenNotifications}
            className="mt-3 flex w-full items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-[#eef2ff] to-[#f0f9ff] px-3.5 py-2.5 text-left text-xs font-semibold text-indigo-900 shadow-xs transition hover:brightness-95 dark:from-[#dce6ff] dark:to-[#e9f2ff] dark:text-[#1e293b] cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              {isDemoMode ? (
                <CloudOff className="h-4 w-4 shrink-0 text-indigo-600" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" />
              )}
              <span className="truncate">
                {isDemoMode
                  ? '範例試用模式 · 點擊前往設定重連雲端'
                  : [
                      birthdayCount > 0 ? `🎂 近期壽星：${birthdayCount}` : null,
                      reviewCount > 0 ? `待複核：${reviewCount}` : null,
                      followupCount > 0 ? `待跟進：${followupCount}` : null,
                    ]
                      .filter(Boolean)
                      .join('  ·  ')}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </button>
        )}
      </header>

      {/* 日期分組縮圖清單 */}
      <div className="flex-1 overflow-y-auto px-4 pb-28">
        {groupedByDate.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-sm font-semibold text-slate-600 dark:text-zinc-300">
              尚無符合條件的名片
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-zinc-500">
              點擊底部中央紫藍相機按鈕，立即體驗自動抓邊掃描
            </p>
          </div>
        ) : (
          groupedByDate.map(([dateKey, dateCards]) => (
            <div key={dateKey} className="mt-4 first:mt-2">
              <div className="mb-2 text-xs font-medium tracking-wide text-slate-400 dark:text-zinc-500">
                {dateKey}
              </div>

              <div className="space-y-2.5">
                {dateCards.map((card) => {
                  const isSelected = card.id === selectedId;
                  const isChecked = selectedIds.includes(card.id);
                  const displayName = card.full_name || card.english_name || '未命名聯絡人';
                  const companyLabel =
                    card.company_name || card.company?.official_name || '未填寫公司';
                  const personDisplay =
                    displayOrder === 'en_first'
                      ? card.english_name && card.full_name
                        ? `${card.english_name} ${card.full_name}`
                        : card.english_name || card.full_name || '未命名聯絡人'
                      : card.full_name && card.english_name
                        ? `${card.full_name} ${card.english_name}`
                        : displayName;
                  const primaryLine =
                    displayOrder === 'company_first' ? companyLabel : personDisplay;
                  const tertiaryLine =
                    displayOrder === 'company_first' ? personDisplay : companyLabel;

                  return (
                    <div
                      key={card.id}
                      onClick={() => {
                        if (manageMode) {
                          toggleSelectId(card.id);
                        } else {
                          onSelectCard(card.id);
                        }
                      }}
                      className={`group flex items-center gap-3.5 rounded-2xl p-2 -mx-2 transition cursor-pointer ${
                        isSelected && !manageMode
                          ? 'bg-indigo-500/12 dark:bg-white/10'
                          : 'hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      {/* 管理模式核取方塊 */}
                      {manageMode && (
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            isChecked
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : 'border-slate-300 dark:border-zinc-600'
                          }`}
                        >
                          {isChecked && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                      )}

                      {/* 左側 5:3 名片真實縮圖（完整顯示不裁切） */}
                      <div className="relative h-[58px] w-[96px] shrink-0 overflow-hidden rounded-lg border border-black/10 bg-zinc-900 shadow-xs dark:border-white/10">
                        {card.front_image_url ? (
                          <img
                            src={card.front_image_url}
                            alt={displayName}
                            loading="lazy"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-slate-800 to-slate-900 p-2 text-white">
                            <span className="truncate text-[9px] text-indigo-300">
                              {card.company_name || 'NCS鑫雲人脈'}
                            </span>
                            <span className="truncate text-xs font-bold">{displayName}</span>
                          </div>
                        )}
                        {card.needs_review && (
                          <span
                            title="待人工複核"
                            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-black/60"
                          />
                        )}
                      </div>

                      {/* 中間：姓名 / 職稱 / 公司（依顯示順序偏好動態呈現） */}
                      <div className="min-w-0 flex-1 py-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[15px] font-bold text-slate-900 dark:text-[#F5F5F7]">
                            {primaryLine}
                          </span>
                          {(card.identities?.length ?? 0) > 0 && (
                            <span
                              title={`共 ${(card.identities?.length ?? 0) + 1} 張不同身份名片`}
                              className="shrink-0 rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300"
                            >
                              {(card.identities?.length ?? 0) + 1} 張
                            </span>
                          )}
                          {card.is_starred && (
                            <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
                          )}
                        </div>

                        <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-[#A1A1AA]">
                          {card.titles.length > 0
                            ? card.titles.join(', ')
                            : card.department || '未標註職稱'}
                        </p>

                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-[#71717A]">
                          {tertiaryLine}
                        </p>
                      </div>

                      {/* 右側 ••• 快捷操作選單（44×44px 手指舒適區） */}
                      {!manageMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionCard(card);
                          }}
                          aria-label="名片快捷操作"
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/80 hover:text-slate-700 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-200 cursor-pointer"
                        >
                          <MoreHorizontal className="h-5 w-5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* 批次設分組彈窗 */}
      {batchTagModalOpen && selectedIds.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => !applyingTags && setBatchTagModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
                  <Tag className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  將 {selectedIds.length} 張名片加入分組
                </h3>
              </div>
              <button
                type="button"
                disabled={applyingTags}
                onClick={() => setBatchTagModalOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {onCreateTag && (
              <form
                onSubmit={(e) => void handleQuickCreateTagInBatchModal(e)}
                className="mb-3 flex gap-2"
              >
                <input
                  type="text"
                  value={quickTagName}
                  onChange={(e) => setQuickTagName(e.target.value)}
                  placeholder="快速新增分組名稱..."
                  maxLength={32}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!quickTagName.trim() || creatingQuickTag}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-40 dark:bg-white dark:text-slate-900 cursor-pointer"
                >
                  {creatingQuickTag ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      新增
                    </>
                  )}
                </button>
              </form>
            )}

            {tags.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400 dark:text-zinc-500">
                尚無分組標籤
              </p>
            ) : (
              <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto py-1">
                {tags.map((tag) => {
                  const active = batchTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setBatchTagIds((prev) =>
                          prev.includes(tag.id)
                            ? prev.filter((id) => id !== tag.id)
                            : [...prev, tag.id]
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: active ? '#fff' : tag.color }}
                      />
                      {tag.name}
                      {active && <Check className="h-3 w-3" />}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={applyingTags}
                onClick={() => setBatchTagModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={applyingTags || batchTagIds.length === 0}
                onClick={() => void handleConfirmBatchTags()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
              >
                {applyingTags ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    套用中...
                  </>
                ) : (
                  <>
                    <Tag className="h-3.5 w-3.5" />
                    套用至 {selectedIds.length} 張名片
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批次合併為同一人確認彈窗 */}
      {mergeModalOpen && selectedCardsForMerge.length >= 2 && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => !merging && setMergeModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <GitMerge className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    合併 {selectedCardsForMerge.length} 張名片為同一位聯絡人
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    請選擇主身份名片
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={merging}
                onClick={() => setMergeModalOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto py-1">
              {selectedCardsForMerge.map((c) => {
                const isPrimary = c.id === mergePrimaryId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setMergePrimaryId(c.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition cursor-pointer ${
                      isPrimary
                        ? 'border-indigo-500 bg-indigo-500/10 dark:border-indigo-400 dark:bg-indigo-500/15'
                        : 'border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                        isPrimary
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-300 dark:border-zinc-500'
                      }`}
                    >
                      {isPrimary && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {c.full_name || c.english_name || '未命名聯絡人'}
                        </span>
                        {isPrimary && (
                          <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            主身份
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                        {[c.company_name || c.company?.official_name, c.titles[0]]
                          .filter(Boolean)
                          .join(' · ') || '未填寫公司與職稱'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:bg-white/[0.04] dark:text-zinc-400">
              合併後紀錄共用，事後可隨時拆分。
            </p>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={merging}
                onClick={() => setMergeModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={merging || !mergePrimaryId}
                onClick={() => void handleConfirmMerge()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {merging ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    合併中...
                  </>
                ) : (
                  <>
                    <GitMerge className="h-3.5 w-3.5" />
                    確認合併為同一人
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 單張名片 ••• 底部快捷選單（不進詳情頁即可撥號、寄信、地圖、星標、匯出） */}
      {actionCard && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setActionCard(null)}
        >
          <div
            className="w-full max-w-sm rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/10">
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-slate-900 dark:text-white">
                  {actionCard.full_name || actionCard.english_name || '未命名聯絡人'}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                  {actionCard.company_name || actionCard.company?.official_name || ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionCard(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1.5 text-sm">
              {actionCard.phones[0] && (
                <a
                  href={`tel:${actionCard.phones[0].number.replace(/[^+\d]/g, '')}`}
                  onClick={() => setActionCard(null)}
                  className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10"
                >
                  <Phone className="h-4 w-4 text-emerald-500" />
                  撥打電話（{actionCard.phones[0].number}）
                </a>
              )}

              {actionCard.emails[0] && (
                <a
                  href={`mailto:${actionCard.emails[0]}`}
                  onClick={() => setActionCard(null)}
                  className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10"
                >
                  <Mail className="h-4 w-4 text-indigo-500" />
                  寄送 Email
                </a>
              )}

              {actionCard.address && (
                <a
                  href={getGoogleMapsUrl(actionCard.address)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setActionCard(null)}
                  className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10"
                >
                  <MapPin className="h-4 w-4 text-sky-500" />
                  開啟 Google Maps
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  onToggleStar(actionCard);
                  setActionCard(null);
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <Star
                  className={`h-4 w-4 ${
                    actionCard.is_starred ? 'fill-amber-400 text-amber-400' : 'text-amber-500'
                  }`}
                />
                {actionCard.is_starred ? '取消重點星標' : '設為重點星標'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportSingleVcf(actionCard);
                  setActionCard(null);
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-4 w-4 text-indigo-500" />
                匯出至手機通訊錄 (.vcf)
              </button>

              <button
                type="button"
                onClick={async () => {
                  const target = actionCard;
                  setActionCard(null);
                  if (window.confirm(`確定要刪除「${target.full_name || '此名片'}」嗎？`)) {
                    await onDeleteCard(target.id);
                  }
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                刪除名片
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
