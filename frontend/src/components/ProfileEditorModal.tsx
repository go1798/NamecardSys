import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCw,
  ScanLine,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { MyProfile, PhoneEntry, ProfileExtraLink, ProfileThemePreset } from '../types';
import { apiClient, type ProfileUpsertPayload } from '../services/api';
import { compressImageFileToWebP } from '../utils/imageCompress';
import {
  getProfileHeaderBackground,
  PROFILE_THEMES,
  SOLID_COLOR_PRESETS,
} from '../utils/profileCardExport';
import { rotateWarpedImage, type PerspectiveWarpResult } from '../utils/opencvScanner';
import { LiveCameraScanner, type LiveCapturePayload } from './LiveCameraScanner';
import { PerspectiveCropper } from './PerspectiveCropper';

interface ProfileEditorModalProps {
  isOpen: boolean;
  isDemoMode: boolean;
  profiles: MyProfile[];
  initialProfile: MyProfile | null;
  onSave: (id: string | null, payload: ProfileUpsertPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

type EditorTab = 'basic' | 'more' | 'style';
type BgMode = 'preset' | 'solid' | 'image';

const THEME_KEYS: ProfileThemePreset[] = ['violet', 'obsidian', 'ocean', 'emerald', 'gold', 'crimson'];

interface LinkPlatformDef {
  id: string;
  label: string;
  category: 'popular' | 'social' | 'meeting';
  placeholder: string;
}

const BUSINESS_LINK_PLATFORMS: LinkPlatformDef[] = [
  // 最受歡迎／聯絡
  { id: 'line', label: 'LINE', category: 'popular', placeholder: 'LINE ID 或官方帳號連結' },
  { id: 'wechat', label: 'WeChat', category: 'popular', placeholder: 'WeChat ID' },
  { id: 'whatsapp', label: 'WhatsApp', category: 'popular', placeholder: '+886 912-345-678' },
  { id: 'telegram', label: 'Telegram', category: 'popular', placeholder: '@username' },
  { id: 'link', label: '自訂連結', category: 'popular', placeholder: 'https://...' },
  // 社群媒體
  { id: 'instagram', label: 'Instagram', category: 'social', placeholder: '@username 或連結' },
  { id: 'facebook', label: 'Facebook', category: 'social', placeholder: '粉絲專頁或個人連結' },
  { id: 'linkedin', label: 'LinkedIn', category: 'social', placeholder: 'linkedin.com/in/...' },
  { id: 'threads', label: 'Threads', category: 'social', placeholder: '@username' },
  { id: 'youtube', label: 'YouTube', category: 'social', placeholder: '頻道網址' },
  { id: 'tiktok', label: 'TikTok', category: 'social', placeholder: '@username' },
  { id: 'x', label: 'X', category: 'social', placeholder: '@username' },
  // 線上會議與預約
  { id: 'zoom', label: 'Zoom', category: 'meeting', placeholder: '個人會議室連結' },
  { id: 'meet', label: 'Google Meet', category: 'meeting', placeholder: 'meet.google.com/...' },
  { id: 'teams', label: 'Teams', category: 'meeting', placeholder: 'Teams 聯絡帳號或連結' },
  { id: 'calendly', label: 'Calendly', category: 'meeting', placeholder: 'calendly.com/...' },
];

const PLATFORM_MAP = Object.fromEntries(BUSINESS_LINK_PLATFORMS.map((p) => [p.id, p]));

export function ProfileEditorModal({
  isOpen,
  isDemoMode,
  profiles,
  initialProfile,
  onSave,
  onDelete,
  onClose,
}: ProfileEditorModalProps) {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bgImageInputRef = useRef<HTMLInputElement | null>(null);
  const frontAlbumInputRef = useRef<HTMLInputElement | null>(null);
  const backAlbumInputRef = useRef<HTMLInputElement | null>(null);
  const scanSideRef = useRef<'front' | 'back'>('front');

  const [activeTab, setActiveTab] = useState<EditorTab>('basic');
  const [editingId, setEditingId] = useState<string | null>(initialProfile?.id ?? null);
  const [identityLabel, setIdentityLabel] = useState('');
  const [themePreset, setThemePreset] = useState<ProfileThemePreset>('violet');
  const [bgMode, setBgMode] = useState<BgMode>('preset');
  const [customBgColor, setCustomBgColor] = useState<string>('#2563EB');
  const [customBgImageUrl, setCustomBgImageUrl] = useState<string | null>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  const [showAvatar, setShowAvatar] = useState(true);
  const [showCompanyLogo, setShowCompanyLogo] = useState(true);

  const [cardFrontUrl, setCardFrontUrl] = useState<string | null>(null);
  const [cardBackUrl, setCardBackUrl] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [title, setTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxId, setTaxId] = useState('');

  // 更多資訊動態清單
  const [phones, setPhones] = useState<PhoneEntry[]>([]);
  const [emails, setEmails] = useState<string[]>([]);
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [extraLinks, setExtraLinks] = useState<ProfileExtraLink[]>([]);

  const [bio, setBio] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);

  // 掃描個人紙本名片狀態
  const [scanSide, setScanSide] = useState<'front' | 'back'>('front');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cropRawSrc, setCropRawSrc] = useState<string | null>(null);
  const [analyzingPaper, setAnalyzingPaper] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const hydrate = (p: MyProfile | null) => {
    setEditingId(p?.id ?? null);
    setIdentityLabel(p?.identity_label ?? '');
    setThemePreset(p?.theme_preset ?? 'violet');
    if (p?.custom_bg_image_url) {
      setBgMode('image');
      setCustomBgImageUrl(p.custom_bg_image_url);
      setCustomBgColor(p.custom_bg_color || '#2563EB');
    } else if (p?.custom_bg_color) {
      setBgMode('solid');
      setCustomBgColor(p.custom_bg_color);
      setCustomBgImageUrl(null);
    } else {
      setBgMode('preset');
      setCustomBgColor('#2563EB');
      setCustomBgImageUrl(null);
    }

    setAvatarUrl(p?.avatar_url ?? null);
    setCompanyLogoUrl(p?.company_logo_url ?? null);
    setShowAvatar(p ? p.show_avatar !== false : true);
    setShowCompanyLogo(p ? p.show_company_logo !== false : true);
    setCardFrontUrl(p?.card_front_image_url ?? null);
    setCardBackUrl(p?.card_back_image_url ?? null);
    setFullName(p?.full_name ?? profiles[0]?.full_name ?? '');
    setEnglishName(p?.english_name ?? profiles[0]?.english_name ?? '');
    setTitle(p?.title ?? '');
    setCompanyName(p?.company_name ?? '');
    setTaxId(p?.company_tax_id ?? '');

    const initPhones =
      p?.phones && p.phones.length > 0
        ? p.phones.map((x) => ({ ...x, label: x.label ?? '' }))
        : profiles[0]?.phones?.[0]
          ? [{ ...profiles[0].phones[0], label: profiles[0].phones[0].label ?? '' }]
          : [];
    setPhones(initPhones);
    setEmails(p?.emails ? [...p.emails] : []);
    setWebsite(p?.website ?? '');
    setAddress(p?.address ?? '');

    // 合併既有 social_links 與 extra_links（相容舊資料）
    const mergedLinks: ProfileExtraLink[] = (p?.extra_links ?? []).map((x) => ({ ...x }));
    const pushIfMissing = (platform: string, val?: string | null) => {
      if (!val?.trim()) return;
      if (!mergedLinks.some((l) => l.platform === platform && l.value === val.trim())) {
        mergedLinks.push({ platform, label: PLATFORM_MAP[platform]?.label ?? platform, value: val.trim() });
      }
    };
    pushIfMissing('line', p?.social_links?.line ?? profiles[0]?.social_links?.line);
    pushIfMissing('wechat', p?.social_links?.wechat);
    pushIfMissing('whatsapp', p?.social_links?.whatsapp);
    pushIfMissing('linkedin', p?.social_links?.linkedin);
    pushIfMissing('facebook', p?.social_links?.facebook);
    pushIfMissing('instagram', p?.social_links?.instagram);
    setExtraLinks(mergedLinks);

    setBio(p?.bio ?? '');
    setIsDefault(p ? p.is_default : profiles.length === 0);
    setIsPublic(p ? p.is_public : true);
    setScanNotice(null);
    setCropRawSrc(null);
    setCameraOpen(false);
    setActiveTab('basic');
  };

