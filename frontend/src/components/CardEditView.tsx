import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Expand,
  FlipHorizontal2,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { AddressEntry, CardRecord, PhoneEntry, PhoneType, SocialLinks } from '../types';
import { SocialLinksEditor } from './SocialLinksEditor';

export interface CardEditDraft {
  full_name: string;
  english_name: string;
  nickname: string;
  titles: string;
  department: string;
  company_name: string;
  company_sort_name: string;
  company_tax_id: string;
  phones: PhoneEntry[];
  emails: string[];
  website: string;
  address: string;
  extra_addresses: AddressEntry[];
  met_at: string;
  industry_category: string;
  referrer_id: string;
  birthday: string;
  birthday_year_known: boolean;
  personal_preferences: string;
  memo: string;
  social_links: SocialLinks;
}

interface CardEditViewProps {
  card: CardRecord;
  otherCards: CardRecord[];
  displayName: string;
  draft: CardEditDraft;
  saving: boolean;
  error: string | null;
  previewSide: 'front' | 'back';
  heroSwipeOffset: number;
  hasReplaceHandler: boolean;
  onDraftChange: (next: CardEditDraft) => void;
  onPreviewSideChange: (side: 'front' | 'back') => void;
  onHeroTouchStart: (e: React.TouchEvent) => void;
  onHeroTouchMove: (e: React.TouchEvent) => void;
  onHeroTouchEnd: () => void;
  onOpenLightbox: () => void;
  onOpenReplaceImage: (side: 'front' | 'back') => void;
  onSave: (e?: React.FormEvent) => Promise<void>;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}

