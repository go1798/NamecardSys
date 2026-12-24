import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Building2,
  Cake,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Expand,
  FlipHorizontal2,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Mic,
  Pencil,
  Phone,
  Plus,
  RotateCw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Unlink2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AddressEntry,
  CandidateCompany,
  CardRecord,
  ExtractedCardData,
  NoteType,
  PhoneEntry,
  PhoneType,
  SocialLinks,
  TagRecord,
} from '../types';
import type { CreateGiftPayload, UpdateGiftPayload } from '../services/api';
import { getGoogleMapsUrl, normalizeWebsiteUrl, PHONE_TYPE_LABEL } from '../utils/format';
import { formatBirthdayDisplay } from '../utils/birthday';
import { rotateWarpedImage, type PerspectiveWarpResult } from '../utils/opencvScanner';
import { ImageLightbox } from './ImageLightbox';
import { MoeaCompanyCard } from './MoeaCompanyCard';
import { NotesTimeline } from './NotesTimeline';
import { GiftsSection } from './GiftsSection';
import { SocialBrandIcon, SocialLinksEditor } from './SocialLinksEditor';
import { PerspectiveCropper } from './PerspectiveCropper';
import { LiveCameraScanner, type LiveCapturePayload } from './LiveCameraScanner';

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
  onPromoteIdentity?: (cardId: string, identityId: string) => Promise<void>;
  onSplitIdentity?: (cardId: string, identityId: string) => Promise<void>;
  onDeleteIdentity?: (cardId: string, identityId: string) => Promise<void>;
  onReplaceCardImage?: (
    cardId: string,
    imageBlob: Blob,
    dataUrl: string,
    side: 'front' | 'back',
    reanalyze: boolean
  ) => Promise<ExtractedCardData | null>;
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
  onPromoteIdentity,
  onSplitIdentity,
  onDeleteIdentity,
  onReplaceCardImage,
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
  const [showMoreInfo, setShowMoreInfo] = useState(false);

  // 建檔後更換／補拍名片圖檔狀態
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceSide, setReplaceSide] = useState<'front' | 'back'>('front');
  const [replaceReanalyze, setReplaceReanalyze] = useState(false);
  const [replaceCameraOpen, setReplaceCameraOpen] = useState(false);
  const [replaceCropSrc, setReplaceCropSrc] = useState<string | null>(null);
  const [replacingImage, setReplacingImage] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeIdentityId, setActiveIdentityId] = useState<string | null>(null);
  const [identityBusy, setIdentityBusy] = useState(false);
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
    phones: (card.phones ?? []).map((p) => ({ ...p, label: p.label ?? '' })) as PhoneEntry[],
    emails: [...(card.emails ?? [])] as string[],
    website: card.website ?? '',
    address: card.address ?? '',
    extra_addresses: (card.extra_addresses ?? []).map((a) => ({ ...a })) as AddressEntry[],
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
    setActiveIdentityId(null);
    setShowMoreInfo(false);
  }, [card.id]);

  const identities = useMemo(() => card.identities ?? [], [card.identities]);
  const activeIdentity = useMemo(
    () => (activeIdentityId ? identities.find((idn) => idn.id === activeIdentityId) ?? null : null),
    [identities, activeIdentityId]
  );

  useEffect(() => {
    if (activeIdentityId && !identities.some((idn) => idn.id === activeIdentityId)) {
      setActiveIdentityId(null);
    }
  }, [activeIdentityId, identities]);

  useEffect(() => {
    setPreviewSide('front');
  }, [activeIdentityId]);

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
      phones: (card.phones ?? []).map((p) => ({
        type: p.type,
        number: p.number,
        ext: p.ext ?? null,
        label: p.label ?? '',
      })),
      emails: [...(card.emails ?? [])],
      website: card.website ?? '',
      address: card.address ?? '',
      extra_addresses: (card.extra_addresses ?? []).map((a) => ({ ...a })),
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
    const cleanedPhones: PhoneEntry[] = editDraft.phones
      .filter((p) => p.number.trim().length > 0)
      .map((p) => ({
        type: p.type,
        number: p.number.trim(),
        ext: p.ext?.trim() || null,
        label: p.label?.trim() || null,
      }));
    const cleanedEmails = editDraft.emails.map((em) => em.trim()).filter(Boolean);
    const cleanedExtraAddresses: AddressEntry[] = editDraft.extra_addresses
      .filter((a) => a.address.trim().length > 0)
      .map((a) => ({
        label: a.label.trim() || '其他',
        address: a.address.trim(),
      }));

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
        phones: cleanedPhones,
        emails: cleanedEmails,
        website: editDraft.website.trim() || null,
        address: editDraft.address.trim() || null,
        extra_addresses: cleanedExtraAddresses,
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

  const commitReplacedImage = async (result: PerspectiveWarpResult) => {
    if (!onReplaceCardImage) return;
    setReplacingImage(true);
    setReplaceError(null);
    try {
      const extracted = await onReplaceCardImage(
        card.id,
        result.blob,
        result.dataUrl,
        replaceSide,
        replaceReanalyze
      );
      setPreviewSide(replaceSide);
      setReplaceCropSrc(null);
      setReplaceCameraOpen(false);
      setReplaceModalOpen(false);
      // 若勾選重跑 AI 且成功回傳，帶入缺少的欄位並開啟編輯讓使用者確認
      if (extracted) {
        setEditDraft({
          full_name: extracted.full_name || card.full_name || '',
          english_name: extracted.english_name || card.english_name || '',
          nickname: card.nickname ?? '',
          titles: (extracted.titles.length > 0 ? extracted.titles : card.titles).join(', '),
          department: extracted.department || card.department || '',
          company_name: extracted.company_name || card.company_name || '',
          company_tax_id: extracted.company_tax_id || card.company_tax_id || '',
          phones: (extracted.phones.length > 0 ? extracted.phones : card.phones).map((p) => ({
            ...p,
            label: p.label ?? '',
          })),
          emails: extracted.emails.length > 0 ? extracted.emails : card.emails,
          website: extracted.website || card.website || '',
          address: extracted.address || card.address || '',
          extra_addresses: (card.extra_addresses ?? []).map((a) => ({ ...a })),
          met_at: card.met_at ?? '',
          industry_category: extracted.industry_category || card.industry_category || '',
          referrer_id: card.referrer_id ?? '',
          birthday: card.birthday ?? '',
          birthday_year_known: card.birthday_year_known ?? true,
          personal_preferences: card.personal_preferences ?? '',
          memo: card.memo ?? '',
          social_links: {
            line: extracted.social_links?.line || card.social_links?.line || null,
            wechat: extracted.social_links?.wechat || card.social_links?.wechat || null,
            linkedin: extracted.social_links?.linkedin || card.social_links?.linkedin || null,
            facebook: card.social_links?.facebook ?? null,
            instagram: card.social_links?.instagram ?? null,
            whatsapp: card.social_links?.whatsapp ?? null,
          },
        });
        setEditing(true);
      }
    } catch (err) {
      setReplaceError(err instanceof Error ? err.message : '更換圖檔失敗');
    } finally {
      setReplacingImage(false);
    }
  };

  const handleReplaceFileChange = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReplaceCropSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleReplaceLiveCapture = (payload: LiveCapturePayload) => {
    setReplaceCameraOpen(false);
    if (payload.warped) {
      void commitReplacedImage(payload.warped);
    } else if (payload.rawDataUrl) {
      setReplaceCropSrc(payload.rawDataUrl);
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

  const activeFrontUrl = activeIdentity ? activeIdentity.front_image_url : card.front_image_url;
  const activeBackUrl = activeIdentity ? activeIdentity.back_image_url : card.back_image_url;
  const activeTitles = activeIdentity ? activeIdentity.titles : card.titles;
  const activeDepartment = activeIdentity ? activeIdentity.department : card.department;
  const activeCompanyName = activeIdentity
    ? activeIdentity.company_name || activeIdentity.company?.official_name || null
    : card.company_name || card.company?.official_name || null;
  const taxId = activeIdentity
    ? activeIdentity.company_tax_id || activeIdentity.company?.tax_id || null
    : card.company_tax_id || card.company?.tax_id || null;
  const activeWebsite = activeIdentity ? activeIdentity.website : card.website;
  const activeAddress = activeIdentity ? activeIdentity.address : card.address;
  const activeIndustry = activeIdentity ? activeIdentity.industry_category : card.industry_category;

  const activePhones = useMemo<PhoneEntry[]>(() => {
    if (!activeIdentity) return card.phones;
    const merged: PhoneEntry[] = [];
    const seen = new Set<string>();
    const addPhone = (p: PhoneEntry) => {
      const key = `${p.number.replace(/\D/g, '') || p.number}#${p.ext ?? ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      merged.push(p);
    };
    for (const p of activeIdentity.phones) addPhone(p);
    for (const p of card.phones) {
      if (p.type === 'mobile') addPhone(p);
    }
    return merged;
  }, [activeIdentity, card.phones]);

  const activeEmails = useMemo<string[]>(() => {
    if (!activeIdentity) return card.emails;
    return activeIdentity.emails.length > 0 ? activeIdentity.emails : card.emails;
  }, [activeIdentity, card.emails]);

  const activeImageUrl =
    previewSide === 'back' && activeBackUrl
      ? activeBackUrl
      : activeFrontUrl ?? null;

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
    if (!activeFrontUrl || !activeBackUrl) return;
    const t = e.touches[0];
    heroTouchRef.current = { x: t.clientX, y: t.clientY, active: true };
    setHeroSwipeOffset(0);
  };

  const handleHeroTouchMove = (e: React.TouchEvent) => {
    if (!heroTouchRef.current.active || !activeBackUrl) return;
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
    if (Math.abs(heroSwipeOffset) >= 28 && activeBackUrl) {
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
        {/* 多張身份名片切換器（同一人擁有多間公司或歷史名片時顯示） */}
        {identities.length > 0 && (
          <div className="rounded-2xl border border-indigo-500/25 bg-white p-3 shadow-xs dark:border-indigo-400/20 dark:bg-[#18181b]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                <Layers className="h-3.5 w-3.5" />
                名片身份 · 共 {identities.length + 1} 張
              </span>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveIdentityId(null)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  activeIdentity === null
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200'
                }`}
              >
                <span className="rounded bg-white/20 px-1 py-0.5 text-[10px] font-bold">
                  主身份
                </span>
                <span className="max-w-[160px] truncate">
                  {card.company_name || card.titles[0] || '主要名片'}
                </span>
              </button>

              {identities.map((idn) => {
                const isSelected = activeIdentity?.id === idn.id;
                const label =
                  idn.company_name ||
                  idn.company?.official_name ||
                  idn.titles[0] ||
                  '附屬名片';
                return (
                  <button
                    key={idn.id}
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setActiveIdentityId(idn.id);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200'
                    }`}
                  >
                    <span className="max-w-[160px] truncate">{label}</span>
                    {idn.is_historical && (
                      <span
                        className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        歷史
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeIdentity && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-white/10">
                <span className="text-slate-500 dark:text-zinc-400">附屬名片</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onPromoteIdentity && (
                    <button
                      type="button"
                      disabled={identityBusy}
                      onClick={async () => {
                        setIdentityBusy(true);
                        try {
                          await onPromoteIdentity(card.id, activeIdentity.id);
                          setActiveIdentityId(null);
                        } finally {
                          setIdentityBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      設為主身份
                    </button>
                  )}
                  {onSplitIdentity && (
                    <button
                      type="button"
                      disabled={identityBusy}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `確定要將「${activeIdentity.company_name || '此附屬名片'}」拆回為獨立聯絡人嗎？`
                          )
                        ) {
                          return;
                        }
                        setIdentityBusy(true);
                        try {
                          await onSplitIdentity(card.id, activeIdentity.id);
                          setActiveIdentityId(null);
                        } finally {
                          setIdentityBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
                    >
                      <Unlink2 className="h-3.5 w-3.5" />
                      拆回獨立聯絡人
                    </button>
                  )}
                  {onDeleteIdentity && (
                    <button
                      type="button"
                      disabled={identityBusy}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `確定要移除「${activeIdentity.company_name || '此附屬名片'}」嗎？`
                          )
                        ) {
                          return;
                        }
                        setIdentityBusy(true);
                        try {
                          await onDeleteIdentity(card.id, activeIdentity.id);
                          setActiveIdentityId(null);
                        } finally {
                          setIdentityBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      移除
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 高清名片正反面預覽 Hero（支援左右手勢滑動切換正反面＋點擊放大燈箱＋底部獨立操作列） */}
        {activeImageUrl ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10 dark:bg-[#18181b]">
            <div
              onTouchStart={handleHeroTouchStart}
              onTouchMove={handleHeroTouchMove}
              onTouchEnd={handleHeroTouchEnd}
              className="relative bg-zinc-950 touch-pan-y"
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
              {activeFrontUrl && activeBackUrl && (
                <div className="pointer-events-none absolute left-1/2 bottom-2.5 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 backdrop-blur">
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
            </div>

            {/* 圖片下方獨立工具列（手機舒適大按鈕，不遮擋名片內容） */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex flex-wrap items-center gap-1.5">
                {activeBackUrl && (
                  <button
                    type="button"
                    onClick={() => setPreviewSide((s) => (s === 'front' ? 'back' : 'front'))}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-100 cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-4 w-4 text-indigo-500" />
                    {previewSide === 'front' ? '背面' : '正面'}
                  </button>
                )}
                {!activeIdentity && (
                  <button
                    type="button"
                    disabled={rotatingImage}
                    onClick={() => void handleRotateSavedImage90()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/10 dark:text-zinc-100 cursor-pointer"
                    title="順時針旋轉 90° 並自動儲存"
                  >
                    {rotatingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RotateCw className="h-4 w-4" />
                    )}
                    轉 90°
                  </button>
                )}
                {!activeIdentity && onReplaceCardImage && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceSide(previewSide);
                      setReplaceError(null);
                      setReplaceReanalyze(false);
                      setReplaceModalOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    更換圖檔
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-100 cursor-pointer"
              >
                <Expand className="h-4 w-4" />
                放大
              </button>
            </div>
          </div>
        ) : (
          !activeIdentity &&
          onReplaceCardImage && (
            <button
              type="button"
              onClick={() => {
                setReplaceSide('front');
                setReplaceError(null);
                setReplaceReanalyze(false);
                setReplaceModalOpen(true);
              }}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white py-3.5 text-sm font-semibold text-indigo-600 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-white/15 dark:bg-[#18181b] dark:text-indigo-300 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              補拍／上傳名片圖檔
            </button>
          )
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

              {(activeTitles.length > 0 || activeDepartment) && (
                <p className="mt-1 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                  {activeTitles.join(' / ')}
                  {activeDepartment ? ` · ${activeDepartment}` : ''}
                </p>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-zinc-300">
                <Building2 className="h-4 w-4 text-slate-400 dark:text-zinc-500" />
                <span className="font-medium">
                  {activeCompanyName || '未填寫公司名稱'}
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

            {/* 快捷按鈕組（手機舒適大按鈕，電腦橫排精簡） */}
            <div className="grid w-full grid-cols-4 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateCard(card.id, { is_starred: !card.is_starred })}
                className={`inline-flex min-h-[42px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-xl sm:rounded-full border px-3 py-2 sm:py-1.5 text-xs font-semibold cursor-pointer transition ${
                  card.is_starred
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10'
                }`}
              >
                <Star
                  className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${
                    card.is_starred ? 'fill-amber-400 text-amber-400' : ''
                  }`}
                />
                {card.is_starred ? '已星標' : '星標'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (editing) {
                    setEditing(false);
                  } else {
                    setActiveIdentityId(null);
                    startEditing();
                  }
                }}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-xl sm:rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 sm:py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
              >
                {editing ? <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <Pencil className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
                {editing ? '取消' : '編輯'}
              </button>

              <button
                type="button"
                onClick={() => onExportSingleVcf(card)}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-xl sm:rounded-full border border-slate-200 bg-slate-50 px-3 py-2 sm:py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-indigo-500" />
                存通訊錄
              </button>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`確定要刪除「${card.full_name || '此張名片'}」嗎？`)) {
                    void onDeleteCard(card.id);
                  }
                }}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl sm:rounded-full border border-slate-200 bg-slate-50 px-3 py-2 sm:py-1.5 text-xs font-semibold text-slate-500 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-500 dark:border-white/10 dark:bg-white/5 cursor-pointer"
                title="刪除名片"
              >
                <Trash2 className="h-4 w-4" />
                <span className="sm:hidden">刪除</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenVoiceForCard(card.id)}
                className="col-span-2 sm:col-span-1 inline-flex min-h-[40px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-xl sm:rounded-full border border-sky-500/30 bg-sky-500/15 px-3 py-2 sm:py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                title="語音口述互動紀錄"
              >
                <Mic className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                語音記
              </button>

              {card.needs_review && (
                <button
                  type="button"
                  onClick={() => onUpdateCard(card.id, { needs_review: false })}
                  className="col-span-2 sm:col-span-1 inline-flex min-h-[40px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-xl sm:rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-2 sm:py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  完成複核
                </button>
              )}
            </div>
          </div>

          {card.needs_review && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                此名片標記為<strong>待複核</strong>，確認無誤後可點「完成複核」。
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
              {/* 動態聯絡電話（可自由新增多組並自訂標註） */}
              <div className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                    聯絡電話
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditDraft({
                        ...editDraft,
                        phones: [
                          ...editDraft.phones,
                          { type: 'mobile', number: '', ext: null, label: '' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    新增電話
                  </button>
                </div>
                {editDraft.phones.map((ph, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <select
                      value={ph.type}
                      onChange={(e) => {
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], type: e.target.value as PhoneType };
                        setEditDraft({ ...editDraft, phones: next });
                      }}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    >
                      <option value="mobile">手機</option>
                      <option value="office">公司</option>
                      <option value="fax">傳真</option>
                      <option value="other">其他</option>
                    </select>
                    <input
                      value={ph.label ?? ''}
                      onChange={(e) => {
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setEditDraft({ ...editDraft, phones: next });
                      }}
                      placeholder="標註(例:秘書/專線)"
                      className="col-span-8 sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <input
                      value={ph.number}
                      onChange={(e) => {
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], number: e.target.value };
                        setEditDraft({ ...editDraft, phones: next });
                      }}
                      placeholder="電話號碼"
                      className="col-span-7 sm:col-span-4 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <input
                      value={ph.ext ?? ''}
                      onChange={(e) => {
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], ext: e.target.value || null };
                        setEditDraft({ ...editDraft, phones: next });
                      }}
                      placeholder="分機"
                      className="col-span-3 sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-mono text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditDraft({
                          ...editDraft,
                          phones: editDraft.phones.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-2 sm:col-span-1 flex h-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* 動態 Email 列表 */}
              <div className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                    電子郵件
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditDraft({ ...editDraft, emails: [...editDraft.emails, ''] })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    新增信箱
                  </button>
                </div>
                {editDraft.emails.map((em, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="email"
                      value={em}
                      onChange={(e) => {
                        const next = [...editDraft.emails];
                        next[idx] = e.target.value;
                        setEditDraft({ ...editDraft, emails: next });
                      }}
                      placeholder="name@company.com"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditDraft({
                          ...editDraft,
                          emails: editDraft.emails.filter((_, i) => i !== idx),
                        })
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* 主地址 ＋ 多組附屬地址與標註 */}
              <div className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                    地址
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditDraft({
                        ...editDraft,
                        extra_addresses: [
                          ...editDraft.extra_addresses,
                          { label: '分處', address: '' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    新增地址
                  </button>
                </div>
                <input
                  value={editDraft.address}
                  onChange={(e) => setEditDraft({ ...editDraft, address: e.target.value })}
                  placeholder="主要地址（例：總公司地址）"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
                {editDraft.extra_addresses.map((addr, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      value={addr.label}
                      onChange={(e) => {
                        const next = [...editDraft.extra_addresses];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setEditDraft({ ...editDraft, extra_addresses: next });
                      }}
                      placeholder="標註(工廠/分處/收件)"
                      className="col-span-4 sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <input
                      value={addr.address}
                      onChange={(e) => {
                        const next = [...editDraft.extra_addresses];
                        next[idx] = { ...next[idx], address: e.target.value };
                        setEditDraft({ ...editDraft, extra_addresses: next });
                      }}
                      placeholder="完整地址"
                      className="col-span-6 sm:col-span-8 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditDraft({
                          ...editDraft,
                          extra_addresses: editDraft.extra_addresses.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-2 sm:col-span-1 flex h-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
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
                  {activePhones.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">未登錄電話</p>
                  ) : (
                    activePhones.map((phone, i) => (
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
                          {phone.label || PHONE_TYPE_LABEL[phone.type]}
                        </span>
                      </a>
                    ))
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    電子郵件與網站
                  </div>
                  {activeEmails.map((email, i) => (
                    <a
                      key={i}
                      href={`mailto:${email}`}
                      className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm text-slate-800 hover:border-indigo-400/60 transition truncate dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-100"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                      <span className="truncate">{maskValue(email)}</span>
                    </a>
                  ))}
                  {activeWebsite && (
                    <a
                      href={normalizeWebsiteUrl(activeWebsite)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm text-indigo-600 hover:border-indigo-400/60 transition truncate dark:border-white/10 dark:bg-white/[0.04] dark:text-indigo-400"
                    >
                      <Globe className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{activeWebsite}</span>
                    </a>
                  )}
                  {activeEmails.length === 0 && !activeWebsite && (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">未登錄 Email 或網站</p>
                  )}
                </div>
              </div>

              {/* 地址（主地址 ＋ 多組標註地址） */}
              {(activeAddress || (!activeIdentity && (card.extra_addresses?.length ?? 0) > 0)) && (
                <div className="space-y-1.5">
                  {activeAddress && (
                    <a
                      href={getGoogleMapsUrl(activeAddress)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-700 hover:border-emerald-400/60 transition dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <MapPin className="h-4 w-4 shrink-0 text-emerald-500" />
                        <span className="break-words">{activeAddress}</span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        地圖 →
                      </span>
                    </a>
                  )}
                  {!activeIdentity &&
                    (card.extra_addresses ?? []).map((item, idx) => (
                      <a
                        key={idx}
                        href={getGoogleMapsUrl(item.address)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-700 hover:border-emerald-400/60 transition dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MapPin className="h-4 w-4 shrink-0 text-emerald-500" />
                          <span className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300">
                            {item.label || '其他'}
                          </span>
                          <span className="break-words">{item.address}</span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          地圖 →
                        </span>
                      </a>
                    ))}
                </div>
              )}

              {/* 社群聯絡（基本資訊） */}
              {(card.social_links?.line ||
                card.social_links?.wechat ||
                card.social_links?.whatsapp ||
                card.social_links?.linkedin ||
                card.social_links?.facebook ||
                card.social_links?.instagram) && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  {card.social_links?.line && (
                    <button
                      type="button"
                      onClick={() => void handleCopySocial('line', card.social_links.line!)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#06C755]/15 px-2.5 py-1 font-semibold text-[#059642] hover:bg-[#06C755]/25 dark:text-[#4ade80] cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#07C160]/15 px-2.5 py-1 font-semibold text-[#069449] hover:bg-[#07C160]/25 dark:text-[#34d399] cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366]/15 px-2.5 py-1 font-semibold text-[#15803d] hover:bg-[#25D366]/25 dark:text-[#4ade80] cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0A66C2]/15 px-2.5 py-1 font-semibold text-[#0A66C2] dark:text-[#60a5fa] hover:underline"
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
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1877F2]/15 px-2.5 py-1 font-semibold text-[#1877F2] dark:text-[#60a5fa] hover:underline"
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
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#E1306C]/15 px-2.5 py-1 font-semibold text-[#db2777] dark:text-[#f472b6] hover:underline"
                    >
                      <SocialBrandIcon platform="instagram" className="h-3.5 w-3.5 shrink-0" />
                      IG: {card.social_links.instagram}
                    </a>
                  )}
                </div>
              )}

              {/* 更多資訊（可收合分區：生日、喜好、認識場合、產業、引薦人、備註） */}
              {(card.birthday ||
                card.met_at ||
                activeIndustry ||
                card.referrer ||
                card.personal_preferences ||
                card.memo) && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 dark:border-white/10 dark:bg-white/[0.03]">
                  <button
                    type="button"
                    onClick={() => setShowMoreInfo((v) => !v)}
                    className="flex min-h-[42px] w-full items-center justify-between px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <span>更多資訊</span>
                    {showMoreInfo ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </button>

                  {showMoreInfo && (
                    <div className="space-y-2.5 border-t border-slate-200/70 px-3.5 py-3 text-xs text-slate-600 dark:border-white/10 dark:text-zinc-300">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        {card.birthday && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-600 dark:text-rose-300">
                            <Cake className="h-3 w-3" />
                            生日：{formatBirthdayDisplay(card.birthday, card.birthday_year_known)}
                          </span>
                        )}
                        {card.met_at && (
                          <span>
                            <strong className="text-slate-800 dark:text-zinc-100">認識場合：</strong>
                            {card.met_at}
                          </span>
                        )}
                        {activeIndustry && (
                          <span>
                            <strong className="text-slate-800 dark:text-zinc-100">產業：</strong>
                            {activeIndustry}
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
                      </div>
                      {card.personal_preferences && (
                        <p>
                          <strong className="text-slate-800 dark:text-zinc-100">個人喜好：</strong>
                          {card.personal_preferences}
                        </p>
                      )}
                      {card.memo && (
                        <p className="whitespace-pre-wrap leading-relaxed">
                          <strong className="text-slate-800 dark:text-zinc-100">備註：</strong>
                          {card.memo}
                        </p>
                      )}
                    </div>
                  )}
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

        {/* 台灣經濟部商工登記情報卡（依選取的身份名片自動聯動切換該公司情報） */}
        <MoeaCompanyCard
          card={card}
          viewingIdentity={activeIdentity}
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
          frontUrl={activeFrontUrl}
          backUrl={activeBackUrl}
          side={previewSide}
          onSideChange={setPreviewSide}
          title={`${card.full_name || ''} ${activeCompanyName || ''}`.trim()}
          onClose={() => setLightboxOpen(false)}
        />
      )}

      {/* 建檔後更換／補拍名片圖檔彈窗 */}
      {replaceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => !replacingImage && setReplaceModalOpen(false)}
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
                disabled={replacingImage}
                onClick={() => {
                  setReplaceCropSrc(null);
                  setReplaceModalOpen(false);
                }}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {replaceError && (
              <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {replaceError}
              </div>
            )}

            {replaceCropSrc ? (
              <PerspectiveCropper
                imageSrc={replaceCropSrc}
                sideLabel={replaceSide === 'front' ? '名片正面' : '名片背面'}
                onCancel={() => setReplaceCropSrc(null)}
                onConfirm={(result) => void commitReplacedImage(result)}
              />
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 dark:bg-white/5">
                  <button
                    type="button"
                    onClick={() => setReplaceSide('front')}
                    className={`min-h-[42px] rounded-xl text-sm font-bold transition cursor-pointer ${
                      replaceSide === 'front'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                        : 'text-slate-500 dark:text-zinc-400'
                    }`}
                  >
                    名片正面
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplaceSide('back')}
                    className={`min-h-[42px] rounded-xl text-sm font-bold transition cursor-pointer ${
                      replaceSide === 'back'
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
                      checked={replaceReanalyze}
                      onChange={(e) => setReplaceReanalyze(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    換圖後重跑 AI 辨識並帶入編輯
                  </label>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={replacingImage}
                    onClick={() => setReplaceCameraOpen(true)}
                    className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    {replacingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    即時抓邊拍照
                  </button>
                  <button
                    type="button"
                    disabled={replacingImage}
                    onClick={() => replaceFileInputRef.current?.click()}
                    className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/10 dark:text-white cursor-pointer"
                  >
                    <ImageIcon className="h-4 w-4" />
                    從相簿選取
                  </button>
                </div>

                <input
                  ref={replaceFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleReplaceFileChange(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {replaceCameraOpen && (
        <LiveCameraScanner
          sideLabel={replaceSide === 'front' ? '名片正面' : '名片背面'}
          onCapture={handleReplaceLiveCapture}
          onClose={() => setReplaceCameraOpen(false)}
          onFallbackUpload={() => {
            setReplaceCameraOpen(false);
            replaceFileInputRef.current?.click();
          }}
        />
      )}
    </main>
  );
}
