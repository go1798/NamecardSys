import { useEffect } from 'react';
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
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeUrl = side === 'front' ? frontUrl : backUrl;
  if (!activeUrl) return null;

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
          {frontUrl && backUrl && (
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
            title="關閉預覽 (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className="flex max-h-[82vh] max-w-5xl items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-black/40 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={activeUrl}
          alt={title}
          className="max-h-[80vh] max-w-full object-contain"
        />
      </div>
    </div>
  );
}
