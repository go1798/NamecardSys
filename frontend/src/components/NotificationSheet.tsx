import { AlertTriangle, Bell, Cake, CalendarClock, Gift, X } from 'lucide-react';
import type { CardRecord } from '../types';
import { getUpcomingBirthdays } from '../utils/birthday';

interface NotificationSheetProps {
  isOpen: boolean;
  cards: CardRecord[];
  onSelectCard: (cardId: string, openGiftForm?: boolean) => void;
  onClose: () => void;
}

export function NotificationSheet({
  isOpen,
  cards,
  onSelectCard,
  onClose,
}: NotificationSheetProps) {
  if (!isOpen) return null;

  const today = new Date().toISOString().slice(0, 10);
  const upcomingBirthdays = getUpcomingBirthdays(cards, 14);
  const reviewCards = cards.filter((c) => c.needs_review);
  const followups = cards
    .flatMap((card) =>
      card.notes
        .filter((n) => n.next_followup_date)
        .map((note) => ({
          card,
          note,
          overdue: note.next_followup_date! <= today,
        }))
    )
    .sort((a, b) => a.note.next_followup_date!.localeCompare(b.note.next_followup_date!));

  const isEmpty =
    upcomingBirthdays.length === 0 && followups.length === 0 && reviewCards.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[82vh] w-full max-w-md overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#1c1c1e] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-indigo-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              生日、跟進與複核提醒
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {isEmpty ? (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-zinc-500">
              目前沒有近期壽星、待辦跟進或待複核名片 🎉
            </p>
          ) : (
            <>
              {/* 近期 14 天壽星提醒 */}
              {upcomingBirthdays.length > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-rose-500">
                    <Cake className="h-3.5 w-3.5" />
                    近期 14 天壽星（{upcomingBirthdays.length}）
                  </p>
                  <div className="space-y-2">
                    {upcomingBirthdays.map(({ card, daysUntil, monthDayLabel }) => (
                      <div
                        key={card.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 p-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCard(card.id, false);
                            onClose();
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {card.full_name || card.english_name || '未命名'}
                            </span>
                            <span className="shrink-0 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              {daysUntil === 0 ? '今天生日！' : `${daysUntil} 天後 · ${monthDayLabel}`}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-zinc-400">
                            {card.personal_preferences
                              ? `喜好：${card.personal_preferences}`
                              : card.company_name || '點擊查看名片'}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onSelectCard(card.id, true);
                            onClose();
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-600 shadow-xs hover:bg-rose-50 dark:bg-rose-600 dark:text-white cursor-pointer"
                        >
                          <Gift className="h-3 w-3" />
                          記送禮
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {followups.length > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-zinc-400">
                    <CalendarClock className="h-3.5 w-3.5 text-indigo-500" />
                    待跟進排程（{followups.length}）
                  </p>
                  <div className="space-y-2">
                    {followups.map(({ card, note, overdue }) => (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => {
                          onSelectCard(card.id);
                          onClose();
                        }}
                        className="w-full rounded-2xl border border-slate-200/80 bg-slate-50 p-3 text-left transition hover:border-indigo-400/50 dark:border-white/10 dark:bg-white/5 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {card.full_name || card.english_name || '未命名'}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              overdue
                                ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                : 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300'
                            }`}
                          >
                            {note.next_followup_date}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-zinc-400">
                          {note.content}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {reviewCards.length > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-zinc-400">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                    待人工複核名片（{reviewCards.length}）
                  </p>
                  <div className="space-y-2">
                    {reviewCards.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          onSelectCard(card.id);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {card.full_name || card.english_name || '未命名'}
                          </p>
                          <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                            {card.company_name || '未填寫公司'}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-amber-600 dark:text-amber-400">
                          前往確認 →
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
