import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Gift,
  Heart,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import type { CardGift, GiftDirection, GiftPhotoAnalysisResult } from '../types';
import type { CreateGiftPayload, UpdateGiftPayload } from '../services/api';
import { useGiftOccasions } from '../utils/giftOccasions';
import { GiftPhotoValuator } from './GiftPhotoValuator';

interface GiftsSectionProps {
  gifts: CardGift[];
  preferences: string | null;
  isDemoMode?: boolean;
  defaultOpenForm?: boolean;
  defaultOccasion?: string;
  onAddGift: (payload: CreateGiftPayload) => Promise<void>;
  onUpdateGift: (giftId: string, payload: UpdateGiftPayload) => Promise<void>;
  onDeleteGift: (giftId: string) => Promise<void>;
}

export function GiftsSection({
  gifts,
  preferences,
  isDemoMode = false,
  defaultOpenForm = false,
  defaultOccasion = '中秋',
  onAddGift,
  onUpdateGift,
  onDeleteGift,
}: GiftsSectionProps) {
  const today = new Date().toISOString().slice(0, 10);
  const { occasions, addOccasion, removeOccasion } = useGiftOccasions();

  // 隱藏下拉式：預設收合（除非由生日提醒點「記一筆」直接帶入）
  const [expanded, setExpanded] = useState(defaultOpenForm);
  const [showForm, setShowForm] = useState(defaultOpenForm);
  const [editingGiftId, setEditingGiftId] = useState<string | null>(null);
  const [direction, setDirection] = useState<GiftDirection>('sent');
  const [occasion, setOccasion] = useState(
    occasions.includes(defaultOccasion) ? defaultOccasion : (occasions[0] ?? '其他')
  );
  const [giftName, setGiftName] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [giftDate, setGiftDate] = useState(today);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);

  // 預設金額隱藏（每次開啟皆安全隱藏，點按後才顯示）
  const [hideAmounts, setHideAmounts] = useState<boolean>(true);

  // 自訂場合管理
  const [managingOccasions, setManagingOccasions] = useState(false);
  const [newOccasionDraft, setNewOccasionDraft] = useState('');

  // 若正在編輯的舊紀錄場合已不在清單中，仍暫時保留於選項中方便編輯
  const occasionOptions =
    occasion && !occasions.includes(occasion) ? [occasion, ...occasions] : occasions;

  const resetForm = () => {
    setEditingGiftId(null);
    setDirection('sent');
    setOccasion(occasions.includes(defaultOccasion) ? defaultOccasion : (occasions[0] ?? '其他'));
    setGiftName('');
    setEstimatedValue('');
    setGiftDate(today);
    setPhotoUrl(null);
    setNotes('');
  };

  const startEditGift = (gift: CardGift) => {
    setExpanded(true);
    setEditingGiftId(gift.id);
    setDirection(gift.direction);
    setOccasion(gift.occasion);
    setGiftName(gift.gift_name);
    setEstimatedValue(gift.estimated_value !== null ? String(gift.estimated_value) : '');
    setGiftDate(gift.gift_date || today);
    setPhotoUrl(gift.photo_url ?? null);
    setNotes(gift.notes ?? '');
    setShowForm(true);
  };

  const handleAddCustomOccasion = () => {
    const res = addOccasion(newOccasionDraft);
    if (res.ok && res.name) {
      setOccasion(res.name);
      setNewOccasionDraft('');
    }
  };

  const handleRemoveOccasion = (target: string) => {
    if (!removeOccasion(target)) return;
    if (occasion === target) {
      const remaining = occasions.filter((o) => o !== target);
      if (remaining[0]) setOccasion(remaining[0]);
    }
  };

  const handleAnalysisApplied = (res: GiftPhotoAnalysisResult) => {
    if (res.gift_name) setGiftName(res.gift_name);
    if (res.estimated_value !== null) setEstimatedValue(String(res.estimated_value));
    if (res.suggested_occasion && occasions.includes(res.suggested_occasion)) {
      setOccasion(res.suggested_occasion);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!giftName.trim()) return;
    setSubmitting(true);
    try {
      const valNum = estimatedValue.trim() ? Number(estimatedValue.replace(/[^\d]/g, '')) : null;
      const payload: CreateGiftPayload = {
        direction,
        occasion: occasion.trim() || '其他',
        gift_name: giftName.trim(),
        quantity: 1,
        estimated_value: valNum !== null && Number.isFinite(valNum) ? valNum : null,
        gift_date: giftDate || today,
        photo_url: photoUrl,
        notes: notes.trim() || null,
      };
      if (editingGiftId) {
        await onUpdateGift(editingGiftId, payload);
      } else {
        await onAddGift(payload);
      }
      resetForm();
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#18181b]">
      {/* 隱藏下拉式標題列（不顯示幾筆，點擊展開／收合） */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className={`flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${
          expanded ? 'pb-4 border-b border-slate-100 dark:border-white/10' : ''
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
            <Gift className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">收送禮往來紀錄</h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {expanded ? '上下滑動瀏覽往來明細' : '點擊展開查看或紀錄收送禮'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {expanded && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setHideAmounts((v) => !v);
              }}
              title={hideAmounts ? '顯示禮品金額' : '隱藏禮品金額'}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 cursor-pointer"
            >
              {hideAmounts ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hideAmounts ? '顯示金額' : '隱藏金額'}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (expanded && showForm) {
                resetForm();
                setShowForm(false);
              } else {
                resetForm();
                setExpanded(true);
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
          >
            {expanded && showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {expanded && showForm ? '收合' : '記一筆'}
          </button>

          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-zinc-300">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </div>
      </div>

      {expanded && (
        <>
          {/* 個人喜好與禁忌提醒 */}
          {preferences && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <Heart className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>
                <strong>個人喜好／禁忌：</strong>
                {preferences}
              </span>
            </div>
          )}

          {/* 新增／編輯收送禮表單 */}
          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="mt-4 space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/[0.04]"
            >
              {editingGiftId && (
                <div className="flex items-center justify-between rounded-lg bg-indigo-500/10 px-3 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <span>正在修改收送禮紀錄</span>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setShowForm(false);
                    }}
                    className="text-[11px] underline cursor-pointer"
                  >
                    取消編輯
                  </button>
                </div>
              )}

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

              {/* 場合選擇＋自訂新增／刪除管理 */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {occasionOptions.map((occ) => (
                    <span
                      key={occ}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        occasion === occ
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'bg-white text-slate-600 border border-slate-200 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOccasion(occ)}
                        className="cursor-pointer"
                      >
                        {occ}
                      </button>
                      {managingOccasions && occasions.includes(occ) && occasions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveOccasion(occ)}
                          title={`刪除場合「${occ}」`}
                          className="ml-0.5 rounded-full p-0.5 hover:bg-rose-500 hover:text-white cursor-pointer"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => setManagingOccasions((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      managingOccasions
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'border-dashed border-slate-300 text-slate-500 hover:text-slate-800 dark:border-white/20 dark:text-zinc-400'
                    }`}
                  >
                    <Settings2 className="h-3 w-3" />
                    {managingOccasions ? '完成管理' : '管理場合'}
                  </button>
                </div>

                {managingOccasions && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-indigo-500/25 bg-white p-2 dark:bg-[#111114]">
                    <input
                      value={newOccasionDraft}
                      onChange={(e) => setNewOccasionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomOccasion();
                        }
                      }}
                      placeholder="輸入新場合名稱，例：喬遷、尾牙、球敘"
                      className="flex-1 bg-transparent px-2 py-1 text-xs text-slate-900 focus:outline-none dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomOccasion}
                      disabled={!newOccasionDraft.trim()}
                      className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      新增場合
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  required
                  value={giftName}
                  onChange={(e) => setGiftName(e.target.value)}
                  placeholder="禮品名稱"
                  className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={estimatedValue}
                  onChange={(e) => setEstimatedValue(e.target.value)}
                  placeholder="金額 NT$"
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
                  placeholder="備註"
                  className="flex-1 min-w-[140px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
              </div>

              <GiftPhotoValuator
                photoUrl={photoUrl}
                isDemoMode={isDemoMode}
                onPhotoChange={setPhotoUrl}
                onAnalysisApplied={handleAnalysisApplied}
              />

              <div className="flex justify-end gap-2">
                {editingGiftId && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setShowForm(false);
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
                  >
                    取消
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting || !giftName.trim()}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                >
                  {submitting ? '儲存中...' : editingGiftId ? '儲存修改' : '儲存紀錄'}
                </button>
              </div>
            </form>
          )}

          {/* 滑動捲動清單（手機緊湊 max-h-72、電腦寬敞 md:max-h-[440px]） */}
          <div className="mt-4">
            {gifts.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400 dark:text-zinc-500">
                尚無收送禮紀錄，點右上「記一筆」紀錄三節與生日禮品避免送重複。
              </p>
            ) : (
              <div className="max-h-72 md:max-h-[440px] space-y-2.5 md:space-y-3 overflow-y-auto overscroll-contain pr-1">
                {gifts.map((gift) => (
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
                            {hideAmounts ? 'NT$ ••••' : `NT$ ${gift.estimated_value.toLocaleString()}`}
                          </span>
                        )}
                      </p>

                      {gift.notes && (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                          {gift.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditGift(gift)}
                        className="rounded p-1 text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-500 cursor-pointer"
                        title="修改此筆紀錄"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteGift(gift.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                        title="刪除此筆紀錄"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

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
