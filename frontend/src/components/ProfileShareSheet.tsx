import { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import type { MyProfile } from '../types';
import { buildProfileVCard, getPublicProfileUrl } from '../utils/profileCardExport';
import { renderQrWithCenterImage } from '../utils/qrCode';
import { triggerBlobDownload } from '../utils/vcardClient';

interface ProfileShareSheetProps {
  profile: MyProfile | null;
  initialMode: 'qr' | 'share';
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function ProfileShareSheet({
  profile,
  initialMode,
  onClose,
  onToast,
}: ProfileShareSheetProps) {
  const isPureQrMode = initialMode === 'qr';
  const hasPaperCard = Boolean(profile?.card_front_image_url);
  const [shareFormat, setShareFormat] = useState<'digital' | 'paper'>('digital');
  const [qrMode, setQrMode] = useState<'link' | 'vcard'>('link');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharingPaper, setSharingPaper] = useState(false);

  const publicUrl = profile ? getPublicProfileUrl(profile.slug) : '';
  const centerLogo =
    profile && profile.show_avatar !== false && profile.avatar_url
      ? profile.avatar_url
      : profile && profile.show_company_logo !== false && profile.company_logo_url
        ? profile.company_logo_url
        : null;

  useEffect(() => {
    if (!profile) return;
    let active = true;
    const payload =
      !isPureQrMode && qrMode === 'vcard'
        ? buildProfileVCard(profile, true)
        : getPublicProfileUrl(profile.slug);
    renderQrWithCenterImage(payload, 520, centerLogo)
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setQrDataUrl(null);
          setQrError(err instanceof Error ? err.message : '無法產生 QR Code');
        }
      });
    return () => {
      active = false;
    };
  }, [profile, qrMode, centerLogo, isPureQrMode]);

  if (!profile) return null;

  const shareSummaryText = `${profile.full_name}${profile.title ? ` · ${profile.title}` : ''}${
    profile.company_name ? `（${profile.company_name}）` : ''
  }的數位名片：${publicUrl}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      onToast('已複製名片連結');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('請手動長按網址複製');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${profile.full_name} 的數位名片`,
          text: `${profile.full_name}${profile.title ? ` · ${profile.title}` : ''}${
            profile.company_name ? `\n${profile.company_name}` : ''
          }`,
          url: publicUrl,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    await handleCopyLink();
  };

  const handleSaveQrImage = async () => {
    if (!qrDataUrl) return;
    const res = await fetch(qrDataUrl);
    const blob = await res.blob();
    const filename = `${profile.full_name}-QRCode.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: `${profile.full_name} 名片 QR Code`, files: [file] });
        return;
      } catch {
        // fallback to download
      }
    }
    triggerBlobDownload(blob, filename);
    onToast('已將 QR 碼儲存為 PNG 圖檔');
  };

  const handleSharePaperImage = async (side: 'front' | 'back') => {
    const src = side === 'front' ? profile.card_front_image_url : profile.card_back_image_url;
    if (!src) return;
    setSharingPaper(true);
    try {
      const res = await fetch(src);
      const rawBlob = await res.blob();
      const ext = rawBlob.type.includes('webp') ? 'webp' : 'png';
      const filename = `${profile.full_name}-${profile.identity_label}-${side === 'front' ? '正面' : '背面'}.${ext}`;
      const file = new File([rawBlob], filename, { type: rawBlob.type || 'image/webp' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ title: `${profile.full_name} 的紙本名片`, files: [file] });
          return;
        } catch {
          // fallback
        }
      }
      triggerBlobDownload(rawBlob, filename);
      onToast('已下載原紙本名片圖檔');
    } finally {
      setSharingPaper(false);
    }
  };

  const smsHref = `sms:?&body=${encodeURIComponent(shareSummaryText)}`;
  const mailHref = `mailto:?subject=${encodeURIComponent(
    `${profile.full_name} 的商務名片`
  )}&body=${encodeURIComponent(shareSummaryText)}`;
  const linkedinHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
    publicUrl
  )}`;

  const qrBlock = (
    <div className="flex flex-col items-center">
      <div className="relative p-3">
        <span className="pointer-events-none absolute left-0 top-0 h-6 w-6 rounded-tl-xl border-l-3 border-t-3 border-slate-400 dark:border-white/60" />
        <span className="pointer-events-none absolute right-0 top-0 h-6 w-6 rounded-tr-xl border-r-3 border-t-3 border-slate-400 dark:border-white/60" />
        <span className="pointer-events-none absolute bottom-0 left-0 h-6 w-6 rounded-bl-xl border-b-3 border-l-3 border-slate-400 dark:border-white/60" />
        <span className="pointer-events-none absolute bottom-0 right-0 h-6 w-6 rounded-br-xl border-b-3 border-r-3 border-slate-400 dark:border-white/60" />

        <div className="overflow-hidden rounded-2xl bg-white p-2 shadow-sm">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="數位名片 QR Code"
              className={isPureQrMode ? 'h-60 w-60 object-contain' : 'h-52 w-52 object-contain'}
            />
          ) : (
            <div
              className={`flex flex-col items-center justify-center text-center text-xs text-rose-500 px-3 ${
                isPureQrMode ? 'h-60 w-60' : 'h-52 w-52'
              }`}
            >
              <QrCode className="h-8 w-8 mb-2 opacity-40" />
              {qrError || '產生中...'}
            </div>
          )}
        </div>
      </div>

      {isPureQrMode && (
        <div className="mt-2 text-center">
          <p className="text-base font-extrabold text-slate-900 dark:text-white">
            {profile.full_name}
          </p>
          {(profile.company_name || profile.title) && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              {[profile.company_name, profile.title].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-6 dark:border-white/10 dark:bg-[#161618]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {isPureQrMode ? '掃碼交換名片' : '分享名片'}
          </h3>
          <span className="w-9" />
        </div>

        {/* 純淨 QR 模式：單純顯示 QR Code 與「立即分享」按鈕 */}
        {isPureQrMode ? (
          <div className="space-y-5 py-2">
            {qrBlock}

            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-sky-500 py-3 text-sm font-bold text-white shadow-md shadow-sky-500/25 hover:bg-sky-600 active:scale-[0.99] transition cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              立即分享
            </button>
          </div>
        ) : (
          <>
            {/* 數位名片 vs 原紙本名片 */}
            {hasPaperCard && (
              <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-white/10">
                <button
                  type="button"
                  onClick={() => setShareFormat('digital')}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    shareFormat === 'digital'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                      : 'text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  數位名片
                </button>
                <button
                  type="button"
                  onClick={() => setShareFormat('paper')}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    shareFormat === 'paper'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                      : 'text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  原紙本名片
                </button>
              </div>
            )}

            {shareFormat === 'paper' && profile.card_front_image_url ? (
              <div className="space-y-3">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-zinc-950 p-2 dark:border-white/10">
                  <img
                    src={profile.card_front_image_url}
                    alt="個人原紙本名片正面"
                    className="mx-auto max-h-52 w-full rounded-xl object-contain"
                  />
                </div>

                <button
                  type="button"
                  disabled={sharingPaper}
                  onClick={() => void handleSharePaperImage('front')}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 py-3 text-sm font-bold text-white shadow-md hover:bg-sky-600 disabled:opacity-50 cursor-pointer"
                >
                  {sharingPaper ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Share2 className="h-4 w-4" />
                  )}
                  傳送原紙本名片正面
                </button>

                {profile.card_back_image_url && (
                  <button
                    type="button"
                    disabled={sharingPaper}
                    onClick={() => void handleSharePaperImage('back')}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-white cursor-pointer"
                  >
                    <ImageIcon className="h-4 w-4 text-indigo-500" />
                    傳送原紙本名片背面
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col items-center">
                  {qrBlock}

                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-100 p-1 text-[11px] dark:bg-white/10">
                    <button
                      type="button"
                      onClick={() => setQrMode('link')}
                      className={`rounded-full px-3 py-1 font-bold transition cursor-pointer ${
                        qrMode === 'link'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                          : 'text-slate-500 dark:text-zinc-400'
                      }`}
                    >
                      公開數位名片 QR
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrMode('vcard')}
                      className={`rounded-full px-3 py-1 font-bold transition cursor-pointer ${
                        qrMode === 'vcard'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                          : 'text-slate-500 dark:text-zinc-400'
                      }`}
                    >
                      離線直存通訊錄 QR
                    </button>
                  </div>
                </div>

                {/* 主行動鈕 */}
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-sky-500 py-3 text-sm font-bold text-white shadow-md shadow-sky-500/25 hover:bg-sky-600 active:scale-[0.99] transition cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  立即分享（LINE / AirDrop）
                </button>

                {/* 精簡分享動作清單（已移除數位圖卡與下載通訊錄檔） */}
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 divide-y divide-slate-200/70 dark:border-white/10 dark:bg-white/[0.04] dark:divide-white/5">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Link2 className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
                    )}
                    {copied ? '已複製名片連結' : '複製名片連結'}
                  </button>

                  <a
                    href={smsHref}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10"
                  >
                    <MessageSquare className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
                    透過簡訊分享名片
                  </a>

                  <a
                    href={mailHref}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10"
                  >
                    <Mail className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
                    透過郵件分享卡片
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleSaveQrImage()}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
                    將 QR 碼儲存到照片
                  </button>

                  <a
                    href={linkedinHref}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/10"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded bg-[#0A66C2] text-[10px] font-extrabold text-white">
                      in
                    </span>
                    透過 LinkedIn 分享名片
                  </a>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
