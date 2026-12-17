import { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Cake,
  Download,
  FileSpreadsheet,
  Gift,
  Loader2,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CardRecord, GiftDirection, MoeaEnrichmentResult, TagRecord } from '../types';
import { apiClient } from '../services/api';
import { computeCompanyAge, formatCapitalInWan } from '../utils/format';
import { exportBirthdaysIcs } from '../utils/birthday';

interface ToolboxViewProps {
  cards: CardRecord[];
  tags: TagRecord[];
  isDemoMode: boolean;
  onExportVcf: () => void;
  onExportXlsx: () => void;
  onImportVcfFile: (vcfContent: string) => Promise<void>;
  onCreateTag: (name: string, color: string) => Promise<void>;
  onDeleteTag: (id: string) => Promise<void>;
  onSelectCard: (cardId: string) => void;
  onToast: (msg: string) => void;
}

const TAG_PALETTE = ['#E11D48', '#2563EB', '#059669', '#D97706', '#7C3AED', '#0891B2', '#64748B'];
const GIFT_OCCASIONS = ['全部', '春節', '端午', '中秋', '生日', '開幕／升遷', '拜訪伴手禮', '婚喪喜慶', '其他'];

export function ToolboxView({
  cards,
  tags,
  isDemoMode,
  onExportVcf,
  onExportXlsx,
  onImportVcfFile,
  onCreateTag,
  onDeleteTag,
  onSelectCard,
  onToast,
}: ToolboxViewProps) {
  const vcfInputRef = useRef<HTMLInputElement | null>(null);

  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_PALETTE[1]);
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<MoeaEnrichmentResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [importingVcf, setImportingVcf] = useState(false);

  // 收送禮年度／節慶總覽篩選
  const [giftYear, setGiftYear] = useState<string>(String(new Date().getFullYear()));
  const [giftOccasion, setGiftOccasion] = useState<string>('全部');
  const [giftDir, setGiftDir] = useState<'all' | GiftDirection>('all');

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
    return allGifts.filter((g) => {
      if (giftYear !== '全部' && !g.gift_date.startsWith(giftYear)) return false;
      if (giftOccasion !== '全部' && g.occasion !== giftOccasion) return false;
      if (giftDir !== 'all' && g.direction !== giftDir) return false;
      return true;
    });
  }, [allGifts, giftYear, giftOccasion, giftDir]);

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

  const handleTagAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    await onCreateTag(newTagName.trim(), newTagColor);
    setNewTagName('');
  };

  const handleVcfSelected = async (file: File | undefined) => {
    if (!file) return;
    setImportingVcf(true);
    try {
      const content = await file.text();
      await onImportVcfFile(content);
    } finally {
      setImportingVcf(false);
      if (vcfInputRef.current) vcfInputRef.current.value = '';
    }
  };

  const handleExportBirthdays = () => {
    const count = exportBirthdaysIcs(cards);
    if (count === 0) {
      onToast('目前尚無名片填寫生日欄位');
    } else {
      onToast(`已匯出 ${count} 位聯絡人的年度生日行事曆 (.ics)`);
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
          人情往來、資料搬家與台灣商工查詢
        </p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          工具箱
        </h1>
      </div>

      {/* 資料匯出／匯入／行事曆四宮格 */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => vcfInputRef.current?.click()}
          disabled={importingVcf}
          className="flex items-center gap-4 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-left transition hover:border-indigo-400 disabled:opacity-50 cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white">
            {importingVcf ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Upload className="h-5 w-5" />
            )}
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              批次匯入舊名片 (.vcf 搬家)
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
              支援名片全能王／蒙恬／iPhone 匯出的 .vcf 一次灌入
            </p>
          </div>
          <input
            ref={vcfInputRef}
            type="file"
            accept=".vcf,text/vcard,text/x-vcard"
            className="hidden"
            onChange={(e) => void handleVcfSelected(e.target.files?.[0])}
          />
        </button>

        <button
          type="button"
          onClick={onExportXlsx}
          className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-emerald-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              匯出 Excel 完整備份 (.xlsx)
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              三工作表：名片商工總表＋互動紀錄＋收送禮總表
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onExportVcf}
          className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-indigo-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <Download className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              匯出通訊錄 vCard 3.0 (.vcf)
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              含統編、代表人、資本額、生日與喜好（共 {cards.length} 筆）
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={handleExportBirthdays}
          className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-rose-400/60 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
            <Cake className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              匯出壽星年度行事曆 (.ics)
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              匯入 iPhone／Google 行事曆，生日前 3 天自動提醒
            </p>
          </div>
        </button>
      </section>

      {/* 精簡版：收送禮年度／節慶總覽 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              收送禮往來總覽
            </h2>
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
              {GIFT_OCCASIONS.map((o) => (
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
              <option value="sent">僅看送出</option>
              <option value="received">僅看收到</option>
            </select>
          </div>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-rose-500/10 px-3 py-2">
            <span className="text-rose-600 dark:text-rose-300 font-semibold">
              送出 {giftStats.sentCount} 筆
            </span>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
              NT$ {giftStats.sentSum.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-indigo-500/10 px-3 py-2">
            <span className="text-indigo-600 dark:text-indigo-300 font-semibold">
              收到 {giftStats.recCount} 筆
            </span>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
              NT$ {giftStats.recSum.toLocaleString()}
            </p>
          </div>
        </div>

        {filteredGifts.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400 dark:text-zinc-500">
            此篩選條件下尚無收送禮紀錄。
          </p>
        ) : (
          <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-white/5">
            {filteredGifts.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectCard(g.card_id)}
                className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:opacity-80 cursor-pointer"
              >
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
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {g.card_full_name}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                      · {g.occasion}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-zinc-300">
                    {g.gift_name}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {g.estimated_value !== null && (
                    <p className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                      ${g.estimated_value.toLocaleString()}
                    </p>
                  )}
                  <p className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                    {g.gift_date}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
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
                  newTagColor === c
                    ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-[#18181b]'
                    : ''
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
