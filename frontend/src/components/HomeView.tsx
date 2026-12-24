import { Suspense, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FlipHorizontal2,
  Pencil,
  Plus,
  QrCode,
  Search,
  Send,
} from 'lucide-react';
import type { CardRecord, MyProfile, TagRecord } from '../types';
import { getProfileHeaderBackground } from '../utils/profileCardExport';
import { collectProfileSocialActions } from '../utils/socialLinkUrl';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const AnalyticsDashboardModal = lazyWithRetry(() =>
  import('./AnalyticsDashboardModal').then((m) => ({ default: m.AnalyticsDashboardModal }))
);

interface HomeViewProps {
  cards: CardRecord[];
  tags: TagRecord[];
  profiles: MyProfile[];
  alertCount: number;
  onQuickSearch: (keyword: string) => void;
  onOpenNotifications: () => void;
  onOpenVoiceMemo?: () => void;
  onOpenQuickScan?: () => void;
  onEditProfile: (profile: MyProfile | null) => void;
  onShareProfile: (profile: MyProfile, mode: 'qr' | 'share') => void;
  onGoToFolder: (preset?: { starred?: boolean; needs_review?: boolean; tag_id?: string }) => void;
  onSelectCard: (cardId: string) => void;
}

export function HomeView({
  cards,
  tags,
  profiles,
  alertCount,
  onQuickSearch,
  onOpenNotifications,
  onEditProfile,
  onShareProfile,
  onGoToFolder,
  onSelectCard,
}: HomeViewProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [searchDraft, setSearchDraft] = useState('');
  const [showStats, setShowStats] = useState(false);
  const [cardDisplayMode, setCardDisplayMode] = useState<'digital' | 'paper'>('digital');
  const [paperSide, setPaperSide] = useState<'front' | 'back'>('front');
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const safeIdx = profiles.length > 0 ? Math.min(activeIdx, profiles.length - 1) : 0;
  const activeProfile = profiles[safeIdx] ?? null;
  const headerBg = activeProfile ? getProfileHeaderBackground(activeProfile) : null;

  const goPrevProfile = () => {
    if (profiles.length <= 1) return;
    setPaperSide('front');
    setActiveIdx((i) => (i - 1 + profiles.length) % profiles.length);
  };

  const goNextProfile = () => {
    if (profiles.length <= 1) return;
    setPaperSide('front');
    setActiveIdx((i) => (i + 1) % profiles.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (profiles.length <= 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, active: true };
    setSwipeOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current.active || profiles.length <= 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      setSwipeOffset(Math.max(-90, Math.min(90, dx * 0.6)));
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current.active) return;
    touchStartRef.current.active = false;
    if (swipeOffset <= -28) {
      goNextProfile();
    } else if (swipeOffset >= 28) {
      goPrevProfile();
    }
    setSwipeOffset(0);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onQuickSearch(searchDraft);
  };

  return (
    <div className="mx-auto max-w-xl px-4 pt-3 pb-28 space-y-5">
      {/* 頂部通知鈴鐺 + 搜尋膠囊 + 統計鈕 */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="查看提醒"
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200/70 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
        >
          <Bell className="h-5 w-5" strokeWidth={1.9} />
          {alertCount > 0 && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[#f5f5f7] dark:ring-[#0b0b0d]" />
          )}
        </button>

        <form onSubmit={handleSearchSubmit} className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
          <input
            type="text"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="在名片夾中搜尋"
            className="w-full rounded-full border border-slate-200/80 bg-white/90 py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/5 dark:bg-[#1c1c1e] dark:text-white dark:placeholder:text-zinc-500"
          />
        </form>

        <button
          type="button"
          onClick={() => setShowStats(true)}
          aria-label="開啟數據看板"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 text-xs font-bold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300 transition cursor-pointer"
        >
          <BarChart3 className="h-4 w-4" strokeWidth={2.1} />
          <span>數據看板</span>
        </button>
      </div>

      {/* 個人問候語（隨下方數位名片滑動切換即時更新姓名與職稱） */}
      <div>
        <p className="text-base font-medium text-slate-400 dark:text-zinc-400">您好，</p>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {activeProfile?.full_name || 'NCS鑫雲人脈用戶'}
          </h1>
          {activeProfile?.title && (
            <span className="text-base font-bold text-indigo-600 dark:text-indigo-400">
              {activeProfile.title}
            </span>
          )}
        </div>
      </div>

      {showStats && (
        <Suspense fallback={null}>
          <AnalyticsDashboardModal
            isOpen={showStats}
            cards={cards}
            tags={tags}
            onClose={() => setShowStats(false)}
            onGoToFolder={onGoToFolder}
            onSelectCard={onSelectCard}
          />
        </Suspense>
      )}

      {/* 我的數位名片（多身份切換與分享大卡） */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">我的數位名片</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditProfile(null)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-200 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              新增身份
            </button>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-200">
              <CreditCard className="h-3.5 w-3.5 text-indigo-500" />
              {profiles.length}
            </span>
          </div>
        </div>

        {/* 多身份快速切換膠囊列 */}
        {profiles.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {profiles.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  idx === safeIdx
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200/80 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-400'
                }`}
              >
                {p.identity_label}
              </button>
            ))}
          </div>
        )}

        {activeProfile ? (
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="relative rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-white/10 dark:bg-[#18181b] touch-pan-y select-none"
          >
            {/* 數位版 ⇄ 紙本原圖切換器（當此身份有掃描保留原紙本名片時顯示） */}
            {(activeProfile.card_front_image_url || activeProfile.card_back_image_url) && (
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  {cardDisplayMode === 'digital' ? '數位名片檢視' : '原紙本名片檢視'}
                </span>
                <div className="flex items-center gap-1.5">
                  {cardDisplayMode === 'paper' &&
                    activeProfile.card_front_image_url &&
                    activeProfile.card_back_image_url && (
                      <button
                        type="button"
                        onClick={() => setPaperSide((s) => (s === 'front' ? 'back' : 'front'))}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
                      >
                        看{paperSide === 'front' ? '背面' : '正面'}
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      setPaperSide('front');
                      setCardDisplayMode((m) => (m === 'digital' ? 'paper' : 'digital'));
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                    切換{cardDisplayMode === 'digital' ? '紙本原圖' : '數位版'}
                  </button>
                </div>
              </div>
            )}

            <div
              className="transition-transform duration-150 ease-out"
              style={{ transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined }}
            >
              {cardDisplayMode === 'paper' &&
              (activeProfile.card_front_image_url || activeProfile.card_back_image_url) ? (
                <div className="overflow-hidden rounded-2xl bg-zinc-950 p-2">
                  <img
                    src={
                      paperSide === 'back' && activeProfile.card_back_image_url
                        ? activeProfile.card_back_image_url
                        : activeProfile.card_front_image_url || activeProfile.card_back_image_url || ''
                    }
                    alt={activeProfile.full_name}
                    className="mx-auto aspect-[5/3] w-full rounded-xl object-contain"
                  />
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl bg-[#f1f2f6] text-slate-900 shadow-inner">
                  <div className="relative h-36" style={headerBg?.style}>
                    {!headerBg?.isCustomImage && !activeProfile.custom_bg_color && (
                      <div
                        className="absolute inset-0 opacity-20"
                        style={{
                          backgroundImage:
                            'repeating-linear-gradient(-45deg, transparent, transparent 22px, rgba(255,255,255,0.45) 22px, rgba(255,255,255,0.45) 44px)',
                        }}
                      />
                    )}
                    <span className="absolute left-3.5 top-3 rounded-full bg-black/35 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                      {activeProfile.identity_label}
                    </span>

                    {profiles.length > 1 && (
                      <div className="absolute right-3 top-3 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={goPrevProfile}
                          aria-label="上一個身份"
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 backdrop-blur cursor-pointer"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={goNextProfile}
                          aria-label="下一個身份"
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 backdrop-blur cursor-pointer"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="relative px-5 pb-6 text-center">
                    {activeProfile.show_company_logo !== false && activeProfile.company_logo_url && (
                      <div className="absolute right-4 top-3 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1 shadow-xs">
                        <img
                          src={activeProfile.company_logo_url}
                          alt="公司 Logo"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    )}

                    {activeProfile.show_avatar !== false ? (
                      <div className="mx-auto -mt-14 mb-3 flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-[#f1f2f6] bg-white shadow-md">
                        {activeProfile.avatar_url ? (
                          <img
                            src={activeProfile.avatar_url}
                            alt={activeProfile.full_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div
                            className="flex h-full w-full items-center justify-center text-3xl font-extrabold text-white"
                            style={{ backgroundColor: headerBg?.accentColor || '#6366F1' }}
                          >
                            {activeProfile.full_name.slice(0, 1)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="pt-5" />
                    )}

                    <h3 className="text-2xl font-extrabold tracking-tight text-slate-900">
                      {activeProfile.full_name}
                    </h3>
                    {activeProfile.title && (
                      <p className="mt-1 text-sm font-semibold text-slate-600">
                        {activeProfile.title}
                      </p>
                    )}
                    {activeProfile.company_name && (
                      <p className="mt-1 text-sm font-medium text-slate-500">
                        {activeProfile.company_name}
                      </p>
                    )}

                    {/* 已儲存的社群媒體帳號直接可點擊呼叫連結 */}
                    {(() => {
                      const actions = collectProfileSocialActions(activeProfile);
                      if (actions.length === 0) return null;
                      return (
                        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
                          {actions.map((action, idx) =>
                            action.copyAndLaunchWechat ? (
                              <button
                                key={`home-soc-${idx}`}
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  try {
                                    await navigator.clipboard.writeText(action.displayValue);
                                  } catch {
                                    // ignore
                                  }
                                  window.location.href = 'weixin://';
                                }}
                                title={`點擊複製並開啟 ${action.label}：${action.displayValue}`}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                              >
                                {action.label}
                                <ExternalLink className="h-3 w-3 opacity-60" />
                              </button>
                            ) : action.href ? (
                              <a
                                key={`home-soc-${idx}`}
                                href={action.href}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title={`開啟 ${action.label}：${action.displayValue}`}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs hover:border-indigo-400 hover:text-indigo-600"
                              >
                                {action.label}
                                <ExternalLink className="h-3 w-3 opacity-60" />
                              </a>
                            ) : null
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* 多身份滑動小圓點指示器 */}
            {profiles.length > 1 && (
              <div className="mt-2.5 flex items-center justify-center gap-1.5">
                {profiles.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`切換至 ${p.identity_label}`}
                    onClick={() => {
                      setPaperSide('front');
                      setActiveIdx(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === safeIdx
                        ? 'w-5 bg-indigo-500'
                        : 'w-1.5 bg-slate-300 dark:bg-zinc-600'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* 底部三顆極速動作鍵：QR / 編輯 / 分享（對齊參考圖） */}
            <div className="mt-3.5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onShareProfile(activeProfile, 'qr')}
                aria-label="顯示 QR Code"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-white/10 dark:bg-[#27272a] dark:text-white dark:hover:bg-[#323236] cursor-pointer"
              >
                <QrCode className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => onEditProfile(activeProfile)}
                aria-label="編輯數位名片"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-white/10 dark:bg-[#27272a] dark:text-white dark:hover:bg-[#323236] cursor-pointer"
              >
                <Pencil className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onShareProfile(activeProfile, 'share')}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-900 text-sm font-bold text-white shadow-sm hover:bg-slate-800 active:scale-[0.99] transition dark:border-white/15 dark:bg-[#27272a] dark:hover:bg-[#323236] cursor-pointer"
              >
                <Send className="h-4 w-4" />
                分享
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEditProfile(null)}
            className="flex w-full flex-col items-center justify-center rounded-3xl border-2 border-dashed border-slate-300 py-12 text-center dark:border-white/15 cursor-pointer"
          >
            <Plus className="h-8 w-8 text-indigo-500 mb-2" />
            <p className="text-sm font-bold text-slate-800 dark:text-white">建立第一張個人數位名片</p>
          </button>
        )}
      </section>
    </div>
  );
}
