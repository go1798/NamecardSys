import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Cake,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Expand,
  FlipHorizontal2,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Mic,
  Pencil,
  Phone,
  RotateCw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { CandidateCompany, CardRecord, NoteType, SocialLinks, TagRecord } from '../types';
import type { CreateGiftPayload, UpdateGiftPayload } from '../services/api';
import { getGoogleMapsUrl, normalizeWebsiteUrl, PHONE_TYPE_LABEL } from '../utils/format';
import { formatBirthdayDisplay } from '../utils/birthday';
import { rotateWarpedImage } from '../utils/opencvScanner';
import { ImageLightbox } from './ImageLightbox';
import { MoeaCompanyCard } from './MoeaCompanyCard';
import { NotesTimeline } from './NotesTimeline';
import { GiftsSection } from './GiftsSection';
import { SocialBrandIcon, SocialLinksEditor } from './SocialLinksEditor';

interface CardDetailProps {
  card: CardRecord;
  allCards: CardRecord[];
  allTags: TagRecord[];
  onUpdateCard: (id: string, patch: Partial<CardRecord> & { tag_ids?: string[] }) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  onSelectCandidate: (cardId: string, candidate: CandidateCompany) => Promise<void>;
  onResyncCompany: (cardId: string) => Promise<void>;
  onAddNote: (
    cardId: string,
    payload: {
      note_type: NoteType;
      content: string;
      event_date: string;
      next_followup_date: string | null;
    }
  ) => Promise<void>;
  onDeleteNote: (cardId: string, noteId: string) => Promise<void>;
  onAddGift: (cardId: string, payload: CreateGiftPayload) => Promise<void>;
  onUpdateGift: (cardId: string, giftId: string, payload: UpdateGiftPayload) => Promise<void>;
  onDeleteGift: (cardId: string, giftId: string) => Promise<void>;
  onOpenVoiceForCard: (cardId: string) => void;
  onExportSingleVcf: (card: CardRecord) => void;
  onSelectReferrerCard: (cardId: string) => void;
  privacyMasked?: boolean;
  isDemoMode?: boolean;
  openGiftFormHint?: boolean;
}