export function CardEditView({
  card,
  otherCards,
  displayName,
  draft,
  saving,
  error,
  previewSide,
  heroSwipeOffset,
  hasReplaceHandler,
  onDraftChange,
  onPreviewSideChange,
  onHeroTouchStart,
  onHeroTouchMove,
  onHeroTouchEnd,
  onOpenLightbox,
  onOpenReplaceImage,
  onSave,
  onCancel,
  onDelete,
}: CardEditViewProps) {
  const [showMore, setShowMore] = useState(false);

  const editImageUrl =
    previewSide === 'back' && card.back_image_url
      ? card.back_image_url
      : card.front_image_url ?? null;

  const inlineInputCls =
    'w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500';

  return (
    <main className="flex h-full flex-col overflow-hidden bg-[#f5f5f7] dark:bg-[#0b0b0d]">
      {/* 頂部固定操作列：取消 | 編輯名片 | 保存 */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#141417]">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 dark:text-zinc-300 dark:hover:text-white cursor-pointer"
        >
          取消
        </button>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">編輯名片</h2>
        <button
          type="button"
          disabled={saving}
          onClick={() => void onSave()}
          className="inline-flex items-center gap-1 rounded-full bg-sky-500 px-4 py-1.5 text-sm font-bold text-white shadow-xs hover:bg-sky-600 disabled:opacity-55 cursor-pointer"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          保存
        </button>
      </div>

      {/* 固定釘選在頂部的原圖對照區（下方表單捲動時，原圖常駐不動） */}
      {editImageUrl && (
        <div className="shrink-0 border-b border-slate-200/80 bg-[#111114] px-4 py-2.5 dark:border-white/10">
          <div className="mx-auto max-w-2xl">
            <div
              onTouchStart={onHeroTouchStart}
              onTouchMove={onHeroTouchMove}
              onTouchEnd={onHeroTouchEnd}
              className="relative overflow-hidden rounded-xl bg-black/80 touch-pan-y"
            >
              <button
                type="button"
                onClick={onOpenLightbox}
                className="block w-full h-[170px] sm:h-[205px] cursor-zoom-in"
              >
                <img
                  src={editImageUrl}
                  alt="名片對照原圖"
                  style={{
                    transform: heroSwipeOffset ? `translateX(${heroSwipeOffset}px)` : undefined,
                    transition: heroSwipeOffset ? 'none' : 'transform 200ms ease-out',
                  }}
                  className="h-full w-full object-contain"
                />
              </button>

              <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
                {card.back_image_url && (
                  <button
                    type="button"
                    onClick={() => onPreviewSideChange(previewSide === 'front' ? 'back' : 'front')}
                    className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85 cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                    {previewSide === 'front' ? '看背面' : '看正面'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenLightbox}
                  className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85 cursor-pointer"
                >
                  <Expand className="h-3 w-3" />
                  放大
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 下方獨立捲動的極簡行內表單 */}
      <form
        onSubmit={(e) => void onSave(e)}
        className="flex-1 overflow-y-auto px-4 pt-4 pb-28 sm:px-6"
      >
        <div className="mx-auto max-w-2xl space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. 姓名 / 英文名 / 暱稱 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                姓名
              </span>
              <input
                value={draft.full_name}
                onChange={(e) => onDraftChange({ ...draft, full_name: e.target.value })}
                placeholder="輸入中文姓名"
                className={inlineInputCls}
              />
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                英文名
              </span>
              <input
                value={draft.english_name}
                onChange={(e) => onDraftChange({ ...draft, english_name: e.target.value })}
                placeholder="例：Crystal Kuo"
                className={inlineInputCls}
              />
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                暱稱
              </span>
              <input
                value={draft.nickname}
                onChange={(e) => onDraftChange({ ...draft, nickname: e.target.value })}
                placeholder="例：陳董、阿明哥"
                className={inlineInputCls}
              />
            </div>
          </div>

          {/* 2. 聯絡電話 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
            {draft.phones.map((ph, idx) => (
              <div key={idx} className="px-4 py-2.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <select
                    value={ph.type}
                    onChange={(e) => {
                      const next = [...draft.phones];
                      next[idx] = { ...next[idx], type: e.target.value as PhoneType };
                      onDraftChange({ ...draft, phones: next });
                    }}
                    className="w-20 shrink-0 appearance-none bg-transparent text-xs font-bold text-sky-600 focus:outline-none dark:text-sky-400 cursor-pointer"
                  >
                    <option value="mobile" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">手機</option>
                    <option value="office" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">工作電話</option>
                    <option value="fax" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">工作傳真</option>
                    <option value="other" className="bg-white text-slate-900 dark:bg-[#18181b] dark:text-white">其他電話</option>
                  </select>
                  <input
                    value={ph.number}
                    onChange={(e) => {
                      const next = [...draft.phones];
                      next[idx] = { ...next[idx], number: e.target.value };
                      onDraftChange({ ...draft, phones: next });
                    }}
                    placeholder="電話號碼"
                    className={`${inlineInputCls} font-mono`}
                  />
                  <input
                    value={ph.ext ?? ''}
                    onChange={(e) => {
                      const next = [...draft.phones];
                      next[idx] = { ...next[idx], ext: e.target.value || null };
                      onDraftChange({ ...draft, phones: next });
                    }}
                    placeholder="#分機"
                    className="w-16 shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-xs font-mono text-slate-700 focus:outline-none dark:bg-white/5 dark:text-zinc-300"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onDraftChange({
                        ...draft,
                        phones: draft.phones.filter((_, i) => i !== idx),
                      })
                    }
                    className="rounded-lg p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2 pl-[88px]">
                  <input
                    value={ph.label ?? ''}
                    onChange={(e) => {
                      const next = [...draft.phones];
                      next[idx] = { ...next[idx], label: e.target.value };
                      onDraftChange({ ...draft, phones: next });
                    }}
                    placeholder="自訂標註（選填，例：秘書專線、總機）"
                    className="w-full bg-transparent text-[11px] text-slate-500 placeholder:text-slate-400 focus:outline-none dark:text-zinc-400"
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onDraftChange({
                  ...draft,
                  phones: [
                    ...draft.phones,
                    { type: 'mobile', number: '', ext: null, label: '' },
                  ],
                })
              }
              className="flex w-full items-center gap-2.5 px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              添加電話
            </button>
          </div>

          {/* 3. 電子信箱 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
            {draft.emails.map((em, idx) => (
              <div key={idx} className="flex items-center gap-2 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-bold text-sky-600 dark:text-sky-400">
                  {idx === 0 ? '工作信箱' : `信箱 ${idx + 1}`}
                </span>
                <input
                  type="email"
                  value={em}
                  onChange={(e) => {
                    const next = [...draft.emails];
                    next[idx] = e.target.value;
                    onDraftChange({ ...draft, emails: next });
                  }}
                  placeholder="name@company.com"
                  className={inlineInputCls}
                />
                <button
                  type="button"
                  onClick={() =>
                    onDraftChange({
                      ...draft,
                      emails: draft.emails.filter((_, i) => i !== idx),
                    })
                  }
                  className="rounded-lg p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => onDraftChange({ ...draft, emails: [...draft.emails, ''] })}
              className="flex w-full items-center gap-2.5 px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              添加信箱
            </button>
          </div>

          {/* 4. 公司 / 部門 / 職位 / 統編 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                公司
              </span>
              <input
                value={draft.company_name}
                onChange={(e) => onDraftChange({ ...draft, company_name: e.target.value })}
                placeholder="公司或商號名稱"
                className={inlineInputCls}
              />
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                部門
              </span>
              <input
                value={draft.department}
                onChange={(e) => onDraftChange({ ...draft, department: e.target.value })}
                placeholder="部門名稱"
                className={inlineInputCls}
              />
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                職位
              </span>
              <input
                value={draft.titles}
                onChange={(e) => onDraftChange({ ...draft, titles: e.target.value })}
                placeholder="多職稱請用逗號分隔"
                className={inlineInputCls}
              />
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                統一編號
              </span>
              <input
                value={draft.company_tax_id}
                onChange={(e) => onDraftChange({ ...draft, company_tax_id: e.target.value })}
                maxLength={8}
                placeholder="8 碼統一編號"
                className={`${inlineInputCls} font-mono`}
              />
            </div>
          </div>

          {/* 5. 地址 ＋ 添加地址 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                主要地址
              </span>
              <input
                value={draft.address}
                onChange={(e) => onDraftChange({ ...draft, address: e.target.value })}
                placeholder="公司或聯絡地址"
                className={inlineInputCls}
              />
            </div>
            {draft.extra_addresses.map((addr, idx) => (
              <div key={idx} className="flex items-center gap-2 px-4 py-2.5">
                <input
                  value={addr.label}
                  onChange={(e) => {
                    const next = [...draft.extra_addresses];
                    next[idx] = { ...next[idx], label: e.target.value };
                    onDraftChange({ ...draft, extra_addresses: next });
                  }}
                  placeholder="標註"
                  className="w-20 shrink-0 bg-transparent text-xs font-bold text-sky-600 focus:outline-none dark:text-sky-400"
                />
                <input
                  value={addr.address}
                  onChange={(e) => {
                    const next = [...draft.extra_addresses];
                    next[idx] = { ...next[idx], address: e.target.value };
                    onDraftChange({ ...draft, extra_addresses: next });
                  }}
                  placeholder="完整地址"
                  className={inlineInputCls}
                />
                <button
                  type="button"
                  onClick={() =>
                    onDraftChange({
                      ...draft,
                      extra_addresses: draft.extra_addresses.filter((_, i) => i !== idx),
                    })
                  }
                  className="rounded-lg p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onDraftChange({
                  ...draft,
                  extra_addresses: [...draft.extra_addresses, { label: '分處', address: '' }],
                })
              }
              className="flex w-full items-center gap-2.5 px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              添加地址
            </button>
          </div>

          {/* 6. 名片夾公司排序簡稱 */}
          <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#18181b]">
            <p className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
              在名片夾中使用此公司名排序
            </p>
            <input
              value={draft.company_sort_name}
              onChange={(e) => onDraftChange({ ...draft, company_sort_name: e.target.value })}
              placeholder={
                draft.company_name
                  ? `留空則使用「${draft.company_name}」；可填簡稱如：昇恆昌`
                  : '輸入排序簡稱（選填）'
              }
              className="mt-1 w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
            />
          </div>

          {/* 7. 漸進展開：添加更多資訊 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#18181b]">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white">
                  <Plus className="h-3.5 w-3.5" />
                </span>
                添加更多資訊（社群、生日、喜好、備註）
              </span>
              {showMore ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showMore && (
              <div className="border-t border-slate-100 p-4 space-y-3.5 dark:border-white/10">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">網站</span>
                    <input
                      value={draft.website}
                      onChange={(e) => onDraftChange({ ...draft, website: e.target.value })}
                      placeholder="https://..."
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">認識場合</span>
                    <input
                      value={draft.met_at}
                      onChange={(e) => onDraftChange({ ...draft, met_at: e.target.value })}
                      placeholder="例：扶輪社例會、商展"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">產業分類</span>
                    <input
                      value={draft.industry_category}
                      onChange={(e) =>
                        onDraftChange({ ...draft, industry_category: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">引薦人</span>
                    <select
                      value={draft.referrer_id}
                      onChange={(e) => onDraftChange({ ...draft, referrer_id: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    >
                      <option value="">無引薦人</option>
                      {otherCards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name || c.english_name}（{c.company_name || '無公司'}）
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">生日</span>
                    <input
                      type="date"
                      value={draft.birthday}
                      onChange={(e) => onDraftChange({ ...draft, birthday: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                      <input
                        type="checkbox"
                        checked={!draft.birthday_year_known}
                        onChange={(e) =>
                          onDraftChange({
                            ...draft,
                            birthday_year_known: !e.target.checked,
                          })
                        }
                      />
                      僅記錄月／日
                    </span>
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">
                      個人喜好與送禮禁忌
                    </span>
                    <input
                      value={draft.personal_preferences}
                      onChange={(e) =>
                        onDraftChange({ ...draft, personal_preferences: e.target.value })
                      }
                      placeholder="例：偏好烏龍茶、不喝酒、吃素"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                  </label>
                </div>

                <SocialLinksEditor
                  value={draft.social_links}
                  onChange={(next) => onDraftChange({ ...draft, social_links: next })}
                />

                <label className="block text-xs">
                  <span className="font-medium text-slate-500 dark:text-zinc-400">置頂備註</span>
                  <textarea
                    rows={3}
                    value={draft.memo}
                    onChange={(e) => onDraftChange({ ...draft, memo: e.target.value })}
                    placeholder="記錄重要人脈背景、合作細節或提醒事項"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 8. 添加／更換背面 */}
          {hasReplaceHandler && (
            <button
              type="button"
              onClick={() => onOpenReplaceImage(card.front_image_url ? 'back' : 'front')}
              className="flex w-full items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#18181b] dark:text-zinc-200 dark:hover:bg-white/[0.04] cursor-pointer"
            >
              <Camera className="h-4 w-4 text-sky-500" />
              {card.back_image_url
                ? '更換名片正面／背面圖檔'
                : card.front_image_url
                  ? '添加背面名片圖檔'
                  : '補拍／上傳名片圖檔'}
            </button>
          )}

          {/* 9. 底部全寬紅色「刪除名片」按鈕 */}
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`確定要刪除「${displayName}」的名片嗎？`)) {
                void onDelete();
              }
            }}
            className="w-full rounded-2xl bg-rose-500 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-rose-600 transition cursor-pointer"
          >
            刪除名片
          </button>
        </div>
      </form>
    </main>
  );
}
