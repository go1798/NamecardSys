import { useState } from 'react';
import { AlertCircle, Check, Layers, Loader2, Plus, Star, X } from 'lucide-react';
import type { CardFilters, TagRecord } from '../types';

const GROUP_COLORS = ['#2563EB', '#E11D48', '#059669', '#D97706', '#7C3AED', '#0891B2', '#64748B'];

interface GroupFilterSheetProps {
  isOpen: boolean;
  filters: CardFilters;
  tags: TagRecord[];
  totalCount: number;
  starredCount: number;
  reviewCount: number;
  onSelect: (next: CardFilters) => void;
  onCreateTag?: (name: string, color: string) => Promise<void>;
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
  onCreateTag,
  onClose,
}: GroupFilterSheetProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(GROUP_COLORS[0]);
  const [creating, setCreating] = useState(false);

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !onCreateTag || creating) return;
    setCreating(true);
    try {
      await onCreateTag(trimmed, newColor);
      setNewName('');
      setShowCreateForm(false);
    } finally {
      setCreating(false);
    }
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

          <div className="pt-3 mt-2 border-t border-slate-100 dark:border-white/10">
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                自訂標籤分組
              </p>
              {onCreateTag && (
                <button
                  type="button"
                  onClick={() => setShowCreateForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-500/25 dark:text-indigo-300 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {showCreateForm ? '收合' : '新增分組'}
                </button>
              )}
            </div>

            {showCreateForm && onCreateTag && (
              <form
                onSubmit={(e) => void handleCreate(e)}
                className="mb-2.5 space-y-2.5 rounded-2xl border border-indigo-400/30 bg-indigo-50/70 p-3 dark:border-indigo-400/25 dark:bg-indigo-500/10"
              >
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="輸入分組名稱（例：扶輪社、重要客戶）"
                    maxLength={32}
                    autoFocus
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={!newName.trim() || creating}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '建立'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">代表色：</span>
                  {GROUP_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewColor(color)}
                      aria-label={`選擇顏色 ${color}`}
                      className={`h-5 w-5 rounded-full transition cursor-pointer ${
                        newColor === color ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-[#1c1c1e]' : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </form>
            )}

            {tags.length === 0 ? (
              <p className="px-2 py-2 text-xs text-slate-400 dark:text-zinc-500">
                尚未建立自訂分組，點擊右上角「＋ 新增分組」即可建立。
              </p>
            ) : (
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
