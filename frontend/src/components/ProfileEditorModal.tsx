import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Loader2, Plus, Trash2, X } from 'lucide-react';
import type { MyProfile, ProfileThemePreset } from '../types';
import type { ProfileUpsertPayload } from '../services/api';
import { compressImageFileToWebP } from '../utils/imageCompress';
import { PROFILE_THEMES } from '../utils/profileCardExport';

interface ProfileEditorModalProps {
  isOpen: boolean;
  profiles: MyProfile[];
  initialProfile: MyProfile | null; // null = 新增身份
  onSave: (id: string | null, payload: ProfileUpsertPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

const THEME_KEYS: ProfileThemePreset[] = ['violet', 'obsidian', 'ocean', 'emerald', 'gold', 'crimson'];

export function ProfileEditorModal({
  isOpen,
  profiles,
  initialProfile,
  onSave,
  onDelete,
  onClose,
}: ProfileEditorModalProps) {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(initialProfile?.id ?? null);
  const [identityLabel, setIdentityLabel] = useState('');
  const [themePreset, setThemePreset] = useState<ProfileThemePreset>('violet');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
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

  const hydrate = (p: MyProfile | null) => {
    setEditingId(p?.id ?? null);
    setIdentityLabel(p?.identity_label ?? '');
    setThemePreset(p?.theme_preset ?? 'violet');
    setAvatarUrl(p?.avatar_url ?? null);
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
  };

  useEffect(() => {
    if (isOpen) {
      hydrate(initialProfile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProfile]);

  if (!isOpen) return null;

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await compressImageFileToWebP(file, 480, 0.85);
    setAvatarUrl(dataUrl);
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
        avatar_url: avatarUrl,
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
              可建立多個不同頭銜／公司身份，隨時滑動切換分享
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 頭像與卡面主題配色 */}
          <div className="flex flex-wrap items-center gap-4">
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

            <div className="flex-1 min-w-[200px]">
              <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                卡面配色風格
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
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
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-semibold text-slate-500 dark:text-zinc-400">
                身份標籤（例：公司總經理、商會理事）*
              </span>
              <input
                required
                value={identityLabel}
                onChange={(e) => setIdentityLabel(e.target.value)}
                placeholder="例：企業主身份"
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
              <span className="font-semibold text-slate-500 dark:text-zinc-400">統一編號（選填）</span>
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
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              儲存數位名片
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
