import { useMemo, useState } from 'react';
import {
  Building2,
  Cake,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  Pencil,
  Phone,
  Plus,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CardGift,
  CardRecord,
  GiftDirection,
  GiftPhotoAnalysisResult,
  MoeaEnrichmentResult,
} from '../types';
import { apiClient, type CreateGiftPayload, type UpdateGiftPayload } from '../services/api';
import { computeCompanyAge, formatCapitalInWan } from '../utils/format';
import { getBirthdayWindow } from '../utils/birthday';
import { useGiftOccasions } from '../utils/giftOccasions';
import { GiftPhotoValuator } from './GiftPhotoValuator';

interface WealthNetworkViewProps {
  cards: CardRecord[];
  isDemoMode: boolean;
  onAddGift: (cardId: string, payload: CreateGiftPayload) => Promise<void>;
  onUpdateGift: (cardId: string, giftId: string, payload: UpdateGiftPayload) => Promise<void>;
  onSelectCard: (cardId: string, openGiftForm?: boolean) => void;
}

export function WealthNetworkView({
  cards,
  isDemoMode,
  onAddGift,
  onUpdateGift,
  onSelectCard,
}: WealthNetworkViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const { occasions, addOccasion, removeOccasion } = useGiftOccasions();

  // 1. 生日雷達（當日＋前後 7 日）
  const birthdayWindow = useMemo(() => getBirthdayWindow(cards, 7, 7), [cards]);
  const totalWindowBirthdays =
    birthdayWindow.today.length +
    birthdayWindow.upcoming.length +
    birthdayWindow.past.length;

  // 2. 禮尚往來（即時查詢＋篩選＋快速新增／編輯；手機預設收合、電腦預設展開）
  const [giftPanelExpanded, setGiftPanelExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [giftQuery, setGiftQuery] = useState('');
  const [giftYear, setGiftYear] = useState<string>(String(new Date().getFullYear()));
  const [giftOccasion, setGiftOccasion] = useState<string>('全部');
  const [giftDir, setGiftDir] = useState<'all' | GiftDirection>('all');
  const [showQuickGift, setShowQuickGift] = useState(false);
  const [editingGift, setEditingGift] = useState<{ cardId: string; giftId: string } | null>(null);
  const [giftCardId, setGiftCardId] = useState<string>(cards[0]?.id ?? '');
  const [newDir, setNewDir] = useState<GiftDirection>('sent');
  const [newOccasion, setNewOccasion] = useState<string>(occasions[2] ?? occasions[0] ?? '其他');
  const [newGiftName, setNewGiftName] = useState('');
  const [newGiftValue, setNewGiftValue] = useState('');
  const [newGiftDate, setNewGiftDate] = useState(todayStr);
  const [newGiftPhoto, setNewGiftPhoto] = useState<string | null>(null);
  const [newGiftNotes, setNewGiftNotes] = useState('');
  const [savingGift, setSavingGift] = useState(false);
  // 預設金額隱藏（每次開啟皆安全隱藏，點按後才顯示）
  const [hideGiftAmounts, setHideGiftAmounts] = useState<boolean>(true);
  // 自訂場合管理
  const [managingOccasions, setManagingOccasions] = useState(false);
  const [newOccasionDraft, setNewOccasionDraft] = useState('');

  const toggleHideGiftAmounts = () => {
    setHideGiftAmounts((prev) => !prev);
  };

  // 3. 商工登記快查
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<MoeaEnrichmentResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [itemsExpanded, setItemsExpanded] = useState(false);

  const allGifts = useMemo(() => {
    return cards
      .flatMap((card) =>
        (card.gifts ?? []).map((g) => ({
          ...g,
          card_full_name: card.full_name || card.english_name || '未命名',
          card_company_name: card.company_name || card.company?.official_name || '',
        }))
      )
      .sort((a, b) => b.gift_date.localeCompare(a.gift_date));
  }, [cards]);

  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    for (const g of allGifts) years.add(g.gift_date.slice(0, 4));
    return ['全部', ...Array.from(years).sort((a, b) => b.localeCompare(a))];
  }, [allGifts]);

  const filteredGifts = useMemo(() => {
    const kw = giftQuery.trim().toLowerCase();
    return allGifts.filter((g) => {
      if (giftYear !== '全部' && !g.gift_date.startsWith(giftYear)) return false;
      if (giftOccasion !== '全部' && g.occasion !== giftOccasion) return false;
      if (giftDir !== 'all' && g.direction !== giftDir) return false;
      if (kw) {
        const haystack = [
          g.card_full_name,
          g.card_company_name,
          g.gift_name,
          g.occasion,
          g.notes,
          g.gift_date,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [allGifts, giftYear, giftOccasion, giftDir, giftQuery]);

  const giftStats = useMemo(() => {
    let sentCount = 0;
    let sentSum = 0;
    let recCount = 0;
    let recSum = 0;
    for (const g of filteredGifts) {
      if (g.direction === 'sent') {
        sentCount += 1;
        sentSum += g.estimated_value ?? 0;
      } else {
        recCount += 1;
        recSum += g.estimated_value ?? 0;
      }
    }
    return { sentCount, sentSum, recCount, recSum };
  }, [filteredGifts]);

  const filterOccasionOptions = useMemo(() => {
    const merged = new Set<string>(occasions);
    for (const g of allGifts) {
      if (g.occasion) merged.add(g.occasion);
    }
    return ['全部', ...Array.from(merged)];
  }, [occasions, allGifts]);

  const formOccasionOptions = useMemo(() => {
    if (newOccasion && !occasions.includes(newOccasion)) {
      return [newOccasion, ...occasions];
    }
    return occasions;
  }, [occasions, newOccasion]);

  const resetGiftForm = () => {
    setEditingGift(null);
    setNewDir('sent');
    setNewOccasion(occasions.includes('中秋') ? '中秋' : (occasions[0] ?? '其他'));
    setNewGiftName('');
    setNewGiftValue('');
    setNewGiftDate(todayStr);
    setNewGiftPhoto(null);
    setNewGiftNotes('');
  };

  const startEditGift = (g: CardGift) => {
    setGiftPanelExpanded(true);
    setEditingGift({ cardId: g.card_id, giftId: g.id });
    setGiftCardId(g.card_id);
    setNewDir(g.direction);
    setNewOccasion(g.occasion);
    setNewGiftName(g.gift_name);
    setNewGiftValue(g.estimated_value !== null ? String(g.estimated_value) : '');
    setNewGiftDate(g.gift_date || todayStr);
    setNewGiftPhoto(g.photo_url ?? null);
    setNewGiftNotes(g.notes ?? '');
    setShowQuickGift(true);
  };

  const handleAddCustomOccasion = () => {
    const res = addOccasion(newOccasionDraft);
    if (res.ok && res.name) {
      setNewOccasion(res.name);
      setNewOccasionDraft('');
    }
  };

  const handleRemoveOccasion = (target: string) => {
    if (!removeOccasion(target)) return;
    if (newOccasion === target) {
      const remaining = occasions.filter((o) => o !== target);
      if (remaining[0]) setNewOccasion(remaining[0]);
    }
    if (giftOccasion === target) setGiftOccasion('全部');
  };

  const handleQuickGiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = editingGift?.cardId || giftCardId || cards[0]?.id;
    if (!targetId || !newGiftName.trim()) return;
    setSavingGift(true);
    try {
      const val = newGiftValue.trim() ? Number(newGiftValue.replace(/[^\d]/g, '')) : null;
      const payload: CreateGiftPayload = {
        direction: newDir,
        occasion: newOccasion.trim() || '其他',
        gift_name: newGiftName.trim(),
        quantity: 1,
        estimated_value: val !== null && Number.isFinite(val) ? val : null,
        gift_date: newGiftDate || todayStr,
        photo_url: newGiftPhoto,
        notes: newGiftNotes.trim() || null,
      };
      if (editingGift) {
        await onUpdateGift(editingGift.cardId, editingGift.giftId, payload);
      } else {
        await onAddGift(targetId, payload);
      }
      resetGiftForm();
      setShowQuickGift(false);
    } finally {
      setSavingGift(false);
    }
  };

  const handleQuickMoeaLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryText.trim();
    if (!q) return;
    if (isDemoMode) {
      setLookupError('範例試用模式未連線後端，連線雲端後即可即時查詢台灣經濟部商工登記。');
      return;
    }
    setSearching(true);
    setLookupError(null);
    setItemsExpanded(false);
    try {
      const digits = q.replace(/\D/g, '');
      const res = await apiClient.moeaLookup(
        digits.length === 8 ? { tax_id: digits } : { company_name: q }
      );
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : '查詢失敗');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pt-5 pb-28 space-y-5">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
          生日關懷 · 禮尚往來 · 商工情報
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          人財網
        </h1>
      </div>

      {/* 1. 當日與前後 7 日生日提醒雷達 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
              <Cake className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                好友生日雷達
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                今日 {birthdayWindow.today.length} · 未來 7 日 {birthdayWindow.upcoming.length} · 過去 7 日 {birthdayWindow.past.length}
              </p>
            </div>
          </div>
          {birthdayWindow.today.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white">
              <Sparkles className="h-3 w-3" />
              今日壽星 {birthdayWindow.today.length}
            </span>
          )}
        </div>

        {totalWindowBirthdays === 0 ? (
          <p className="py-5 text-center text-xs text-slate-400 dark:text-zinc-500">
            前後 7 日內無壽星；在名片詳情頁編輯「生日」即可自動納入提醒雷達。
          </p>
        ) : (
          <div className="space-y-2.5">
            {[...birthdayWindow.today, ...birthdayWindow.upcoming, ...birthdayWindow.past].map(
              ({ card, dayOffset, monthDayLabel }) => {
                const isToday = dayOffset === 0;
                const isPast = dayOffset < 0;
                const badgeText = isToday
                  ? '🎉 今天生日！'
                  : isPast
                    ? `${Math.abs(dayOffset)} 天前 (${monthDayLabel}) · 補祝賀`
                    : `${dayOffset} 天後 (${monthDayLabel})`;

                return (
                  <div
                    key={card.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3 ${
                      isToday
                        ? 'border-rose-500/40 bg-rose-500/12'
                        : isPast
                          ? 'border-amber-500/25 bg-amber-500/8'
                          : 'border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCard(card.id, false)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {card.full_name || card.english_name || '未命名'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isToday
                              ? 'bg-rose-600 text-white'
                              : isPast
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                          }`}
                        >
                          {badgeText}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">
                        {card.personal_preferences
                          ? `喜好：${card.personal_preferences}`
                          : card.company_name || '點擊檢視聯絡人'}
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {card.phones[0] && (
                        <a
                          href={`tel:${card.phones[0].number.replace(/[^+\d]/g, '')}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-600 hover:bg-emerald-50 dark:border-white/10 dark:bg-white/10 dark:text-emerald-400"
                          title="撥打電話祝賀"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectCard(card.id, true)}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        <Gift className="h-3 w-3" />
                        記送禮
                      </button>
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* 2. 商工登記快查（移至禮尚往來上方，方便即時查驗公司與商號） */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-500/15 text-teal-500">
            <Building2 className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">商工登記快查</h2>
        </div>

        <form onSubmit={handleQuickMoeaLookup} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="輸入 8 碼統一編號或公司／行號名稱..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white dark:placeholder:text-zinc-500"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !queryText.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : '查詢'}
          </button>
        </form>

        {lookupError && (
          <p className="mt-2.5 text-xs text-amber-600 dark:text-amber-400">{lookupError}</p>
        )}

        {lookupResult && (
          <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs dark:border-white/10 dark:bg-[#111114]">
            {lookupResult.selected ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {lookupResult.selected.official_name}
                  </span>
                  {lookupResult.selected.tax_id && (
                    <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono font-semibold text-indigo-600 dark:text-indigo-300">
                      統編 {lookupResult.selected.tax_id}
                    </span>
                  )}
                </div>
                <p className="text-slate-600 dark:text-zinc-300">
                  代表人：{lookupResult.selected.representative || '未揭露'} · 狀態：
                  {lookupResult.selected.registration_status || '未知'}
                </p>
                <p className="text-slate-600 dark:text-zinc-300">
                  資本額：
                  {formatCapitalInWan(
                    lookupResult.selected.paid_in_capital ??
                      lookupResult.selected.authorized_capital
                  )}{' '}
                  · 設立日：{lookupResult.selected.established_date || '未知'}
                  {computeCompanyAge(lookupResult.selected.established_date)
                    ? `（${computeCompanyAge(lookupResult.selected.established_date)}）`
                    : ''}
                </p>

                {lookupResult.selected.business_items.length > 0 && (
                  <div className="pt-1">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-semibold text-slate-600 dark:text-zinc-400">營業項目</span>
                      {lookupResult.selected.business_items.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setItemsExpanded((v) => !v)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-500 cursor-pointer"
                        >
                          {itemsExpanded ? (
                            <>
                              收合 <ChevronUp className="h-3 w-3" />
                            </>
                          ) : (
                            <>
                              展開全部 ({lookupResult.selected.business_items.length}){' '}
                              <ChevronDown className="h-3 w-3" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div
                      className={
                        itemsExpanded
                          ? 'flex flex-wrap gap-1.5'
                          : 'flex items-center gap-1.5 overflow-hidden'
                      }
                    >
                      {(itemsExpanded
                        ? lookupResult.selected.business_items
                        : lookupResult.selected.business_items.slice(0, 2)
                      ).map((item, idx) => (
                        <span
                          key={idx}
                          className={`rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 ${
                            itemsExpanded ? '' : 'truncate max-w-[48%]'
                          }`}
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-500 dark:text-zinc-400">查無符合條件的台灣商工登記資料。</p>
            )}
          </div>
        )}
      </section>

      {/* 3. 禮尚往來（手機預設下拉收合／電腦預設展開＋即時搜尋＋滑動捲動列表） */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setGiftPanelExpanded((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setGiftPanelExpanded((v) => !v);
            }
          }}
          className={`flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${
            giftPanelExpanded ? 'mb-3 pb-3 border-b border-slate-100 dark:border-white/10' : ''
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
              <Gift className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">禮尚往來</h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {giftPanelExpanded ? '輸入關鍵字查詢或滑動瀏覽紀錄' : '點擊展開查詢與管理收送禮紀錄'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {giftPanelExpanded && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleHideGiftAmounts();
                }}
                title={hideGiftAmounts ? '顯示禮品金額' : '隱藏禮品金額'}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 cursor-pointer"
              >
                {hideGiftAmounts ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                {hideGiftAmounts ? '顯示金額' : '隱藏金額'}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (giftPanelExpanded && showQuickGift) {
                  resetGiftForm();
                  setShowQuickGift(false);
                } else {
                  resetGiftForm();
                  if (!giftCardId && cards[0]) setGiftCardId(cards[0].id);
                  setGiftPanelExpanded(true);
                  setShowQuickGift(true);
                }
              }}
              className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              {giftPanelExpanded && showQuickGift ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {giftPanelExpanded && showQuickGift ? '收合' : '記一筆'}
            </button>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-zinc-300">
              {giftPanelExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </div>
        </div>

        {giftPanelExpanded && (
          <>
            {/* 禮尚往來即時查詢＋多維度篩選列 */}
            <div className="mb-3 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
                <input
                  type="text"
                  value={giftQuery}
                  onChange={(e) => setGiftQuery(e.target.value)}
                  placeholder="搜尋對象姓名、公司、禮品名稱、場合或備註..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white dark:placeholder:text-zinc-500"
                />
                {giftQuery && (
                  <button
                    type="button"
                    onClick={() => setGiftQuery('')}
                    aria-label="清除搜尋"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <select
                  value={giftYear}
                  onChange={(e) => setGiftYear(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y === '全部' ? '所有年份' : `${y} 年`}
                    </option>
                  ))}
                </select>
                <select
                  value={giftOccasion}
                  onChange={(e) => setGiftOccasion(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                >
                  {filterOccasionOptions.map((o) => (
                    <option key={o} value={o}>
                      {o === '全部' ? '全部場合' : o}
                    </option>
                  ))}
                </select>
                <select
                  value={giftDir}
                  onChange={(e) => setGiftDir(e.target.value as 'all' | GiftDirection)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                >
                  <option value="all">送出＋收到</option>
                  <option value="sent">僅送出</option>
                  <option value="received">僅收到</option>
                </select>
              </div>
            </div>

        {/* 快速新增／編輯收送禮 */}
        {showQuickGift && (
          <form
            onSubmit={handleQuickGiftSubmit}
            className="mb-4 space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/[0.04]"
          >
            {editingGift && (
              <div className="flex items-center justify-between rounded-lg bg-indigo-500/10 px-3 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                <span>正在修改收送禮紀錄</span>
                <button
                  type="button"
                  onClick={() => {
                    resetGiftForm();
                    setShowQuickGift(false);
                  }}
                  className="text-[11px] underline cursor-pointer"
                >
                  取消編輯
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={giftCardId || cards[0]?.id || ''}
                disabled={Boolean(editingGift)}
                onChange={(e) => setGiftCardId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 disabled:opacity-60 dark:border-white/10 dark:bg-[#111114] dark:text-white"
              >
                {cards.length === 0 ? (
                  <option value="">尚無名片</option>
                ) : (
                  cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name || c.english_name || '未命名'}
                      {c.company_name ? ` · ${c.company_name}` : ''}
                    </option>
                  ))
                )}
              </select>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setNewDir('sent')}
                  className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                    newDir === 'sent'
                      ? 'bg-rose-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
                  }`}
                >
                  🎁 我送出
                </button>
                <button
                  type="button"
                  onClick={() => setNewDir('received')}
                  className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                    newDir === 'received'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
                  }`}
                >
                  🎀 對方致贈
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                required
                value={newGiftName}
                onChange={(e) => setNewGiftName(e.target.value)}
                placeholder="禮品名稱"
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
              />
              <input
                type="number"
                min={0}
                value={newGiftValue}
                onChange={(e) => setNewGiftValue(e.target.value)}
                placeholder="金額 NT$"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={newOccasion}
                  onChange={(e) => setNewOccasion(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                >
                  {formOccasionOptions.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setManagingOccasions((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                    managingOccasions
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-300'
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  {managingOccasions ? '完成場合' : '管理場合'}
                </button>
                <input
                  type="date"
                  value={newGiftDate}
                  onChange={(e) => setNewGiftDate(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                />
                <input
                  value={newGiftNotes}
                  onChange={(e) => setNewGiftNotes(e.target.value)}
                  placeholder="備註"
                  className="flex-1 min-w-[120px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
              </div>

              {managingOccasions && (
                <div className="space-y-2 rounded-xl border border-indigo-500/25 bg-white p-2.5 dark:bg-[#111114]">
                  <div className="flex flex-wrap gap-1.5">
                    {occasions.map((occ) => (
                      <span
                        key={occ}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-zinc-200"
                      >
                        {occ}
                        {occasions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOccasion(occ)}
                            title={`刪除場合「${occ}」`}
                            className="rounded-full p-0.5 hover:bg-rose-500 hover:text-white cursor-pointer"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={newOccasionDraft}
                      onChange={(e) => setNewOccasionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomOccasion();
                        }
                      }}
                      placeholder="輸入新場合名稱，例：喬遷、尾牙、球敘"
                      className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomOccasion}
                      disabled={!newOccasionDraft.trim()}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      新增場合
                    </button>
                  </div>
                </div>
              )}
            </div>

            <GiftPhotoValuator
              photoUrl={newGiftPhoto}
              isDemoMode={isDemoMode}
              onPhotoChange={setNewGiftPhoto}
              onAnalysisApplied={(res: GiftPhotoAnalysisResult) => {
                if (res.gift_name) setNewGiftName(res.gift_name);
                if (res.estimated_value !== null) setNewGiftValue(String(res.estimated_value));
                if (res.suggested_occasion && occasions.includes(res.suggested_occasion)) {
                  setNewOccasion(res.suggested_occasion);
                }
              }}
            />

            <div className="flex justify-end gap-2">
              {editingGift && (
                <button
                  type="button"
                  onClick={() => {
                    resetGiftForm();
                    setShowQuickGift(false);
                  }}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
                >
                  取消
                </button>
              )}
              <button
                type="submit"
                disabled={savingGift || !newGiftName.trim() || cards.length === 0}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
              >
                {savingGift ? '儲存中...' : editingGift ? '儲存修改' : '儲存紀錄'}
              </button>
            </div>
          </form>
        )}

        <div className="mb-3 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-rose-500/10 px-3 py-2">
            <span className="font-semibold text-rose-600 dark:text-rose-300">送出合計</span>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
              {hideGiftAmounts ? 'NT$ ••••' : `NT$ ${giftStats.sentSum.toLocaleString()}`}
            </p>
          </div>
          <div className="rounded-xl bg-indigo-500/10 px-3 py-2">
            <span className="font-semibold text-indigo-600 dark:text-indigo-300">收到合計</span>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
              {hideGiftAmounts ? 'NT$ ••••' : `NT$ ${giftStats.recSum.toLocaleString()}`}
            </p>
          </div>
        </div>

        {filteredGifts.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400 dark:text-zinc-500">
            此查詢條件下尚無禮尚往來紀錄。
          </p>
        ) : (
          <div className="max-h-80 md:max-h-[460px] divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1 dark:divide-white/5">
            {filteredGifts.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => onSelectCard(g.card_id, false)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:opacity-80 cursor-pointer"
                >
                  {g.photo_url && (
                    <img
                      src={g.photo_url}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-lg object-cover border border-black/10 dark:border-white/10"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          g.direction === 'sent'
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'bg-indigo-500/15 text-indigo-500'
                        }`}
                      >
                        {g.direction === 'sent' ? '送出' : '收到'}
                      </span>
                      <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {g.card_full_name}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400 dark:text-zinc-500">
                        · {g.occasion}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-zinc-300">
                      {g.gift_name}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right">
                    {g.estimated_value !== null && (
                      <p className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                        {hideGiftAmounts ? 'NT$ ••••' : `$${g.estimated_value.toLocaleString()}`}
                      </p>
                    )}
                    <p className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                      {g.gift_date}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEditGift(g)}
                    title="修改此筆禮品紀錄"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-500 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
          </>
        )}
      </section>
    </div>
  );
}
