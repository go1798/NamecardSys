import {
  Bell,
  Camera,
  Crown,
  FolderOpen,
  Gem,
  Home,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { AppTab } from './FloatingDock';
import type { MyProfile, UserSummary } from '../types';

interface DesktopTopNavProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onQuickScan: () => void;
  onOpenNotifications: () => void;
  alertCount: number;
  currentUser: UserSummary | null;
  defaultProfile: MyProfile | null;
  isDemoMode: boolean;
}

const NAV_ITEMS: Array<{ tab: AppTab; label: string; Icon: typeof Home }> = [
  { tab: 'home', label: '首頁', Icon: Home },
  { tab: 'cards', label: '名片夾', Icon: FolderOpen },
  { tab: 'wealth', label: '人財網', Icon: Gem },
  { tab: 'settings', label: '設定', Icon: Settings },
];

export function DesktopTopNav({
  activeTab,
  onTabChange,
  onQuickScan,
  onOpenNotifications,
  alertCount,
  currentUser,
  defaultProfile,
  isDemoMode,
}: DesktopTopNavProps) {
  const displayName =
    currentUser?.display_name || defaultProfile?.full_name || (isDemoMode ? '試用模式' : '個人帳號');

  return (
    <header className="hidden md:flex sticky top-0 z-40 h-[60px] w-full shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 lg:px-6 backdrop-blur-xl dark:border-white/10 dark:bg-[#121216]/95">
      <div className="mx-auto flex w-full max-w-[1520px] items-center justify-between gap-3 lg:gap-4">
        {/* 左側：品牌 Logo + 主分頁導覽 */}
        <div className="flex items-center gap-3 lg:gap-6">
          <button
            type="button"
            onClick={() => onTabChange('cards')}
            className="flex items-center gap-2 text-left cursor-pointer group"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-md shadow-indigo-500/30 transition group-hover:scale-105">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="hidden lg:inline text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              NamecardSys
            </span>
          </button>

          <nav aria-label="桌面版主導覽列" className="flex items-center gap-1 rounded-full bg-slate-100/90 p-1 dark:bg-white/[0.06]">
            {NAV_ITEMS.map(({ tab, label, Icon }) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onTabChange(tab)}
                  className={`relative inline-flex items-center gap-1.5 lg:gap-2 rounded-full px-3 lg:px-4 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-white/15 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.2 : 1.9} />
                  <span>{label}</span>
                  {tab === 'home' && alertCount > 0 && (
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 右側：掃描／上傳名片主鈕 + 提醒鈴鐺 + 用戶身分 */}
        <div className="flex items-center gap-2 lg:gap-3 shrink-0">
          <button
            type="button"
            onClick={onQuickScan}
            className="inline-flex items-center gap-1.5 lg:gap-2 rounded-full bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] px-3.5 lg:px-4 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/30 transition hover:brightness-110 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span>掃描 / 上傳</span>
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="提醒通知"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10 cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            {alertCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {alertCount > 99 ? '99+' : alertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('settings')}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white py-1 pl-1.5 pr-3 text-xs font-semibold text-slate-700 hover:border-indigo-400/50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
          >
            <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-gradient-to-tr from-[#3B82F6] to-[#A855F7] text-[11px] font-bold text-white">
              {defaultProfile?.avatar_url ? (
                <img
                  src={defaultProfile.avatar_url}
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                displayName.slice(0, 1)
              )}
            </span>
            <span className="max-w-[120px] truncate">{displayName}</span>
            {currentUser?.role === 'admin' && (
              <Crown className="h-3.5 w-3.5 text-amber-500" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
