import { useEffect, useState } from 'react';
import {
  Bell,
  Cake,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Crown,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Info,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Mic,
  Moon,
  Plus,
  RefreshCw,
  Save,
  ScanFace,
  Share,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { CardFilters, CardRecord, MyProfile, TagRecord, UserSummary } from '../types';
import {
  apiClient,
  migrateTokenStoragePolicy,
  type AiProbeResult,
  type HealthStatus,
} from '../services/api';
import type { ThemePreference } from '../hooks/useTheme';
import {
  clearLocalAppCache,
  estimateLocalStorageBytes,
  formatStorageBytes,
  type DisplayOrderOption,
  type FontSizeOption,
  type LockPolicyOption,
  type OcrLanguageOption,
  type SortOrderOption,
  type UserPreferences,
} from '../hooks/usePreferences';
import {
  isPlatformBiometricAvailable,
  registerBiometricPasskey,
} from '../utils/webauthn';
import { SyncHubSubPage } from './settings/SyncHubSubPage';
import { AdminUsersSubPage } from './settings/AdminUsersSubPage';
import { AssistantKeysPanel } from './settings/AssistantKeysPanel';
import { PushNotifyPanel } from './settings/PushNotifyPanel';
import { LegalDocsModal, type LegalDocType } from './LegalDocsModal';
import { usePwaInstall } from '../hooks/usePwaInstall';

interface SettingsViewProps {
  currentUser: UserSummary | null;
  onUserUpdated: (user: UserSummary) => void;
  defaultProfile: MyProfile | null;
  cards: CardRecord[];
  tags: TagRecord[];
  themePreference: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
  preferences: UserPreferences;
  onPreferenceChange: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
  privacyMasked: boolean;
  onPrivacyMaskChange: (masked: boolean) => void;
  isDemoMode: boolean;
  health: HealthStatus;
  lastSyncedAt: string | null;
  birthdayCount: number;
  followupCount: number;
  onRetryCloudConnection: () => Promise<boolean>;
  onRefreshAll: () => Promise<void>;
  onEditDefaultProfile: () => void;
  onQuickScan: () => void;
  onExportXlsx: (customFilters?: CardFilters) => void;
  onExportVcf: (customFilters?: CardFilters) => void;
  onExportBirthdaysIcs: () => void;
  onImportVcfFile: (vcfContent: string) => Promise<void>;
  onCreateTag: (name: string, color: string) => Promise<void>;
  onDeleteTag: (id: string) => Promise<void>;
  onLockNow: () => void;
  onToast: (msg: string) => void;
}

type SubPageKey =
  | null
  | 'account'
  | 'sync'
  | 'tags'
  | 'general'
  | 'notify'
  | 'privacy'
  | 'permissions'
  | 'about'
  | 'admin';

const TAG_PALETTE = ['#E11D48', '#2563EB', '#059669', '#D97706', '#7C3AED', '#0891B2', '#64748B'];

function ToggleSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/20'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function SettingsView({
  currentUser,
  onUserUpdated,
  defaultProfile,
  cards,
  tags,
  themePreference,
  onThemeChange,
  preferences,
  onPreferenceChange,
  privacyMasked,
  onPrivacyMaskChange,
  isDemoMode,
  health,
  lastSyncedAt,
  birthdayCount,
  followupCount,
  onRetryCloudConnection,
  onRefreshAll,
  onEditDefaultProfile,
  onExportXlsx,
  onExportVcf,
  onExportBirthdaysIcs,
  onImportVcfFile,
  onCreateTag,
  onDeleteTag,
  onLockNow,
  onToast,
}: SettingsViewProps) {
  const [subPage, setSubPage] = useState<SubPageKey>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const pwaInstall = usePwaInstall();
  const [reconnecting, setReconnecting] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiProbeResult, setAiProbeResult] = useState<AiProbeResult | null>(null);

  // Account sub-page states
  const [displayNameDraft, setDisplayNameDraft] = useState(currentUser?.display_name || '');
  const [savingName, setSavingName] = useState(false);
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Tags sub-page states
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_PALETTE[1]);

  // General storage state
  const [cacheBytes, setCacheBytes] = useState(() => estimateLocalStorageBytes());

  // Permissions state
  const [permStatus, setPermStatus] = useState<{ camera: string; mic: string }>({
    camera: '未檢測',
    mic: '未檢測',
  });

  // WebAuthn Face ID state
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [bindingFaceId, setBindingFaceId] = useState(false);
  const [biometricDevices, setBiometricDevices] = useState<
    Array<{ id: string; device_label: string; rp_id: string; created_at: string }>
  >([]);

  useEffect(() => {
    setDisplayNameDraft(currentUser?.display_name || '');
  }, [currentUser?.display_name]);

  useEffect(() => {
    void isPlatformBiometricAvailable().then(setBiometricSupported);
  }, []);

  useEffect(() => {
    if (subPage === 'general') {
      setCacheBytes(estimateLocalStorageBytes());
    }
    if (subPage === 'privacy' && !isDemoMode) {
      apiClient
        .listWebAuthnCredentials()
        .then((res) => setBiometricDevices(res.items))
        .catch(() => {});
    }
    if (subPage === 'permissions' && navigator.permissions) {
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
    }
  }, [subPage, isDemoMode]);

  const unsyncedCount = cards.filter((c) => !c.synced_to_phone_at).length;

  const handleSyncNow = async () => {
    setReconnecting(true);
    try {
      const ok = await onRetryCloudConnection();
      if (ok) {
        await onRefreshAll();
        onToast('雲端名片資料庫已立即同步完成');
      }
    } finally {
      setReconnecting(false);
    }
  };

  const handleTestAiEngine = async () => {
    if (isDemoMode) {
      onToast('請先登入並連線雲端後端即可測試 AI 引擎');
      return;
    }
    setTestingAi(true);
    try {
      const res = await apiClient.testAiConnection();
      setAiProbeResult(res);
      onToast(res.ok ? `AI 引擎正常（${res.latencyMs}ms）` : res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '無法連線測試 AI 引擎');
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameDraft.trim() || isDemoMode) return;
    setSavingName(true);
    try {
      const { user } = await apiClient.updateMe({ display_name: displayNameDraft.trim() });
      onUserUpdated(user);
      onToast('已更新顯示名稱');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新名稱失敗');
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 6) {
      onToast('新密碼至少需要 6 個字元');
      return;
    }
    setSavingPwd(true);
    try {
      await apiClient.changePassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setShowChangePwd(false);
      onToast('密碼已更新成功！');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '修改密碼失敗');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleBindFaceId = async () => {
    if (isDemoMode) {
      onToast('請先連線雲端後端即可綁定 Apple Face ID / Touch ID');
      return;
    }
    setBindingFaceId(true);
    try {
      const created = await registerBiometricPasskey(
        currentUser
          ? {
              id: currentUser.id,
              email: currentUser.email,
              display_name: currentUser.display_name,
            }
          : undefined
      );
      setBiometricDevices((prev) => [
        {
          id: created.id,
          device_label: created.device_label,
          rp_id: window.location.hostname,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      onToast(`已成功綁定 ${created.device_label}！下次登入即可一鍵 Face ID 解鎖`);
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

  const handleClearCache = () => {
    const removed = clearLocalAppCache();
    setCacheBytes(estimateLocalStorageBytes());
    onToast(`已清理本機快取（${removed} 項暫存資料已釋放，雲端名片不受影響）`);
  };

  const handleLockPolicyChange = (policy: LockPolicyOption) => {
    onPreferenceChange('lockPolicy', policy);
    migrateTokenStoragePolicy(policy);
    onToast(
      policy === 'session'
        ? '已切換為「關閉瀏覽器即自動鎖定」模式'
        : '已切換為「自動記住登入 30 天」模式'
    );
  };

  const subPageTitles: Record<Exclude<SubPageKey, null>, string> = {
    account: '帳戶與同步',
    sync: '一鍵同步與備份',
    tags: '分組與標籤管理',
    general: '通用',
    notify: '生日與跟進通知',
    privacy: '應用加鎖與隱私',
    permissions: '系統權限管理',
    about: '關於本程式',
    admin: '用戶與邀請管理',
  };

  // =========================================================
  // 子頁面視圖（iOS < 返回導覽列）
  // =========================================================
  if (subPage) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-3 pb-28 space-y-4">
        {/* Top Sub-Page Nav */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubPage(null)}
            className="inline-flex items-center gap-1 rounded-full py-1.5 pr-3 text-sm font-bold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-white/5 cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
            返回
          </button>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            {subPageTitles[subPage]}
          </h2>
          <div className="w-14" />
        </div>

        {/* 1. 帳戶與同步 */}
        {subPage === 'account' && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <div className="flex items-center justify-between px-4 py-3.5 text-sm">
                <span className="text-slate-600 dark:text-zinc-300">登入信箱</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {currentUser?.email || '離線試用帳號'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5 text-sm">
                <span className="text-slate-600 dark:text-zinc-300">帳號權限</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-bold text-indigo-600 dark:text-indigo-300">
                  {currentUser?.role === 'admin' ? '👑 系統管理員' : `一般成員 · 月配額 ${currentUser?.monthly_scan_quota ?? 100} 次`}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5 text-sm">
                <span className="text-slate-600 dark:text-zinc-300">本月 AI 掃描次數</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {currentUser
                    ? `${currentUser.ai_scan_count} / ${currentUser.role === 'admin' ? '∞' : currentUser.monthly_scan_quota}`
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5 text-sm">
                <span className="text-slate-600 dark:text-zinc-300">綁定手機</span>
                <span className="font-medium text-slate-500 dark:text-zinc-400">
                  {defaultProfile?.phones[0]?.number || '尚未設定'}
                </span>
              </div>
            </div>

            {/* 編輯顯示名稱 */}
            {currentUser && !isDemoMode && (
              <form
                onSubmit={handleSaveDisplayName}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#18181b]"
              >
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300">
                  帳號顯示名稱
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={displayNameDraft}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={savingName || !displayNameDraft.trim()}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    {savingName ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    儲存
                  </button>
                </div>
              </form>
            )}

            {/* 修改密碼 & 立即同步 */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              {!isDemoMode && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowChangePwd((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-indigo-500" />
                      修改登入密碼
                    </span>
                    <ChevronRight className={`h-4 w-4 text-slate-400 transition ${showChangePwd ? 'rotate-90' : ''}`} />
                  </button>
                  {showChangePwd && (
                    <form
                      onSubmit={handleChangePassword}
                      className="bg-slate-50/70 px-4 pb-4 pt-2 space-y-2.5 dark:bg-white/[0.03]"
                    >
                      <input
                        type="password"
                        value={currentPwd}
                        onChange={(e) => setCurrentPwd(e.target.value)}
                        placeholder="請輸入目前密碼"
                        required
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                      <input
                        type="password"
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder="請輸入新密碼，至少 6 碼"
                        required
                        minLength={6}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingPwd}
                        className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white disabled:opacity-45 cursor-pointer"
                      >
                        {savingPwd ? '更新中...' : '確認修改密碼'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={reconnecting}
                onClick={() => void handleSyncNow()}
                className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <RefreshCw className={`h-4 w-4 text-emerald-500 ${reconnecting ? 'animate-spin' : ''}`} />
                  立即同步雲端資料
                </span>
                <span className="text-xs text-slate-400">
                  {lastSyncedAt ? `上次 ${lastSyncedAt}` : health.latencyMs ? `${health.latencyMs}ms` : '點擊同步'}
                </span>
              </button>
            </div>

            {/* 退出登入 */}
            {!isDemoMode && (
              <button
                type="button"
                onClick={onLockNow}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/30 bg-white py-3.5 text-sm font-bold text-rose-500 hover:bg-rose-50 dark:bg-[#18181b] dark:hover:bg-rose-500/10 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                退出登入 / 切換帳號
              </button>
            )}
          </div>
        )}

        {/* 2. 一鍵同步與備份（2×3 視覺網格） */}
        {subPage === 'sync' && (
          <SyncHubSubPage
            cards={cards}
            tags={tags}
            currentUser={currentUser}
            isDemoMode={isDemoMode}
            onUserUpdated={onUserUpdated}
            onRefreshAll={onRefreshAll}
            onImportVcfFile={onImportVcfFile}
            onExportXlsx={onExportXlsx}
            onExportVcf={onExportVcf}
            onToast={onToast}
          />
        )}

        {/* 3. 分組與標籤管理 */}
        {subPage === 'tags' && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-4 dark:border-white/10 dark:bg-[#18181b]">
            <form onSubmit={handleTagAdd} className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="輸入新標籤名稱"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!newTagName.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  新增
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-zinc-400">標籤顏色：</span>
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
            </form>

            <div className="border-t border-slate-100 pt-3 dark:border-white/10">
              {tags.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">尚未建立任何分組標籤</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <div
                      key={tag.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-3 pr-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200"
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
                        className="rounded-full p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. 通用（極簡分組清單，所有設定即時持久化） */}
        {subPage === 'general' && (
          <div className="space-y-4">
            {/* 外觀主題 */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 dark:border-white/10 dark:bg-[#18181b]">
              <p className="px-0.5 text-xs font-semibold text-slate-500 dark:text-zinc-400">外觀主題</p>
              <div className="grid grid-cols-3 gap-2">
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
                          ? 'border-sky-500 bg-sky-500/12 text-sky-600 dark:text-sky-300'
                          : 'border-slate-200/80 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 自動化開關（單行極簡風格） */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">
                  新增名片自動保存到通訊錄
                </span>
                <ToggleSwitch
                  checked={preferences.autoSaveToContacts}
                  onChange={(v) => onPreferenceChange('autoSaveToContacts', v)}
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">
                  保存名片時彈出分組設置
                </span>
                <ToggleSwitch
                  checked={preferences.promptGroupOnSave}
                  onChange={(v) => onPreferenceChange('promptGroupOnSave', v)}
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">
                  保存圖片到相簿
                </span>
                <ToggleSwitch
                  checked={preferences.autoDownloadCardImage}
                  onChange={(v) => onPreferenceChange('autoDownloadCardImage', v)}
                />
              </div>
            </div>

            {/* 顯示、字體與 AI 辨識語言（右對齊精簡選單） */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">字體大小</span>
                <div className="flex items-center gap-1 text-slate-400">
                  <select
                    value={preferences.fontSize}
                    onChange={(e) => onPreferenceChange('fontSize', e.target.value as FontSizeOption)}
                    className="appearance-none bg-transparent text-right text-sm font-medium text-slate-500 focus:outline-none dark:text-zinc-400 cursor-pointer"
                  >
                    <option value="normal" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">標準</option>
                    <option value="large" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">較大</option>
                    <option value="xlarge" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">特大</option>
                  </select>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">AI 辨識語言</span>
                <div className="flex items-center gap-1 text-slate-400">
                  <select
                    value={preferences.ocrLanguage}
                    onChange={(e) =>
                      onPreferenceChange('ocrLanguage', e.target.value as OcrLanguageOption)
                    }
                    className="appearance-none bg-transparent text-right text-sm font-medium text-slate-500 focus:outline-none dark:text-zinc-400 cursor-pointer"
                  >
                    <option value="auto" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">自動偵測</option>
                    <option value="zh-TW" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">繁體中文優先</option>
                    <option value="en" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">英文優先</option>
                    <option value="ja" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">日文優先</option>
                  </select>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">排列順序</span>
                <div className="flex items-center gap-1 text-slate-400">
                  <select
                    value={preferences.sortOrder}
                    onChange={(e) =>
                      onPreferenceChange('sortOrder', e.target.value as SortOrderOption)
                    }
                    className="appearance-none bg-transparent text-right text-sm font-medium text-slate-500 focus:outline-none dark:text-zinc-400 cursor-pointer"
                  >
                    <option value="date" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">按建立日期</option>
                    <option value="name" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">按姓名筆畫 / A-Z</option>
                    <option value="company" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">按公司名稱</option>
                  </select>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-slate-900 dark:text-white">顯示順序</span>
                <div className="flex items-center gap-1 text-slate-400">
                  <select
                    value={preferences.displayOrder}
                    onChange={(e) =>
                      onPreferenceChange('displayOrder', e.target.value as DisplayOrderOption)
                    }
                    className="appearance-none bg-transparent text-right text-sm font-medium text-slate-500 focus:outline-none dark:text-zinc-400 cursor-pointer"
                  >
                    <option value="zh_first" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">中文名 ‧ 英文名</option>
                    <option value="en_first" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">英文名 ‧ 中文名</option>
                    <option value="company_first" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">公司名稱優先</option>
                  </select>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </div>
              </div>
            </div>

            {/* 清理佔用空間 */}
            <button
              type="button"
              onClick={handleClearCache}
              className="flex w-full items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#18181b] dark:hover:bg-white/[0.04] cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-white">
                <HardDrive className="h-4 w-4 text-slate-400" />
                清理佔用空間
              </span>
              <span className="flex items-center gap-1 text-sm text-slate-400">
                {formatStorageBytes(cacheBytes)}
                <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        )}

        {/* 5. 生日與跟進通知 */}
        {subPage === 'notify' && (
          <div className="space-y-4">
            <PushNotifyPanel isDemoMode={isDemoMode} onToast={onToast} />

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#18181b]">
              <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Bell className="h-4 w-4 text-rose-500" />
                近期提醒統計
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-500/10">
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">前後 7 日壽星</p>
                  <p className="mt-1 text-2xl font-extrabold text-rose-600 dark:text-rose-300">
                    {birthdayCount} <span className="text-xs font-normal">位</span>
                  </p>
                </div>
                <div className="rounded-xl bg-indigo-50 p-3 dark:bg-indigo-500/10">
                  <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">待跟進事項</p>
                  <p className="mt-1 text-2xl font-extrabold text-indigo-600 dark:text-indigo-300">
                    {followupCount} <span className="text-xs font-normal">筆</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onExportBirthdaysIcs}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                <Cake className="h-4 w-4" />
                匯出年度生日提醒至 iPhone / Google 行事曆 (.ics)
              </button>
            </div>
          </div>
        )}

        {/* 6. 應用加鎖與隱私 */}
        {subPage === 'privacy' && (
          <div className="space-y-4">
            {/* 隱私遮罩 & 鎖定策略 */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  {privacyMasked ? (
                    <EyeOff className="h-4 w-4 text-indigo-500" />
                  ) : (
                    <Eye className="h-4 w-4 text-slate-400" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      簡報隱私遮罩模式
                    </p>
                    <p className="text-[11px] text-slate-400">遮蔽電話與 Email 中段</p>
                  </div>
                </div>
                <ToggleSwitch checked={privacyMasked} onChange={onPrivacyMaskChange} />
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-indigo-500" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">應用加鎖策略</p>
                    <p className="text-[11px] text-slate-400">重開 App 時的鎖定方式</p>
                  </div>
                </div>
                <select
                  value={preferences.lockPolicy}
                  onChange={(e) => handleLockPolicyChange(e.target.value as LockPolicyOption)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                >
                  <option value="30d">自動記住 30 天</option>
                  <option value="session">關閉即自動鎖定</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-500 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      AI 雲端辨識授權
                    </p>
                    <p className="text-[11px] text-slate-400">
                      關閉後掃描僅於本機辨識，圖片不上傳雲端 AI
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={preferences.aiCloudConsent}
                  onChange={(v) => {
                    onPreferenceChange('aiCloudConsent', v);
                    onToast(v ? '已開啟 AI 雲端辨識授權' : '已關閉 AI 雲端辨識，將改用本機辨識');
                  }}
                />
              </div>
            </div>

            {/* Apple Face ID / Touch ID */}
            <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-bold text-indigo-700 dark:text-indigo-300">
                  <ScanFace className="h-4 w-4" />
                  Apple Face ID / Touch ID 生物辨識
                </p>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                  已綁定 {biometricDevices.length} 台
                </span>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                綁定後下次開啟可一鍵臉部／指紋解鎖登入。
              </p>

              {biometricDevices.length > 0 && (
                <div className="space-y-1.5">
                  {biometricDevices.map((dev) => (
                    <div
                      key={dev.id}
                      className="flex items-center justify-between rounded-xl bg-white/90 px-3 py-2 text-xs dark:bg-[#111114]"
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
                className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-45 cursor-pointer"
              >
                {bindingFaceId ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ScanFace className="h-4 w-4" />
                )}
                {!biometricSupported
                  ? '此瀏覽器不支援生物辨識'
                  : bindingFaceId
                    ? '等待 Face ID 驗證...'
                    : '綁定這台裝置的 Face ID / Touch ID'}
              </button>
            </div>

            {/* AI 助理唯讀金鑰（MCP / Muse） */}
            <AssistantKeysPanel isDemoMode={isDemoMode} onToast={onToast} />
          </div>
        )}

        {/* 7. 系統權限管理 */}
        {subPage === 'permissions' && (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
            <div className="flex items-center justify-between px-4 py-3.5 text-sm">
              <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-200">
                <Camera className="h-4 w-4 text-indigo-500" />
                即時抓邊相機權限
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-zinc-200">
                {permStatus.camera}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3.5 text-sm">
              <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-200">
                <Mic className="h-4 w-4 text-sky-500" />
                語音轉文字麥克風權限
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-zinc-200">
                {permStatus.mic}
              </span>
            </div>
          </div>
        )}

        {/* 8. 關於本程式（精簡版＋鑫動力整合行銷版權宣告＋台灣法規條款） */}
        {subPage === 'about' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center space-y-3 dark:border-white/10 dark:bg-[#18181b]">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-lg shadow-indigo-500/30">
                <Sparkles className="h-8 w-8" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  NCS鑫雲人脈系統
                </h3>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Shield className="h-3.5 w-3.5" />
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  v3.2
                </p>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 text-xs dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-zinc-400">連線狀態</span>
                <span className={`font-bold ${isDemoMode ? 'text-amber-500' : 'text-emerald-500'}`}>
                  {isDemoMode ? '離線試用模式' : '雲端資料庫已連線'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-zinc-400">AI 視覺辨識引擎</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-800 dark:text-zinc-200">
                    {health.gemini_model || 'gemini-3.5-flash-lite'}
                  </span>
                  {!isDemoMode && (
                    <button
                      type="button"
                      disabled={testingAi}
                      onClick={() => void handleTestAiEngine()}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-500/25 disabled:opacity-50 dark:text-indigo-300 cursor-pointer"
                    >
                      <RefreshCw className={`h-3 w-3 ${testingAi ? 'animate-spin' : ''}`} />
                      {testingAi ? '檢測中...' : '即時檢測'}
                    </button>
                  )}
                </div>
              </div>
              {aiProbeResult && (
                <div
                  className={`px-4 py-3 text-xs leading-relaxed ${
                    aiProbeResult.ok
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : aiProbeResult.status === 'overloaded'
                        ? 'bg-amber-500/10 text-amber-800 dark:text-amber-200'
                        : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <p className="font-bold">
                    {aiProbeResult.ok
                      ? `● 正常可用（${aiProbeResult.latencyMs}ms）`
                      : aiProbeResult.status === 'quota_exceeded'
                        ? '● 免費額度暫時達上限（429）'
                        : aiProbeResult.status === 'overloaded'
                          ? '● Google 伺服器瞬間忙碌（503，非額度滿）'
                          : '● 連線異常'}
                  </p>
                  <p className="mt-1">{aiProbeResult.message}</p>
                  {aiProbeResult.resetHint && (
                    <p className="mt-1 opacity-90">{aiProbeResult.resetHint}</p>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-zinc-400">目前名片總數</span>
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  {cards.length} 張
                </span>
              </div>
            </div>

            {/* 隱私權條款、服務條款與聯繫我們 */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
              >
                <span>隱私權條款</span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
              >
                <span>服務條款</span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>
              <a
                href="mailto:service@xindongli.com.tw?subject=NCS%E9%91%AB%E9%9B%B2%E4%BA%BA%E8%84%88%E7%B3%BB%E7%B5%B1%20%E6%84%8F%E8%A6%8B%E5%8F%8D%E9%A5%8B"
                className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 hover:bg-slate-50 dark:text-white dark:hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-sky-500" />
                  聯繫我們
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </a>
            </div>

            {/* 鑫動力整合行銷版權宣告專屬畫面 */}
            <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-50 to-indigo-50/50 p-5 text-center space-y-1.5 dark:border-white/10 dark:from-[#18181b] dark:to-indigo-950/20">
              <p className="text-sm font-extrabold tracking-wide text-slate-900 dark:text-white">
                鑫動力整合行銷
              </p>
              <p className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
                版權所有 · 翻印必究
              </p>
              <p className="pt-1 font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                © {new Date().getFullYear()} 鑫動力整合行銷 All Rights Reserved.
              </p>
            </div>
          </div>
        )}

        {/* 9. 管理員：用戶與邀請管理 */}
        {subPage === 'admin' && currentUser?.role === 'admin' && (
          <AdminUsersSubPage currentUser={currentUser} onToast={onToast} />
        )}

        <LegalDocsModal
          docType={legalDoc}
          onSwitchDoc={setLegalDoc}
          onClose={() => setLegalDoc(null)}
        />
      </div>
    );
  }

  // =========================================================
  // 設定主頁（iOS Inset Grouped 第一層）
  // =========================================================
  return (
    <div className="mx-auto max-w-xl px-4 pt-4 pb-28 space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        設定
      </h1>

      {/* 頂部個人檔案卡 */}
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
            <span>{(currentUser?.display_name || defaultProfile?.full_name || '名').slice(0, 1)}</span>
          )}
          <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white">
            <Camera className="h-3 w-3" />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-base font-bold text-slate-900 dark:text-white">
              {currentUser?.display_name || defaultProfile?.full_name || '點擊設定個人數位名片'}
            </p>
            {currentUser?.role === 'admin' && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                <Crown className="h-2.5 w-2.5" />
                管理員
              </span>
            )}
          </div>
          <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
            {currentUser?.email || defaultProfile?.emails[0] || '管理多組身份名片'}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 text-slate-400 dark:text-zinc-500" />
      </button>

      {/* 管理員專區（僅 admin 顯示） */}
      {currentUser?.role === 'admin' && !isDemoMode && (
        <div>
          <p className="mb-2 px-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
            系統管理員
          </p>
          <div className="overflow-hidden rounded-2xl border border-amber-300/60 bg-white dark:border-amber-500/30 dark:bg-[#18181b]">
            <button
              type="button"
              onClick={() => setSubPage('admin')}
              className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-amber-500" />
                👑 用戶與邀請碼管理
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </button>
          </div>
        </div>
      )}

      {/* APP 設定（iOS Inset Grouped 清單） */}
      <div>
        <p className="mb-2 px-1 text-xs font-semibold text-slate-400 dark:text-zinc-500">
          APP 設定
        </p>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
          <button
            type="button"
            onClick={() => setSubPage('account')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Cloud className="h-4 w-4 text-indigo-500" />
              帳戶與同步
            </span>
            <span className="flex items-center gap-1.5 text-xs">
              <span className={isDemoMode ? 'text-amber-500' : 'text-emerald-500'}>
                {isDemoMode ? '離線試用' : '已連線'}
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubPage('sync')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-emerald-500" />
              一鍵同步與備份
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              {unsyncedCount > 0 && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {unsyncedCount} 筆待同步
                </span>
              )}
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubPage('tags')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Tag className="h-4 w-4 text-violet-500" />
              分組與標籤管理
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              {tags.length} 個標籤
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubPage('general')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <SlidersHorizontal className="h-4 w-4 text-sky-500" />
              通用
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              {themePreference === 'system'
                ? '跟隨系統'
                : themePreference === 'dark'
                  ? '深色'
                  : '淺色'}
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubPage('notify')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-rose-500" />
              生日與跟進通知
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              {birthdayCount + followupCount} 筆提醒
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubPage('privacy')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-amber-500" />
              應用加鎖與隱私
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              Face ID / 隱私遮罩
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubPage('permissions')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-teal-500" />
              系統權限管理
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSubPage('about')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Info className="h-4 w-4 text-indigo-500" />
              關於本程式
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              v3.2
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </span>
          </button>
        </div>
      </div>

      {/* 安裝到手機主畫面（實體可執行按鈕：Android / 電腦直呼原生安裝，iPhone 開啟互動引導） */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#18181b]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">安裝到手機主畫面</p>
              <p className="text-[11px] text-slate-400">
                {pwaInstall.isInstalled
                  ? '目前正以獨立 App 模式運行'
                  : pwaInstall.hasNativePrompt
                    ? '一鍵建立桌面圖示，全螢幕開啟更流暢'
                    : pwaInstall.isIos
                      ? '支援 iPhone 主畫面全螢幕 App 與推播通知'
                      : '建立桌面 App 圖示，免開瀏覽器秒進系統'}
              </p>
            </div>
          </div>
          {pwaInstall.isInstalled && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              已安裝
            </span>
          )}
        </div>

        {!pwaInstall.isInstalled && (
          <button
            type="button"
            disabled={pwaInstall.installing}
            onClick={async () => {
              if (pwaInstall.hasNativePrompt) {
                const outcome = await pwaInstall.triggerNativeInstall();
                if (outcome === 'accepted') {
                  onToast('正在安裝至主畫面...');
                } else if (outcome === 'unavailable') {
                  setInstallGuideOpen(true);
                }
                return;
              }
              setInstallGuideOpen(true);
            }}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 px-4 py-3 text-sm font-bold text-white shadow-sm shadow-sky-500/25 hover:bg-sky-600 active:scale-[0.99] disabled:opacity-55 transition cursor-pointer"
          >
            {pwaInstall.installing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {pwaInstall.hasNativePrompt
              ? '立即安裝到主畫面'
              : pwaInstall.isIos
                ? '立即安裝到 iPhone 主畫面'
                : '安裝到手機主畫面'}
          </button>
        )}
      </div>

      {/* 互動式安裝引導彈窗（iPhone Safari / LINE 內建瀏覽器 / 不支援原生彈窗之瀏覽器） */}
      {installGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setInstallGuideOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-6 dark:border-white/10 dark:bg-[#1c1c1e]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <Smartphone className="h-5 w-5 text-sky-500" />
                安裝到手機主畫面
              </h3>
              <button
                type="button"
                onClick={() => setInstallGuideOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pwaInstall.isInAppBrowser ? (
              <div className="space-y-3">
                <p className="rounded-xl bg-amber-500/15 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                  偵測到目前在 LINE / 社群 App 內建瀏覽器開啟，請先複製網址改用{' '}
                  <strong>{pwaInstall.isIos ? 'Safari' : 'Chrome'}</strong> 開啟即可安裝。
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(window.location.href);
                      onToast('已複製網址，請貼至 Safari / Chrome 開啟');
                    } catch {
                      onToast('請手動複製網址列');
                    }
                  }}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 py-3 text-sm font-bold text-white hover:bg-sky-600 cursor-pointer"
                >
                  <Copy className="h-4 w-4" />
                  一鍵複製系統網址
                </button>
              </div>
            ) : pwaInstall.isIos ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  請依照以下 3 個步驟，將 <strong>NCS鑫雲人脈系統</strong> 加到 iPhone 桌面：
                </p>
                <ol className="space-y-2.5 text-xs text-slate-700 dark:text-zinc-200">
                  <li className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500 text-[11px] font-extrabold text-white">
                      1
                    </span>
                    <span className="flex items-center gap-1.5">
                      點選 Safari 底部工具列的
                      <span className="inline-flex items-center gap-0.5 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold text-sky-600 dark:border-white/15 dark:bg-white/10 dark:text-sky-300">
                        <Share className="h-3.5 w-3.5" />
                        分享
                      </span>
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500 text-[11px] font-extrabold text-white">
                      2
                    </span>
                    <span>
                      往下滑動選單，點擊 <strong>「加入主畫面」</strong>
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500 text-[11px] font-extrabold text-white">
                      3
                    </span>
                    <span>
                      點擊右上角 <strong>「新增」</strong> 即完成安裝
                    </span>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-700 dark:text-zinc-200">
                <p className="text-slate-500 dark:text-zinc-400">
                  若瀏覽器未自動彈出安裝視窗，請由瀏覽器選單完成安裝：
                </p>
                <div className="space-y-2">
                  <div className="rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/5">
                    <p className="font-bold text-emerald-700 dark:text-emerald-300">
                      Android Chrome / Edge
                    </p>
                    <p className="mt-0.5">點右上角「⋮」選單 →「安裝應用程式」或「加到主畫面」</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3.5 py-3 dark:bg-white/5">
                    <p className="font-bold text-sky-700 dark:text-sky-300">
                      電腦版 Chrome / Edge
                    </p>
                    <p className="mt-0.5">點網址列右側「安裝」圖示即可建立桌面應用程式</p>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setInstallGuideOpen(false)}
              className="mt-4 w-full rounded-2xl bg-slate-100 py-3 text-sm font-bold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
