import { AlertCircle, Check, Layers, Star, X } from 'lucide-react';
import type { CardFilters, TagRecord } from '../types';

interface GroupFilterSheetProps {
  isOpen: boolean;
  filters: CardFilters;
  tags: TagRecord[];
  totalCount: number;
  starredCount: number;
  reviewCount: number;
  onSelect: (next: CardFilters) => void;
  onClose: () => void;
}

export function GroupFilterSheet({
  isOpen,
  filters,
  tags,
  totalCount,
  starredCount,
  reviewCount,
  onSelect,
  onClose,
}: GroupFilterSheetProps) {
  if (!isOpen) return null;

  const choose = (patch: Partial<CardFilters>) => {
    onSelect({
      q: filters.q,
      starred: undefined,
      needs_review: undefined,
      tag_id: undefined,
      ...patch,
    });
    onClose();
  };

  const isAll = !filters.starred && !filters.needs_review && !filters.tag_id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">選擇名片分組</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => choose({})}
            className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-sm font-medium transition cursor-pointer ${
              isAll
                ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                : 'text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Layers className="h-4 w-4" />
              所有名片
            </span>
            <span className="flex items-center gap-2 text-xs opacity-75">
              {totalCount}
              {isAll && <Check className="h-4 w-4" />}
            </span>
          </button>

          <button
            type="button"
            onClick={() => choose({ starred: true })}
            className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-sm font-medium transition cursor-pointer ${
              filters.starred
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : 'text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              重點星標人脈
            </span>
            <span className="flex items-center gap-2 text-xs opacity-75">
              {starredCount}
              {filters.starred && <Check className="h-4 w-4" />}
            </span>
          </button>

          <button
            type="button"
            onClick={() => choose({ needs_review: true })}
            className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-sm font-medium transition cursor-pointer ${
              filters.needs_review
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                : 'text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-500" />
              待人工複核
            </span>
            <span className="flex items-center gap-2 text-xs opacity-75">
              {reviewCount}
              {filters.needs_review && <Check className="h-4 w-4" />}
            </span>
          </button>

          {tags.length > 0 && (
            <div className="pt-3 mt-2 border-t border-slate-100 dark:border-white/10">
              <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                自訂標籤分組
              </p>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {tags.map((tag) => {
                  const active = filters.tag_id === tag.id;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => choose({ tag_id: tag.id })}
                      className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition cursor-pointer ${
                        active
                          ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        {tag.name}
                      </span>
                      {active && <Check className="h-4 w-4" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
