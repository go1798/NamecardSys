import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Contact,
  DatabaseBackup,
  Download,
  FileJson,
  FileSpreadsheet,
  Globe,
  Loader2,
  Mail,
  PhoneCall,
  Save,
  Upload,
  Webhook,
} from 'lucide-react';
import type { CardFilters, CardRecord, TagRecord, UserSummary } from '../../types';
import { apiClient } from '../../services/api';

interface SyncHubSubPageProps {
  cards: CardRecord[];
  tags: TagRecord[];
  currentUser: UserSummary | null;
  isDemoMode: boolean;
  onUserUpdated: (user: UserSummary) => void;
  onRefreshAll: () => Promise<void>;
  onImportVcfFile: (vcfContent: string) => Promise<void>;
  onExportXlsx: (customFilters?: CardFilters) => void;
  onExportVcf: (customFilters?: CardFilters) => void;
  onToast: (msg: string) => void;
}

type ActivePanel = 'contacts' | 'backup' | 'crm' | 'excel' | null;

export function SyncHubSubPage({
  cards,
  tags,
  currentUser,
  isDemoMode,
  onUserUpdated,
  onRefreshAll,
  onImportVcfFile,
  onExportXlsx,
  onExportVcf,
  onToast,
}: SyncHubSubPageProps) {
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [syncingPhone, setSyncingPhone] = useState(false);
  const [importingVcf, setImportingVcf] = useState(false);
  const [restoringJson, setRestoringJson] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(currentUser?.webhook_url || '');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [exportTagId, setExportTagId] = useState('');
  const [exportStarredOnly, setExportStarredOnly] = useState(false);

  const unsyncedCards = cards.filter((c) => !c.synced_to_phone_at);
  const unsyncedCount = unsyncedCards.length;

  const triggerDownload = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleIncrementalPhoneSync = async () => {
    if (isDemoMode) {
      onExportVcf({ q: '' });
      return;
    }
    if (unsyncedCount === 0) {
      onToast('所有名片都已同步至手機通訊錄！若需重新匯出請點「匯出全部」');
      setActivePanel('contacts');
      return;
    }
    setSyncingPhone(true);
    try {
      const ticket = await apiClient.createDownloadTicket('batch');
      const url = apiClient.getExportVcfUrl({ q: '' }, undefined, { unsyncedOnly: true, ticket });
      triggerDownload(url);
      const ids = unsyncedCards.map((c) => c.id);
      await apiClient.markPhoneSynced(ids);
      await onRefreshAll();
      onToast(`已匯出 ${ids.length} 張新名片 (.vcf) 並標記為已同步！在手機點擊檔案即可匯入通訊錄`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '增量同步失敗');
    } finally {
      setSyncingPhone(false);
    }
  };

  const handleCsvExport = async (format: 'google' | 'outlook' | 'crm', label: string) => {
    if (isDemoMode) {
      onToast('請先連線雲端後端即可匯出客製化 CSV 檔案');
      return;
    }
    try {
      const ticket = await apiClient.createDownloadTicket('batch');
      triggerDownload(apiClient.getExportCsvUrl(format, { q: '' }, ticket));
      onToast(`正在下載 ${label} 標準格式 CSV（含 UTF-8 BOM 防亂碼）`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '無法匯出 CSV');
    }
  };

  const handleJsonBackupDownload = async () => {
    if (isDemoMode) {
      onToast('請先連線雲端後端即可下載完整帳號 JSON 備份');
      return;
    }
    try {
      const ticket = await apiClient.createDownloadTicket('batch');
      triggerDownload(apiClient.getJsonBackupUrl(ticket));
      onToast('正在下載完整帳號 JSON 備份（含名片、圖片、備忘、收送禮、標籤與個人名片）');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '無法下載完整 JSON 備份');
    }
  };

  const handleVcfFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setImportingVcf(true);
    try {
      const text = await file.text();
      await onImportVcfFile(text);
    } finally {
      setImportingVcf(false);
      if (vcfInputRef.current) vcfInputRef.current.value = '';
    }
  };

  const handleJsonRestoreSelected = async (file: File | undefined) => {
    if (!file) return;
    if (isDemoMode) {
      onToast('離線試用模式無法執行雲端還原');
      return;
    }
    setRestoringJson(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await apiClient.restoreJsonBackup(parsed);
      await onRefreshAll();
      onToast(
        `還原完成！匯入 ${res.imported_cards} 張名片、${res.imported_notes} 筆備忘、${res.imported_gifts} 筆禮尚紀錄、${res.imported_tags} 個標籤`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'JSON 備份檔格式錯誤或還原失敗');
    } finally {
      setRestoringJson(false);
      if (jsonInputRef.current) jsonInputRef.current.value = '';
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      onToast('請先連線雲端後端再設定 Webhook');
      return;
    }
    setSavingWebhook(true);
    try {
      const cleaned = webhookUrl.trim() || null;
      const { user } = await apiClient.updateMe({ webhook_url: cleaned });
      onUserUpdated(user);
      onToast(cleaned ? 'CRM Webhook 已儲存！未來新增名片將自動即時推送' : '已清除 Webhook 設定');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '儲存 Webhook 失敗，請確認為有效網址');
    } finally {
      setSavingWebhook(false);
    }
  };

  const customFilters: CardFilters = {
    q: '',
    starred: exportStarredOnly || undefined,
    tag_id: exportTagId || undefined,
  };

  return (
    <div className="space-y-4">
      {/* 2×3 一鍵同步視覺網格（對齊參考圖排版） */}
      <div className="grid grid-cols-2 gap-3">
        {/* 1. 儲存到通訊錄 */}
        <button
          type="button"
          onClick={() => setActivePanel((p) => (p === 'contacts' ? null : 'contacts'))}
          className={`relative overflow-hidden rounded-2xl border p-4 text-left transition cursor-pointer ${
            activePanel === 'contacts'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/70 dark:bg-emerald-500/10'
              : 'border-slate-200/80 bg-white hover:border-emerald-400/60 dark:border-white/10 dark:bg-[#18181b]'
          }`}
        >
          {unsyncedCount > 0 && (
            <span className="absolute right-3 top-3 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
              {unsyncedCount} 筆待同步
            </span>
          )}
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-green-600 text-white shadow-md shadow-emerald-500/25">
            <PhoneCall className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">儲存到通訊錄</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            增量匯出新名片至手機
          </p>
        </button>

        {/* 2. 備份通訊錄 */}
        <button
          type="button"
          onClick={() => setActivePanel((p) => (p === 'backup' ? null : 'backup'))}
          className={`relative overflow-hidden rounded-2xl border p-4 text-left transition cursor-pointer ${
            activePanel === 'backup'
              ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/70 dark:bg-amber-500/10'
              : 'border-slate-200/80 bg-white hover:border-amber-400/60 dark:border-white/10 dark:bg-[#18181b]'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25">
            <DatabaseBackup className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">備份與還原</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            VCF 匯入 / JSON 全機備份
          </p>
        </button>

        {/* 3. CRM / Webhook */}
        <button
          type="button"
          onClick={() => setActivePanel((p) => (p === 'crm' ? null : 'crm'))}
          className={`relative overflow-hidden rounded-2xl border p-4 text-left transition cursor-pointer ${
            activePanel === 'crm'
              ? 'border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/70 dark:bg-sky-500/10'
              : 'border-slate-200/80 bg-white hover:border-sky-400/60 dark:border-white/10 dark:bg-[#18181b]'
          }`}
        >
          {currentUser?.webhook_url && (
            <span className="absolute right-3 top-3 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
              Webhook 已啟用
            </span>
          )}
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-md shadow-sky-500/25">
            <Webhook className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">CRM / Webhook</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            Salesforce CSV 與即時推送
          </p>
        </button>

        {/* 4. Google 通訊錄 */}
        <button
          type="button"
          onClick={() => handleCsvExport('google', 'Google 通訊錄')}
          className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-indigo-400/60 active:scale-[0.98] dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-red-500 to-amber-400 text-white shadow-md shadow-blue-500/20">
            <Globe className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Google 通訊錄</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            一鍵下載 Google CSV
          </p>
        </button>

        {/* 5. Outlook / Office 365 */}
        <button
          type="button"
          onClick={() => handleCsvExport('outlook', 'Outlook / Office 365')}
          className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-blue-400/60 active:scale-[0.98] dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md shadow-blue-600/25">
            <Mail className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Outlook / 365</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            一鍵下載 Outlook CSV
          </p>
        </button>

        {/* 6. 匯出至 Excel / VCF */}
        <button
          type="button"
          onClick={() => setActivePanel((p) => (p === 'excel' ? null : 'excel'))}
          className={`relative overflow-hidden rounded-2xl border p-4 text-left transition cursor-pointer ${
            activePanel === 'excel'
              ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/70 dark:bg-indigo-500/10'
              : 'border-slate-200/80 bg-white hover:border-indigo-400/60 dark:border-white/10 dark:bg-[#18181b]'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-500/25">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">匯出至 Excel/VCF</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            指定標籤與三表備份
          </p>
        </button>
      </div>

      {/* 展開操作面板 1：儲存到通訊錄 */}
      {activePanel === 'contacts' && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3 shadow-sm dark:border-emerald-500/30 dark:bg-[#18181b]">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Contact className="h-4 w-4 text-emerald-500" />
              增量同步至手機通訊錄 (.vcf)
            </h3>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              尚未同步 {unsyncedCount} / {cards.length} 張
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            只匯出上次同步後新增的名片，下載後在 iPhone / Android 點擊檔案即可一鍵批次加入系統聯絡人，避免重複建檔。
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncingPhone}
              onClick={() => void handleIncrementalPhoneSync()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
            >
              {syncingPhone ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {unsyncedCount > 0 ? `同步 ${unsyncedCount} 張新名片到通訊錄` : '已全部同步完成'}
            </button>
            <button
              type="button"
              onClick={() => onExportVcf({ q: '' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              仍要匯出全部 ({cards.length} 張)
            </button>
          </div>
        </div>
      )}

      {/* 展開操作面板 2：備份與還原（VCF + Full JSON） */}
      {activePanel === 'backup' && (
        <div className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3 shadow-sm dark:border-amber-500/30 dark:bg-[#18181b]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileJson className="h-4 w-4 text-amber-500" />
            通訊錄匯入與全帳號 JSON 備份還原
          </h3>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            完整 JSON 備份包含您帳號內所有名片正反面圖檔、互動備忘、收送禮照片、標籤與個人數位名片，隨時零廠商綁定自由遷移！
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              disabled={importingVcf}
              onClick={() => vcfInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2.5 text-xs font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              {importingVcf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              匯入舊名片 (.vcf)
            </button>
            <input
              ref={vcfInputRef}
              type="file"
              accept=".vcf,text/vcard,text/x-vcard"
              className="hidden"
              onChange={(e) => void handleVcfFileSelected(e.target.files?.[0])}
            />

            <button
              type="button"
              onClick={handleJsonBackupDownload}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2.5 text-xs font-bold text-white hover:bg-amber-600 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              下載完整 JSON 備份
            </button>

            <button
              type="button"
              disabled={restoringJson}
              onClick={() => jsonInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
            >
              {restoringJson ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              還原 JSON 備份
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleJsonRestoreSelected(e.target.files?.[0])}
            />
          </div>
        </div>
      )}

      {/* 展開操作面板 3：CRM CSV & Webhook */}
      {activePanel === 'crm' && (
        <div className="rounded-2xl border border-sky-200 bg-white p-4 space-y-3 shadow-sm dark:border-sky-500/30 dark:bg-[#18181b]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Webhook className="h-4 w-4 text-sky-500" />
            Salesforce / HubSpot CRM 串接與 Webhook
          </h3>
          <button
            type="button"
            onClick={() => handleCsvExport('crm', 'Salesforce / HubSpot CRM Leads')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            下載 CRM Leads CSV（含統編與商工資本額）
          </button>

          <form onSubmit={handleSaveWebhook} className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200">
              自動化 Webhook URL
            </label>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              設定後，每當您建立一張新名片，系統將即時以 JSON POST 推送至指定網址（留空即可關閉）。
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hook.us1.make.com/..."
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
              />
              <button
                type="submit"
                disabled={savingWebhook}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white dark:bg-white dark:text-slate-950 cursor-pointer"
              >
                {savingWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                儲存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 展開操作面板 4：指定篩選匯出 Excel / VCF */}
      {activePanel === 'excel' && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-3 shadow-sm dark:border-indigo-500/30 dark:bg-[#18181b]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
            進階篩選匯出 Excel / VCF
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                指定標籤分組
              </label>
              <select
                value={exportTagId}
                onChange={(e) => setExportTagId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
              >
                <option value="">全部名片</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={exportStarredOnly}
                onChange={(e) => setExportStarredOnly(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              僅匯出重點星號人脈
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onExportXlsx(customFilters)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              匯出三工作表 Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => onExportVcf(customFilters)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              匯出 vCard (.vcf)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
