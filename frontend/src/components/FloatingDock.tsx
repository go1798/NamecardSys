import { Camera, FolderOpen, Gem, Home, Settings, Sparkles } from 'lucide-react';

export type AppTab = 'home' | 'cards' | 'wealth' | 'settings';

interface FloatingDockProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onQuickScan: () => void;
  alertCount?: number;
}

export function FloatingDock({
  activeTab,
  onTabChange,
  onQuickScan,
  alertCount = 0,
}: FloatingDockProps) {
  const navBtn = (
    tab: AppTab,
    label: string,
    Icon: typeof Home,
    badge?: number
  ) => {
    const active = activeTab === tab;
    return (
      <button
        type="button"
        onClick={() => onTabChange(tab)}
        className={`relative flex flex-col items-center justify-center rounded-full px-2.5 py-1.5 min-w-[54px] transition-all cursor-pointer ${
          active
            ? 'bg-slate-900/10 text-slate-950 dark:bg-white/15 dark:text-white'
            : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
        }`}
      >
        <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.2 : 1.8} />
        <span className="mt-0.5 text-[10px] font-semibold tracking-wide">{label}</span>
        {badge !== undefined && badge > 0 && (
          <span className="absolute right-2 top-1 flex h-2 w-2 rounded-full bg-rose-500" />
        )}
      </button>
    );
  };

  return (
    <nav
      aria-label="主導覽列"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-safe lg:hidden"
    >
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-slate-900/10 bg-white/88 px-2 py-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.16)] backdrop-blur-2xl dark:border-white/15 dark:bg-[#1c1c20]/86 dark:shadow-[0_12px_40px_rgba(0,0,0,0.65)]">
        {navBtn('home', '首頁', Home, alertCount)}
        {navBtn('cards', '名片夾', FolderOpen)}

        {/* 方案 A+：中央懸浮微凸起 64px 紫藍漸層即時拍照鈕 */}
        <button
          type="button"
          onClick={onQuickScan}
          aria-label="即時拍照掃描名片"
          className="group relative mx-1.5 -mt-6 flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white ring-4 ring-[#f5f5f7] shadow-[0_10px_28px_rgba(99,102,241,0.6)] transition active:scale-95 hover:brightness-110 dark:ring-[#0b0b0d] cursor-pointer"
        >
          <Camera className="h-7 w-7" strokeWidth={2.1} />
          <Sparkles className="absolute right-2.5 top-2.5 h-[13px] w-[13px] text-white/95" />
        </button>

        {navBtn('wealth', '人財網', Gem)}
        {navBtn('settings', '設定', Settings)}
      </div>
    </nav>
  );
}
