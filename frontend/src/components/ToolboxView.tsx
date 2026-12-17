import { useState } from 'react';
import {
  Building2,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import type { MoeaEnrichmentResult, TagRecord } from '../types';
import { apiClient } from '../services/api';
import { computeCompanyAge, formatCapitalInWan } from '../utils/format';

interface ToolboxViewProps {
  totalCards: number;
  tags: TagRecord[];
  isDemoMode: boolean;
  onExportVcf: () => void;
  onExportXlsx: () => void;
  onCreateTag: (name: string, color: string) => Promise<void>;
  onDeleteTag: (id: string) => Promise<void>;
}

const TAG_PALETTE = ['#E11D48', '#2563EB', '#059669', '#D97706', '#7C3AED', '#0891B2', '#64748B'];

export function ToolboxView({
  totalCards,
  tags,
  isDemoMode,
  onExportVcf,
  onExportXlsx,
  onCreateTag,
  onDeleteTag,
}: ToolboxViewProps) {
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_PALETTE[1]);
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<MoeaEnrichmentResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const handleTagAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    await onCreateTag(newTagName.trim(), newTagColor);
    setNewTagName('');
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
        <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">資料互通與台灣商工查詢</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          工具箱
        </h1>
      </div>

      {/* 資料匯出卡 */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onExportVcf}
          className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-indigo-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <Download className="h-6 w-6" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              匯出通訊錄 vCard 3.0 (.vcf)
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              整合統編、代表人、資本額與標籤（共 {totalCards} 筆）
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onExportXlsx}
          className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-emerald-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              匯出 Excel 完整備份 (.xlsx)
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              雙工作表（名片與商工總表＋互動跟進紀錄）
            </p>
          </div>
        </button>
      </section>

      {/* 台灣經濟部商工快查小工具 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="mb-3 flex items-center gap-2">
          <Building2 className="h-4 w-4 text-teal-500" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            台灣經濟部商工登記快查
          </h2>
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
              <div className="space-y-1.5">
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
                {lookupResult.selected.registered_address && (
                  <p className="text-slate-500 dark:text-zinc-400">
                    登記地址：{lookupResult.selected.registered_address}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-slate-500 dark:text-zinc-400">查無符合條件的台灣商工登記資料。</p>
            )}
          </div>
        )}
      </section>

      {/* 自訂標籤分組管理 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="mb-3 flex items-center gap-2">
          <Tag className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">分組與標籤管理</h2>
        </div>

        <form onSubmit={handleTagAdd} className="mb-4 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            placeholder="輸入新標籤名稱（例如：VIP客戶、供應商）"
            className="flex-1 min-w-[180px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
          />
          <div className="flex items-center gap-1.5">
            {TAG_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewTagColor(c)}
                className={`h-5 w-5 rounded-full cursor-pointer ${
                  newTagColor === c ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-[#18181b]' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="submit"
            disabled={!newTagName.trim()}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40 dark:bg-white dark:text-slate-900 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            新增
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <div
              key={tag.id}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-2 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tag.color }} />
              <span>{tag.name}</span>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`確定要刪除標籤「${tag.name}」嗎？`)) {
                    void onDeleteTag(tag.id);
                  }
                }}
                className="rounded-full p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                title="刪除標籤"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
