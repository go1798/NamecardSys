import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudOff,
  Download,
  FileSpreadsheet,
  Plus,
  ScanLine,
  Search,
  Star,
  Tag,
  X,
} from 'lucide-react';
import type { CardFilters, TagRecord } from '../types';

interface TopBarProps {
  filters: CardFilters;
  onFiltersChange: (next: CardFilters) => void;
  tags: TagRecord[];
  onCreateTag: (name: string, color: string) => Promise<void>;
  onExportVcf: () => void;
  onExportXlsx: () => void;
  onOpenScanner: () => void;
  isDemoMode: boolean;
  totalCount: number;
}

const TAG_PALETTE = ['#E11D48', '#2563EB', '#059669', '#D97706', '#7C3AED', '#0891B2', '#475569'];

export function TopBar({
  filters,
  onFiltersChange,
  tags,
  onCreateTag,
  onExportVcf,
  onExportXlsx,
  onOpenScanner,
  isDemoMode,
  totalCount,
}: TopBarProps) {
  const [searchText, setSearchText] = useState(filters.q);
  const [addingTag, setAddingTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_PALETTE[1]);

  // 250ms 防抖搜尋
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchText !== filters.q) {
        onFiltersChange({ ...filters, q: searchText });
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText, filters, onFiltersChange]);

  const handleTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    await onCreateTag(trimmed, newTagColor);
    setNewTagName('');
    setAddingTag(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      {/* 範例試用模式提示條 */}
      {isDemoMode && (
        <div className="flex items-center justify-between gap-2 bg-amber-50 px-4 py-1.5 text-xs text-amber-800 border-b border-amber-200">
          <div className="flex items-center gap-1.5">
            <CloudOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>範例試用模式（離線降級）：</strong>
              目前未偵測到後端 API，已自動載入本機台灣商工範例資料；您仍可體驗雙欄檢視、搜尋篩選、OpenCV 邊緣裁切、新增本機備忘與 .vcf 匯出。
            </span>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-[1600px] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* 品牌標題 */}
          <div className="flex items-center gap-2.5 mr-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <ScanLine className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">NamecardSys</h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isDemoMode
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {isDemoMode ? <CloudOff className="h-3 w-3" /> : <Cloud className="h-3 w-3" />}
                  {isDemoMode ? '試用模式' : '雲端已連線'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">共 {totalCount} 筆人脈名片</p>
            </div>
          </div>

          {/* 即時搜尋列 */}
          <div className="relative flex-1 min-w-[220px] max-w-xl">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜尋姓名、英文名、公司、統編、代表人、認識場合或 OCR 全文..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                title="清除搜尋"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 快速篩選 + 匯出 + 掃描按鈕 */}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() =>
                onFiltersChange({ ...filters, starred: filters.starred ? undefined : true })
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                filters.starred
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${filters.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
              重點人脈
            </button>

            <button
              type="button"
              onClick={() =>
                onFiltersChange({
                  ...filters,
                  needs_review: filters.needs_review ? undefined : true,
                })
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                filters.needs_review
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertCircle className="h-3.5 w-3.5" />
              待複核
            </button>

            <div className="hidden sm:flex items-center gap-1.5 border-l border-slate-200 pl-2">
              <button
                type="button"
                onClick={onExportVcf}
                title="匯出目前篩選結果為 vCard 3.0 (.vcf)"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                匯出 .vcf
              </button>
              <button
                type="button"
                onClick={onExportXlsx}
                title={isDemoMode ? '試用模式匯出 Excel 相容 CSV' : '匯出多工作表 Excel 備份 (.xlsx)'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                匯出 .xlsx
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 active:scale-[0.99] transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              掃描新名片
            </button>
          </div>
        </div>

        {/* 橫向滑動標籤篩選列 */}
        <div className="mt-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 shrink-0">
            <Tag className="h-3 w-3" />
            標籤
          </span>

          <button
            type="button"
            onClick={() => onFiltersChange({ ...filters, tag_id: undefined })}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
              !filters.tag_id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            全部
          </button>

          {tags.map((tag) => {
            const active = filters.tag_id === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() =>
                  onFiltersChange({ ...filters, tag_id: active ? undefined : tag.id })
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
                {tag.name}
              </button>
            );
          })}

          {addingTag ? (
            <form onSubmit={handleTagSubmit} className="inline-flex shrink-0 items-center gap-1.5">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="新標籤名稱"
                autoFocus
                className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex items-center gap-1">
                {TAG_PALETTE.slice(0, 5).map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setNewTagColor(color)}
                    className={`h-4 w-4 rounded-full cursor-pointer ${
                      newTagColor === color ? 'ring-2 ring-offset-1 ring-slate-900' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs text-white hover:bg-slate-700 cursor-pointer"
              >
                儲存
              </button>
              <button
                type="button"
                onClick={() => setAddingTag(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-500 hover:border-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              新增標籤
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