  useEffect(() => {
    if (isOpen) hydrate(initialProfile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProfile]);

  if (!isOpen) return null;

  const setActiveSide = (side: 'front' | 'back') => {
    scanSideRef.current = side;
    setScanSide(side);
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await compressImageFileToWebP(file, 480, 0.85);
    setAvatarUrl(dataUrl);
    setShowAvatar(true);
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await compressImageFileToWebP(file, 360, 0.88);
    setCompanyLogoUrl(dataUrl);
    setShowCompanyLogo(true);
  };

  const handleBgImageUpload = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await compressImageFileToWebP(file, 800, 0.72);
    setCustomBgImageUrl(dataUrl);
    setBgMode('image');
  };

  const applyScannedPaper = async (warped: PerspectiveWarpResult, side: 'front' | 'back') => {
    if (side === 'back') {
      setCardBackUrl(warped.dataUrl);
      setScanNotice('已成功加入個人紙本名片背面圖檔');
      return;
    }

    setCardFrontUrl(warped.dataUrl);
    if (isDemoMode) {
      setScanNotice('已儲存紙本名片正面（試用模式）');
      return;
    }

    setAnalyzingPaper(true);
    setScanNotice(null);
    try {
      const res = await apiClient.analyzeScan(warped.blob, null);
      const ex = res.extracted;
      let resolvedUrl = res.front_image_url || warped.dataUrl;
      const rot = ex.front_rotation_degrees ?? 0;
      if (rot === 90 || rot === 180 || rot === 270) {
        try {
          const rotated = await rotateWarpedImage(warped.dataUrl, rot);
          resolvedUrl = rotated.dataUrl;
        } catch {
          // keep original
        }
      }
      setCardFrontUrl(resolvedUrl);
      if (ex.full_name) setFullName(ex.full_name);
      if (ex.english_name) setEnglishName(ex.english_name);
      if (ex.titles.length > 0) setTitle(ex.titles.join(' / '));
      if (ex.company_name) setCompanyName(ex.company_name);
      if (ex.company_tax_id) setTaxId(ex.company_tax_id);
      if (!identityLabel.trim()) {
        setIdentityLabel(ex.titles[0] || ex.company_name?.slice(0, 12) || '個人名片');
      }
      if (ex.phones.length > 0) setPhones(ex.phones.map((p) => ({ ...p, label: p.label ?? '' })));
      if (ex.emails.length > 0) setEmails(ex.emails);
      if (ex.website) setWebsite(ex.website);
      if (ex.address) setAddress(ex.address);
      if (ex.social_links?.line) {
        setExtraLinks((prev) =>
          prev.some((l) => l.platform === 'line')
            ? prev
            : [...prev, { platform: 'line', label: 'LINE', value: ex.social_links.line! }]
        );
      }
      setScanNotice('✨ AI 已自動帶入名片欄位並保留原紙本圖檔');
    } catch (err) {
      setScanNotice(
        err instanceof Error ? `已保留圖檔（${err.message}）` : '已保留圖檔，請手動補填欄位'
      );
    } finally {
      setAnalyzingPaper(false);
    }
  };

