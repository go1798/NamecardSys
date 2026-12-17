import { Camera, FolderOpen, Home, Settings, Sparkles, Wrench } from 'lucide-react';

export type AppTab = 'home' | 'cards' | 'toolbox' | 'settings';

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
        className={`relative flex flex-col items-center justify-center rounded-full px-3.5 py-1.5 min-w-[60px] transition-all cursor-pointer ${
          active
            ? 'bg-slate-900/10 text-slate-950 dark:bg-white/15 dark:text-white'
            : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
        }`}
      >
        <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.2 : 1.8} />
        <span className="mt-0.5 text-[10px] font-semibold tracking-wide">{label}</span>
        {badge !== undefined && badge > 0 && (
          <span className="absolute right-2.5 top-1 flex h-2 w-2 rounded-full bg-rose-500" />
        )}
      </button>
    );
  };

  return (
    <nav
      aria-label="主導覽列"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-safe"
    >
      <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-900/10 bg-white/85 px-2 py-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.16)] backdrop-blur-2xl dark:border-white/15 dark:bg-[#1c1c20]/82 dark:shadow-[0_12px_40px_rgba(0,0,0,0.65)]">
        {navBtn('home', '首頁', Home, alertCount)}
        {navBtn('cards', '名片夾', FolderOpen)}

        {/* 中央高識別紫藍漸層即時拍照鈕 */}
        <button
          type="button"
          onClick={onQuickScan}
          aria-label="即時拍照掃描名片"
          className="group relative mx-1.5 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-[0_6px_20px_rgba(99,102,241,0.55)] transition active:scale-95 hover:brightness-110 cursor-pointer"
        >
          <Camera className="h-5 w-5" strokeWidth={2.2} />
          <Sparkles className="absolute right-2 top-2 h-2.5 w-2.5 text-white/95" />
        </button>

        {navBtn('toolbox', '工具箱', Wrench)}
        {navBtn('settings', '設定', Settings)}
      </div>
    </nav>
  );
}
