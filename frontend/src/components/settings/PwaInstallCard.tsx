import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';

interface PwaInstallCardProps {
  onToast: (msg: string) => void;
}

export function PwaInstallCard({ onToast }: PwaInstallCardProps) {
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const pwaInstall = usePwaInstall();

  return (
    <>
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
    </>
  );
}
