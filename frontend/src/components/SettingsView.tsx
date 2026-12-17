import { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Laptop,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { ThemePreference } from '../hooks/useTheme';

interface SettingsViewProps {
  themePreference: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
  isDemoMode: boolean;
  onRetryCloudConnection: () => Promise<boolean>;
  totalCards: number;
}

export function SettingsView({
  themePreference,
  onThemeChange,
  isDemoMode,
  onRetryCloudConnection,
  totalCards,
}: SettingsViewProps) {
  const [reconnecting, setReconnecting] = useState(false);

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await onRetryCloudConnection();
    } finally {
      setReconnecting(false);
    }
  };

  const themeOptions: Array<{
    value: ThemePreference;
    label: string;
    desc: string;
    Icon: typeof Moon;
  }> = [
    { value: 'system', label: '跟隨系統', desc: '自動配合 iOS / macOS 深淺外觀', Icon: Laptop },
    { value: 'dark', label: '極簡深色', desc: 'OLED 黑底風格（預設質感）', Icon: Moon },
    { value: 'light', label: '清爽淺色', desc: '日間高亮度檢視', Icon: Sun },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 pt-5 pb-28 space-y-5">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">個人偏好與雲端狀態</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          設定
        </h1>
      </div>

      {/* 雲端連線狀態卡 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                isDemoMode
                  ? 'bg-amber-500/15 text-amber-500'
                  : 'bg-emerald-500/15 text-emerald-500'
              }`}
            >
              {isDemoMode ? <CloudOff className="h-5 w-5" /> : <Cloud className="h-5 w-5" />}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {isDemoMode ? '目前為「範例試用模式（離線）」' : '雲端 API 與 PostgreSQL 已連線'}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {isDemoMode
                  ? '免費後端若剛休眠喚醒，點擊右側按鈕可重新嘗試連線。'
                  : `已同步 ${totalCards} 筆名片 · Gemini Vision AI 與台灣商工 API 就緒`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReconnect}
            disabled={reconnecting}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
            {reconnecting ? '連線中...' : '重新偵測連線'}
          </button>
        </div>
      </section>

      {/* 外觀主題切換 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
        <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">外觀主題</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {themeOptions.map(({ value, label, desc, Icon }) => {
            const active = themePreference === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => onThemeChange(value)}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-indigo-500 bg-indigo-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-300'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <Icon className={`h-4 w-4 ${active ? 'text-indigo-500' : ''}`} />
                  {active && <CheckCircle2 className="h-4 w-4 text-indigo-500" />}
                </div>
                <p className="mt-2 text-xs font-bold">{label}</p>
                <p className="mt-0.5 text-[11px] opacity-75">{desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 跨裝置 PWA 與隱私說明 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 text-xs text-slate-600 dark:border-white/10 dark:bg-[#18181b] dark:text-zinc-400">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">安裝為手機桌面 App（PWA）</p>
            <p className="mt-0.5">
              iPhone Safari 點擊下方「分享 → 加入主畫面」；Android Chrome 點右上角「安裝應用程式」，即可全螢幕啟動並一鍵使用即時抓邊相機。
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 pt-2 border-t border-slate-100 dark:border-white/5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">零廠商綁定架構</p>
            <p className="mt-0.5">
              所有名片與互動紀錄皆儲存在您個人專屬的 PostgreSQL 資料庫，隨時可透過工具箱匯出標準 vCard 3.0 (.vcf) 與 Excel (.xlsx) 完整備份。
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
