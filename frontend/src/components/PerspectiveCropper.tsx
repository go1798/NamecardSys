import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, Scan, Sparkles } from 'lucide-react';
import type { CropCorners, CropPoint } from '../types';
import {
  detectCardCorners,
  getDefaultCorners,
  warpCardToWebP,
  type PerspectiveWarpResult,
} from '../utils/opencvScanner';
import { CARD_ENHANCE_LABELS, type CardEnhanceMode } from '../utils/cardImageEnhance';

interface PerspectiveCropperProps {
  imageSrc: string;
  sideLabel: string;
  onConfirm: (result: PerspectiveWarpResult, corners: CropCorners) => void;
  onCancel: () => void;
}

type CornerKey = keyof CropCorners;

const CORNER_LABELS: Record<CornerKey, string> = {
  topLeft: '左上',
  topRight: '右上',
  bottomRight: '右下',
  bottomLeft: '左下',
};

export function PerspectiveCropper({
  imageSrc,
  sideLabel,
  onConfirm,
  onCancel,
}: PerspectiveCropperProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [corners, setCorners] = useState<CropCorners | null>(null);
  const [dragging, setDragging] = useState<CornerKey | null>(null);
  const [detecting, setDetecting] = useState(true);
  const [detectedByCv, setDetectedByCv] = useState(false);
  const [warping, setWarping] = useState(false);
  const [orientationMode, setOrientationMode] = useState<'auto' | 'landscape' | 'portrait'>('auto');
  const [enhanceMode, setEnhanceMode] = useState<CardEnhanceMode>('auto');

  const handleImageLoad = async () => {
    const img = imgRef.current;
    if (!img) return;
    setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
    setDetecting(true);
    const { corners: detected, detectedByOpenCv } = await detectCardCorners(img);
    setCorners(detected);
    setDetectedByCv(detectedByOpenCv);
    setDetecting(false);
  };

  useEffect(() => {
    if (!dragging || !corners || !containerRef.current || imgSize.w === 0) return;

    const updatePoint = (clientX: number, clientY: number) => {
      const rect = containerRef.current!.getBoundingClientRect();
      const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const relY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const nextPoint: CropPoint = {
        x: Math.round(relX * imgSize.w),
        y: Math.round(relY * imgSize.h),
      };
      setCorners((prev) => (prev ? { ...prev, [dragging]: nextPoint } : prev));
    };

    const onPointerMove = (e: PointerEvent) => {
      e.preventDefault();
      updatePoint(e.clientX, e.clientY);
    };
    const onPointerUp = () => setDragging(null);

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragging, corners, imgSize]);

  const handleConfirm = async () => {
    if (!imgRef.current || !corners) return;
    setWarping(true);
    try {
      const result = await warpCardToWebP(imgRef.current, corners, orientationMode, enhanceMode);
      onConfirm(result, corners);
    } finally {
      setWarping(false);
    }
  };

  const toPct = (pt: CropPoint) => ({
    left: `${(pt.x / Math.max(1, imgSize.w)) * 100}%`,
    top: `${(pt.y / Math.max(1, imgSize.h)) * 100}%`,
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700">
            <Scan className="h-3.5 w-3.5" />
            {sideLabel} 透視校正
          </span>
          {detecting ? (
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              偵測名片邊界中...
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              {detectedByCv ? '已自動框選，可拖曳四角微調' : '已套用預設框，可拖曳四角微調'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['auto', 'original', 'high_contrast'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setEnhanceMode(m)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                enhanceMode === m
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {CARD_ENHANCE_LABELS[m]}
            </button>
          ))}
          <span className="mx-0.5 text-slate-300">|</span>
          {(['auto', 'landscape', 'portrait'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setOrientationMode(mode)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                orientationMode === mode
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {mode === 'auto'
                ? '智慧判斷'
                : mode === 'landscape'
                  ? '橫式 90:54'
                  : '直式 54:90'}
            </button>
          ))}
        </div>
      </div>

      {/* 互動式四頂點微調畫布 */}
      <div className="flex justify-center rounded-2xl bg-slate-950 p-3 select-none">
        <div ref={containerRef} className="relative inline-block max-h-[55vh] overflow-visible">
          <img
            ref={imgRef}
            src={imageSrc}
            alt="待校正名片"
            onLoad={handleImageLoad}
            draggable={false}
            className="block max-h-[55vh] max-w-full rounded-lg object-contain"
          />

          {corners && imgSize.w > 0 && (
            <>
              <svg
                viewBox={`0 0 ${imgSize.w} ${imgSize.h}`}
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <polygon
                  points={`${corners.topLeft.x},${corners.topLeft.y} ${corners.topRight.x},${corners.topRight.y} ${corners.bottomRight.x},${corners.bottomRight.y} ${corners.bottomLeft.x},${corners.bottomLeft.y}`}
                  fill="rgba(99, 102, 241, 0.16)"
                  stroke="#6366f1"
                  strokeWidth={Math.max(3, imgSize.w * 0.004)}
                />
              </svg>

              {(['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as CornerKey[]).map((key) => {
                const style = toPct(corners[key]);
                const active = dragging === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setDragging(key);
                    }}
                    style={style}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow-lg touch-none cursor-grab active:cursor-grabbing ${
                      active ? 'scale-125 bg-amber-500 ring-4 ring-amber-400/40' : 'bg-indigo-600'
                    }`}
                    title={`拖曳微調${CORNER_LABELS[key]}頂點`}
                  >
                    <span className="h-2 w-2 rounded-full bg-white" />
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            if (imgSize.w > 0) setCorners(getDefaultCorners(imgSize.w, imgSize.h));
          }}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重設四頂點
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!corners || warping}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {warping ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                拉平輸出 WebP...
              </>
            ) : (
              <>
                <Check className="h-4 w-4" />
                確認拉平輸出
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
