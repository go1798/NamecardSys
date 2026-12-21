import { useEffect, useRef, useState } from 'react';
import { FlipHorizontal2, X } from 'lucide-react';

interface ImageLightboxProps {
  frontUrl: string | null;
  backUrl: string | null;
  side: 'front' | 'back';
  onSideChange: (side: 'front' | 'back') => void;
  title: string;
  onClose: () => void;
}

export function ImageLightbox({
  frontUrl,
  backUrl,
  side,
  onSideChange,
  title,
  onClose,
}: ImageLightboxProps) {
  const hasBoth = Boolean(frontUrl && backUrl);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (hasBoth && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        onSideChange(side === 'front' ? 'back' : 'front');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, hasBoth, side, onSideChange]);

  const activeUrl = side === 'front' ? frontUrl : backUrl;
  if (!activeUrl) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!hasBoth) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, active: true };
    setSwipeOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current.active || !hasBoth) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      setSwipeOffset(Math.max(-110, Math.min(110, dx * 0.65)));
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current.active) return;
    touchStartRef.current.active = false;
    if (Math.abs(swipeOffset) >= 32 && hasBoth) {
      onSideChange(side === 'front' ? 'back' : 'front');
    }
    setSwipeOffset(0);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-5xl items-center justify-between pb-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">{title}</span>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs">
            {side === 'front' ? '正面原圖' : '背面原圖'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasBoth && (
            <button
              type="button"
              onClick={() => onSideChange(side === 'front' ? 'back' : 'front')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/25 cursor-pointer"
            >
              <FlipHorizontal2 className="h-4 w-4" />
              切換{side === 'front' ? '背面' : '正面'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 p-1.5 hover:bg-white/25 cursor-pointer"
            title="關閉預覽"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative flex max-h-[82vh] max-w-5xl items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-black/40 shadow-2xl touch-pan-y"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={activeUrl}
          alt={title}
          style={{
            transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
            transition: swipeOffset ? 'none' : 'transform 200ms ease-out',
          }}
          className="max-h-[80vh] max-w-full object-contain"
        />
      </div>

      {hasBoth && (
        <div
          className="mt-3 flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="檢視正面"
            onClick={() => onSideChange('front')}
            className={`h-2 rounded-full transition-all cursor-pointer ${
              side === 'front' ? 'w-6 bg-white' : 'w-2 bg-white/40'
            }`}
          />
          <button
            type="button"
            aria-label="檢視背面"
            onClick={() => onSideChange('back')}
            className={`h-2 rounded-full transition-all cursor-pointer ${
              side === 'back' ? 'w-6 bg-white' : 'w-2 bg-white/40'
            }`}
          />
        </div>
      )}
    </div>
  );
}
