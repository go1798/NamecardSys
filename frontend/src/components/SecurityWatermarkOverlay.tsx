import { useEffect, useMemo, useRef, useState } from 'react';

interface SecurityWatermarkOverlayProps {
  enabled: boolean;
  label: string;
  onTamperDetected?: (detail: { reason: string }) => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

/**
 * 整站基礎防盜站／防列印／防檢視原始碼守衛（選項 A：對所有已登入使用者常駐生效）
 * 不影響輸入框與系統內建一鍵複製功能
 */
export function useSiteProtectionGuard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const blockImageDrag = (e: DragEvent) => {
      if (e.target instanceof HTMLImageElement) {
        e.preventDefault();
      }
    };

    const blockSensitiveShortcuts = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      // 封鎖列印、另存整頁、檢視原始碼
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(key)) {
        e.preventDefault();
        return;
      }
      // 封鎖 DevTools 常用熱鍵（F12 / Ctrl+Shift+I/J/C）
      if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key))
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('dragstart', blockImageDrag);
    document.addEventListener('keydown', blockSensitiveShortcuts);
    return () => {
      document.removeEventListener('dragstart', blockImageDrag);
      document.removeEventListener('keydown', blockSensitiveShortcuts);
    };
  }, [enabled]);
}

/**
 * 針對一般成員的防複製保護 Hook（管理員開啟防複製保護時對非管理員強制生效）
 * 不影響輸入框 (<input>, <textarea>) 的正常編輯與貼上
 */
export function useAntiCopyGuard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const blockEvent = (e: Event) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
    };

    const blockShortcuts = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 's', 'p', 'a'].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', blockEvent);
    document.addEventListener('copy', blockEvent);
    document.addEventListener('cut', blockEvent);
    document.addEventListener('selectstart', blockEvent);
    document.addEventListener('dragstart', blockEvent);
    document.addEventListener('keydown', blockShortcuts);

    return () => {
      document.removeEventListener('contextmenu', blockEvent);
      document.removeEventListener('copy', blockEvent);
      document.removeEventListener('cut', blockEvent);
      document.removeEventListener('selectstart', blockEvent);
      document.removeEventListener('dragstart', blockEvent);
      document.removeEventListener('keydown', blockShortcuts);
    };
  }, [enabled]);
}

/**
 * 防竄改動態個人專屬浮水印層（MutationObserver 偵測刪除／隱藏／調透明，即時自癒並上報稽核告警）
 */
export function SecurityWatermarkOverlay({
  enabled,
  label,
  onTamperDetected,
}: SecurityWatermarkOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const lastReportRef = useRef(0);
  const [remountKey, setRemountKey] = useState(0);

  const stamp = useMemo(() => {
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10);
    const timePart = now.toTimeString().slice(0, 5);
    return `${label} · ${datePart} ${timePart}`;
  }, [label]);

  const svgBgDataUrl = useMemo(() => {
    if (!label) return '';
    const safeText = `NCS · ${stamp}`.replace(/[<>&"']/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="190" viewBox="0 0 320 190"><g transform="rotate(-24 160 95)"><text x="160" y="95" text-anchor="middle" fill="rgba(128,128,140,0.12)" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="700" letter-spacing="1">${safeText}</text></g></svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  }, [label, stamp]);

  useEffect(() => {
    if (!enabled || !label) return;

    const triggerHeal = (reason: string) => {
      const now = Date.now();
      if (now - lastReportRef.current > 15_000) {
        lastReportRef.current = now;
        onTamperDetected?.({ reason });
      }
      setRemountKey((k) => k + 1);
    };

    const observer = new MutationObserver((mutations) => {
      const el = overlayRef.current;
      if (!el || !document.body.contains(el)) {
        triggerHeal('node_removed');
        return;
      }

      for (const m of mutations) {
        if (m.type === 'attributes' && m.target === el) {
          const style = window.getComputedStyle(el);
          const hidden =
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            Number(style.opacity) < 0.8 ||
            !el.style.backgroundImage;
          if (hidden) {
            triggerHeal('style_tampered');
            return;
          }
        }
        if (m.type === 'childList') {
          for (const removed of Array.from(m.removedNodes)) {
            if (removed === el || (removed instanceof HTMLElement && removed.contains(el))) {
              triggerHeal('node_removed');
              return;
            }
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    });

    return () => observer.disconnect();
  }, [enabled, label, remountKey, onTamperDetected]);

  if (!enabled || !label) return null;

  return (
    <div
      key={remountKey}
      ref={overlayRef}
      data-ncs-watermark="1"
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 65,
        pointerEvents: 'none',
        userSelect: 'none',
        opacity: 1,
        display: 'block',
        visibility: 'visible',
        backgroundImage: svgBgDataUrl,
        backgroundRepeat: 'repeat',
      }}
    />
  );
}