export function CardDetail({
  card,
  allCards,
  allTags,
  onUpdateCard,
  onDeleteCard,
  onSelectCandidate,
  onResyncCompany,
  onAddNote,
  onDeleteNote,
  onAddGift,
  onUpdateGift,
  onDeleteGift,
  onOpenVoiceForCard,
  onExportSingleVcf,
  onSelectReferrerCard,
  privacyMasked = false,
  isDemoMode = false,
  openGiftFormHint = false,
}: CardDetailProps) {
  const [copiedTaxId, setCopiedTaxId] = useState(false);
  const [copiedSocialKey, setCopiedSocialKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [rotatingImage, setRotatingImage] = useState(false);
  const [heroSwipeOffset, setHeroSwipeOffset] = useState(0);
  const heroTouchRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const justSwipedRef = useRef(false);

  const [editDraft, setEditDraft] = useState({
    full_name: card.full_name ?? '',
    english_name: card.english_name ?? '',
    nickname: card.nickname ?? '',
    titles: card.titles.join(', '),
    department: card.department ?? '',
    company_name: card.company_name ?? '',
    company_tax_id: card.company_tax_id ?? '',
    website: card.website ?? '',
    address: card.address ?? '',
    met_at: card.met_at ?? '',
    industry_category: card.industry_category ?? '',
    referrer_id: card.referrer_id ?? '',
    birthday: card.birthday ?? '',
    birthday_year_known: card.birthday_year_known ?? true,
    personal_preferences: card.personal_preferences ?? '',
    memo: card.memo ?? '',
    social_links: {
      line: card.social_links?.line ?? null,
      wechat: card.social_links?.wechat ?? null,
      linkedin: card.social_links?.linkedin ?? null,
      facebook: card.social_links?.facebook ?? null,
      instagram: card.social_links?.instagram ?? null,
      whatsapp: card.social_links?.whatsapp ?? null,
    } as SocialLinks,
  });

  useEffect(() => {
    setPreviewSide('front');
    setEditing(false);
    setEditError(null);
  }, [card.id]);

  const startEditing = () => {
    setEditError(null);
    setEditDraft({
      full_name: card.full_name ?? '',
      english_name: card.english_name ?? '',
      nickname: card.nickname ?? '',
      titles: card.titles.join(', '),
      department: card.department ?? '',
      company_name: card.company_name ?? '',
      company_tax_id: card.company_tax_id ?? '',
      website: card.website ?? '',
      address: card.address ?? '',
      met_at: card.met_at ?? '',
      industry_category: card.industry_category ?? '',
      referrer_id: card.referrer_id ?? '',
      birthday: card.birthday ?? '',
      birthday_year_known: card.birthday_year_known ?? true,
      personal_preferences: card.personal_preferences ?? '',
      memo: card.memo ?? '',
      social_links: {
        line: card.social_links?.line ?? null,
        wechat: card.social_links?.wechat ?? null,
        linkedin: card.social_links?.linkedin ?? null,
        facebook: card.social_links?.facebook ?? null,
        instagram: card.social_links?.instagram ?? null,
        whatsapp: card.social_links?.whatsapp ?? null,
      },
    });
    setEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingEdit) return;
    setSavingEdit(true);
    setEditError(null);
    const cleanedTaxId = editDraft.company_tax_id.replace(/\D/g, '');
    try {
      await onUpdateCard(card.id, {
        full_name: editDraft.full_name.trim() || null,
        english_name: editDraft.english_name.trim() || null,
        nickname: editDraft.nickname.trim() || null,
        titles: editDraft.titles
          .split(/[,，/]/)
          .map((s) => s.trim())
          .filter(Boolean),
        department: editDraft.department.trim() || null,
        company_name: editDraft.company_name.trim() || null,
        company_tax_id: cleanedTaxId.length === 8 ? cleanedTaxId : null,
        website: editDraft.website.trim() || null,
        address: editDraft.address.trim() || null,
        met_at: editDraft.met_at.trim() || null,
        industry_category: editDraft.industry_category.trim() || null,
        referrer_id: editDraft.referrer_id || null,
        birthday: editDraft.birthday || null,
        birthday_year_known: editDraft.birthday_year_known,
        personal_preferences: editDraft.personal_preferences.trim() || null,
        memo: editDraft.memo.trim() || null,
        social_links: {
          line: editDraft.social_links.line?.trim() || null,
          wechat: editDraft.social_links.wechat?.trim() || null,
          linkedin: editDraft.social_links.linkedin?.trim() || null,
          facebook: editDraft.social_links.facebook?.trim() || null,
          instagram: editDraft.social_links.instagram?.trim() || null,
          whatsapp: editDraft.social_links.whatsapp?.trim() || null,
        },
      });
      setEditing(false);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : '儲存名片變更失敗，請檢查網路連線後重試'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const maskValue = (val: string) => {
    if (!privacyMasked) return val;
    if (val.includes('@')) {
      const [u, d] = val.split('@');
      return `${u.slice(0, 2)}****@${d}`;
    }
    return val.length > 6 ? `${val.slice(0, 4)}***${val.slice(-2)}` : '****';
  };

  const taxId = card.company_tax_id || card.company?.tax_id || null;
  const activeImageUrl =
    previewSide === 'back' && card.back_image_url
      ? card.back_image_url
      : card.front_image_url ?? null;

  const handleCopyTaxId = async () => {
    if (!taxId) return;
    try {
      await navigator.clipboard.writeText(taxId);
      setCopiedTaxId(true);
      setTimeout(() => setCopiedTaxId(false), 1800);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleCopySocial = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedSocialKey(key);
      setTimeout(() => setCopiedSocialKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleHeroTouchStart = (e: React.TouchEvent) => {
    if (!card.front_image_url || !card.back_image_url) return;
    const t = e.touches[0];
    heroTouchRef.current = { x: t.clientX, y: t.clientY, active: true };
    setHeroSwipeOffset(0);
  };

  const handleHeroTouchMove = (e: React.TouchEvent) => {
    if (!heroTouchRef.current.active || !card.back_image_url) return;
    const t = e.touches[0];
    const dx = t.clientX - heroTouchRef.current.x;
    const dy = t.clientY - heroTouchRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      setHeroSwipeOffset(Math.max(-90, Math.min(90, dx * 0.65)));
    }
  };

  const handleHeroTouchEnd = () => {
    if (!heroTouchRef.current.active) return;
    heroTouchRef.current.active = false;
    if (Math.abs(heroSwipeOffset) >= 28 && card.back_image_url) {
      justSwipedRef.current = true;
      setPreviewSide((s) => (s === 'front' ? 'back' : 'front'));
      window.setTimeout(() => {
        justSwipedRef.current = false;
      }, 200);
    }
    setHeroSwipeOffset(0);
  };

  const handleRotateSavedImage90 = async () => {
    if (!activeImageUrl || rotatingImage) return;
    setRotatingImage(true);
    try {
      const rotated = await rotateWarpedImage(activeImageUrl, 90);
      if (previewSide === 'back' && card.back_image_url) {
        await onUpdateCard(card.id, { back_image_url: rotated.dataUrl });
      } else {
        await onUpdateCard(card.id, { front_image_url: rotated.dataUrl });
      }
    } finally {
      setRotatingImage(false);
    }
  };

  const handleToggleTag = async (tagId: string) => {
    const currentIds = card.tags.map((t) => t.id);
    const nextIds = currentIds.includes(tagId)
      ? currentIds.filter((id) => id !== tagId)
      : [...currentIds, tagId];
    await onUpdateCard(card.id, { tag_ids: nextIds });
  };

  const otherCards = allCards.filter((c) => c.id !== card.id);
  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white';

  return (
    <main className="h-full overflow-y-auto bg-[#f5f5f7] px-4 pt-4 pb-28 sm:px-6 sm:pt-6 dark:bg-[#0b0b0d]">
      <div className="mx-auto max-w-3xl space-y-4">
        {/* 高清名片正反面預覽 Hero（支援左右手勢滑動切換正反面＋點擊放大燈箱） */}
        {activeImageUrl && (
          <div
            onTouchStart={handleHeroTouchStart}
            onTouchMove={handleHeroTouchMove}
            onTouchEnd={handleHeroTouchEnd}
            className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-zinc-950 shadow-sm touch-pan-y dark:border-white/10"
          >
            <button
              type="button"
              onClick={() => {
                if (justSwipedRef.current) return;
                setLightboxOpen(true);
              }}
              className="group relative block w-full aspect-[5/3] max-h-[280px] cursor-zoom-in"
            >
              <img
                src={activeImageUrl}
                alt={card.full_name || '名片原圖'}
                style={{
                  transform: heroSwipeOffset ? `translateX(${heroSwipeOffset}px)` : undefined,
                  transition: heroSwipeOffset ? 'none' : 'transform 200ms ease-out',
                }}
                className="h-full w-full object-contain group-hover:scale-[1.01]"
              />
            </button>
            {card.front_image_url && card.back_image_url && (
              <div className="pointer-events-none absolute left-1/2 bottom-3 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 backdrop-blur">
                <span
                  className={`h-1.5 rounded-full transition-all ${
                    previewSide === 'front' ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                  }`}
                />
                <span
                  className={`h-1.5 rounded-full transition-all ${
                    previewSide === 'back' ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                  }`}
                />
              </div>
            )}
            <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
              <button
                type="button"
                disabled={rotatingImage}
                onClick={() => void handleRotateSavedImage90()}
                className="inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85 disabled:opacity-50 cursor-pointer"
                title="順時針旋轉 90° 並自動儲存"
              >
                {rotatingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCw className="h-3.5 w-3.5" />
                )}
                轉 90°
              </button>
              {card.back_image_url && (
                <button
                  type="button"
                  onClick={() => setPreviewSide((s) => (s === 'front' ? 'back' : 'front'))}
                  className="inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85 cursor-pointer"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  {previewSide === 'front' ? '切換背面' : '切換正面'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85 cursor-pointer"
              >
                <Expand className="h-3.5 w-3.5" />
                放大
              </button>
            </div>
          </div>
        )}

        {/* 聯絡人基本資料卡 */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#18181b]">
          {/* 頂部姓名與操作列 */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/10">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {card.full_name || card.english_name || '未命名聯絡人'}
                </h2>
                {card.english_name && card.full_name && (
                  <span className="text-base font-medium text-slate-400 dark:text-zinc-400">
                    {card.english_name}
                  </span>
                )}
                {card.nickname && (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                    {card.nickname}
                  </span>
                )}
                {card.ai_confidence !== null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      card.ai_confidence >= 0.75
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    AI {Math.round(card.ai_confidence * 100)}%
                  </span>
                )}
              </div>

              {(card.titles.length > 0 || card.department) && (
                <p className="mt-1 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                  {card.titles.join(' / ')}
                  {card.department ? ` · ${card.department}` : ''}
                </p>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-zinc-300">
                <Building2 className="h-4 w-4 text-slate-400 dark:text-zinc-500" />
                <span className="font-medium">
                  {card.company_name || card.company?.official_name || '未填寫公司名稱'}
                </span>
                {taxId && (
                  <button
                    type="button"
                    onClick={handleCopyTaxId}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
                    title="點擊一鍵複製統一編號"
                  >
                    統編 {taxId}
                    {copiedTaxId ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400 dark:text-zinc-500" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 快捷按鈕組 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateCard(card.id, { is_starred: !card.is_starred })}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer transition ${
                  card.is_starred
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    card.is_starred ? 'fill-amber-400 text-amber-400' : ''
                  }`}
                />
                {card.is_starred ? '已星標' : '星標'}
              </button>

              {card.needs_review && (
                <button
                  type="button"
                  onClick={() => onUpdateCard(card.id, { needs_review: false })}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  完成複核
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenVoiceForCard(card.id)}
                className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                title="語音口述互動紀錄"
              >
                <Mic className="h-3.5 w-3.5" />
                語音記
              </button>

              <button
                type="button"
                onClick={() => onExportSingleVcf(card)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-indigo-500" />
                .vcf
              </button>

              <button
                type="button"
                onClick={editing ? () => setEditing(false) : startEditing}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
              >
                {editing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                {editing ? '取消' : '編輯'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`確定要刪除「${card.full_name || '此張名片'}」嗎？`)) {
                    void onDeleteCard(card.id);
                  }
                }}
                className="rounded-full border border-slate-200 bg-slate-50 p-1.5 text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-500 dark:border-white/10 dark:bg-white/5 cursor-pointer"
                title="刪除名片"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {card.needs_review && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                此名片標記為<strong>待複核</strong>（低信心分數、多筆同名行號或疑似重複），確認無誤後可點「完成複核」。
              </span>
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSaveEdit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">姓名</span>
                <input
                  value={editDraft.full_name}
                  onChange={(e) => setEditDraft({ ...editDraft, full_name: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">英文名</span>
                <input
                  value={editDraft.english_name}
                  onChange={(e) => setEditDraft({ ...editDraft, english_name: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">暱稱</span>
                <input
                  value={editDraft.nickname}
                  onChange={(e) => setEditDraft({ ...editDraft, nickname: e.target.value })}
                  placeholder="例：陳董、阿明哥"
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">職稱</span>
                <input
                  value={editDraft.titles}
                  onChange={(e) => setEditDraft({ ...editDraft, titles: e.target.value })}
                  placeholder="多職稱以逗號分隔"
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">部門</span>
                <input
                  value={editDraft.department}
                  onChange={(e) => setEditDraft({ ...editDraft, department: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">公司名稱</span>
                <input
                  value={editDraft.company_name}
                  onChange={(e) => setEditDraft({ ...editDraft, company_name: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">統一編號</span>
                <input
                  value={editDraft.company_tax_id}
                  onChange={(e) => setEditDraft({ ...editDraft, company_tax_id: e.target.value })}
                  maxLength={8}
                  className={`${inputCls} font-mono`}
                />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="font-medium text-slate-500 dark:text-zinc-400">地址</span>
                <input
                  value={editDraft.address}
                  onChange={(e) => setEditDraft({ ...editDraft, address: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">網站</span>
                <input
                  value={editDraft.website}
                  onChange={(e) => setEditDraft({ ...editDraft, website: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">認識場合</span>
                <input
                  value={editDraft.met_at}
                  onChange={(e) => setEditDraft({ ...editDraft, met_at: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">產業分類</span>
                <input
                  value={editDraft.industry_category}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, industry_category: e.target.value })
                  }
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-500 dark:text-zinc-400">引薦人</span>
                <select
                  value={editDraft.referrer_id}
                  onChange={(e) => setEditDraft({ ...editDraft, referrer_id: e.target.value })}
                  className={inputCls}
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
                  value={editDraft.birthday}
                  onChange={(e) => setEditDraft({ ...editDraft, birthday: e.target.value })}
                  className={inputCls}
                />
                <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={!editDraft.birthday_year_known}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, birthday_year_known: !e.target.checked })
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
                  value={editDraft.personal_preferences}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, personal_preferences: e.target.value })
                  }
                  placeholder="例：偏好烏龍茶、不喝酒、吃素"
                  className={inputCls}
                />
              </label>
              {/* 單欄選擇式社群聯絡編輯器（含各軟體代表圖示） */}
              <SocialLinksEditor
                value={editDraft.social_links}
                onChange={(next) => setEditDraft({ ...editDraft, social_links: next })}
              />

              <label className="block text-xs sm:col-span-2">
                <span className="font-medium text-slate-500 dark:text-zinc-400">備註</span>
                <textarea
                  rows={3}
                  value={editDraft.memo}
                  onChange={(e) => setEditDraft({ ...editDraft, memo: e.target.value })}
                  placeholder="記錄重要人脈背景、合作細節或提醒事項"
                  className={inputCls}
                />
              </label>
              {editError && (
                <div className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => {
                    setEditError(null);
                    setEditing(false);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      儲存中...
                    </>
                  ) : (
                    '儲存變更'
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-4 space-y-4">
              {/* 聯絡電話 / Email / 網站 */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    聯絡電話
                  </div>
                  {card.phones.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">未登錄電話</p>
                  ) : (
                    card.phones.map((phone, i) => (
                      <a
                        key={i}
                        href={`tel:${phone.number.replace(/[^+\d]/g, '')}${phone.ext ? `,${phone.ext}` : ''}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm text-slate-800 hover:border-indigo-400/60 transition dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-100"
                      >
                        <span className="flex items-center gap-2 font-mono font-medium">
                          <Phone className="h-3.5 w-3.5 text-emerald-500" />
                          {maskValue(phone.number)}
                          {phone.ext && (
                            <span className="text-xs text-slate-400 dark:text-zinc-400">
                              #{phone.ext}
                            </span>
                          )}
                        </span>
                        <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300">
                          {PHONE_TYPE_LABEL[phone.type]}
                        </span>
                      </a>
                    ))
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    電子郵件與網站
                  </div>
                  {card.emails.map((email, i) => (
                    <a
                      key={i}
                      href={`mailto:${email}`}
                      className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm text-slate-800 hover:border-indigo-400/60 transition truncate dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-100"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                      <span className="truncate">{maskValue(email)}</span>
                    </a>
                  ))}
                  {card.website && (
                    <a
                      href={normalizeWebsiteUrl(card.website)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm text-indigo-600 hover:border-indigo-400/60 transition truncate dark:border-white/10 dark:bg-white/[0.04] dark:text-indigo-400"
                    >
                      <Globe className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{card.website}</span>
                    </a>
                  )}
                  {card.emails.length === 0 && !card.website && (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">未登錄 Email 或網站</p>
                  )}
                </div>
              </div>

              {/* 地址 */}
              {card.address && (
                <a
                  href={getGoogleMapsUrl(card.address)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-700 hover:border-emerald-400/60 transition dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200"
                >
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-emerald-500" />
                    {card.address}
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    地圖 →
                  </span>
                </a>
              )}

              {/* 生日 / 認識場合 / 產業 / 引薦人 / 社群 */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-600 dark:text-zinc-400">
                {card.birthday && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-600 dark:text-rose-300">
                    <Cake className="h-3 w-3" />
                    生日：{formatBirthdayDisplay(card.birthday, card.birthday_year_known)}
                  </span>
                )}
                {card.met_at && (
                  <span>
                    <strong className="text-slate-800 dark:text-zinc-200">認識場合：</strong>
                    {card.met_at}
                  </span>
                )}
                {card.industry_category && (
                  <span>
                    <strong className="text-slate-800 dark:text-zinc-200">產業：</strong>
                    {card.industry_category}
                  </span>
                )}
                {card.referrer && (
                  <button
                    type="button"
                    onClick={() => onSelectReferrerCard(card.referrer!.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer"
                  >
                    <UserPlus className="h-3 w-3" />
                    引薦人：{card.referrer.full_name}
                  </button>
                )}
                {card.social_links?.line && (
                  <button
                    type="button"
                    onClick={() => void handleCopySocial('line', card.social_links.line!)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#06C755]/15 px-2.5 py-0.5 font-semibold text-[#059642] hover:bg-[#06C755]/25 dark:text-[#4ade80] cursor-pointer"
                    title="點擊複製 LINE ID"
                  >
                    <SocialBrandIcon platform="line" className="h-3.5 w-3.5 shrink-0" />
                    LINE: {card.social_links.line}
                    {copiedSocialKey === 'line' && <Check className="h-3 w-3" />}
                  </button>
                )}
                {card.social_links?.wechat && (
                  <button
                    type="button"
                    onClick={() => void handleCopySocial('wechat', card.social_links.wechat!)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#07C160]/15 px-2.5 py-0.5 font-semibold text-[#069449] hover:bg-[#07C160]/25 dark:text-[#34d399] cursor-pointer"
                    title="點擊複製 WeChat ID"
                  >
                    <SocialBrandIcon platform="wechat" className="h-3.5 w-3.5 shrink-0" />
                    WeChat: {card.social_links.wechat}
                    {copiedSocialKey === 'wechat' && <Check className="h-3 w-3" />}
                  </button>
                )}
                {card.social_links?.whatsapp && (
                  <button
                    type="button"
                    onClick={() => void handleCopySocial('whatsapp', card.social_links.whatsapp!)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366]/15 px-2.5 py-0.5 font-semibold text-[#15803d] hover:bg-[#25D366]/25 dark:text-[#4ade80] cursor-pointer"
                    title="點擊複製 WhatsApp"
                  >
                    <SocialBrandIcon platform="whatsapp" className="h-3.5 w-3.5 shrink-0" />
                    WhatsApp: {card.social_links.whatsapp}
                    {copiedSocialKey === 'whatsapp' && <Check className="h-3 w-3" />}
                  </button>
                )}
                {card.social_links?.linkedin && (
                  <a
                    href={normalizeWebsiteUrl(card.social_links.linkedin)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0A66C2]/15 px-2.5 py-0.5 font-semibold text-[#0A66C2] dark:text-[#60a5fa] hover:underline"
                  >
                    <SocialBrandIcon platform="linkedin" className="h-3.5 w-3.5 shrink-0" />
                    LinkedIn
                  </a>
                )}
                {card.social_links?.facebook && (
                  <a
                    href={
                      /^https?:\/\//i.test(card.social_links.facebook) ||
                      card.social_links.facebook.includes('.')
                        ? normalizeWebsiteUrl(card.social_links.facebook)
                        : `https://www.facebook.com/${encodeURIComponent(card.social_links.facebook.replace(/^@/, ''))}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1877F2]/15 px-2.5 py-0.5 font-semibold text-[#1877F2] dark:text-[#60a5fa] hover:underline"
                  >
                    <SocialBrandIcon platform="facebook" className="h-3.5 w-3.5 shrink-0" />
                    Facebook
                  </a>
                )}
                {card.social_links?.instagram && (
                  <a
                    href={
                      /^https?:\/\//i.test(card.social_links.instagram) ||
                      card.social_links.instagram.includes('.')
                        ? normalizeWebsiteUrl(card.social_links.instagram)
                        : `https://www.instagram.com/${encodeURIComponent(card.social_links.instagram.replace(/^@/, ''))}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#E1306C]/15 px-2.5 py-0.5 font-semibold text-[#db2777] dark:text-[#f472b6] hover:underline"
                  >
                    <SocialBrandIcon platform="instagram" className="h-3.5 w-3.5 shrink-0" />
                    IG: {card.social_links.instagram}
                  </a>
                )}
              </div>

              {/* 備註 */}
              {card.memo && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                  <span className="font-bold text-slate-800 dark:text-zinc-100">備註：</span>
                  {card.memo}
                </div>
              )}

              {/* 標籤點選區 */}
              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-white/10">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-zinc-500 mr-1">
                  <Tag className="h-3.5 w-3.5" />
                  分組標籤：
                </span>
                {allTags.map((tag) => {
                  const assigned = card.tags.some((t) => t.id === tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => void handleToggleTag(tag.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition cursor-pointer ${
                        assigned
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tag.color }}
                      />
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 台灣經濟部商工登記情報卡 */}
        <MoeaCompanyCard
          card={card}
          onSelectCandidate={(cand) => onSelectCandidate(card.id, cand)}
          onResync={() => onResyncCompany(card.id)}
        />

        {/* 收送禮往來紀錄與個人喜好 */}
        <GiftsSection
          key={`${card.id}-${openGiftFormHint ? 'open' : 'std'}`}
          gifts={card.gifts ?? []}
          preferences={card.personal_preferences}
          isDemoMode={isDemoMode}
          defaultOpenForm={openGiftFormHint}
          defaultOccasion={openGiftFormHint ? '生日' : '中秋'}
          onAddGift={(payload) => onAddGift(card.id, payload)}
          onUpdateGift={(giftId, payload) => onUpdateGift(card.id, giftId, payload)}
          onDeleteGift={(giftId) => onDeleteGift(card.id, giftId)}
        />

        {/* 互動跟進紀錄時間軸 */}
        <NotesTimeline
          notes={card.notes}
          onAddNote={(payload) => onAddNote(card.id, payload)}
          onDeleteNote={(noteId) => onDeleteNote(card.id, noteId)}
        />
      </div>

      {lightboxOpen && (
        <ImageLightbox
          frontUrl={card.front_image_url}
          backUrl={card.back_image_url}
          side={previewSide}
          onSideChange={setPreviewSide}
          title={`${card.full_name || ''} ${card.company_name || ''}`.trim()}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </main>
  );
}
