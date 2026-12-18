import { useEffect, useMemo } from 'react';

interface SecurityWatermarkOverlayProps {
  enabled: boolean;
  label: string;
}

/**
 * 針對一般成員的防複製保護 Hook（僅於管理員開啟防複製保護時對非管理員啟用）
 * 不影響輸入框 (<input>, <textarea>) 的正常編輯與貼上
 */
export function useAntiCopyGuard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const isEditable = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const blockEvent = (e: Event) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };

    const blockShortcuts = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 's', 'p', 'a'].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', blockEvent);
    document.addEventListener('copy', blockEvent);
    document.addEventListener('cut', blockEvent);
    document.addEventListener('dragstart', blockEvent);
    document.addEventListener('keydown', blockShortcuts);

    return () => {
      document.removeEventListener('contextmenu', blockEvent);
      document.removeEventListener('copy', blockEvent);
      document.removeEventListener('cut', blockEvent);
      document.removeEventListener('dragstart', blockEvent);
      document.removeEventListener('keydown', blockShortcuts);
    };
  }, [enabled]);
}

/**
 * 動態斜紋個人專屬浮水印層（防截圖／防手機翻拍溯源）
 */
export function SecurityWatermarkOverlay({ enabled, label }: SecurityWatermarkOverlayProps) {
  const stamp = useMemo(() => {
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10);
    return `${label} · ${datePart}`;
  }, [label]);

  if (!enabled || !label) return null;

  const tiles = Array.from({ length: 24 });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[65] overflow-hidden select-none"
    >
      <div className="grid h-[140vh] w-[140vw] -translate-x-[20vw] -translate-y-[20vh] -rotate-24 grid-cols-3 gap-12 p-8 opacity-[0.045] dark:opacity-[0.065]">
        {tiles.map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-center whitespace-nowrap font-mono text-xs font-bold tracking-wider text-slate-900 dark:text-white"
          >
            NCS · {stamp}
          </div>
        ))}
      </div>
    </div>
  );
}
