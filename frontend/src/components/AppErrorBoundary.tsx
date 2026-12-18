import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { isChunkLoadError, triggerSafeReloadOnce } from '../utils/lazyWithRetry';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  isVersionUpdate: boolean;
}

/**
 * 全域防黑屏錯誤邊界：
 * 即使遇到新舊版切換、網路瞬斷或非預期例外，也絕不呈現純黑／純白畫面，
 * 而是提供明確的繁體中文說明與一鍵重新載入最新版按鈕。
 */
export class AppErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    isVersionUpdate: false,
  };

  public static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      isVersionUpdate: isChunkLoadError(error),
    };
  }

  public componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[AppErrorBoundary]', error, info.componentStack);
    const splash = document.getElementById('ncs-boot-splash');
    if (splash) splash.remove();
    if (isChunkLoadError(error)) {
      triggerSafeReloadOnce();
    }
  }

  private handleReload = (): void => {
    try {
      window.sessionStorage.removeItem('ncs_chunk_reload_at');
    } catch {
      // ignore
    }
    window.location.reload();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#f4f5f8] p-6 text-slate-900 dark:bg-[#09090b] dark:text-white">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-white/10 dark:bg-[#141418]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold">
            {this.state.isVersionUpdate ? '偵測到系統已更新最新版' : '畫面載入發生暫時異常'}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            {this.state.isVersionUpdate
              ? '雲端剛剛部署了新版本程式，請點擊下方按鈕重新載入即可恢復正常使用。'
              : '可能因網路瞬斷或快取過期所致，您的名片與商工資料皆安全保存在雲端，重新載入即可恢復。'}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            立即重新載入最新版
          </button>
        </div>
      </div>
    );
  }
}