  const handlePaperCapture = (payload: LiveCapturePayload) => {
    const targetSide = scanSideRef.current;
    setCameraOpen(false);
    if (payload.warped) {
      void applyScannedPaper(payload.warped, targetSide);
    } else {
      setCropRawSrc(payload.rawDataUrl);
    }
  };

  const handlePaperFileSelected = (file: File | undefined, side: 'front' | 'back') => {
    if (!file) return;
    setActiveSide(side);
    const reader = new FileReader();
    reader.onload = () => setCropRawSrc(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleRotatePaper90 = async (side: 'front' | 'back') => {
    const src = side === 'front' ? cardFrontUrl : cardBackUrl;
    if (!src) return;
    const rotated = await rotateWarpedImage(src, 90);
    if (side === 'front') setCardFrontUrl(rotated.dataUrl);
    else setCardBackUrl(rotated.dataUrl);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!fullName.trim() || !identityLabel.trim()) {
      setActiveTab('basic');
      return;
    }
    setSaving(true);
    try {
      const cleanedPhones: PhoneEntry[] = phones
        .filter((p) => p.number.trim().length > 0)
        .map((p) => ({
          type: p.type,
          number: p.number.trim(),
          ext: p.ext?.trim() || null,
          label: p.label?.trim() || null,
        }));
      const cleanedEmails = emails.map((em) => em.trim()).filter(Boolean);
      const cleanedLinks = extraLinks
        .filter((l) => l.value.trim().length > 0)
        .map((l) => ({
          platform: l.platform,
          label: l.label?.trim() || PLATFORM_MAP[l.platform]?.label || l.platform,
          value: l.value.trim(),
        }));

      const pickFirst = (platform: string) =>
        cleanedLinks.find((l) => l.platform === platform)?.value ?? null;

      const cleanTax = taxId.replace(/\D/g, '');
      await onSave(editingId, {
        identity_label: identityLabel.trim(),
        theme_preset: themePreset,
        custom_bg_color: bgMode === 'solid' ? customBgColor : null,
        custom_bg_image_url: bgMode === 'image' ? customBgImageUrl : null,
        avatar_url: avatarUrl,
        company_logo_url: companyLogoUrl,
        show_avatar: showAvatar,
        show_company_logo: showCompanyLogo,
        card_front_image_url: cardFrontUrl,
        card_back_image_url: cardBackUrl,
        full_name: fullName.trim(),
        english_name: englishName.trim() || null,
        title: title.trim() || null,
        company_name: companyName.trim() || null,
        company_tax_id: cleanTax.length === 8 ? cleanTax : null,
        phones: cleanedPhones,
        emails: cleanedEmails,
        website: website.trim() || null,
        address: address.trim() || null,
        social_links: {
          line: pickFirst('line'),
          wechat: pickFirst('wechat'),
          whatsapp: pickFirst('whatsapp'),
          linkedin: pickFirst('linkedin'),
          facebook: pickFirst('facebook'),
          instagram: pickFirst('instagram'),
        },
        extra_links: cleanedLinks,
        bio: bio.trim() || null,
        is_default: isDefault,
        is_public: isPublic,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const previewProfile = {
    theme_preset: themePreset,
    custom_bg_color: bgMode === 'solid' ? customBgColor : null,
    custom_bg_image_url: bgMode === 'image' ? customBgImageUrl : null,
  };
  const previewBg = getProfileHeaderBackground(previewProfile);

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#18181b]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部導覽列（對齊參考圖：< 返回 / 編輯名片 / 藍色保存鈕） */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/10 cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {editingId ? '編輯名片' : '新增身份名片'}
          </h3>

          <button
            type="button"
            disabled={saving || !fullName.trim() || !identityLabel.trim()}
            onClick={() => void handleSubmit()}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-sky-500 px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-sky-600 disabled:opacity-45 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            保存
          </button>
        </div>

        {/* 隱藏檔案選取框 */}
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleAvatarUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleLogoUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={bgImageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleBgImageUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={frontAlbumInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handlePaperFileSelected(e.target.files?.[0], 'front');
            e.target.value = '';
          }}
        />
        <input
          ref={backAlbumInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handlePaperFileSelected(e.target.files?.[0], 'back');
            e.target.value = '';
          }}
        />

        {/* 三段分頁切換器：基礎資訊 / 更多資訊 / 樣式 */}
        {!cropRawSrc && (
          <div className="border-b border-slate-100 px-4 py-2.5 dark:border-white/10">
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-white/10">
              {(
                [
                  { id: 'basic', label: '基礎資訊' },
                  { id: 'more', label: '更多資訊' },
                  { id: 'style', label: '樣式' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-white dark:text-slate-900'
                      : 'text-slate-500 hover:text-slate-800 dark:text-zinc-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 主內容捲動區 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {cropRawSrc ? (
            <PerspectiveCropper
              imageSrc={cropRawSrc}
              sideLabel={scanSide === 'front' ? '紙本名片正面' : '紙本名片背面'}
              onCancel={() => setCropRawSrc(null)}
              onConfirm={(result) => {
                const targetSide = scanSideRef.current;
                setCropRawSrc(null);
                void applyScannedPaper(result, targetSide);
              }}
            />
          ) : activeTab === 'basic' ? (
            <>
              {/* 快速切換既有身份或新增 */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {profiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => hydrate(p)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      editingId === p.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300'
                    }`}
                  >
                    {p.identity_label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => hydrate(null)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    editingId === null
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                      : 'border-slate-300 text-slate-500 dark:border-white/20 dark:text-zinc-400'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  新身份
                </button>
              </div>

              {/* 掃描紙本名片保留區 */}
              <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                    <ScanLine className="h-4 w-4" />
                    紙本名片掃描與原圖留存
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={analyzingPaper}
                      onClick={() => {
                        setActiveSide('front');
                        setCameraOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      {analyzingPaper ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" />
                      )}
                      掃描正面
                    </button>
                    <button
                      type="button"
                      disabled={analyzingPaper}
                      onClick={() => frontAlbumInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      相簿
                    </button>
                  </div>
                </div>

                {scanNotice && (
                  <p className="rounded-xl bg-white/85 px-3 py-2 text-xs font-medium text-indigo-700 dark:bg-white/10 dark:text-indigo-200">
                    {scanNotice}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-200/80 bg-white p-2 dark:border-white/10 dark:bg-[#111114]">
                    {cardFrontUrl ? (
                      <>
                        <img
                          src={cardFrontUrl}
                          alt="紙本正面"
                          className="aspect-[5/3] w-full rounded-lg bg-zinc-950 object-contain"
                        />
                        <div className="mt-1.5 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => void handleRotatePaper90('front')}
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300 cursor-pointer"
                          >
                            <RotateCw className="h-3 w-3" />
                            轉 90°
                          </button>
                          <button
                            type="button"
                            onClick={() => setCardFrontUrl(null)}
                            className="text-rose-500 cursor-pointer"
                          >
                            移除
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => frontAlbumInputRef.current?.click()}
                        className="flex aspect-[5/3] w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 text-xs text-slate-400 hover:border-indigo-400 dark:border-white/15 cursor-pointer"
                      >
                        <Camera className="h-4 w-4" />
                        上傳正面
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-white p-2 dark:border-white/10 dark:bg-[#111114]">
                    {cardBackUrl ? (
                      <>
                        <img
                          src={cardBackUrl}
                          alt="紙本背面"
                          className="aspect-[5/3] w-full rounded-lg bg-zinc-950 object-contain"
                        />
                        <div className="mt-1.5 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => void handleRotatePaper90('back')}
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300 cursor-pointer"
                          >
                            <RotateCw className="h-3 w-3" />
                            轉 90°
                          </button>
                          <button
                            type="button"
                            onClick={() => setCardBackUrl(null)}
                            className="text-rose-500 cursor-pointer"
                          >
                            移除
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex aspect-[5/3] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 p-2 dark:border-white/15">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSide('back');
                              setCameraOpen(true);
                            }}
                            className="rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer"
                          >
                            拍背面
                          </button>
                          <button
                            type="button"
                            onClick={() => backAlbumInputRef.current?.click()}
                            className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
                          >
                            選相簿
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 基礎欄位 */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">身份標籤 *</span>
                  <input
                    required
                    value={identityLabel}
                    onChange={(e) => setIdentityLabel(e.target.value)}
                    placeholder="例：企業主身份、商會理事"
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">姓名 *</span>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">英文名</span>
                  <input
                    value={englishName}
                    onChange={(e) => setEnglishName(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">職稱</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">公司 / 組織名稱</span>
                  <input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">統一編號</span>
                  <input
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    maxLength={8}
                    className={`${inputCls} font-mono`}
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-slate-600 dark:text-zinc-300">一句話簡介</span>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-white/10">
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isDefault}
                      onChange={(e) => setIsDefault(e.target.checked)}
                    />
                    設為預設名片
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                    />
                    允許公開連結檢視
                  </label>
                </div>

                {editingId && profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (window.confirm(`確定要刪除身份「${identityLabel}」嗎？`)) {
                        await onDelete(editingId);
                        onClose();
                      }
                    }}
                    className="inline-flex items-center gap-1 text-rose-500 hover:underline cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    刪除此身份
                  </button>
                )}
              </div>
            </>
          ) : activeTab === 'more' ? (
            /* 分頁 2：更多資訊（已加入欄位編輯 ＋ 商務模組化點選新增牆） */
            <div className="space-y-5">
              {/* 已加入的聯絡方式 */}
              <div className="space-y-2.5">
                {phones.map((ph, idx) => (
                  <div key={`p-${idx}`} className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
                    <Phone className="h-4 w-4 shrink-0 text-emerald-500" />
                    <select
                      value={ph.type}
                      onChange={(e) => {
                        const next = [...phones];
                        next[idx] = { ...next[idx], type: e.target.value as PhoneEntry['type'] };
                        setPhones(next);
                      }}
                      className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-[#111114] dark:text-zinc-200"
                    >
                      <option value="mobile">手機</option>
                      <option value="office">市話</option>
                      <option value="fax">傳真</option>
                      <option value="other">其他</option>
                    </select>
                    <input
                      value={ph.number}
                      onChange={(e) => {
                        const next = [...phones];
                        next[idx] = { ...next[idx], number: e.target.value };
                        setPhones(next);
                      }}
                      placeholder="電話號碼"
                      className="flex-1 bg-transparent font-mono text-sm text-slate-900 focus:outline-none dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setPhones(phones.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}

                {emails.map((em, idx) => (
                  <div key={`e-${idx}`} className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
                    <Mail className="h-4 w-4 shrink-0 text-indigo-500" />
                    <input
                      type="email"
                      value={em}
                      onChange={(e) => {
                        const next = [...emails];
                        next[idx] = e.target.value;
                        setEmails(next);
                      }}
                      placeholder="name@company.com"
                      className="flex-1 bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setEmails(emails.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}

                {website !== '' && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
                    <Globe className="h-4 w-4 shrink-0 text-sky-500" />
                    <input
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://company.com"
                      className="flex-1 bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setWebsite('')}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {address !== '' && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
                    <MapPin className="h-4 w-4 shrink-0 text-emerald-500" />
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="公司或聯絡地址"
                      className="flex-1 bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setAddress('')}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {extraLinks.map((lnk, idx) => {
                  const def = PLATFORM_MAP[lnk.platform];
                  return (
                    <div key={`l-${idx}`} className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
                      <span className="shrink-0 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 dark:bg-white/10 dark:text-zinc-200">
                        {lnk.label || def?.label || lnk.platform}
                      </span>
                      <input
                        value={lnk.value}
                        onChange={(e) => {
                          const next = [...extraLinks];
                          next[idx] = { ...next[idx], value: e.target.value };
                          setExtraLinks(next);
                        }}
                        placeholder={def?.placeholder || '帳號或連結'}
                        className="flex-1 bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setExtraLinks(extraLinks.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* 商務點選新增牆（對應參考圖 2~3） */}
              <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                <div>
                  <p className="mb-2 text-xs font-bold text-slate-500 dark:text-zinc-400">最受歡迎</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPhones((p) => [...p, { type: 'mobile', number: '', ext: null }])}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                    >
                      <Phone className="h-3.5 w-3.5 text-emerald-500" />
                      手機
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhones((p) => [...p, { type: 'office', number: '', ext: null }])}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                    >
                      <Phone className="h-3.5 w-3.5 text-sky-500" />
                      市話 / 傳真
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmails((e) => [...e, ''])}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5 text-indigo-500" />
                      Email
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!address) setAddress(' ');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                    >
                      <MapPin className="h-3.5 w-3.5 text-rose-500" />
                      地址
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!website) setWebsite('https://');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                    >
                      <Globe className="h-3.5 w-3.5 text-teal-500" />
                      官網
                    </button>
                    {BUSINESS_LINK_PLATFORMS.filter((p) => p.category === 'popular').map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setExtraLinks((prev) => [
                            ...prev,
                            { platform: p.id, label: p.label, value: '' },
                          ])
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                      >
                        {p.id === 'link' ? (
                          <Link2 className="h-3.5 w-3.5 text-violet-500" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-500" />
                        )}
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold text-slate-500 dark:text-zinc-400">社群媒體</p>
                  <div className="flex flex-wrap gap-2">
                    {BUSINESS_LINK_PLATFORMS.filter((p) => p.category === 'social').map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setExtraLinks((prev) => [
                            ...prev,
                            { platform: p.id, label: p.label, value: '' },
                          ])
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                      >
                        <Globe className="h-3.5 w-3.5 text-indigo-500" />
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold text-slate-500 dark:text-zinc-400">
                    線上會議與預約
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {BUSINESS_LINK_PLATFORMS.filter((p) => p.category === 'meeting').map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setExtraLinks((prev) => [
                            ...prev,
                            { platform: p.id, label: p.label, value: '' },
                          ])
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-indigo-400 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-zinc-100 cursor-pointer"
                      >
                        {p.id === 'calendly' ? (
                          <Calendar className="h-3.5 w-3.5 text-sky-500" />
                        ) : (
                          <Video className="h-3.5 w-3.5 text-sky-500" />
                        )}
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* 分頁 3：樣式（對齊參考圖 1：即時預覽卡＋頭像鉛筆＋LOGO 上傳＋主題色圓點＋顯隱開關） */
            <div className="space-y-5">
              {/* 即時數位名片預覽 */}
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10">
                <div className="relative h-28" style={previewBg.style}>
                  {!previewBg.isCustomImage && bgMode === 'preset' && (
                    <div
                      className="absolute inset-0 opacity-20"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(-45deg, transparent, transparent 22px, rgba(255,255,255,0.45) 22px, rgba(255,255,255,0.45) 44px)',
                      }}
                    />
                  )}
                </div>

                <div className="relative bg-white px-5 pb-5 text-center text-slate-900">
                  {/* 右側 + LOGO 上傳方框（對齊參考圖 1） */}
                  {showCompanyLogo && (
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="absolute right-4 top-3 flex h-14 w-14 flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500 hover:border-indigo-400 cursor-pointer"
                      title="點擊上傳或更換公司 Logo"
                    >
                      {companyLogoUrl ? (
                        <img
                          src={companyLogoUrl}
                          alt="公司 Logo"
                          className="h-full w-full object-contain p-1.5"
                        />
                      ) : (
                        <>
                          <Plus className="h-4 w-4 text-slate-400" />
                          LOGO
                        </>
                      )}
                    </button>
                  )}

                  {/* 中央頭像 ＋ 右下角鉛筆換圖鍵 */}
                  {showAvatar ? (
                    <div className="relative mx-auto -mt-12 mb-3 h-24 w-24">
                      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-4 border-white bg-slate-100 shadow-md">
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={fullName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span
                            className="flex h-full w-full items-center justify-center text-2xl font-extrabold text-white"
                            style={{ backgroundColor: previewBg.accentColor }}
                          >
                            {(fullName || '我').slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 cursor-pointer"
                        title="更換個人形象照"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="pt-4" />
                  )}

                  <h4 className="text-xl font-extrabold text-slate-900">
                    {fullName || '您的姓名'}
                  </h4>
                  {title && <p className="mt-0.5 text-sm font-semibold text-slate-600">{title}</p>}
                  {companyName && (
                    <p className="mt-0.5 text-xs font-medium text-slate-500">{companyName}</p>
                  )}
                </div>
              </div>

              {/* 選擇背景圖片／預設漸層 */}
              <div>
                <p className="mb-2 text-xs font-bold text-slate-600 dark:text-zinc-300">
                  選擇背景圖片或風格
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {THEME_KEYS.map((key) => {
                    const t = PROFILE_THEMES[key];
                    const active = bgMode === 'preset' && themePreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setThemePreset(key);
                          setBgMode('preset');
                        }}
                        className={`relative flex h-14 w-11 items-center justify-center rounded-xl transition cursor-pointer ${
                          active ? 'ring-2 ring-sky-500 ring-offset-2 dark:ring-offset-[#18181b]' : ''
                        }`}
                        style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
                      >
                        {active && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-sky-600 shadow">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => bgImageInputRef.current?.click()}
                    className={`relative flex h-14 w-11 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/15 dark:bg-white/10 cursor-pointer ${
                      bgMode === 'image' && customBgImageUrl
                        ? 'ring-2 ring-sky-500 ring-offset-2 dark:ring-offset-[#18181b]'
                        : ''
                    }`}
                    title="上傳自訂背景圖"
                  >
                    {customBgImageUrl ? (
                      <img src={customBgImageUrl} alt="自訂背景" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-white">
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* 選擇主題色圓點 */}
              <div>
                <p className="mb-2 text-xs font-bold text-slate-600 dark:text-zinc-300">選擇主題色</p>
                <div className="flex flex-wrap items-center gap-3">
                  {SOLID_COLOR_PRESETS.map(({ hex, label }) => {
                    const active = bgMode === 'solid' && customBgColor.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        title={label}
                        onClick={() => {
                          setCustomBgColor(hex);
                          setBgMode('solid');
                        }}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition cursor-pointer ${
                          active
                            ? 'border-white ring-2 ring-sky-500 scale-105'
                            : 'border-slate-200 dark:border-white/15'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {active && <Check className="h-4 w-4 text-white" strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 更多選擇：展示公司 Logo / 展示個人形象照 開關 */}
              <div className="space-y-1">
                <p className="mb-2 text-xs font-bold text-slate-500 dark:text-zinc-400">更多選擇</p>
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 divide-y divide-slate-200/70 dark:border-white/10 dark:bg-white/[0.04] dark:divide-white/5">
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        展示公司 Logo
                      </span>
                      {companyLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setCompanyLogoUrl(null)}
                          className="text-[11px] text-rose-500 hover:underline cursor-pointer"
                        >
                          清除
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showCompanyLogo}
                      onClick={() => setShowCompanyLogo((v) => !v)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition cursor-pointer ${
                        showCompanyLogo ? 'bg-sky-500' : 'bg-slate-300 dark:bg-zinc-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${
                          showCompanyLogo ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between px-4 py-3.5">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      展示個人形象照
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showAvatar}
                      onClick={() => setShowAvatar((v) => !v)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition cursor-pointer ${
                        showAvatar ? 'bg-sky-500' : 'bg-slate-300 dark:bg-zinc-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${
                          showAvatar ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {cameraOpen && (
        <LiveCameraScanner
          sideLabel={scanSide === 'front' ? '個人紙本名片正面' : '個人紙本名片背面'}
          onCapture={handlePaperCapture}
          onFallbackUpload={() => {
            setCameraOpen(false);
            if (scanSideRef.current === 'back') backAlbumInputRef.current?.click();
            else frontAlbumInputRef.current?.click();
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
