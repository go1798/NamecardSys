import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Expand,
  FlipHorizontal2,
  Image as ImageIcon,
  Star,
} from 'lucide-react';
import type { CardRecord } from '../types';
import { ImageLightbox } from './ImageLightbox';

interface CardListProps {
  cards: CardRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleStar: (card: CardRecord) => void;
}

export function CardList({ cards, selectedId, onSelect, onToggleStar }: CardListProps) {
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const selectedCard = cards.find((c) => c.id === selectedId) ?? cards[0] ?? null;

  const activeImageUrl =
    previewSide === 'back' && selectedCard?.back_image_url
      ? selectedCard.back_image_url
      : selectedCard?.front_image_url ?? null;

  return (
    <aside className="flex h-full flex-col border-r border-slate-200 bg-white">
      {/* 選中名片正反面高清預覽區（固定於左側欄頂部，可點擊燈箱放大） */}
      {selectedCard && (
        <div className="border-b border-slate-200 bg-slate-50/80 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              名片原圖預覽
            </span>
            <div className="flex items-center gap-1.5">
              {selectedCard.back_image_url && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewSide((s) => (s === 'front' ? 'back' : 'front'))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <FlipHorizontal2 className="h-3 w-3" />
                  {previewSide === 'front' ? '正面' : '背面'}
                </button>
              )}
              {activeImageUrl && (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title="放大檢視"
                >
                  <Expand className="h-3 w-3" />
                  燈箱
                </button>
              )}
            </div>
          </div>

          {activeImageUrl ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-sm aspect-[5/3] cursor-zoom-in"
            >
              <img
                src={activeImageUrl}
                alt={selectedCard.full_name || '名片圖檔'}
                className="h-full w-full object-contain transition duration-200 group-hover:scale-[1.02]"
              />
              <span className="absolute bottom-2 right-2 rounded-md bg-slate-900/75 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                點擊放大檢視
              </span>
            </button>
          ) : (
            <div className="flex aspect-[5/3] w-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
              <ImageIcon className="h-7 w-7 mb-1.5 opacity-60" />
              <span className="text-xs">尚無上傳名片影像</span>
            </div>
          )}
        </div>
      )}

      {/* 可捲動名片清單 */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {cards.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center text-slate-400">
            <Building2 className="h-10 w-10 mb-2 opacity-40" />
            <p className="text-sm font-medium text-slate-600">找不到符合條件的名片</p>
            <p className="mt-1 text-xs">請嘗試調整搜尋關鍵字或點擊上方「掃描新名片」建檔</p>
          </div>
        ) : (
          cards.map((card) => {
            const isSelected = card.id === selectedCard?.id;
            return (
              <div
                key={card.id}
                onClick={() => {
                  onSelect(card.id);
                  setPreviewSide('front');
                }}
                className={`group flex cursor-pointer items-start justify-between gap-2 px-4 py-3.5 transition ${
                  isSelected
                    ? 'bg-indigo-50/80 border-l-4 border-l-indigo-600 pl-3'
                    : 'hover:bg-slate-50 border-l-4 border-l-transparent pl-3'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-900">
                      {card.full_name || card.english_name || '未命名聯絡人'}
                    </span>
                    {card.english_name && card.full_name && (
                      <span className="truncate text-xs text-slate-400">{card.english_name}</span>
                    )}
                    {card.needs_review && (
                      <span
                        title="低信心分數、多筆同名行號或疑似重複，建議人工複核"
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                        待複核
                      </span>
                    )}
                  </div>

                  {card.titles.length > 0 && (
                    <p className="mt-0.5 truncate text-xs font-medium text-indigo-700/90">
                      {card.titles[0]}
                      {card.department ? ` · ${card.department}` : ''}
                    </p>
                  )}

                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {card.company_name || card.company?.official_name || '未填寫公司'}
                  </p>

                  {card.tags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {card.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag.id}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: tag.color }}
                          />
                          {tag.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleStar(card);
                  }}
                  className="rounded-lg p-1 text-slate-300 hover:bg-slate-200/60 hover:text-amber-500 cursor-pointer"
                  title={card.is_starred ? '取消重點人脈' : '設為重點人脈'}
                >
                  <Star
                    className={`h-4 w-4 ${
                      card.is_starred ? 'fill-amber-400 text-amber-500' : ''
                    }`}
                  />
                </button>
              </div>
            );
          })
        )}
      </div>

      {lightboxOpen && selectedCard && (
        <ImageLightbox
          frontUrl={selectedCard.front_image_url}
          backUrl={selectedCard.back_image_url}
          side={previewSide}
          onSideChange={setPreviewSide}
          title={`${selectedCard.full_name || ''} ${selectedCard.company_name || ''}`.trim()}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </aside>
  );
}
