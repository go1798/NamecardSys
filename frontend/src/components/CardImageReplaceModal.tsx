import { useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { PerspectiveWarpResult } from '../utils/opencvScanner';
import { PerspectiveCropper } from './PerspectiveCropper';
import { LiveCameraScanner, type LiveCapturePayload } from './LiveCameraScanner';

interface CardImageReplaceModalProps {
  isOpen: boolean;
  initialSide: 'front' | 'back';
  isDemoMode: boolean;
  onCommitImage: (
    result: PerspectiveWarpResult,
    side: 'front' | 'back',
    reanalyze: boolean
  ) => Promise<void>;
  onClose: () => void;
}

export function CardImageReplaceModal({
  isOpen,
  initialSide,
  isDemoMode,
  onCommitImage,
  onClose,
}: CardImageReplaceModalProps) {
  const [side, setSide] = useState<'front' | 'back'>(initialSide);
  const [reanalyze, setReanalyze] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleCommit = async (result: PerspectiveWarpResult) => {
    setSubmitting(true);
    setError(null);
    try {
      await onCommitImage(result, side, reanalyze);
      setCropSrc(null);
      setCameraOpen(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更換圖檔失敗');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLiveCapture = (payload: LiveCapturePayload) => {
    setCameraOpen(false);
    if (payload.warped) {
      void handleCommit(payload.warped);
    } else if (payload.rawDataUrl) {
      setCropSrc(payload.rawDataUrl);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
        onClick={() => !submitting && onClose()}
      >
        <div
          className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/10">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              更換／補拍名片圖檔
            </h3>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setCropSrc(null);
                onClose();
              }}
              className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {error && (
            <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {cropSrc ? (
            <PerspectiveCropper
              imageSrc={cropSrc}
              sideLabel={side === 'front' ? '名片正面' : '名片背面'}
              onCancel={() => setCropSrc(null)}
              onConfirm={(result) => void handleCommit(result)}
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 dark:bg-white/5">
                <button
                  type="button"
                  onClick={() => setSide('front')}
                  className={`min-h-[42px] rounded-xl text-sm font-bold transition cursor-pointer ${
                    side === 'front'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                      : 'text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  名片正面
                </button>
                <button
                  type="button"
                  onClick={() => setSide('back')}
                  className={`min-h-[42px] rounded-xl text-sm font-bold transition cursor-pointer ${
                    side === 'back'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                      : 'text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  名片背面
                </button>
              </div>

              {!isDemoMode && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reanalyze}
                    onChange={(e) => setReanalyze(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  換圖後重跑 AI 辨識並帶入編輯
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setCameraOpen(true)}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  即時抓邊拍照
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/10 dark:text-white cursor-pointer"
                >
                  <ImageIcon className="h-4 w-4" />
                  從相簿選取
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleFileChange(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          )}
        </div>
      </div>

      {cameraOpen && (
        <LiveCameraScanner
          sideLabel={side === 'front' ? '名片正面' : '名片背面'}
          onCapture={handleLiveCapture}
          onClose={() => setCameraOpen(false)}
          onFallbackUpload={() => {
            setCameraOpen(false);
            fileInputRef.current?.click();
          }}
        />
      )}
    </>
  );
}
