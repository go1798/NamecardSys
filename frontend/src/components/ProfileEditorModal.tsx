import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plus,
  RotateCw,
  ScanLine,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MyProfile, ProfileThemePreset } from '../types';
import { apiClient, type ProfileUpsertPayload } from '../services/api';
import { compressImageFileToWebP } from '../utils/imageCompress';
import { PROFILE_THEMES, SOLID_COLOR_PRESETS } from '../utils/profileCardExport';
import {
  rotateWarpedImage,
  type PerspectiveWarpResult,
} from '../utils/opencvScanner';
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

const THEME_KEYS: ProfileThemePreset[] = ['violet', 'obsidian', 'ocean', 'emerald', 'gold', 'crimson'];
type BgMode = 'preset' | 'solid' | 'image';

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
  const bgImageInputRef = useRef<HTMLInputElement | null>(null);
  // 正面與背面各自獨立的檔案輸入框，避免覆蓋或 iOS Safari 狀態跳掉
  const frontAlbumInputRef = useRef<HTMLInputElement | null>(null);
  const backAlbumInputRef = useRef<HTMLInputElement | null>(null);
  const scanSideRef = useRef<'front' | 'back'>('front');

  const [editingId, setEditingId] = useState<string | null>(initialProfile?.id ?? null);
  const [identityLabel, setIdentityLabel] = useState('');
  const [themePreset, setThemePreset] = useState<ProfileThemePreset>('violet');
  const [bgMode, setBgMode] = useState<BgMode>('preset');
  const [customBgColor, setCustomBgColor] = useState<string>('#1E293B');
  const [customBgImageUrl, setCustomBgImageUrl] = useState<string | null>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [cardFrontUrl, setCardFrontUrl] = useState<string | null>(null);
  const [cardBackUrl, setCardBackUrl] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [title, setTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [mobile, setMobile] = useState('');
  const [office, setOffice] = useState('');
  const [email, setEmail] = useState('');
  const [lineId, setLineId] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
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
      setCustomBgColor(p.custom_bg_color || '#1E293B');
    } else if (p?.custom_bg_color) {
      setBgMode('solid');
      setCustomBgColor(p.custom_bg_color);
      setCustomBgImageUrl(null);
    } else {
      setBgMode('preset');
      setCustomBgColor('#1E293B');
      setCustomBgImageUrl(null);
    }
    setAvatarUrl(p?.avatar_url ?? null);
    setCardFrontUrl(p?.card_front_image_url ?? null);
    setCardBackUrl(p?.card_back_image_url ?? null);
    setFullName(p?.full_name ?? profiles[0]?.full_name ?? '');
    setEnglishName(p?.english_name ?? profiles[0]?.english_name ?? '');
    setTitle(p?.title ?? '');
    setCompanyName(p?.company_name ?? '');
    setTaxId(p?.company_tax_id ?? '');
    const m = p?.phones.find((x) => x.type === 'mobile');
    const o = p?.phones.find((x) => x.type !== 'mobile');
    setMobile(m?.number ?? profiles[0]?.phones.find((x) => x.type === 'mobile')?.number ?? '');
    setOffice(o?.number ?? '');
    setEmail(p?.emails[0] ?? '');
    setLineId(p?.social_links?.line ?? profiles[0]?.social_links?.line ?? '');
    setWebsite(p?.website ?? '');
    setAddress(p?.address ?? '');
    setBio(p?.bio ?? '');
    setIsDefault(p ? p.is_default : profiles.length === 0);
    setIsPublic(p ? p.is_public : true);
    setScanNotice(null);
    setCropRawSrc(null);
    setCameraOpen(false);
  };

  useEffect(() => {
    if (isOpen) {
      hydrate(initialProfile);
    }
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
      setScanNotice('已儲存紙本名片正面（試用模式不呼叫 AI，請直接填寫或修改欄位）');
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

      const m = ex.phones.find((p) => p.type === 'mobile');
      const o = ex.phones.find((p) => p.type !== 'mobile');
      if (m) setMobile(m.number);
      if (o) setOffice(o.ext ? `${o.number} #${o.ext}` : o.number);
      if (ex.emails[0]) setEmail(ex.emails[0]);
      if (ex.social_links?.line) setLineId(ex.social_links.line);
      if (ex.website) setWebsite(ex.website);
      if (ex.address) setAddress(ex.address);

      setScanNotice(
        rot !== 0
          ? `✨ AI 辨識完成並自動轉正 ${rot}°，已保留您的原紙本名片圖檔！`
          : '✨ AI 已自動帶入名片欄位並保留您的原紙本名片圖檔！'
      );
    } catch (err) {
      setScanNotice(
        err instanceof Error
          ? `已保留紙本名片圖檔（AI 辨識失敗：${err.message}，請手動確認欄位）`
          : '已保留紙本名片圖檔，請手動補填欄位'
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !identityLabel.trim()) return;
    setSaving(true);
    try {
      const phones = [];
      if (mobile.trim()) phones.push({ type: 'mobile' as const, number: mobile.trim(), ext: null });
      if (office.trim()) phones.push({ type: 'office' as const, number: office.trim(), ext: null });
      const cleanTax = taxId.replace(/\D/g, '');
      await onSave(editingId, {
        identity_label: identityLabel.trim(),
        theme_preset: themePreset,
        custom_bg_color: bgMode === 'solid' ? customBgColor : null,
        custom_bg_image_url: bgMode === 'image' ? customBgImageUrl : null,
        avatar_url: avatarUrl,
        card_front_image_url: cardFrontUrl,
        card_back_image_url: cardBackUrl,
        full_name: fullName.trim(),
        english_name: englishName.trim() || null,
        title: title.trim() || null,
        company_name: companyName.trim() || null,
        company_tax_id: cleanTax.length === 8 ? cleanTax : null,
        phones,
        emails: email.trim() ? [email.trim()] : [],
        website: website.trim() || null,
        address: address.trim() || null,
        social_links: { line: lineId.trim() || null, linkedin: null, wechat: null },
        bio: bio.trim() || null,
        is_default: isDefault,
        is_public: isPublic,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#18181b]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {editingId ? '編輯我的數位名片' : '新增身份數位名片'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              可直接掃描紙本名片自動帶入並保留原紙本圖檔
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 快速切換現有身份或新增 */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-100 px-5 py-2.5 dark:border-white/10">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => hydrate(p)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                editingId === p.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-zinc-300'
              }`}
            >
              {p.identity_label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => hydrate(null)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs font-semibold cursor-pointer ${
              editingId === null
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                : 'border-slate-300 text-slate-500 dark:border-white/20 dark:text-zinc-400'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            新增身份
          </button>
        </div>

        {/* 獨立的正反面檔案選取框（永遠掛載於 DOM，不被 cropRawSrc 條件卸載） */}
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

        {cropRawSrc ? (
          <div className="flex-1 overflow-y-auto p-5">
            <PerspectiveCropper
              imageSrc={cropRawSrc}
              sideLabel={scanSide === 'front' ? '個人紙本名片正面' : '個人紙本名片背面'}
              onConfirm={(warped) => {
                const targetSide = scanSideRef.current;
                setCropRawSrc(null);
                void applyScannedPaper(warped, targetSide);
              }}
              onCancel={() => setCropRawSrc(null)}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* 正面 / 背面雙獨立紙本名片槽位 */}
            <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/10 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <ScanLine className="h-4 w-4" />
                  掃描我的紙本名片
                </div>
                {analyzingPaper && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    AI 辨識中...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* 正面槽位 */}
                <div className="rounded-xl border border-indigo-400/30 bg-white/85 p-2.5 space-y-2 dark:bg-[#111114]/80">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-zinc-200">
                    <span>紙本正面</span>
                    {cardFrontUrl && (
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => void handleRotatePaper90('front')}
                          className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-300 cursor-pointer"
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
                    )}
                  </div>

                  {cardFrontUrl ? (
                    <img
                      src={cardFrontUrl}
                      alt="個人名片正面"
                      className="h-20 w-full rounded-lg border border-black/10 bg-zinc-900 object-contain"
                    />
                  ) : (
                    <div className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-400 dark:border-white/15">
                      尚未上傳正面
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={analyzingPaper}
                      onClick={() => {
                        setActiveSide('front');
                        setCameraOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Camera className="h-3 w-3" />
                      拍照
                    </button>
                    <button
                      type="button"
                      disabled={analyzingPaper}
                      onClick={() => {
                        setActiveSide('front');
                        frontAlbumInputRef.current?.click();
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-400/40 bg-white py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:bg-white/10 dark:text-indigo-200 cursor-pointer"
                    >
                      <ImageIcon className="h-3 w-3" />
                      選相簿
                    </button>
                  </div>
                </div>

                {/* 背面槽位 */}
                <div className="rounded-xl border border-indigo-400/30 bg-white/85 p-2.5 space-y-2 dark:bg-[#111114]/80">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-zinc-200">
                    <span>紙本背面</span>
                    {cardBackUrl && (
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => void handleRotatePaper90('back')}
                          className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-300 cursor-pointer"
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
                    )}
                  </div>

                  {cardBackUrl ? (
                    <img
                      src={cardBackUrl}
                      alt="個人名片背面"
                      className="h-20 w-full rounded-lg border border-black/10 bg-zinc-900 object-contain"
                    />
                  ) : (
                    <div className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-400 dark:border-white/15">
                      尚未上傳背面
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSide('back');
                        setCameraOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                    >
                      <Camera className="h-3 w-3" />
                      拍照
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSide('back');
                        backAlbumInputRef.current?.click();
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-400/40 bg-white py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:bg-white/10 dark:text-indigo-200 cursor-pointer"
                    >
                      <ImageIcon className="h-3 w-3" />
                      選相簿
                    </button>
                  </div>
                </div>
              </div>

              {scanNotice && (
                <p className="text-[11px] font-medium text-indigo-800 dark:text-indigo-200">
                  {scanNotice}
                </p>
              )}
            </div>

            {/* 頭像與卡面背景風格（預設漸層 / 自訂純色 / 自訂背景圖） */}
            <div className="flex flex-wrap items-start gap-4">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="group relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-indigo-500/40 bg-slate-100 dark:bg-zinc-800 cursor-pointer"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="頭像" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-6 w-6 text-slate-400" />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-[10px] font-semibold text-white">
                  換頭像
                </span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
              />

              <div className="flex-1 min-w-[220px] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                    數位卡面配色風格
                  </span>
                  <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-[11px] font-semibold dark:bg-white/10">
                    {(
                      [
                        ['preset', '預設漸層'],
                        ['solid', '自訂純色'],
                        ['image', '自訂背景'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setBgMode(m)}
                        className={`rounded-full px-2.5 py-0.5 transition cursor-pointer ${
                          bgMode === m
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 dark:text-zinc-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {bgMode === 'preset' && (
                  <div className="flex flex-wrap gap-2">
                    {THEME_KEYS.map((key) => {
                      const t = PROFILE_THEMES[key];
                      const active = themePreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setThemePreset(key)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'border-indigo-500 bg-indigo-500/15 text-slate-900 dark:text-white'
                              : 'border-slate-200 text-slate-600 dark:border-white/10 dark:text-zinc-300'
                          }`}
                        >
                          <span
                            className="h-3 w-3 rounded-full"
                            style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
                          />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {bgMode === 'solid' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {SOLID_COLOR_PRESETS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.label}
                          onClick={() => setCustomBgColor(c.hex)}
                          className={`h-7 w-7 rounded-full border cursor-pointer transition ${
                            customBgColor.toLowerCase() === c.hex.toLowerCase()
                              ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-[#18181b] scale-105'
                              : 'border-black/15 dark:border-white/20'
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}

                      <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer">
                        <Palette className="h-3.5 w-3.5 text-indigo-500" />
                        <span>自由調色</span>
                        <input
                          type="color"
                          value={customBgColor}
                          onChange={(e) => setCustomBgColor(e.target.value)}
                          className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>
                    <div
                      className="h-7 w-full rounded-xl border border-black/10 shadow-inner"
                      style={{ backgroundColor: customBgColor }}
                    />
                  </div>
                )}

                {bgMode === 'image' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => bgImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-200 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {customBgImageUrl ? '更換背景圖片' : '從相簿選擇背景圖'}
                      </button>
                      {customBgImageUrl && (
                        <button
                          type="button"
                          onClick={() => setCustomBgImageUrl(null)}
                          className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                        >
                          移除背景圖
                        </button>
                      )}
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
                    </div>
                    {customBgImageUrl && (
                      <div
                        className="h-16 w-full rounded-xl border border-black/10 bg-cover bg-center"
                        style={{
                          backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.2), rgba(0,0,0,0.35)), url(${customBgImageUrl})`,
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">
                  身份標籤 *
                </span>
                <input
                  required
                  value={identityLabel}
                  onChange={(e) => setIdentityLabel(e.target.value)}
                  placeholder="例：企業主身份、商會理事"
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">姓名 *</span>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">英文名</span>
                <input
                  value={englishName}
                  onChange={(e) => setEnglishName(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">職稱</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例：總經理"
                  className={inputCls}
                />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">公司／組織名稱</span>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">手機號碼</span>
                <input
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">公司電話</span>
                <input
                  value={office}
                  onChange={(e) => setOffice(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">LINE ID</span>
                <input
                  value={lineId}
                  onChange={(e) => setLineId(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">統一編號</span>
                <input
                  value={taxId}
                  maxLength={8}
                  onChange={(e) => setTaxId(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </label>
              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">網站</span>
                <input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">地址</span>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">一句簡介／業務亮點</span>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-600 dark:text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                設為首頁預設主身份
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                允許透過公開網址分享此名片
              </label>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-white/10">
              {editingId && profiles.length > 1 ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm(`確定要刪除「${identityLabel}」這張身份名片嗎？`)) {
                      await onDelete(editingId);
                      onClose();
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  刪除此身份
                </button>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                儲存數位名片
              </button>
            </div>
          </form>
        )}
      </div>

      {cameraOpen && (
        <LiveCameraScanner
          sideLabel={scanSide === 'front' ? '個人紙本名片正面' : '個人紙本名片背面'}
          onCapture={handlePaperCapture}
          onFallbackUpload={() => {
            setCameraOpen(false);
            if (scanSideRef.current === 'back') {
              backAlbumInputRef.current?.click();
            } else {
              frontAlbumInputRef.current?.click();
            }
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
