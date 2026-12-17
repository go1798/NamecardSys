import { useRef, useState } from 'react';
import { Camera, Gift, Heart, Plus, Trash2, X } from 'lucide-react';
import type { CardGift, GiftDirection } from '../types';
import type { CreateGiftPayload } from '../services/api';
import { compressImageFileToWebP } from '../utils/imageCompress';

interface GiftsSectionProps {
  gifts: CardGift[];
  preferences: string | null;
  defaultOpenForm?: boolean;
  defaultOccasion?: string;
  onAddGift: (payload: CreateGiftPayload) => Promise<void>;
  onDeleteGift: (giftId: string) => Promise<void>;
}

const OCCASIONS = ['春節', '端午', '中秋', '生日', '開幕／升遷', '拜訪伴手禮', '婚喪喜慶', '其他'];

export function GiftsSection({
  gifts,
  preferences,
  defaultOpenForm = false,
  defaultOccasion = '中秋',
  onAddGift,
  onDeleteGift,
}: GiftsSectionProps) {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  const [showForm, setShowForm] = useState(defaultOpenForm);
  const [direction, setDirection] = useState<GiftDirection>('sent');
  const [occasion, setOccasion] = useState(defaultOccasion);
  const [giftName, setGiftName] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [giftDate, setGiftDate] = useState(today);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);

  const sentGifts = gifts.filter((g) => g.direction === 'sent');
  const receivedGifts = gifts.filter((g) => g.direction === 'received');
  const sentTotal = sentGifts.reduce((s, g) => s + (g.estimated_value ?? 0), 0);
  const receivedTotal = receivedGifts.reduce((s, g) => s + (g.estimated_value ?? 0), 0);

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file) return;
    const compressed = await compressImageFileToWebP(file, 720, 0.8);
    setPhotoUrl(compressed);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!giftName.trim()) return;
    setSubmitting(true);
    try {
      const valNum = estimatedValue.trim() ? Number(estimatedValue.replace(/[^\d]/g, '')) : null;
      await onAddGift({
        direction,
        occasion,
        gift_name: giftName.trim(),
        quantity: 1,
        estimated_value: valNum !== null && Number.isFinite(valNum) ? valNum : null,
        gift_date: giftDate || today,
        photo_url: photoUrl,
        notes: notes.trim() || null,
      });
      setGiftName('');
      setEstimatedValue('');
      setPhotoUrl(null);
      setNotes('');
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#18181b]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
            <Gift className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">收送禮往來紀錄</h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              送出 {sentGifts.length} 次
              {sentTotal > 0 ? ` (NT$ ${sentTotal.toLocaleString()})` : ''} · 收到{' '}
              {receivedGifts.length} 次
              {receivedTotal > 0 ? ` (NT$ ${receivedTotal.toLocaleString()})` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showForm ? '收合' : '記一筆'}
        </button>
      </div>

      {/* 個人喜好與禁忌提醒（送禮前看一眼不踩雷） */}
      {preferences && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <Heart className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>
            <strong>個人喜好／禁忌：</strong>
            {preferences}
          </span>
        </div>
      )}

      {/* 精簡 5 秒新增表單 */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/[0.04]"
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirection('sent')}
              className={`rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                direction === 'sent'
                  ? 'bg-rose-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
              }`}
            >
              🎁 我送出
            </button>
            <button
              type="button"
              onClick={() => setDirection('received')}
              className={`rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                direction === 'received'
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
              }`}
            >
              🎀 對方致贈
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {OCCASIONS.map((occ) => (
              <button
                key={occ}
                type="button"
                onClick={() => setOccasion(occ)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  occasion === occ
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white text-slate-600 border border-slate-200 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
                }`}
              >
                {occ}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              required
              value={giftName}
              onChange={(e) => setGiftName(e.target.value)}
              placeholder="禮品名稱（例：微熱山丘鳳梨酥）"
              className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
            />
            <input
              type="number"
              min={0}
              value={estimatedValue}
              onChange={(e) => setEstimatedValue(e.target.value)}
              placeholder="金額 NT$（選填）"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={giftDate}
              onChange={(e) => setGiftDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="備註（選填）"
              className="flex-1 min-w-[140px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-rose-500" />
              {photoUrl ? '已附照' : '拍禮盒照'}
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handlePhotoChange(e.target.files?.[0])}
            />
          </div>

          {photoUrl && (
            <div className="relative inline-block">
              <img
                src={photoUrl}
                alt="禮品預覽"
                className="h-20 w-20 rounded-xl object-cover border border-slate-200 dark:border-white/15"
              />
              <button
                type="button"
                onClick={() => setPhotoUrl(null)}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-black/80 p-0.5 text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !giftName.trim()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
            >
              {submitting ? '儲存中...' : '儲存紀錄'}
            </button>
          </div>
        </form>
      )}

      {/* 歷年收送禮清單 */}
      <div className="mt-4 space-y-2.5">
        {gifts.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400 dark:text-zinc-500">
            尚無收送禮紀錄，點右上「記一筆」紀錄三節與生日禮品避免送重複。
          </p>
        ) : (
          gifts.map((gift) => (
            <div
              key={gift.id}
              className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-white/5 dark:bg-white/[0.04]"
            >
              {gift.photo_url && (
                <button
                  type="button"
                  onClick={() => setZoomPhoto(gift.photo_url)}
                  className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-black/10 dark:border-white/10 cursor-zoom-in"
                >
                  <img
                    src={gift.photo_url}
                    alt={gift.gift_name}
                    className="h-full w-full object-cover"
                  />
                </button>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      gift.direction === 'sent'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    }`}
                  >
                    {gift.direction === 'sent' ? '送出' : '收到'}
                  </span>
                  <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-zinc-300">
                    {gift.occasion}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                    {gift.gift_date}
                  </span>
                </div>

                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {gift.gift_name}
                  {gift.estimated_value !== null && (
                    <span className="ml-2 font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
                      NT$ {gift.estimated_value.toLocaleString()}
                    </span>
                  )}
                </p>

                {gift.notes && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">{gift.notes}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void onDeleteGift(gift.id)}
                className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                title="刪除此筆紀錄"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* 禮品照片放大預覽 */}
      {zoomPhoto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4 backdrop-blur-xs"
          onClick={() => setZoomPhoto(null)}
        >
          <img
            src={zoomPhoto}
            alt="禮品原圖"
            className="max-h-[82vh] max-w-full rounded-2xl object-contain"
          />
        </div>
      )}
    </section>
  );
}
