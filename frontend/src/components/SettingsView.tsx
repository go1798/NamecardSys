import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Cake,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  Mic,
  Moon,
  Plus,
  RefreshCw,
  ScanFace,
  ScanLine,
  Shield,
  Smartphone,
  Sun,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MyProfile, TagRecord } from '../types';
import { apiClient, type HealthStatus } from '../services/api';
import type { ThemePreference } from '../hooks/useTheme';
import {
  isPlatformBiometricAvailable,
  registerBiometricPasskey,
} from '../utils/webauthn';

interface SettingsViewProps {
  defaultProfile: MyProfile | null;
  tags: TagRecord[];
  themePreference: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
  privacyMasked: boolean;
  onPrivacyMaskChange: (masked: boolean) => void;
  isDemoMode: boolean;
  health: HealthStatus;
  totalCards: number;
  birthdayCount: number;
  followupCount: number;
  onRetryCloudConnection: () => Promise<boolean>;
  onEditDefaultProfile: () => void;
  onQuickScan: () => void;
  onExportXlsx: () => void;
  onExportVcf: () => void;
  onExportBirthdaysIcs: () => void;
  onImportVcfFile: (vcfContent: string) => Promise<void>;
  onCreateTag: (name: string, color: string) => Promise<void>;
  onDeleteTag: (id: string) => Promise<void>;
  onLockNow: () => void;
  onToast: (msg: string) => void;
}

type SectionKey =
  | 'sync'
  | 'general'
  | 'tags'
  | 'data'
  | 'notify'
  | 'privacy'
  | 'permissions'
  | null;

const TAG_PALETTE = ['#E11D48', '#2563EB', '#059669', '#D97706', '#7C3AED', '#0891B2', '#64748B'];

