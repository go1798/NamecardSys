import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Cake,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Expand,
  FileText,
  FlipHorizontal2,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  RotateCw,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Unlink2,
  UserPlus,
  Users,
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
import { resolveSocialLinkUrl } from '../utils/socialLinkUrl';
import { formatBirthdayDisplay } from '../utils/birthday';
import { rotateWarpedImage, type PerspectiveWarpResult } from '../utils/opencvScanner';
import { ImageLightbox } from './ImageLightbox';
import { MoeaCompanyCard } from './MoeaCompanyCard';
import { NotesTimeline } from './NotesTimeline';
import { GiftsSection } from './GiftsSection';
import { SocialBrandIcon, SocialLinksEditor } from './SocialLinksEditor';
import { PerspectiveCropper } from './PerspectiveCropper';
import { LiveCameraScanner, type LiveCapturePayload } from './LiveCameraScanner';
import { ContactShareSheet } from './ContactShareSheet';
import { CardNotesDrawer } from './CardNotesDrawer';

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

type DetailTab = 'basic' | 'business';

const AVATAR_GRADIENTS = [
  'from-amber-400 via-orange-500 to-rose-500',
  'from-sky-400 via-blue-500 to-indigo-600',
  'from-emerald-400 via-teal-500 to-cyan-600',
  'from-violet-400 via-purple-500 to-fuchsia-600',
  'from-rose-400 via-pink-500 to-purple-500',
];

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % AVATAR_GRADIENTS.length;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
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
  const [detailTab, setDetailTab] = useState<DetailTab>(openGiftFormHint ? 'business' : 'basic');
  const [copiedTaxId, setCopiedTaxId] = useState(false);
  const [copiedPhoneIdx, setCopiedPhoneIdx] = useState<number | null>(null);
  const [copiedSocialKey, setCopiedSocialKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editShowMore, setEditShowMore] = useState(false);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [rotatingImage, setRotatingImage] = useState(false);
  const [showMoreInfo, setShowMoreInfo] = useState(false);

  // 新版詳情頁互動彈層狀態
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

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
    company_sort_name: card.company_sort_name ?? '',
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
    setEditShowMore(false);
    setActiveIdentityId(null);
    setShowMoreInfo(false);
    setContactMenuOpen(false);
    setMoreMenuOpen(false);
    setGroupPickerOpen(false);
    setNotesDrawerOpen(false);
    setShareSheetOpen(false);
    setDetailTab(openGiftFormHint ? 'business' : 'basic');
  }, [card.id, openGiftFormHint]);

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
    setContactMenuOpen(false);
    setMoreMenuOpen(false);
    setEditShowMore(false);
    setEditDraft({
      full_name: card.full_name ?? '',
      english_name: card.english_name ?? '',
      nickname: card.nickname ?? '',
      titles: card.titles.join(', '),
      department: card.department ?? '',
      company_name: card.company_name ?? '',
      company_sort_name: card.company_sort_name ?? '',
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

  const handleSaveEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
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
        company_sort_name: editDraft.company_sort_name.trim() || null,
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
      if (extracted) {
        setEditDraft({
          full_name: extracted.full_name || card.full_name || '',
          english_name: extracted.english_name || card.english_name || '',
          nickname: card.nickname ?? '',
          titles: (extracted.titles.length > 0 ? extracted.titles : card.titles).join(', '),
          department: extracted.department || card.department || '',
          company_name: extracted.company_name || card.company_name || '',
          company_sort_name: card.company_sort_name ?? '',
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
    previewSide === 'back' && activeBackUrl ? activeBackUrl : activeFrontUrl ?? null;

  const handleCopyTaxId = async () => {
    if (!taxId) return;
    try {
      await navigator.clipboard.writeText(taxId);
      setCopiedTaxId(true);
      setTimeout(() => setCopiedTaxId(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyPhone = async (idx: number, num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedPhoneIdx(idx);
      setTimeout(() => setCopiedPhoneIdx(null), 1600);
    } catch {
      // ignore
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
  const displayName = card.full_name || card.english_name || '未命名聯絡人';
  const avatarChar = displayName.trim().slice(0, 1);
  const avatarGradient = getAvatarGradient(card.id || displayName);

  // 最新備註預覽文字（對齊圖 1 的「備註：... >」）
  const latestNotePreview = useMemo(() => {
    if (card.notes.length > 0) {
      const latest = card.notes[0];
      return `${latest.event_date} ${latest.content}`;
    }
    if (card.memo) return card.memo;
    const dateStr = card.created_at ? card.created_at.slice(0, 10) : '';
    return card.met_at ? `${dateStr} 認識於：${card.met_at}` : `${dateStr} 名片建檔`;
  }, [card.notes, card.memo, card.created_at, card.met_at]);

  // 工商交流頁籤徽章總數
  const businessBadgeCount = (card.gifts?.length ?? 0) + card.notes.length;

  const hasAnyContact =
    activePhones.length > 0 ||
    activeEmails.length > 0 ||
    Boolean(card.social_links?.line) ||
    Boolean(card.social_links?.whatsapp) ||
    Boolean(activeAddress);

  // =========================================================================
  // 編輯模式：頂部原圖固定釘選對照 ＋ 極簡行內輸入表單（對齊參考圖 2 & 3）
  // =========================================================================
  if (editing) {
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
            disabled={savingEdit}
            onClick={() => {
              setEditError(null);
              setEditing(false);
            }}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 dark:text-zinc-300 dark:hover:text-white cursor-pointer"
          >
            取消
          </button>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">編輯名片</h2>
          <button
            type="button"
            disabled={savingEdit}
            onClick={() => void handleSaveEdit()}
            className="inline-flex items-center gap-1 rounded-full bg-sky-500 px-4 py-1.5 text-sm font-bold text-white shadow-xs hover:bg-sky-600 disabled:opacity-55 cursor-pointer"
          >
            {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            保存
          </button>
        </div>

        {/* 固定釘選在頂部的原圖對照區（下方表單捲動時，原圖常駐不動！） */}
        {editImageUrl && (
          <div className="shrink-0 border-b border-slate-200/80 bg-[#111114] px-4 py-2.5 dark:border-white/10">
            <div className="mx-auto max-w-2xl">
              <div
                onTouchStart={handleHeroTouchStart}
                onTouchMove={handleHeroTouchMove}
                onTouchEnd={handleHeroTouchEnd}
                className="relative overflow-hidden rounded-xl bg-black/80 touch-pan-y"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (justSwipedRef.current) return;
                    setLightboxOpen(true);
                  }}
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

                {/* 原圖浮動小操作（切換正反面 / 放大） */}
                <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
                  {card.back_image_url && (
                    <button
                      type="button"
                      onClick={() => setPreviewSide((s) => (s === 'front' ? 'back' : 'front'))}
                      className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85 cursor-pointer"
                    >
                      <FlipHorizontal2 className="h-3 w-3" />
                      {previewSide === 'front' ? '看背面' : '看正面'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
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
          onSubmit={(e) => void handleSaveEdit(e)}
          className="flex-1 overflow-y-auto px-4 pt-4 pb-28 sm:px-6"
        >
          <div className="mx-auto max-w-2xl space-y-4">
            {editError && (
              <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            {/* 1. 姓名 / 英文名 / 暱稱 */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  姓名
                </span>
                <input
                  value={editDraft.full_name}
                  onChange={(e) => setEditDraft({ ...editDraft, full_name: e.target.value })}
                  placeholder="輸入中文姓名"
                  className={inlineInputCls}
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  英文名
                </span>
                <input
                  value={editDraft.english_name}
                  onChange={(e) => setEditDraft({ ...editDraft, english_name: e.target.value })}
                  placeholder="例：Crystal Kuo"
                  className={inlineInputCls}
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  暱稱
                </span>
                <input
                  value={editDraft.nickname}
                  onChange={(e) => setEditDraft({ ...editDraft, nickname: e.target.value })}
                  placeholder="例：陳董、阿明哥"
                  className={inlineInputCls}
                />
              </div>
            </div>

            {/* 2. 聯絡電話（對齊參考圖 2 藍色左標 ＋ 行內輸入 ＋ 添加電話） */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              {editDraft.phones.map((ph, idx) => (
                <div key={idx} className="px-4 py-2.5 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <select
                      value={ph.type}
                      onChange={(e) => {
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], type: e.target.value as PhoneType };
                        setEditDraft({ ...editDraft, phones: next });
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
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], number: e.target.value };
                        setEditDraft({ ...editDraft, phones: next });
                      }}
                      placeholder="電話號碼"
                      className={`${inlineInputCls} font-mono`}
                    />
                    <input
                      value={ph.ext ?? ''}
                      onChange={(e) => {
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], ext: e.target.value || null };
                        setEditDraft({ ...editDraft, phones: next });
                      }}
                      placeholder="#分機"
                      className="w-16 shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-xs font-mono text-slate-700 focus:outline-none dark:bg-white/5 dark:text-zinc-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditDraft({
                          ...editDraft,
                          phones: editDraft.phones.filter((_, i) => i !== idx),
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
                        const next = [...editDraft.phones];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setEditDraft({ ...editDraft, phones: next });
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
                  setEditDraft({
                    ...editDraft,
                    phones: [
                      ...editDraft.phones,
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

            {/* 3. 電子信箱（藍色左標 ＋ 添加信箱） */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
              {editDraft.emails.map((em, idx) => (
                <div key={idx} className="flex items-center gap-2 px-4 py-3">
                  <span className="w-20 shrink-0 text-xs font-bold text-sky-600 dark:text-sky-400">
                    {idx === 0 ? '工作信箱' : `信箱 ${idx + 1}`}
                  </span>
                  <input
                    type="email"
                    value={em}
                    onChange={(e) => {
                      const next = [...editDraft.emails];
                      next[idx] = e.target.value;
                      setEditDraft({ ...editDraft, emails: next });
                    }}
                    placeholder="name@company.com"
                    className={inlineInputCls}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditDraft({
                        ...editDraft,
                        emails: editDraft.emails.filter((_, i) => i !== idx),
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
                  setEditDraft({ ...editDraft, emails: [...editDraft.emails, ''] })
                }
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
                  value={editDraft.company_name}
                  onChange={(e) => setEditDraft({ ...editDraft, company_name: e.target.value })}
                  placeholder="公司或商號名稱"
                  className={inlineInputCls}
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  部門
                </span>
                <input
                  value={editDraft.department}
                  onChange={(e) => setEditDraft({ ...editDraft, department: e.target.value })}
                  placeholder="部門名稱"
                  className={inlineInputCls}
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  職位
                </span>
                <input
                  value={editDraft.titles}
                  onChange={(e) => setEditDraft({ ...editDraft, titles: e.target.value })}
                  placeholder="多職稱請用逗號分隔"
                  className={inlineInputCls}
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  統一編號
                </span>
                <input
                  value={editDraft.company_tax_id}
                  onChange={(e) => setEditDraft({ ...editDraft, company_tax_id: e.target.value })}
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
                  value={editDraft.address}
                  onChange={(e) => setEditDraft({ ...editDraft, address: e.target.value })}
                  placeholder="公司或聯絡地址"
                  className={inlineInputCls}
                />
              </div>
              {editDraft.extra_addresses.map((addr, idx) => (
                <div key={idx} className="flex items-center gap-2 px-4 py-2.5">
                  <input
                    value={addr.label}
                    onChange={(e) => {
                      const next = [...editDraft.extra_addresses];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setEditDraft({ ...editDraft, extra_addresses: next });
                    }}
                    placeholder="標註"
                    className="w-20 shrink-0 bg-transparent text-xs font-bold text-sky-600 focus:outline-none dark:text-sky-400"
                  />
                  <input
                    value={addr.address}
                    onChange={(e) => {
                      const next = [...editDraft.extra_addresses];
                      next[idx] = { ...next[idx], address: e.target.value };
                      setEditDraft({ ...editDraft, extra_addresses: next });
                    }}
                    placeholder="完整地址"
                    className={inlineInputCls}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditDraft({
                        ...editDraft,
                        extra_addresses: editDraft.extra_addresses.filter((_, i) => i !== idx),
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
                  setEditDraft({
                    ...editDraft,
                    extra_addresses: [
                      ...editDraft.extra_addresses,
                      { label: '分處', address: '' },
                    ],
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

            {/* 6. 在名片夾中使用此公司名排序（對應圖 3 優化 6） */}
            <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#18181b]">
              <p className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
                在名片夾中使用此公司名排序
              </p>
              <input
                value={editDraft.company_sort_name}
                onChange={(e) =>
                  setEditDraft({ ...editDraft, company_sort_name: e.target.value })
                }
                placeholder={
                  editDraft.company_name
                    ? `留空則使用「${editDraft.company_name}」；可填簡稱如：昇恆昌`
                    : '輸入排序簡稱（選填）'
                }
                className="mt-1 w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
              />
            </div>

            {/* 7. 漸進展開：添加更多資訊（網站、社群、認識場合、產業、引薦人、生日、喜好、備註） */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#18181b]">
              <button
                type="button"
                onClick={() => setEditShowMore((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/[0.03] cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                  添加更多資訊（社群、生日、喜好、備註）
                </span>
                {editShowMore ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              {editShowMore && (
                <div className="border-t border-slate-100 p-4 space-y-3.5 dark:border-white/10">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-xs">
                      <span className="font-medium text-slate-500 dark:text-zinc-400">網站</span>
                      <input
                        value={editDraft.website}
                        onChange={(e) => setEditDraft({ ...editDraft, website: e.target.value })}
                        placeholder="https://..."
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-medium text-slate-500 dark:text-zinc-400">認識場合</span>
                      <input
                        value={editDraft.met_at}
                        onChange={(e) => setEditDraft({ ...editDraft, met_at: e.target.value })}
                        placeholder="例：扶輪社例會、商展"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-medium text-slate-500 dark:text-zinc-400">產業分類</span>
                      <input
                        value={editDraft.industry_category}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, industry_category: e.target.value })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-medium text-slate-500 dark:text-zinc-400">引薦人</span>
                      <select
                        value={editDraft.referrer_id}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, referrer_id: e.target.value })
                        }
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
                        value={editDraft.birthday}
                        onChange={(e) => setEditDraft({ ...editDraft, birthday: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                      <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        <input
                          type="checkbox"
                          checked={!editDraft.birthday_year_known}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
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
                        value={editDraft.personal_preferences}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, personal_preferences: e.target.value })
                        }
                        placeholder="例：偏好烏龍茶、不喝酒、吃素"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                      />
                    </label>
                  </div>

                  <SocialLinksEditor
                    value={editDraft.social_links}
                    onChange={(next) => setEditDraft({ ...editDraft, social_links: next })}
                  />

                  <label className="block text-xs">
                    <span className="font-medium text-slate-500 dark:text-zinc-400">置頂備註</span>
                    <textarea
                      rows={3}
                      value={editDraft.memo}
                      onChange={(e) => setEditDraft({ ...editDraft, memo: e.target.value })}
                      placeholder="記錄重要人脈背景、合作細節或提醒事項"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* 8. 添加／更換背面（對應圖 3） */}
            {onReplaceCardImage && (
              <button
                type="button"
                onClick={() => {
                  setReplaceSide(card.front_image_url ? 'back' : 'front');
                  setReplaceError(null);
                  setReplaceReanalyze(false);
                  setReplaceModalOpen(true);
                }}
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
                  void onDeleteCard(card.id);
                }
              }}
              className="w-full rounded-2xl bg-rose-500 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-rose-600 transition cursor-pointer"
            >
              刪除名片
            </button>
          </div>
        </form>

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

        {/* 更換／補拍名片圖檔彈窗（編輯模式內也直接可用） */}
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

  // =========================================================================
  // 檢視模式：選項 A 可滑動清晰名片卡 ＋ 四顆大圓鈕 ＋ 雙頁籤（基本資訊｜工商交流）
  // =========================================================================
  return (
    <main
      className="h-full overflow-y-auto bg-[#f5f5f7] px-4 pt-4 pb-28 sm:px-6 sm:pt-5 dark:bg-[#0b0b0d]"
      onClick={() => {
        if (contactMenuOpen) setContactMenuOpen(false);
        if (moreMenuOpen) setMoreMenuOpen(false);
      }}
    >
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

        {/* 選項 A：高清名片正反面預覽 Hero（支援左右手勢滑動切換正反面＋點擊放大） */}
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
                className="group relative block w-full aspect-[5/3] max-h-[260px] cursor-zoom-in"
              >
                <img
                  src={activeImageUrl}
                  alt={displayName}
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

            {/* 圖片下方簡潔工具列 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex flex-wrap items-center gap-1.5">
                {activeBackUrl && (
                  <button
                    type="button"
                    onClick={() => setPreviewSide((s) => (s === 'front' ? 'back' : 'front'))}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-100 cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5 text-sky-500" />
                    {previewSide === 'front' ? '背面' : '正面'}
                  </button>
                )}
                {!activeIdentity && (
                  <button
                    type="button"
                    disabled={rotatingImage}
                    onClick={() => void handleRotateSavedImage90()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/10 dark:text-zinc-100 cursor-pointer"
                    title="順時針旋轉 90° 並自動儲存"
                  >
                    {rotatingImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCw className="h-3.5 w-3.5" />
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
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-500/20 dark:text-sky-300 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    更換圖檔
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-100 cursor-pointer"
              >
                <Expand className="h-3.5 w-3.5" />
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
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white py-3 text-xs font-semibold text-sky-600 hover:border-sky-400 hover:bg-sky-50/40 dark:border-white/15 dark:bg-[#18181b] dark:text-sky-300 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              補拍／上傳名片圖檔
            </button>
          )
        )}

        {/* 主卡片：姓名抬頭 ＋ 星標/更多 ＋ 四顆大圓鈕 ＋ 雙頁籤（基本資訊｜工商交流） */}
        <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-white/10 dark:bg-[#18181b]">
          {/* 頂部聯絡人抬頭與漸層姓氏頭像 */}
          <div className="px-5 pt-5 pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    {displayName}
                  </h2>
                  {card.english_name && card.full_name && (
                    <span className="text-sm font-medium text-slate-400 dark:text-zinc-400">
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
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        card.ai_confidence >= 0.75
                          ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                      }`}
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      {Math.round(card.ai_confidence * 100)}%
                    </span>
                  )}
                </div>

                <p className="mt-1 text-sm text-slate-600 dark:text-zinc-300">
                  {activeCompanyName || '未填寫公司名稱'}
                  {activeTitles.length > 0 && (
                    <span className="text-slate-500 dark:text-zinc-400">
                      {' '}
                      · {activeTitles.join(' / ')}
                    </span>
                  )}
                  {activeDepartment && (
                    <span className="text-slate-400 dark:text-zinc-500"> · {activeDepartment}</span>
                  )}
                </p>

                {taxId && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyTaxId}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
                      title="點擊一鍵複製統一編號"
                    >
                      統編 {taxId}
                      {copiedTaxId ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3 text-slate-400" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* 右上角：星標 ＋ 更多（•••）＋ 圓形漸層頭像 */}
              <div className="relative flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateCard(card.id, { is_starred: !card.is_starred })}
                  title={card.is_starred ? '取消星標' : '加入重點星標'}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Star
                    className={`h-5 w-5 ${
                      card.is_starred ? 'fill-amber-400 text-amber-400' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setContactMenuOpen(false);
                    setMoreMenuOpen((v) => !v);
                  }}
                  title="更多操作"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/10 cursor-pointer"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>

                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br ${avatarGradient} text-lg font-extrabold text-white shadow-sm`}
                >
                  {avatarChar}
                </div>

                {/* 更多（•••）下拉選單 */}
                {moreMenuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-12 z-30 w-48 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl dark:border-white/10 dark:bg-[#222226]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenVoiceForCard(card.id);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Mic className="h-4 w-4 text-sky-500" />
                      語音口述互動紀錄
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onExportSingleVcf(card);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Download className="h-4 w-4 text-indigo-500" />
                      匯出通訊錄（.vcf）
                    </button>
                    {!activeIdentity && onReplaceCardImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setReplaceSide(previewSide);
                          setReplaceError(null);
                          setReplaceReanalyze(false);
                          setReplaceModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Camera className="h-4 w-4 text-emerald-500" />
                        更換／補拍名片圖
                      </button>
                    )}
                    {card.needs_review && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          void onUpdateCard(card.id, { needs_review: false });
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-medium text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        標記已完成複核
                      </button>
                    )}
                    <div className="my-1 border-t border-slate-100 dark:border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        if (window.confirm(`確定要刪除「${displayName}」嗎？`)) {
                          void onDeleteCard(card.id);
                        }
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      刪除名片
                    </button>
                  </div>
                )}
              </div>
            </div>

            {card.needs_review && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  此名片待複核，確認無誤後可一鍵完成
                </span>
                <button
                  type="button"
                  onClick={() => void onUpdateCard(card.id, { needs_review: false })}
                  className="shrink-0 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                >
                  完成複核
                </button>
              </div>
            )}

            {/* 四顆大圓快捷按鈕列（聯繫 / 備註 / 編輯 / 分享 — 對應圖 1 & 4） */}
            <div className="relative mt-5 grid grid-cols-4 gap-2">
              {/* 1. 聯繫（彈出多管道浮層） */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMoreMenuOpen(false);
                  setContactMenuOpen((v) => !v);
                }}
                className="flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full border transition ${
                    contactMenuOpen
                      ? 'border-sky-500 bg-sky-500 text-white shadow-md shadow-sky-500/30'
                      : 'border-slate-200 bg-slate-50 text-slate-700 group-hover:border-sky-400 group-hover:text-sky-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-100'
                  }`}
                >
                  <Phone className="h-5 w-5" />
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">聯繫</span>
              </button>

              {/* 2. 備註（開啟獨立備註與互動抽屜） */}
              <button
                type="button"
                onClick={() => setNotesDrawerOpen(true)}
                className="flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition group-hover:border-sky-400 group-hover:text-sky-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-100">
                  <FileText className="h-5 w-5" />
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">備註</span>
              </button>

              {/* 3. 編輯（進入頂部釘選原圖編輯模式） */}
              <button
                type="button"
                onClick={() => {
                  setActiveIdentityId(null);
                  startEditing();
                }}
                className="flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition group-hover:border-sky-400 group-hover:text-sky-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-100">
                  <Pencil className="h-5 w-5" />
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">編輯</span>
              </button>

              {/* 4. 分享（開啟台灣商務轉介分享抽屜） */}
              <button
                type="button"
                onClick={() => setShareSheetOpen(true)}
                className="flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition group-hover:border-sky-400 group-hover:text-sky-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-100">
                  <Share2 className="h-5 w-5" />
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">分享</span>
              </button>

              {/* 「聯繫」快捷多管道浮層（對齊圖 4，升級納入 LINE / WhatsApp / 地圖導航） */}
              {contactMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-[76px] z-30 w-full max-w-xs overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl divide-y divide-slate-100 dark:border-white/15 dark:bg-[#222226] dark:divide-white/10"
                >
                  {!hasAnyContact ? (
                    <div className="px-4 py-4 text-center text-xs text-slate-400">
                      尚未登錄任何電話、信箱或聯絡方式
                    </div>
                  ) : (
                    <>
                      {activePhones.map((p, idx) => (
                        <div
                          key={`pop-p-${idx}`}
                          className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                          <a
                            href={`tel:${p.number.replace(/[^+\d]/g, '')}${p.ext ? `,${p.ext}` : ''}`}
                            className="min-w-0 flex-1"
                          >
                            <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                              <Phone className="h-3 w-3 text-emerald-500" />
                              {p.label || PHONE_TYPE_LABEL[p.type]}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-sm font-semibold text-slate-900 dark:text-white">
                              {maskValue(p.number)}
                              {p.ext ? ` #${p.ext}` : ''}
                            </p>
                          </a>
                          {p.type === 'mobile' && (
                            <a
                              href={`sms:${p.number.replace(/[^+\d]/g, '')}`}
                              title="發送簡訊"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-300"
                            >
                              <MessageSquare className="h-4 w-4" />
                            </a>
                          )}
                        </div>
                      ))}

                      {activeEmails.map((em, idx) => (
                        <a
                          key={`pop-e-${idx}`}
                          href={`mailto:${em}`}
                          className="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                          <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                            <Mail className="h-3 w-3 text-indigo-500" />
                            工作信箱
                          </p>
                          <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {maskValue(em)}
                          </p>
                        </a>
                      ))}

                      {card.social_links?.line && (
                        <div className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5">
                          <a
                            href={resolveSocialLinkUrl('line', card.social_links.line).href || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="min-w-0 flex-1"
                          >
                            <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#06C755]">
                              <MessageCircle className="h-3 w-3" />
                              開啟 LINE 加好友
                            </p>
                            <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {card.social_links.line}
                            </p>
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopySocial('line', card.social_links.line!)}
                            title="複製 LINE ID"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {copiedSocialKey === 'line' ? (
                              <Check className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {card.social_links?.whatsapp && (
                        <a
                          href={
                            resolveSocialLinkUrl('whatsapp', card.social_links.whatsapp).href || '#'
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                          <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#25D366]">
                            <MessageCircle className="h-3 w-3" />
                            WhatsApp 直聊
                          </p>
                          <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {card.social_links.whatsapp}
                          </p>
                        </a>
                      )}

                      {activeAddress && (
                        <a
                          href={getGoogleMapsUrl(activeAddress)}
                          target="_blank"
                          rel="noreferrer"
                          className="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                          <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-500">
                            <MapPin className="h-3 w-3" />
                            Google Maps 導航
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs font-medium text-slate-700 dark:text-zinc-200">
                            {activeAddress}
                          </p>
                        </a>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 雙頁籤切換列：基本資訊 ｜ 工商交流 */}
          <div className="grid grid-cols-2 border-t border-slate-100 dark:border-white/10">
            <button
              type="button"
              onClick={() => setDetailTab('basic')}
              className={`relative py-3 text-sm font-bold transition cursor-pointer ${
                detailTab === 'basic'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              基本資訊
              {detailTab === 'basic' && (
                <span className="absolute inset-x-8 bottom-0 h-0.5 rounded-full bg-slate-900 dark:bg-white" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('business')}
              className={`relative flex items-center justify-center gap-1.5 py-3 text-sm font-bold transition cursor-pointer ${
                detailTab === 'business'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              工商交流
              {businessBadgeCount > 0 && (
                <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                  {businessBadgeCount}
                </span>
              )}
              {detailTab === 'business' && (
                <span className="absolute inset-x-8 bottom-0 h-0.5 rounded-full bg-slate-900 dark:bg-white" />
              )}
            </button>
          </div>
        </section>

        {/* ======================================================= */}
        {/* 頁籤 1：基本資訊（分組快選 / 備註預覽 / 聯繫資訊分組卡片） */}
        {/* ======================================================= */}
        {detailTab === 'basic' && (
          <div className="space-y-3">
            {/* 分組快選列（對齊圖 1「分組：餐廳商家 >」） */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#18181b]">
              <button
                type="button"
                onClick={() => setGroupPickerOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Users className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="truncate text-sm font-medium text-slate-800 dark:text-zinc-100">
                    分組：
                    {card.tags.length > 0 ? (
                      <span className="font-semibold">
                        {card.tags.map((t) => t.name).join('、')}
                      </span>
                    ) : (
                      <span className="text-slate-400">未分組（點擊設定）</span>
                    )}
                  </span>
                </span>
                <ChevronRight
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                    groupPickerOpen ? 'rotate-90' : ''
                  }`}
                />
              </button>

              {groupPickerOpen && (
                <div className="border-t border-slate-100 px-4 py-3 dark:border-white/10">
                  {allTags.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      尚未建立分組標籤，請至「設定 → 分組與標籤管理」新增
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {allTags.map((tag) => {
                        const assigned = card.tags.some((t) => t.id === tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => void handleToggleTag(tag.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                              assigned
                                ? 'border-sky-500 bg-sky-500 text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200'
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: assigned ? '#fff' : tag.color }}
                            />
                            {tag.name}
                            {assigned && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 最新備註預覽列（對齊圖 1「備註：... >」，點擊開獨立備註抽屜） */}
            <button
              type="button"
              onClick={() => setNotesDrawerOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left hover:bg-slate-50 dark:border-white/10 dark:bg-[#18181b] dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="truncate text-sm font-medium text-slate-800 dark:text-zinc-100">
                  備註：{latestNotePreview}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>

            {/* 聯繫資訊分組卡片（對齊圖 1 下半部質感） */}
            <div className="pt-1 space-y-2.5">
              <p className="px-1 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                聯繫資訊
              </p>

              {/* 電話分組卡（含手機專屬簡訊氣泡 ＋ 複製鈕） */}
              {activePhones.length > 0 && (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
                  {activePhones.map((phone, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <a
                        href={`tel:${phone.number.replace(/[^+\d]/g, '')}${phone.ext ? `,${phone.ext}` : ''}`}
                        className="flex min-w-0 flex-1 items-center gap-3.5"
                      >
                        <Phone
                          className={`h-4 w-4 shrink-0 ${
                            i === 0 ? 'text-emerald-500' : 'opacity-0'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                            {maskValue(phone.number)}
                            {phone.ext && (
                              <span className="ml-1.5 text-xs font-normal text-slate-400">
                                #{phone.ext}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                            {phone.label || PHONE_TYPE_LABEL[phone.type]}
                          </p>
                        </div>
                      </a>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyPhone(i, phone.number)}
                          title="複製電話號碼"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                        >
                          {copiedPhoneIdx === i ? (
                            <Check className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {phone.type === 'mobile' && (
                          <a
                            href={`sms:${phone.number.replace(/[^+\d]/g, '')}`}
                            title="發送簡訊"
                            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-sky-500/15 hover:text-sky-600 dark:text-zinc-300 dark:hover:text-sky-300"
                          >
                            <MessageSquare className="h-4 w-4" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 信箱與網站分組卡 */}
              {(activeEmails.length > 0 || activeWebsite) && (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
                  {activeEmails.map((email, i) => (
                    <a
                      key={i}
                      href={`mailto:${email}`}
                      className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <Mail className="h-4 w-4 shrink-0 text-indigo-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                          {maskValue(email)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                          {i === 0 ? '工作信箱' : `信箱 ${i + 1}`}
                        </p>
                      </div>
                    </a>
                  ))}
                  {activeWebsite && (
                    <a
                      href={normalizeWebsiteUrl(activeWebsite)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <Globe className="h-4 w-4 shrink-0 text-sky-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-sky-600 dark:text-sky-400">
                          {activeWebsite}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                          官方網站
                        </p>
                      </div>
                    </a>
                  )}
                </div>
              )}

              {/* 地址分組卡（主地址 ＋ 多組標註地址） */}
              {(activeAddress || (!activeIdentity && (card.extra_addresses?.length ?? 0) > 0)) && (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 dark:border-white/10 dark:bg-[#18181b] dark:divide-white/5">
                  {activeAddress && (
                    <a
                      href={getGoogleMapsUrl(activeAddress)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <span className="flex items-start gap-3.5 min-w-0">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-medium text-slate-900 dark:text-white">
                            {activeAddress}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-400">工作地址</span>
                        </span>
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
                        className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                      >
                        <span className="flex items-start gap-3.5 min-w-0">
                          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                          <span className="min-w-0">
                            <span className="block break-words text-sm font-medium text-slate-900 dark:text-white">
                              {item.address}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-slate-400">
                              {item.label || '其他地址'}
                            </span>
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          地圖 →
                        </span>
                      </a>
                    ))}
                </div>
              )}

              {/* 社群聯絡 */}
              {(card.social_links?.line ||
                card.social_links?.wechat ||
                card.social_links?.whatsapp ||
                card.social_links?.linkedin ||
                card.social_links?.facebook ||
                card.social_links?.instagram) && (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
                  <p className="mb-2.5 text-[11px] font-semibold text-slate-400 dark:text-zinc-500">
                    即時通訊與社群
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {card.social_links?.line && (
                      <div className="inline-flex items-center rounded-full bg-[#06C755]/15 text-[#059642] dark:text-[#4ade80]">
                        <a
                          href={resolveSocialLinkUrl('line', card.social_links.line).href || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 font-semibold hover:underline"
                        >
                          <SocialBrandIcon platform="line" className="h-3.5 w-3.5 shrink-0" />
                          LINE: {card.social_links.line}
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopySocial('line', card.social_links.line!)}
                          title="複製 LINE ID"
                          className="pr-2.5 pl-1 py-1.5 hover:opacity-75 cursor-pointer"
                        >
                          {copiedSocialKey === 'line' ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3 opacity-70" />
                          )}
                        </button>
                      </div>
                    )}
                    {card.social_links?.wechat && (
                      <button
                        type="button"
                        onClick={async () => {
                          await handleCopySocial('wechat', card.social_links.wechat!);
                          window.location.href = 'weixin://';
                        }}
                        title="複製 WeChat ID 並開啟微信"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#07C160]/15 px-3 py-1.5 font-semibold text-[#069449] hover:bg-[#07C160]/25 dark:text-[#34d399] cursor-pointer"
                      >
                        <SocialBrandIcon platform="wechat" className="h-3.5 w-3.5 shrink-0" />
                        WeChat: {card.social_links.wechat}
                        {copiedSocialKey === 'wechat' && <Check className="h-3 w-3" />}
                      </button>
                    )}
                    {card.social_links?.whatsapp && (
                      <a
                        href={
                          resolveSocialLinkUrl('whatsapp', card.social_links.whatsapp).href || '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366]/15 px-3 py-1.5 font-semibold text-[#15803d] hover:bg-[#25D366]/25 dark:text-[#4ade80]"
                      >
                        <SocialBrandIcon platform="whatsapp" className="h-3.5 w-3.5 shrink-0" />
                        WhatsApp: {card.social_links.whatsapp}
                      </a>
                    )}
                    {card.social_links?.linkedin && (
                      <a
                        href={
                          resolveSocialLinkUrl('linkedin', card.social_links.linkedin).href || '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#0A66C2]/15 px-3 py-1.5 font-semibold text-[#0A66C2] dark:text-[#60a5fa] hover:underline"
                      >
                        <SocialBrandIcon platform="linkedin" className="h-3.5 w-3.5 shrink-0" />
                        LinkedIn
                      </a>
                    )}
                    {card.social_links?.facebook && (
                      <a
                        href={
                          resolveSocialLinkUrl('facebook', card.social_links.facebook).href || '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1877F2]/15 px-3 py-1.5 font-semibold text-[#1877F2] dark:text-[#60a5fa] hover:underline"
                      >
                        <SocialBrandIcon platform="facebook" className="h-3.5 w-3.5 shrink-0" />
                        Facebook
                      </a>
                    )}
                    {card.social_links?.instagram && (
                      <a
                        href={
                          resolveSocialLinkUrl('instagram', card.social_links.instagram).href || '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#E1306C]/15 px-3 py-1.5 font-semibold text-[#db2777] dark:text-[#f472b6] hover:underline"
                      >
                        <SocialBrandIcon platform="instagram" className="h-3.5 w-3.5 shrink-0" />
                        IG: {card.social_links.instagram}
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* 更多個人資訊（可收合：生日、認識場合、產業、排序簡稱、引薦人、喜好） */}
              {(card.birthday ||
                card.met_at ||
                activeIndustry ||
                card.company_sort_name ||
                card.referrer ||
                card.personal_preferences) && (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#18181b]">
                  <button
                    type="button"
                    onClick={() => setShowMoreInfo((v) => !v)}
                    className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <span>更多個人資訊</span>
                    {showMoreInfo ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </button>

                  {showMoreInfo && (
                    <div className="space-y-2.5 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 dark:border-white/10 dark:text-zinc-300">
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
                        {card.company_sort_name && (
                          <span>
                            <strong className="text-slate-800 dark:text-zinc-100">排序簡稱：</strong>
                            {card.company_sort_name}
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
                    </div>
                  )}
                </div>
              )}

              {/* 若聯繫資訊全空時的貼心引導 */}
              {!hasAnyContact && !activeWebsite && (
                <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white px-4 py-6 text-center text-xs text-slate-400 dark:border-white/10 dark:bg-[#18181b]">
                  尚未登錄聯絡電話、信箱或地址，點擊上方「編輯」即可對照原圖補齊
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================= */}
        {/* 頁籤 2：工商交流（經濟部商工情報 / 禮尚往來 / 互動時間軸 / 引薦） */}
        {/* ======================================================= */}
        {detailTab === 'business' && (
          <div className="space-y-4">
            {/* 台灣經濟部商工登記情報卡 */}
            <MoeaCompanyCard
              card={card}
              viewingIdentity={activeIdentity}
              onSelectCandidate={(cand) => onSelectCandidate(card.id, cand)}
              onResync={() => onResyncCompany(card.id)}
            />

            {/* 引薦人脈卡片（若有引薦人時醒目顯示） */}
            {card.referrer && (
              <button
                type="button"
                onClick={() => onSelectReferrerCard(card.referrer!.id)}
                className="flex w-full items-center justify-between rounded-2xl border border-indigo-500/25 bg-white px-4 py-3.5 text-left hover:bg-indigo-50/40 dark:border-indigo-400/20 dark:bg-[#18181b] dark:hover:bg-indigo-500/10 cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-xs">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                    <UserPlus className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-[11px] text-slate-400">引薦人脈</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {card.referrer.full_name}
                      {card.referrer.company_name ? ` · ${card.referrer.company_name}` : ''}
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>
            )}

            {/* 禮尚往來收送禮紀錄與個人喜好 */}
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

            {/* 互動紀錄時間軸 */}
            <NotesTimeline
              notes={card.notes}
              onAddNote={(payload) => onAddNote(card.id, payload)}
              onDeleteNote={(noteId) => onDeleteNote(card.id, noteId)}
            />
          </div>
        )}
      </div>

      {/* 獨立備註與互動抽屜（對齊參考圖 5） */}
      {notesDrawerOpen && (
        <CardNotesDrawer
          card={card}
          onAddNote={onAddNote}
          onDeleteNote={onDeleteNote}
          onClose={() => setNotesDrawerOpen(false)}
        />
      )}

      {/* 聯絡人轉介／分享名片抽屜（對齊參考圖 6，在地化升級） */}
      {shareSheetOpen && (
        <ContactShareSheet
          card={card}
          frontImageUrl={activeFrontUrl}
          companyName={activeCompanyName}
          titles={activeTitles}
          phones={activePhones}
          emails={activeEmails}
          address={activeAddress}
          taxId={taxId}
          onExportSingleVcf={onExportSingleVcf}
          onClose={() => setShareSheetOpen(false)}
        />
      )}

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
