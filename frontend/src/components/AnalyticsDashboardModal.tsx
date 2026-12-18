import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Building2,
  Eye,
  EyeOff,
  Gift,
  MessageSquareText,
  Star,
  Tag,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type { CardRecord, TagRecord } from '../types';

interface AnalyticsDashboardModalProps {
  isOpen: boolean;
  cards: CardRecord[];
  tags: TagRecord[];
  onClose: () => void;
  onGoToFolder: (preset?: { starred?: boolean; needs_review?: boolean; tag_id?: string }) => void;
  onSelectCard: (cardId: string) => void;
}

export function AnalyticsDashboardModal({
  isOpen,
  cards,
  tags,
  onClose,
  onGoToFolder,
  onSelectCard,
}: AnalyticsDashboardModalProps) {
  const [hideAmounts, setHideAmounts] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('namecard_hide_gift_amounts') === 'true';
    } catch {
      return false;
    }
  });

  const toggleHideAmounts = () => {
    setHideAmounts((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('namecard_hide_gift_amounts', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const stats = useMemo(() => {
    const now = new Date();
    const thisMonthKey = now.toISOString().slice(0, 7);
    const thisYear = String(now.getFullYear());

    let addedThisMonth = 0;
    let starred = 0;
    let withCompany = 0;
    let totalNotes = 0;
    let decisionMakers = 0;

    // 資本額級距
    let capLarge = 0; // >= 1億
    let capMid = 0; // 1000萬 ~ 1億
    let capSmall = 0; // < 1000萬
    let capUnknown = 0;

    // 產業統計
    const industryCount = new Map<string, number>();
    // 標籤統計
    const tagCount = new Map<string, { id: string; name: string; color: string; count: number }>();
    for (const t of tags) {
      tagCount.set(t.id, { id: t.id, name: t.name, color: t.color, count: 0 });
    }
    // 引薦人統計
    const referrerCount = new Map<
      string,
      { id: string; name: string; company: string; count: number }
    >();

    // 近 6 個月趨勢
    const monthKeys: Array<{ key: string; label: string; count: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      monthKeys.push({ key: `${y}-${m}`, label: `${d.getMonth() + 1}月`, count: 0 });
    }
    const monthMap = new Map(monthKeys.map((m) => [m.key, m]));

    // 本年度收送禮
    let giftSentCount = 0;
    let giftSentSum = 0;
    let giftRecCount = 0;
    let giftRecSum = 0;

    for (const c of cards) {
      const ym = c.created_at.slice(0, 7);
      if (ym === thisMonthKey) addedThisMonth += 1;
      const mBucket = monthMap.get(ym);
      if (mBucket) mBucket.count += 1;

      if (c.is_starred) starred += 1;
      totalNotes += c.notes?.length ?? 0;

      if (c.company) {
        withCompany += 1;
        const cap = c.company.paid_in_capital ?? c.company.authorized_capital ?? 0;
        if (cap >= 100_000_000) capLarge += 1;
        else if (cap >= 10_000_000) capMid += 1;
        else if (cap > 0) capSmall += 1;
        else capUnknown += 1;

        if (
          c.full_name &&
          c.company.representative &&
          c.full_name.trim() === c.company.representative.trim()
        ) {
          decisionMakers += 1;
        }
      } else {
        capUnknown += 1;
      }

      const ind = c.industry_category?.trim() || '未分類';
      industryCount.set(ind, (industryCount.get(ind) ?? 0) + 1);

      for (const t of c.tags ?? []) {
        const entry = tagCount.get(t.id) ?? { id: t.id, name: t.name, color: t.color, count: 0 };
        entry.count += 1;
        tagCount.set(t.id, entry);
      }

      if (c.referrer?.id) {
        const ref = referrerCount.get(c.referrer.id) ?? {
          id: c.referrer.id,
          name: c.referrer.full_name || '未命名',
          company: c.referrer.company_name || '',
          count: 0,
        };
        ref.count += 1;
        referrerCount.set(c.referrer.id, ref);
      }

      for (const g of c.gifts ?? []) {
        if (!g.gift_date.startsWith(thisYear)) continue;
        if (g.direction === 'sent') {
          giftSentCount += 1;
          giftSentSum += g.estimated_value ?? 0;
        } else {
          giftRecCount += 1;
          giftRecSum += g.estimated_value ?? 0;
        }
      }
    }

    const topIndustries = Array.from(industryCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const topTags = Array.from(tagCount.values())
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const topReferrers = Array.from(referrerCount.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
    const maxMonthCount = Math.max(1, ...monthKeys.map((m) => m.count));

    return {
      total: cards.length,
      addedThisMonth,
      starred,
      withCompany,
      moeaCoveragePct: cards.length > 0 ? Math.round((withCompany / cards.length) * 100) : 0,
      totalNotes,
      decisionMakers,
      capLarge,
      capMid,
      capSmall,
      capUnknown,
      monthKeys,
      maxMonthCount,
      topIndustries,
      topTags,
      topReferrers,
      thisYear,
      giftSentCount,
      giftSentSum,
      giftRecCount,
      giftRecSum,
    };
  }, [cards, tags]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-[#f5f5f7] shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#111114]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部標題列 */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#18181b]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-sm">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                人脈數據看板
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                NCS鑫雲人脈系統 · 即時商務人脈分析
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉數據看板"
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 內容捲動區 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* 1. 核心人脈 KPI 總覽（4 格） */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToFolder();
              }}
              className="rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left transition hover:border-indigo-400 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
            >
              <div className="flex items-center justify-between text-indigo-500">
                <Users className="h-4 w-4" />
                {stats.addedThisMonth > 0 && (
                  <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                    +{stats.addedThisMonth} 本月
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {stats.total}
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">人脈總數</p>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToFolder({ starred: true });
              }}
              className="rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left transition hover:border-amber-400 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
            >
              <Star className="h-4 w-4 text-amber-500" />
              <p className="mt-2 text-2xl font-extrabold text-amber-500">{stats.starred}</p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">重點星標</p>
            </button>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-[#18181b]">
              <div className="flex items-center justify-between text-teal-500">
                <Building2 className="h-4 w-4" />
                <span className="font-mono text-[11px] font-bold text-teal-600 dark:text-teal-300">
                  {stats.moeaCoveragePct}%
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {stats.withCompany}
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                已補齊商工企業
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-[#18181b]">
              <MessageSquareText className="h-4 w-4 text-sky-500" />
              <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {stats.totalNotes}
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                累積互動紀錄
              </p>
            </div>
          </div>

          {/* 2. 近 6 個月人脈成長趨勢圖 */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <TrendingUp className="h-4 w-4 text-indigo-500" />
                近 6 個月人脈成長趨勢
              </h3>
              <span className="text-[11px] text-slate-400">單位：張</span>
            </div>

            <div className="grid grid-cols-6 items-end gap-2 pt-2 h-32">
              {stats.monthKeys.map((m) => {
                const heightPct = Math.max(8, Math.round((m.count / stats.maxMonthCount) * 100));
                return (
                  <div key={m.key} className="flex h-full flex-col items-center justify-end gap-1">
                    <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-zinc-300">
                      {m.count}
                    </span>
                    <div className="flex w-full max-w-[36px] flex-1 items-end rounded-lg bg-slate-100 p-0.5 dark:bg-white/5">
                      <div
                        className="w-full rounded-md bg-gradient-to-t from-indigo-600 to-violet-400 transition-all"
                        style={{ height: `${m.count === 0 ? 6 : heightPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-slate-400">{m.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. 產業分佈 ＆ 標籤分群排行 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#18181b]">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Building2 className="h-4 w-4 text-sky-500" />
                產業別分佈 Top 6
              </h3>
              {stats.topIndustries.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">尚無名片資料</p>
              ) : (
                <div className="space-y-2">
                  {stats.topIndustries.map(([ind, count]) => {
                    const pct = Math.round((count / Math.max(1, stats.total)) * 100);
                    return (
                      <div key={ind} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium text-slate-700 dark:text-zinc-200">
                            {ind}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                            {count} 人 · {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                          <div
                            className="h-full rounded-full bg-sky-500"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#18181b]">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Tag className="h-4 w-4 text-violet-500" />
                標籤分群排行
              </h3>
              {stats.topTags.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">尚未標記任何分組標籤</p>
              ) : (
                <div className="space-y-2">
                  {stats.topTags.map((t) => {
                    const pct = Math.round((t.count / Math.max(1, stats.total)) * 100);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onGoToFolder({ tag_id: t.id });
                        }}
                        className="block w-full space-y-1 text-left hover:opacity-80 cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 truncate font-semibold text-slate-700 dark:text-zinc-200">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: t.color }}
                            />
                            {t.name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                            {t.count} 人 →
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(6, pct)}%`,
                              backgroundColor: t.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* 4. 台灣商工企業實力雷達（資本額級距＋企業代表人） */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#18181b]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Award className="h-4 w-4 text-teal-500" />
                台灣商工企業實力雷達
              </h3>
              <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-bold text-teal-700 dark:text-teal-300">
                企業負責人／代表人：{stats.decisionMakers} 位
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-center">
              <div className="rounded-xl bg-amber-500/10 p-3">
                <p className="text-lg font-extrabold text-amber-600 dark:text-amber-300">
                  {stats.capLarge}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                  1 億元以上企業
                </p>
              </div>
              <div className="rounded-xl bg-indigo-500/10 p-3">
                <p className="text-lg font-extrabold text-indigo-600 dark:text-indigo-300">
                  {stats.capMid}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                  1,000 萬～1 億
                </p>
              </div>
              <div className="rounded-xl bg-emerald-500/10 p-3">
                <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-300">
                  {stats.capSmall}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                  1,000 萬以下
                </p>
              </div>
              <div className="rounded-xl bg-slate-100 p-3 dark:bg-white/5">
                <p className="text-lg font-extrabold text-slate-600 dark:text-zinc-300">
                  {stats.capUnknown}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  未公開／非營利
                </p>
              </div>
            </div>
          </section>

          {/* 5. 禮尚往來年度彙總 ＆ 黃金引薦人 Top 3 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#18181b]">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Gift className="h-4 w-4 text-rose-500" />
                  {stats.thisYear} 年禮尚往來
                </h3>
                <button
                  type="button"
                  onClick={toggleHideAmounts}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
                >
                  {hideAmounts ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {hideAmounts ? '顯示' : '隱藏'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-rose-500/10 p-3">
                  <span className="font-semibold text-rose-600 dark:text-rose-300">
                    送出 {stats.giftSentCount} 筆
                  </span>
                  <p className="mt-1 font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                    {hideAmounts ? 'NT$ ••••' : `NT$ ${stats.giftSentSum.toLocaleString()}`}
                  </p>
                </div>
                <div className="rounded-xl bg-indigo-500/10 p-3">
                  <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                    收到 {stats.giftRecCount} 筆
                  </span>
                  <p className="mt-1 font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                    {hideAmounts ? 'NT$ ••••' : `NT$ ${stats.giftRecSum.toLocaleString()}`}
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#18181b]">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Users className="h-4 w-4 text-amber-500" />
                黃金引薦人脈王 Top 3
              </h3>
              {stats.topReferrers.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  在名片編輯中設定「引薦人」即可自動統計貴人排行
                </p>
              ) : (
                <div className="space-y-1.5">
                  {stats.topReferrers.map((ref, idx) => (
                    <button
                      key={ref.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectCard(ref.id);
                      }}
                      className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-left text-xs hover:bg-indigo-50 dark:bg-white/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-300">
                          {idx + 1}
                        </span>
                        <span className="truncate font-bold text-slate-800 dark:text-zinc-100">
                          {ref.name}
                          {ref.company && (
                            <span className="ml-1 font-normal text-slate-400">· {ref.company}</span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-indigo-600 dark:text-indigo-300">
                        引薦 {ref.count} 位
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
