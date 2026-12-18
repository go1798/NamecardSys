import { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'ncs_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

/**
 * 判斷錯誤是否屬於前端發版換檔名造成的動態載入 404 / ChunkLoadError
 */
export function isChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
        ? err
        : '';
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('loading chunk') ||
    lower.includes('chunkloaderror') ||
    lower.includes('unable to preload css')
  );
}

/**
 * 若尚未在冷卻時間內重整過，觸發一次安全重新載入以取得最新版前端資源。
 * 回傳 true 代表已觸發重整；false 代表短時間內已重整過，交由 ErrorBoundary 處理避免無限迴圈。
 */
export function triggerSafeReloadOnce(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    if (Number.isFinite(last) && now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * 具備版本更新自動復原能力的 React.lazy 封裝：
 * 當 GitHub Pages 部署新版導致舊雜湊 chunk 404 時，自動安全重載一次，不讓畫面黑屏。
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (isChunkLoadError(err) && triggerSafeReloadOnce()) {
        // 等待瀏覽器重新整理，避免在重整完成前閃出錯誤畫面
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}