export function SettingsView({
  defaultProfile,
  tags,
  themePreference,
  onThemeChange,
  privacyMasked,
  onPrivacyMaskChange,
  isDemoMode,
  health,
  totalCards,
  birthdayCount,
  followupCount,
  onRetryCloudConnection,
  onEditDefaultProfile,
  onQuickScan,
  onExportXlsx,
  onExportVcf,
  onExportBirthdaysIcs,
  onImportVcfFile,
  onCreateTag,
  onDeleteTag,
  onLockNow,
  onToast,
}: SettingsViewProps) {
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const [expanded, setExpanded] = useState<SectionKey>('general');
  const [reconnecting, setReconnecting] = useState(false);
  const [importingVcf, setImportingVcf] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_PALETTE[1]);
  const [permStatus, setPermStatus] = useState<{ camera: string; mic: string }>({
    camera: '未檢測',
    mic: '未檢測',
  });
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [bindingFaceId, setBindingFaceId] = useState(false);
  const [biometricDevices, setBiometricDevices] = useState<
    Array<{ id: string; device_label: string; rp_id: string; created_at: string }>
  >([]);

  useEffect(() => {
    void isPlatformBiometricAvailable().then(setBiometricSupported);
  }, []);

  useEffect(() => {
    if (expanded !== 'privacy' || isDemoMode) return;
    apiClient
      .listWebAuthnCredentials()
      .then((res) => setBiometricDevices(res.items))
      .catch(() => {});
  }, [expanded, isDemoMode]);

  const handleBindFaceId = async () => {
    if (isDemoMode) {
      onToast('請先連線雲端後端即可綁定 Apple Face ID / Touch ID');
      return;
    }
    setBindingFaceId(true);
    try {
      const created = await registerBiometricPasskey();
      setBiometricDevices((prev) => [
        {
          id: created.id,
          device_label: created.device_label,
          rp_id: window.location.hostname,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      onToast(`已成功綁定 ${created.device_label}！下次解鎖即可直接使用臉部／指紋辨識`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '生物辨識綁定失敗或已取消');
    } finally {
      setBindingFaceId(false);
    }
  };

  const handleDeleteBiometric = async (id: string) => {
    await apiClient.deleteWebAuthnCredential(id);
    setBiometricDevices((prev) => prev.filter((d) => d.id !== id));
    onToast('已移除該裝置的生物辨識憑證');
  };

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

  useEffect(() => {
    if (expanded !== 'permissions' || !navigator.permissions) return;
    const queryPerm = async (name: 'camera' | 'microphone') => {
      try {
        const res = await navigator.permissions.query({ name: name as PermissionName });
        if (res.state === 'granted') return '已允許 ✅';
        if (res.state === 'denied') return '已拒絕 ❌';
        return '使用時詢問';
      } catch {
        return '依瀏覽器設定';
      }
    };
    Promise.all([queryPerm('camera'), queryPerm('microphone')]).then(([camera, mic]) => {
      setPermStatus({ camera, mic });
    });
  }, [expanded]);

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await onRetryCloudConnection();
    } finally {
      setReconnecting(false);
    }
  };

  const toggle = (key: Exclude<SectionKey, null>) =>
    setExpanded((prev) => (prev === key ? null : key));

  return (
    <div className="mx-auto max-w-xl px-4 pt-4 pb-28 space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        設定
      </h1>

      {/* 頂部個人檔案卡（對齊參考圖頭像＋名稱／信箱） */}
      <button
        type="button"
        onClick={onEditDefaultProfile}
        className="flex w-full items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-indigo-400/50 dark:border-white/10 dark:bg-[#18181b] cursor-pointer"
      >
        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-lg font-bold text-white">
          {defaultProfile?.avatar_url ? (
            <img
              src={defaultProfile.avatar_url}
              alt={defaultProfile.full_name}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{defaultProfile?.full_name?.slice(0, 1) || '名'}</span>
          )}
          <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white">
            <Camera className="h-3 w-3" />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-slate-900 dark:text-white">
            {defaultProfile?.full_name || '點擊設定個人數位名片'}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
            {defaultProfile?.emails[0] || defaultProfile?.company_name || '管理多組身份名片'}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 text-slate-400 dark:text-zinc-500" />
      </button>

      {/* 金色專屬快捷卡片（零綁定全部免費啟用，4 顆真實可點快捷鍵） */}
      <section className="rounded-2xl bg-gradient-to-br from-[#fef3c7] via-[#fde68a]/70 to-[#fef9c3] p-4 text-amber-950 shadow-sm border border-amber-300/60">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <Crown className="h-4 w-4 fill-amber-500 text-amber-600" />
            個人雲端專屬 · 零綁定
          </span>
          <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
            {isDemoMode ? '試用模式' : `已存 ${totalCards} 張`}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          <button
            type="button"
            onClick={onQuickScan}
            className="flex flex-col items-center gap-1.5 cursor-pointer group"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/35 text-amber-800 transition group-hover:scale-105">
              <ScanLine className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold">無限掃描</span>
          </button>

          <button
            type="button"
            onClick={() => void handleReconnect()}
            className="flex flex-col items-center gap-1.5 cursor-pointer group"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/35 text-amber-800 transition group-hover:scale-105">
              {isDemoMode ? <CloudOff className="h-5 w-5" /> : <Cloud className="h-5 w-5" />}
            </span>
            <span className="text-[11px] font-bold">雲端同步</span>
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            className="flex flex-col items-center gap-1.5 cursor-pointer group"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/35 text-amber-800 transition group-hover:scale-105">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold">匯出 Excel</span>
          </button>

          <button
            type="button"
            onClick={onExportVcf}
            className="flex flex-col items-center gap-1.5 cursor-pointer group"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/35 text-amber-800 transition group-hover:scale-105">
              <Download className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold">通訊錄備份</span>
          </button>
        </div>
      </section>

      {/* APP 設定（iOS Inset Grouped 清單風格） */}
      <div>
        <p className="mb-2 px-1 text-xs font-semibold text-slate-400 dark:text-zinc-500">
          APP 設定
        </p>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
          {/* 1. 帳戶與同步 */}
          <div>
            <button
              type="button"
              onClick={() => toggle('sync')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span>帳戶與同步</span>
              <span className="flex items-center gap-2 text-xs text-slate-400">
                <span className={isDemoMode ? 'text-amber-500' : 'text-emerald-500'}>
                  {isDemoMode ? '離線試用' : '已連線'}
                </span>
                {expanded === 'sync' ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {expanded === 'sync' && (
              <div className="bg-slate-50/70 px-4 pb-4 pt-2 text-xs space-y-2.5 dark:bg-white/[0.03]">
                <p className="text-slate-600 dark:text-zinc-400">
                  AI 模型：<strong className="text-slate-800 dark:text-zinc-200">{health.gemini_model || 'gemini-3.5-flash-lite'}</strong>
                  {health.latencyMs ? ` · DB 延遲 ${health.latencyMs}ms` : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={reconnecting}
                    onClick={() => void handleReconnect()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
                    {reconnecting ? '重新連線中...' : '重新偵測雲端'}
                  </button>
                  {health.auth_enabled && (
                    <button
                      type="button"
                      onClick={onLockNow}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3.5 py-1.5 text-xs font-semibold text-rose-500 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      立即鎖定登出
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. 通用（深淺色主題） */}
          <div>
            <button
              type="button"
              onClick={() => toggle('general')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span>通用（外觀主題）</span>
              <span className="flex items-center gap-2 text-xs text-slate-400">
                {themePreference === 'system'
                  ? '跟隨系統'
                  : themePreference === 'dark'
                    ? '極簡深色'
                    : '清爽淺色'}
                {expanded === 'general' ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {expanded === 'general' && (
              <div className="grid grid-cols-3 gap-2 bg-slate-50/70 px-4 pb-4 pt-2 dark:bg-white/[0.03]">
                {(
                  [
                    ['system', '跟隨系統', Laptop],
                    ['dark', '極簡深色', Moon],
                    ['light', '清爽淺色', Sun],
                  ] as const
                ).map(([val, label, Icon]) => {
                  const active = themePreference === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onThemeChange(val)}
                      className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. 分組與標籤管理 */}
          <div>
            <button
              type="button"
              onClick={() => toggle('tags')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-indigo-500" />
                分組與標籤管理
              </span>
              <span className="flex items-center gap-2 text-xs text-slate-400">
                {tags.length} 個標籤
                {expanded === 'tags' ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {expanded === 'tags' && (
              <div className="bg-slate-50/70 px-4 pb-4 pt-2 space-y-3 dark:bg-white/[0.03]">
                <form onSubmit={handleTagAdd} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="輸入新標籤（例：VIP客戶、供應商）"
                    className="flex-1 min-w-[150px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                  />
                  <div className="flex items-center gap-1.5">
                    {TAG_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewTagColor(c)}
                        className={`h-4 w-4 rounded-full cursor-pointer ${
                          newTagColor === c ? 'ring-2 ring-offset-1 ring-indigo-500' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!newTagName.trim()}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增
                  </button>
                </form>

                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <div
                      key={tag.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-1 pl-2.5 pr-1.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span>{tag.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`確定要刪除標籤「${tag.name}」嗎？`)) {
                            void onDeleteTag(tag.id);
                          }
                        }}
                        className="rounded-full p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 4. 資料匯入與匯出（.vcf / .xlsx / 生日 .ics） */}
          <div>
            <button
              type="button"
              onClick={() => toggle('data')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Download className="h-4 w-4 text-emerald-500" />
                資料匯入與匯出備份
              </span>
              {expanded === 'data' ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {expanded === 'data' && (
              <div className="grid grid-cols-1 gap-2 bg-slate-50/70 px-4 pb-4 pt-2 sm:grid-cols-2 dark:bg-white/[0.03]">
                <button
                  type="button"
                  disabled={importingVcf}
                  onClick={() => vcfInputRef.current?.click()}
                  className="flex items-center gap-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2.5 text-left text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                >
                  {importingVcf ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 shrink-0" />
                  )}
                  <span>批次匯入舊名片 (.vcf)</span>
                </button>
                <input
                  ref={vcfInputRef}
                  type="file"
                  accept=".vcf,text/vcard,text/x-vcard"
                  className="hidden"
                  onChange={(e) => void handleVcfSelected(e.target.files?.[0])}
                />

                <button
                  type="button"
                  onClick={onExportXlsx}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-xs font-semibold text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-500" />
                  <span>匯出三工作表 Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={onExportVcf}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-xs font-semibold text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
                >
                  <Download className="h-4 w-4 shrink-0 text-indigo-500" />
                  <span>匯出通訊錄 vCard (.vcf)</span>
                </button>

                <button
                  type="button"
                  onClick={onExportBirthdaysIcs}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-xs font-semibold text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
                >
                  <Cake className="h-4 w-4 shrink-0 text-rose-500" />
                  <span>匯出壽星行事曆 (.ics)</span>
                </button>
              </div>
            )}
          </div>

          {/* 5. 生日與跟進通知 */}
          <div>
            <button
              type="button"
              onClick={() => toggle('notify')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span>生日與跟進通知</span>
              <span className="flex items-center gap-2 text-xs text-slate-400">
                {birthdayCount + followupCount} 筆提醒
                {expanded === 'notify' ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {expanded === 'notify' && (
              <div className="bg-slate-50/70 px-4 pb-4 pt-2 text-xs space-y-2 dark:bg-white/[0.03]">
                <p className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
                  <Bell className="h-3.5 w-3.5 text-rose-500" />
                  未來 14 天壽星：{birthdayCount} 位 · 待跟進排程：{followupCount} 筆
                </p>
                <button
                  type="button"
                  onClick={onExportBirthdaysIcs}
                  className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  匯出年度生日提醒至 iPhone 行事曆 (.ics)
                </button>
              </div>
            )}
          </div>

          {/* 4. 隱私設置（存取密碼鎖 & 遮罩模式） */}
          <div>
            <button
              type="button"
              onClick={() => toggle('privacy')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span>隱私與存取密碼保護</span>
              <span className="flex items-center gap-2 text-xs text-slate-400">
                {health.auth_enabled ? '已上鎖 🔒' : '未設定密碼'}
                {expanded === 'privacy' ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </span>
            </button>

            {expanded === 'privacy' && (
              <div className="bg-slate-50/70 px-4 pb-4 pt-2 text-xs space-y-3 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-zinc-200">
                    {privacyMasked ? <EyeOff className="h-4 w-4 text-indigo-500" /> : <Eye className="h-4 w-4 text-slate-400" />}
                    簡報隱私遮罩（隱藏電話／Email 中段）
                  </span>
                  <button
                    type="button"
                    onClick={() => onPrivacyMaskChange(!privacyMasked)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer ${
                      privacyMasked
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-zinc-300'
                    }`}
                  >
                    {privacyMasked ? '已開啟' : '已關閉'}
                  </button>
                </div>

                {/* Apple Face ID / Touch ID 生物辨識解鎖綁定區 */}
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                      <ScanFace className="h-4 w-4" />
                      Apple Face ID / Touch ID 生物辨識解鎖
                    </p>
                    <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                      已綁定 {biometricDevices.length} 台
                    </span>
                  </div>

                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-zinc-300">
                    使用 iPhone Face ID 或 Mac Touch ID 快速解鎖名片夾，無需每次輸入密碼（仍保留密碼作為備援）。
                  </p>

                  {biometricDevices.length > 0 && (
                    <div className="space-y-1.5">
                      {biometricDevices.map((dev) => (
                        <div
                          key={dev.id}
                          className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] dark:bg-[#111114]"
                        >
                          <span className="font-semibold text-slate-800 dark:text-zinc-200">
                            {dev.device_label}
                            <span className="ml-1.5 font-normal text-slate-400">
                              ({dev.created_at.slice(0, 10)})
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBiometric(dev.id)}
                            className="rounded p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="移除此裝置"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={bindingFaceId || !biometricSupported}
                    onClick={() => void handleBindFaceId()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-45 cursor-pointer"
                  >
                    {bindingFaceId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ScanFace className="h-3.5 w-3.5" />
                    )}
                    {!biometricSupported
                      ? '此瀏覽器不支援生物辨識'
                      : bindingFaceId
                        ? '等待 Face ID 驗證...'
                        : '啟用／綁定這台裝置的 Face ID'}
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-[11px] leading-relaxed text-slate-600 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-400">
                  <p className="flex items-center gap-1 font-bold text-slate-800 dark:text-zinc-200">
                    <Lock className="h-3.5 w-3.5 text-indigo-500" />
                    個人雲端存取密碼鎖
                  </p>
                  <p className="mt-1">
                    {health.auth_enabled
                      ? '已啟用 ACCESS_PASSCODE 保護！私人 API 皆需解鎖，您的「公開數位名片連結」仍免密碼供客戶查看。'
                      : '前往 Render 後台 → Environment 新增環境變數 ACCESS_PASSCODE（填您自訂的密碼）並儲存，系統即自動上鎖！'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 5. 系統權限管理 */}
          <div>
            <button
              type="button"
              onClick={() => toggle('permissions')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
            >
              <span>系統權限管理</span>
              {expanded === 'permissions' ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {expanded === 'permissions' && (
              <div className="bg-slate-50/70 px-4 pb-4 pt-2 text-xs space-y-2 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
                    <Camera className="h-3.5 w-3.5 text-indigo-500" />
                    即時抓邊相機權限
                  </span>
                  <span className="font-semibold text-slate-600 dark:text-zinc-200">
                    {permStatus.camera}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
                    <Mic className="h-3.5 w-3.5 text-sky-500" />
                    語音轉文字麥克風權限
                  </span>
                  <span className="font-semibold text-slate-600 dark:text-zinc-200">
                    {permStatus.mic}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 幫助與安裝說明 */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs text-slate-600 space-y-2 dark:border-white/10 dark:bg-[#18181b] dark:text-zinc-400">
        <p className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <Smartphone className="h-4 w-4 text-indigo-500" />
          安裝到手機主畫面（PWA）
        </p>
        <p>
          iPhone Safari 點下方「分享 → 加入主畫面」；Android Chrome 點「安裝應用程式」，即可獲得原生全螢幕體驗。
        </p>
        <p className="flex items-center gap-1.5 pt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
          <Shield className="h-3.5 w-3.5" />
          <CheckCircle2 className="h-3.5 w-3.5" />
          NamecardSys v2.0 · 個人專屬零綁定架構
        </p>
      </div>
    </div>
  );
}
