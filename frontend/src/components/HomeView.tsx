import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Camera,
  ChevronRight,
  FolderOpen,
  Star,
  Users,
} from 'lucide-react';
import type { CardRecord } from '../types';

interface HomeViewProps {
  cards: CardRecord[];
  isDemoMode: boolean;
  onSelectCard: (cardId: string) => void;
  onOpenQuickScan: () => void;
  onGoToFolder: (preset?: { starred?: boolean; needs_review?: boolean }) => void;
}

export function HomeView({
  cards,
  isDemoMode,
  onSelectCard,
  onOpenQuickScan,
  onGoToFolder,
}: HomeViewProps) {
  const starredCards = cards.filter((c) => c.is_starred);
  const reviewCards = cards.filter((c) => c.needs_review);

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingFollowups = cards
    .flatMap((card) =>
      card.notes
        .filter((n) => n.next_followup_date)
        .map((note) => ({
          card,
          note,
          overdue: note.next_followup_date! <= todayStr,
        }))
    )
    .sort((a, b) => a.note.next_followup_date!.localeCompare(b.note.next_followup_date!));

  const recentCards = [...cards]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5);

  return (
    <div className="mx-auto max-w-4xl px-4 pt-5 pb-28 space-y-6">
      {/* 頂部問候與快速拍照橫幅 */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            NamecardSys · {isDemoMode ? '範例試用模式' : '雲端已同步'}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            人脈總覽
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenQuickScan}
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/30 hover:brightness-110 active:scale-95 transition cursor-pointer"
        >
          <Camera className="h-4 w-4" />
          立即掃描
        </button>
      </div>

      {/* 四格核心統計 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => onGoToFolder()}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-indigo-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 dark:text-zinc-500">
            <Users className="h-4 w-4 text-indigo-500" />
            <ChevronRight className="h-3.5 w-3.5" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">{cards.length}</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">所有名片</p>
        </button>

        <button
          type="button"
          onClick={() => onGoToFolder({ starred: true })}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-amber-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 dark:text-zinc-500">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            <ChevronRight className="h-3.5 w-3.5" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">
            {starredCards.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">重點星標</p>
        </button>

        <button
          type="button"
          onClick={() => onGoToFolder({ needs_review: true })}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-rose-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 dark:text-zinc-500">
            <AlertTriangle className="h-4 w-4 text-rose-500" />
            <ChevronRight className="h-3.5 w-3.5" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">
            {reviewCards.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">待人工複核</p>
        </button>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
          <div className="flex items-center justify-between">
            <CalendarClock className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">
            {upcomingFollowups.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">待跟進排程</p>
        </div>
      </div>

      {/* 待跟進提醒清單 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <CalendarClock className="h-4 w-4 text-indigo-500" />
            近期跟進提醒
          </h2>
          <span className="text-xs text-slate-400 dark:text-zinc-500">
            {upcomingFollowups.length} 筆
          </span>
        </div>

        {upcomingFollowups.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400 dark:text-zinc-500">
            目前沒有待跟進排程，可在任一張名片的「互動時間軸」設定下次跟進日。
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/5">
            {upcomingFollowups.slice(0, 5).map(({ card, note, overdue }) => (
              <button
                key={note.id}
                type="button"
                onClick={() => onSelectCard(card.id)}
                className="flex w-full items-start justify-between gap-3 py-3 text-left transition hover:opacity-85 cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {card.full_name || card.english_name || '未命名'}
                    </span>
                    <span className="truncate text-xs text-slate-500 dark:text-zinc-400">
                      {card.company_name}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-zinc-400">
                    {note.content}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    overdue
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                  }`}
                >
                  {note.next_followup_date}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 重點星標人脈橫向滑動 */}
      {starredCards.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              重點人脈
            </h2>
            <button
              type="button"
              onClick={() => onGoToFolder({ starred: true })}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 cursor-pointer"
            >
              查看全部 <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {starredCards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelectCard(card.id)}
                className="w-56 shrink-0 rounded-2xl border border-slate-200/80 bg-white p-3 text-left transition hover:border-indigo-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
              >
                {card.front_image_url ? (
                  <img
                    src={card.front_image_url}
                    alt={card.full_name || '名片'}
                    className="mb-2.5 aspect-[5/3] w-full rounded-lg object-cover bg-slate-900"
                  />
                ) : (
                  <div className="mb-2.5 flex aspect-[5/3] w-full items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400 dark:bg-zinc-900 dark:text-zinc-600">
                    無縮圖
                  </div>
                )}
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {card.full_name || card.english_name || '未命名'}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                  {card.titles[0] || card.company_name || ''}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 最近建檔名片 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FolderOpen className="h-4 w-4 text-slate-400" />
            最近建檔
          </h2>
          <button
            type="button"
            onClick={() => onGoToFolder()}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 cursor-pointer"
          >
            前往名片夾 →
          </button>
        </div>
        {recentCards.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-400 dark:text-zinc-500">
            尚無名片，點擊底部中央的紫藍掃描按鈕立即拍攝第一張名片！
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/5">
            {recentCards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelectCard(card.id)}
                className="flex w-full items-center gap-3 py-2.5 text-left hover:opacity-85 cursor-pointer"
              >
                {card.front_image_url ? (
                  <img
                    src={card.front_image_url}
                    alt=""
                    className="h-11 w-[72px] shrink-0 rounded-md object-cover bg-slate-900"
                  />
                ) : (
                  <div className="flex h-11 w-[72px] shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] text-slate-400 dark:bg-zinc-900 dark:text-zinc-500">
                    名片
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {card.full_name || card.english_name || '未命名'}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                    {[card.titles[0], card.company_name].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                  {card.created_at.slice(0, 10)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
